import { get } from "../env";
import { logger } from "../logger";
import { wait } from "../misc";

const REQUEST_TIMEOUT_MS = 30_000;
const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 60_000;
/** After so many failures, all requests fail at once for a while. */
const GIVE_UP_MS = 5 * 60_000;
/** After a refusal, the database gets no requests for a long time. */
const REFUSED_MS = 3 * 60 * 60_000;

/**
 * Public databases ask automated clients to name themselves, and some also ask
 * for a contact. Only the person who runs the server can decide to give one.
 */
function getUserAgent() {
  const contact = get("API_CONTACT");
  return `your-spotify-dashboard/1.0${contact ? ` ( ${contact} )` : ""}`;
}

export class OpenDataError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** The text that came with the status. */
    readonly body?: string,
  ) {
    super(message);
  }
}

/** The database does not want our requests now. It is not down. */
export class RefusedError extends OpenDataError {}

/**
 * A page for people, for example "Verifying your browser", instead of data.
 * The page of a server error is not one: the server is only down.
 */
const isRefusal = (response: Response) =>
  (response.ok || response.status === 403) &&
  Boolean(response.headers.get("content-type")?.startsWith("text/html"));

/** How long to wait, from the headers with the limits of ListenBrainz. */
function getRateLimitMs({ headers }: Response) {
  const seconds = Number(headers.get("x-ratelimit-reset-in"));
  return headers.get("x-ratelimit-remaining") === "0" && seconds > 0
    ? Math.min(seconds * 1000, GIVE_UP_MS)
    : 0;
}

interface ClientOptions {
  intervalMs: number;
  maxAttempts: number;
  headers?: () => Record<string, string>;
  /** Runs before each attempt. An error stops the request. */
  beforeAttempt?: () => Promise<void>;
}

interface RequestOptions {
  params?: Record<string, string | string[]>;
  /** Makes it a POST request. */
  json?: unknown;
}

/**
 * Client for one public database. It sends one request at a time, keeps a
 * pause between them, and retries when the server is busy.
 */
export class OpenDataClient {
  private queue: Promise<unknown> = Promise.resolve();
  private nextRequestAt = 0;
  private unavailableUntil = 0;
  private refusedUntil = 0;

  constructor(
    private readonly baseUrl: string,
    private readonly options: ClientOptions,
  ) {}

  /** Returns the JSON answer, or undefined when the server has no entry. */
  get<T>(path: string, options: RequestOptions = {}): Promise<T | undefined> {
    const result = this.queue.then(() => this.request<T>(path, options));
    this.queue = result.catch(() => {});
    return result;
  }

  private async request<T>(
    path: string,
    { params = {}, json }: RequestOptions,
  ) {
    const url = new URL(this.baseUrl + path);
    if (Date.now() < this.refusedUntil) {
      throw new RefusedError(`${url.host} refused earlier requests`);
    }
    if (Date.now() < this.unavailableUntil) {
      throw new OpenDataError(`${url.host} is not available`);
    }
    for (const [name, value] of Object.entries(params)) {
      for (const entry of [value].flat()) {
        url.searchParams.append(name, entry);
      }
    }
    for (let attempt = 1; ; attempt += 1) {
      await wait(Math.max(0, this.nextRequestAt - Date.now()));
      this.nextRequestAt = Date.now() + this.options.intervalMs;
      await this.options.beforeAttempt?.();
      let error: OpenDataError;
      let retryAfterMs = 0;
      try {
        const response = await fetch(url, {
          method: json ? "POST" : "GET",
          headers: {
            Accept: "application/json",
            "User-Agent": getUserAgent(),
            ...(json ? { "Content-Type": "application/json" } : {}),
            ...this.options.headers?.(),
          },
          body: json ? JSON.stringify(json) : undefined,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        this.nextRequestAt = Math.max(
          this.nextRequestAt,
          Date.now() + getRateLimitMs(response),
        );
        if (isRefusal(response)) {
          await response.body?.cancel();
          throw this.refuse(url);
        }
        if (response.ok) {
          return (await response.json()) as T;
        }
        const body = await response.text();
        if (response.status === 404) {
          return undefined;
        }
        error = new OpenDataError(
          `${url.host} answered ${response.status}`,
          response.status,
          body,
        );
        if (response.status !== 429 && response.status < 500) {
          throw error;
        }
        retryAfterMs = Number(response.headers.get("retry-after") ?? 0) * 1000;
      } catch (e) {
        if (e instanceof OpenDataError) {
          throw e;
        }
        error = new OpenDataError(`${url.host} did not answer: ${e}`);
      }
      if (attempt >= this.options.maxAttempts) {
        this.unavailableUntil = Date.now() + GIVE_UP_MS;
        throw error;
      }
      logger.debug(`${error.message}, attempt ${attempt}`);
      // A busy server that says when to come back needs no growing pause.
      const pauseMs =
        retryAfterMs > 0
          ? Math.max(retryAfterMs, FIRST_RETRY_MS)
          : FIRST_RETRY_MS * 1.5 ** (attempt - 1);
      await wait(Math.min(pauseMs, MAX_RETRY_MS));
    }
  }

  private refuse({ host }: URL) {
    this.refusedUntil = Date.now() + REFUSED_MS;
    const advice = get("API_CONTACT")
      ? ""
      : ". Set the environment variable API_CONTACT, because some databases block requests without a contact";
    logger.warn(
      `${host} sent a web page instead of data, so it refuses our requests. No new ones for ${REFUSED_MS / 3_600_000} hours${advice}`,
    );
    return new RefusedError(`${host} refuses our requests`);
  }
}
