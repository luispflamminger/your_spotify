import { getWithDefault } from "../env";
import { logger } from "../logger";

export type RequestPriority = "normal" | "high";

export interface HttpClientRequestConfig {
  method: string;
  url: string;
  data?: any;
  params?: Record<string, string>;
  headers?: Record<string, string>;
  priority?: RequestPriority;
  // Retries after a rate limit (HTTP 429 without a reason).
  retry429MaxAttempts?: number;
  // If false, fail at once when the quota of the request's bucket is used
  // up or when Spotify asks to wait for more than a few seconds, instead of
  // waiting until Spotify accepts requests again.
  waitForQuota?: boolean;
}

interface HttpClientResponse<T> {
  status: number;
  statusText: string;
  data: T;
}

// Gives current headers for a request that waited, for example with a new
// access token.
type RefreshHeaders = () => Promise<Record<string, string>>;

interface QueueItem<T = any> {
  config: HttpClientRequestConfig;
  refreshHeaders?: RefreshHeaders;
  resolve: (value: HttpClientResponse<T>) => void;
  reject: (reason?: unknown) => void;
  retry429AttemptCount: number;
}

interface QueueState {
  highPriorityQueue: QueueItem<any>[];
  normalPriorityQueue: QueueItem<any>[];
  isProcessingQueue: boolean;
  // End of the latest Retry-After wait, as a time stamp in milliseconds.
  rateLimitedUntil: number;
  // End of the quota block of each quota bucket (see quotaBucketOf), as a
  // time stamp in milliseconds.
  quotaBlockedUntil: Map<string, number>;
}

export class HttpError extends Error {
  public readonly status: number;
  public readonly statusText: string;
  public readonly body: string;

  constructor(options: { status: number; statusText: string; body: string }) {
    super(
      `HTTP error! status: ${options.status}, statusText: ${options.statusText}, body: ${options.body}`,
    );
    this.status = options.status;
    this.statusText = options.statusText;
    this.body = options.body;
  }
}

/** No complete answer came back, for example because the network is down. */
export class NetworkError extends Error {
  constructor(url: URL, cause: unknown) {
    // Without the query: it can hold secrets, for example in token requests.
    super(`Could not reach ${url.host}${url.pathname}`, { cause });
    this.name = "NetworkError";
  }
}

/** SPOTIFY_READ_ONLY is set, so nothing may change in Spotify. */
export class ReadOnlyError extends Error {
  constructor(method: string, url: string) {
    super(`Read-only mode: rejected ${method.toUpperCase()} ${url}`);
    this.name = "ReadOnlyError";
  }
}

const DEFAULT_RETRY_429_MAX_ATTEMPTS = 5;
const DEFAULT_RETRY_AFTER_MS = 1000;
// Longest wait after a rate limit with `waitForQuota: false`.
const MAX_SHORT_WAIT_MS = 5000;
// Wait for a used-up quota when Spotify gives no Retry-After. Spotify asks
// not to retry soon, and the quota blocks for hours.
const DEFAULT_QUOTA_RETRY_AFTER_MS = 15 * 60 * 1000;

// Spotify puts endpoints into quota buckets that share one limit. The
// buckets are not published. The catalog lookups by ID are seen to share
// one bucket, separate from for example /me/player/recently-played.
const CATALOG_RESOURCES = new Set(["tracks", "albums", "artists"]);

/**
 * Returns the quota bucket that a request URL probably belongs to: "catalog"
 * for the lookups of tracks, albums and artists, else the first path
 * segment after the API version, for example "playlists". The endpoints
 * below "me" are split further ("me/player", "me/tracks"), so that a used-up
 * quota for the library never holds back the recording of plays.
 */
export function quotaBucketOf(url: string) {
  const [, , resource = "", child] = new URL(url).pathname.split("/");
  if (CATALOG_RESOURCES.has(resource)) {
    return "catalog";
  }
  return resource === "me" && child ? `me/${child}` : resource;
}

function isQuotaExceeded(body: string) {
  try {
    return JSON.parse(body)?.error?.reason === "QUOTA_EXCEEDED";
  } catch {
    return false;
  }
}

function createQueueState(): QueueState {
  return {
    highPriorityQueue: [],
    normalPriorityQueue: [],
    isProcessingQueue: false,
    rateLimitedUntil: 0,
    quotaBlockedUntil: new Map(),
  };
}

export class QueuedHttpClientFactory {
  private readonly queueState: QueueState = createQueueState();

  constructor(
    private readonly options: {
      baseURL: string;
      headers: Record<string, string>;
    },
  ) {}

  /**
   * Returns when the latest HTTP 429 wait of this API ends, or undefined if
   * no request waits now.
   */
  getRateLimitedUntil() {
    const until = Math.max(
      this.queueState.rateLimitedUntil,
      ...this.queueState.quotaBlockedUntil.values(),
    );
    return until > Date.now() ? new Date(until) : undefined;
  }

  /** Returns when the quota block of a bucket ends, see quotaBucketOf. */
  getQuotaBlockedUntil(bucket: string) {
    const until = this.queueState.quotaBlockedUntil.get(bucket) ?? 0;
    return until > Date.now() ? new Date(until) : undefined;
  }

  /**
   * Creates a client that sends `headers` with each request. If they can
   * expire, `refreshHeaders` gives new ones to requests that had to wait for
   * a rate limit or quota.
   */
  createClient(
    headers: Record<string, string>,
    refreshHeaders?: RefreshHeaders,
  ) {
    const mergedHeaders = { ...this.options.headers, ...headers };
    return new QueuedHttpClient(
      this.options.baseURL,
      mergedHeaders,
      this.queueState,
      refreshHeaders,
    );
  }
}

export class QueuedHttpClient {
  constructor(
    private readonly baseURL: string,
    private readonly headers: Record<string, string>,
    private readonly queueState: QueueState = createQueueState(),
    private readonly refreshHeaders?: RefreshHeaders,
  ) {}

  request<T = any>(
    config: HttpClientRequestConfig,
  ): Promise<HttpClientResponse<T>> {
    // Requests to other hosts, for example for tokens, are always allowed.
    if (
      getWithDefault("SPOTIFY_READ_ONLY", false) &&
      !["get", "head", "options"].includes(config.method) &&
      !config.url.startsWith("http")
    ) {
      return Promise.reject(new ReadOnlyError(config.method, config.url));
    }
    return new Promise<HttpClientResponse<T>>((resolve, reject) => {
      const queueItem: QueueItem<T> = {
        config: {
          ...config,
          headers: { ...this.headers, ...config.headers },
          url: config.url.startsWith("http")
            ? config.url
            : this.baseURL + config.url,
        },
        refreshHeaders: this.refreshHeaders,
        resolve,
        reject,
        retry429AttemptCount: 0,
      };

      this.enqueue(queueItem);

      this.processQueue();
    });
  }

  get<T = any>(url: string, config?: Partial<HttpClientRequestConfig>) {
    return this.request<T>({ ...config, method: "get", url });
  }

  delete<T = any>(url: string, config?: Partial<HttpClientRequestConfig>) {
    return this.request<T>({ ...config, method: "delete", url });
  }

  head<T = any>(url: string, config?: Partial<HttpClientRequestConfig>) {
    return this.request<T>({ ...config, method: "head", url });
  }

  options<T = any>(url: string, config?: Partial<HttpClientRequestConfig>) {
    return this.request<T>({ ...config, method: "options", url });
  }

  post<T = any>(url: string, config?: Partial<HttpClientRequestConfig>) {
    return this.request<T>({ ...config, method: "post", url });
  }

  put<T = any>(url: string, config?: Partial<HttpClientRequestConfig>) {
    return this.request<T>({ ...config, method: "put", url });
  }

  patch<T = any>(url: string, config?: Partial<HttpClientRequestConfig>) {
    return this.request<T>({ ...config, method: "patch", url });
  }

  private processQueue() {
    if (this.queueState.isProcessingQueue) {
      return;
    }

    const next = this.dequeueNext();
    if (!next) {
      return;
    }

    this.queueState.isProcessingQueue = true;

    this.execute(next)
      .catch((error) => {
        next.reject(error);
      })
      .finally(() => {
        this.queueState.isProcessingQueue = false;
        this.processQueue();
      });
  }

  private async execute<T = any>(queueItem: QueueItem<T>) {
    const url = new URL(queueItem.config.url);

    // Spotify asks not to send requests to a bucket while its quota is used
    // up. Hold the request back until the quota block ends.
    const bucket = quotaBucketOf(queueItem.config.url);
    const blockedUntil = this.queueState.quotaBlockedUntil.get(bucket) ?? 0;
    if (blockedUntil > Date.now()) {
      if (queueItem.config.waitForQuota === false) {
        throw new HttpError({
          status: 429,
          statusText: "Too Many Requests",
          body: `Quota of ${bucket} is used up until ${new Date(blockedUntil).toISOString()}`,
        });
      }
      this.retryLater(queueItem, blockedUntil - Date.now());
      return;
    }

    if (queueItem.config.params) {
      Object.entries(queueItem.config.params).forEach(([key, value]) => {
        url.searchParams.append(key, value);
      });
    }

    const payload: RequestInit = {
      method: queueItem.config.method,
      headers: queueItem.config.headers,
      body: queueItem.config.data
        ? JSON.stringify(queueItem.config.data)
        : undefined,
      credentials: "include",
    };

    // Outside the try: invalid arguments are not a network error.
    const request = new Request(url, payload);
    let response: Response;
    let text: string;
    try {
      response = await fetch(request);
      text = await response.text();
    } catch (error) {
      throw new NetworkError(url, error);
    }

    if (!response.ok) {
      if (response.status !== 429) {
        throw new HttpError({
          status: response.status,
          statusText: response.statusText,
          body: text,
        });
      }

      const maxAttempts =
        queueItem.config.retry429MaxAttempts ?? DEFAULT_RETRY_429_MAX_ATTEMPTS;
      const quotaExceeded = isQuotaExceeded(text);
      const retryAfterMs = this.parseRetryAfterHeader(
        response,
        quotaExceeded ? DEFAULT_QUOTA_RETRY_AFTER_MS : DEFAULT_RETRY_AFTER_MS,
      );
      const retryAt = Date.now() + retryAfterMs;

      if (quotaExceeded) {
        // A used-up quota: Spotify asks to send nothing more to the bucket
        // until Retry-After, which can be many hours. Waits for the quota do
        // not count as attempts.
        this.queueState.quotaBlockedUntil.set(
          bucket,
          Math.max(this.queueState.quotaBlockedUntil.get(bucket) ?? 0, retryAt),
        );
        logger.warn(
          `Spotify quota of ${bucket} is used up until ${new Date(retryAt).toISOString()}`,
        );
      } else {
        logger.warn(
          `Spotify rate limit hit for ${url.pathname}, retrying in ${Math.ceil(retryAfterMs / 1000)}s`,
        );
      }

      const mayWait =
        queueItem.config.waitForQuota !== false ||
        (!quotaExceeded && retryAfterMs <= MAX_SHORT_WAIT_MS);
      if (
        !mayWait ||
        (!quotaExceeded && queueItem.retry429AttemptCount >= maxAttempts)
      ) {
        throw new HttpError({
          status: response.status,
          statusText: response.statusText,
          body: text,
        });
      }

      if (!quotaExceeded) {
        queueItem.retry429AttemptCount += 1;
      }
      this.queueState.rateLimitedUntil = Math.max(
        this.queueState.rateLimitedUntil,
        retryAt,
      );
      this.retryLater(queueItem, retryAfterMs);
      return;
    }

    // Write endpoints, for example PUT /me/library, answer without a body.
    const data = text ? JSON.parse(text) : undefined;
    queueItem.resolve({
      data,
      status: response.status,
      statusText: response.statusText,
    });
  }

  /**
   * Puts the item back into the queue after `delayMs`. It waits outside the
   * queue: the wait can be hours, and the queue also carries sign-in and
   * other endpoints.
   *
   * The access token can expire during the wait, so the headers are renewed
   * after it. This must happen before the item is back in the queue: a token
   * refresh is itself a request in this queue, which sends one at a time.
   */
  private retryLater(queueItem: QueueItem<any>, delayMs: number) {
    setTimeout(async () => {
      try {
        if (queueItem.refreshHeaders) {
          queueItem.config.headers = {
            ...queueItem.config.headers,
            ...(await queueItem.refreshHeaders()),
          };
        }
      } catch (error) {
        queueItem.reject(error);
        return;
      }
      this.requeue(queueItem);
      this.processQueue();
    }, delayMs);
  }

  private requeue(queueItem: QueueItem<any>) {
    if (queueItem.config.priority === "high") {
      this.queueState.highPriorityQueue.unshift(queueItem);
      return;
    }
    this.queueState.normalPriorityQueue.unshift(queueItem);
  }

  private enqueue(queueItem: QueueItem<any>) {
    if (queueItem.config.priority === "high") {
      this.queueState.highPriorityQueue.push(queueItem);
      return;
    }

    this.queueState.normalPriorityQueue.push(queueItem);
  }

  private dequeueNext() {
    return (
      this.queueState.highPriorityQueue.shift() ??
      this.queueState.normalPriorityQueue.shift()
    );
  }

  private parseRetryAfterHeader(response: Response, defaultMs: number) {
    const retryAfter = response.headers.get("retry-after");
    if (!retryAfter) {
      return defaultMs;
    }

    const retryAfterValue = Array.isArray(retryAfter)
      ? retryAfter[0]
      : retryAfter;

    const retryAfterAsNumber = Number(retryAfterValue);
    if (!Number.isNaN(retryAfterAsNumber)) {
      return Math.max(0, retryAfterAsNumber * 1000);
    }

    const retryAtTimestamp = Date.parse(retryAfterValue);
    if (Number.isNaN(retryAtTimestamp)) {
      return defaultMs;
    }

    return Math.max(0, retryAtTimestamp - Date.now());
  }
}
