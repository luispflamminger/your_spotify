import http from "http";
import { AddressInfo } from "net";

import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { isPrivateAddress, parseWebhookUrl, sendWebhook } from "./webhook";

const message = { title: "Größe", text: "Konzert für dich" };
let status = 200;
let requests: { headers: http.IncomingHttpHeaders; body: string }[] = [];
const server = http.createServer(async (req, res) => {
  let body = "";
  for await (const part of req) {
    body += part;
  }
  requests.push({ headers: req.headers, body });
  res.writeHead(status, { Location: "http://127.0.0.1/secret" }).end();
});
let port: number;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => {
  status = 200;
  requests = [];
});

test("sends the title in a header and the text as the body", async () => {
  await sendWebhook(`http://127.0.0.1:${port}/topic`, message, {
    allowPrivate: true,
  });
  expect(requests).toMatchObject([{ body: message.text }]);
  const title = String(requests[0]!.headers.title);
  const encoded = title.match(/^=\?UTF-8\?B\?(.*)\?=$/)![1]!;
  expect(Buffer.from(encoded, "base64").toString()).toBe(message.title);
});

test.each(["127.0.0.1", "localhost", "[::ffff:127.0.0.1]"])(
  "only admins reach the local address %s",
  async (host) => {
    await expect(
      sendWebhook(`http://${host}:${port}/`, message, { allowPrivate: false }),
    ).rejects.toThrow("Only admins can use local addresses");
    expect(requests).toEqual([]);
  },
);

test("does not follow redirects and reports failures", async () => {
  const send = () =>
    sendWebhook(`http://127.0.0.1:${port}/`, message, { allowPrivate: true });
  status = 302;
  await expect(send()).rejects.toThrow("redirects");
  status = 500;
  await expect(send()).rejects.toThrow("status 500");
  expect(requests).toHaveLength(2);
});

test.each(["file:///etc/passwd", "ftp://example.org", "not an address"])(
  "refuses %s",
  (address) => {
    expect(() => parseWebhookUrl(address)).toThrow();
  },
);

test.each([
  ["10.1.2.3", true],
  ["169.254.169.254", true],
  ["100.100.1.1", true],
  ["::1", true],
  ["fd00::1", true],
  ["::ffff:192.168.0.1", true],
  ["1.1.1.1", false],
  ["2606:4700::1111", false],
])("%s is private: %s", (address, expected) => {
  expect(isPrivateAddress(address)).toBe(expected);
});
