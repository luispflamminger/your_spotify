import { USER_AGENT } from "./openDataClient";

const REQUEST_TIMEOUT_MS = 30_000;
const MAX_BYTES = 10 * 1024 * 1024;

/** Loads a public page or feed as text. */
export async function getWebPage(url: string) {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`${new URL(url).host} answered ${response.status}`);
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body ?? []) {
    size += part.length;
    if (size > MAX_BYTES) {
      throw new Error(`The answer of ${new URL(url).host} is too large`);
    }
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}
