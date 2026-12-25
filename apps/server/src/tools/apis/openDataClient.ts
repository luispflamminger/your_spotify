import { logger } from "../logger";
import { wait } from "../misc";

const REQUEST_TIMEOUT_MS = 30_000;
const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 60_000;
/** After so many failures, all requests fail at once for a while. */
const GIVE_UP_MS = 5 * 60_000;
// Public databases ask automated clients to name themselves.
export const USER_AGENT = "your-spotify-dashboard/1.0";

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
            "User-Agent": USER_AGENT,
            ...(json ? { "Content-Type": "application/json" } : {}),
            ...this.options.headers?.(),
          },
          body: json ? JSON.stringify(json) : undefined,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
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
}
