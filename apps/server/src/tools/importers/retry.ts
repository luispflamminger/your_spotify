import { HttpError, NetworkError } from "../apis/queueHttpClient";
import { YourSpotifyError } from "../errors/error";
import { logger } from "../logger";
import { wait } from "../misc";

const MAX_FAILURES = 10;
const FAILURE_RETRY_MS = 30 * 1000;
// Waits during an outage: double each time, up to the maximum.
const MIN_OUTAGE_RETRY_MS = 30 * 1000;
const MAX_OUTAGE_RETRY_MS = 5 * 60 * 1000;
// A server error can also be caused by the request itself, so do not repeat
// it forever.
const MAX_SERVER_ERROR_WAIT_MS = 24 * 60 * 60 * 1000;

/**
 * Sends a Spotify request of an import. An import can run for months, so it
 * must survive an outage: it waits without a limit while Spotify cannot be
 * reached, and up to one day while Spotify answers with server errors. Any
 * other error is thrown after 10 failures, and the end of the connection to
 * Spotify at once.
 */
export async function retryImportRequest<T>(
  request: () => Promise<T>,
): Promise<T> {
  let failures = 0;
  let outageRetryMs = MIN_OUTAGE_RETRY_MS;
  // Only the waits after server errors. The time since the first one would
  // include quota blocks and network outages.
  let serverErrorWaitMs = 0;

  while (true) {
    try {
      return await request();
    } catch (e) {
      if (e instanceof YourSpotifyError) {
        // An error of this app and not of the connection stays the same.
        throw e;
      }
      const isServerError = e instanceof HttpError && e.status >= 500;
      const isOutage =
        e instanceof NetworkError ||
        (isServerError && serverErrorWaitMs < MAX_SERVER_ERROR_WAIT_MS);

      if (isOutage) {
        logger.warn(
          `Import waits for Spotify, retrying in ${outageRetryMs / 1000}s:`,
          e,
        );
        await wait(outageRetryMs);
        if (isServerError) {
          serverErrorWaitMs += outageRetryMs;
        }
        outageRetryMs = Math.min(outageRetryMs * 2, MAX_OUTAGE_RETRY_MS);
        continue;
      }

      failures += 1;
      if (failures >= MAX_FAILURES) {
        throw e;
      }
      logger.error(
        `Import request failed, ${failures}/${MAX_FAILURES}, retrying in ${FAILURE_RETRY_MS / 1000}s:`,
        e,
      );
      await wait(FAILURE_RETRY_MS);
    }
  }
}
