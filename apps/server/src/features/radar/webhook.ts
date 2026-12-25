import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, LookupFunction } from "node:net";

import { YourSpotifyError } from "../../tools/errors/error";

const TIMEOUT_MS = 10_000;

/** Networks that only the owner of the server may reach through the app. */
const privateNetworks = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const) {
  privateNetworks.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 127],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  privateNetworks.addSubnet(network, prefix, "ipv6");
}

export function isPrivateAddress(address: string) {
  // IPv4 addresses in IPv6 form, for example "::ffff:127.0.0.1", are checked
  // against the IPv4 networks by BlockList.
  return privateNetworks.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
}

export class WebhookError extends YourSpotifyError {
  type = "MALFORMED" as const;
  code = "WEBHOOK_FAILED";

  /** `reason` is shown to the user. */
  constructor(public reason: string) {
    super(reason);
  }
}

/**
 * Checks the address when the connection is made. A check before the request
 * is not enough, because the name can point somewhere else a moment later.
 */
const lookupPublic: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) {
      callback(error, "", 0);
      return;
    }
    if (addresses.some(({ address }) => isPrivateAddress(address))) {
      callback(new WebhookError("Only admins can use local addresses"), "", 0);
      return;
    }
    if (options.all) {
      callback(null, addresses);
    } else {
      callback(null, addresses[0]!.address, addresses[0]!.family);
    }
  });
};

export interface WebhookMessage {
  title: string;
  text: string;
  /** Page that opens on a click. */
  link?: string;
}

/** Header values must be ASCII. ntfy and mail programs read this form. */
const encodeHeader = (text: string) =>
  /^[\x20-\x7e]*$/.test(text)
    ? text
    : `=?UTF-8?B?${Buffer.from(text.replace(/\s+/g, " ")).toString("base64")}?=`;

export function parseWebhookUrl(address: string) {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new WebhookError("This is not a valid address");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new WebhookError("The address must start with https:// or http://");
  }
  return url;
}

/**
 * Sends a message as `POST <text>` with the title in a header, as ntfy
 * expects it. Does not follow redirects, and never returns the answer.
 */
export async function sendWebhook(
  address: string,
  { title, text, link }: WebhookMessage,
  { allowPrivate }: { allowPrivate: boolean },
) {
  const url = parseWebhookUrl(address);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!allowPrivate && isIP(host) && isPrivateAddress(host)) {
    throw new WebhookError("Only admins can use local addresses");
  }
  const body = Buffer.from(text);
  const status = await new Promise<number>((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Length": body.length,
          "User-Agent": "your-spotify-dashboard/1.0",
          Title: encodeHeader(title),
          ...(link ? { Click: encodeHeader(link) } : {}),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        ...(allowPrivate ? {} : { lookup: lookupPublic }),
      },
      (response) => {
        response.destroy();
        resolve(response.statusCode ?? 0);
      },
    );
    request.on("error", reject);
    request.end(body);
  }).catch((e) => {
    throw e instanceof WebhookError
      ? e
      : new WebhookError(
          e?.name === "TimeoutError" || e?.name === "AbortError"
            ? "The server did not answer in time"
            : `Could not reach ${url.host}`,
        );
  });
  if (status >= 300 && status < 400) {
    throw new WebhookError(
      "The server redirects to another address. Use that one",
    );
  }
  if (status < 200 || status >= 300) {
    throw new WebhookError(`The server answered with status ${status}`);
  }
}
