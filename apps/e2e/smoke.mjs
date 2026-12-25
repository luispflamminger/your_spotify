// Opens every page of the built app in both colour schemes, on a computer and
// on a phone. It fails if a page has an error in the console, a request that
// fails, an error message, or horizontal scrolling.
//
//   pnpm -r --if-present build && pnpm --filter @your_spotify/e2e smoke
//
// It needs a MongoDB (MONGO_TEST_ENDPOINT, default port 27117) and Chromium
// (pnpm --filter @your_spotify/e2e exec playwright install chromium).
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import { GUEST_TOKEN, OWNER_ID, seed } from "./seed.mjs";

const MONGO = process.env.MONGO_TEST_ENDPOINT ?? "mongodb://127.0.0.1:27117";
const PORT = Number(process.env.E2E_PORT ?? 4680);
// Runs at the same time need their own port, and then have their own database.
const DATABASE = `ys_e2e_${PORT}`;
const BASE = `http://localhost:${PORT}`;

// Another program on this port would be tested instead of the app.
if (await fetch(BASE).catch(() => undefined)) {
  console.error(`Port ${PORT} is in use. Choose another one with E2E_PORT.`);
  process.exit(1);
}

const failures = [];
const ids = await seed(`${MONGO}/${DATABASE}`);

const OWNER_PAGES = [
  "/",
  "/top/songs",
  "/top/artists",
  "/top/albums",
  `/artist/${ids.artist}`,
  `/album/${ids.album}`,
  `/song/${ids.song}`,
  "/artist/local-artist",
  `/song/${ids.songOfLocalArtist}`,
  "/history",
  "/recap",
  "/recap/all",
  "/insights",
  "/insights/rhythm",
  "/insights/places",
  "/insights/genres",
  "/insights/discovery",
  "/insights/records",
  "/radar",
  "/radar/releases",
  "/radar/artists",
  "/radar/settings",
  "/all",
  "/sessions",
  "/collaborative/affinity",
  "/library",
  "/library/care",
  "/library/albums",
  "/library/playlists",
  "/playlists",
  "/playlists/inbox",
  "/playlists/learning",
  "/playlists/mix",
  "/playlists/rules",
  "/activity",
  "/settings/account",
  "/settings/statistics",
  "/settings/import",
  "/settings/admin",
  "/benchmarks",
  "/no-such-page",
];
const GUEST_PAGES = [
  "/login",
  "/registrations-disabled",
  "/logout",
  `/?token=${GUEST_TOKEN}`,
  `/top/songs?token=${GUEST_TOKEN}`,
];

/** Spotify knows the account and nothing else. */
const spotify = createServer((request, response) => {
  const known = request.url === "/v1/me";
  response.writeHead(known ? 200 : 404, { "content-type": "application/json" });
  response.end(known ? '{"id":"spotify-ana","display_name":"ana"}' : "{}");
}).listen(PORT + 2);

const preview = spawn(
  "node",
  [
    fileURLToPath(new URL("../dev/preview.mjs", import.meta.url)),
    ...["--db", DATABASE, "--user", OWNER_ID, "--port", String(PORT)],
    ...["--mongo", MONGO, "--spotify", `http://127.0.0.1:${PORT + 2}`],
  ],
  { stdio: ["ignore", "ignore", "inherit"] },
);

async function waitForServer() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const answer = await fetch(`${BASE}/api/global/preferences`).catch(
      () => undefined,
    );
    if (answer?.ok) {
      return;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 250);
    });
  }
  throw new Error("The server did not start");
}

/** A browser tab that writes down everything that goes wrong in it. */
async function openTab(browser, options, name) {
  const context = await browser.newContext({
    ...options,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const fail = (message) => {
    const { pathname } = new URL(page.url());
    failures.push(`${name} ${pathname}: ${message}`);
  };
  page.on("pageerror", (error) => fail(error.message));
  page.on("response", (response) => {
    // The artist page shows genres only if the server knows them.
    const optional = response.url().includes("/api/genres/artist/");
    if (response.status() >= 400 && !optional) {
      fail(`${response.status()} ${response.url()}`);
    }
  });
  page.on("console", (message) => {
    // Failed requests are reported above, with their address.
    const text = message.text();
    if (message.type() === "error" && !text.startsWith("Failed to load")) {
      fail(text);
    }
  });
  await context.route(
    (url) => url.protocol.startsWith("http") && url.origin !== BASE,
    (route) => {
      fail(`Request to another site: ${route.request().url()}`);
      return route.abort();
    },
  );

  const visit = async (path) => {
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    await page
      .locator("h1")
      .first()
      .waitFor()
      .catch(() => fail(`${path} has no title`));
    const { pathname } = new URL(page.url());
    if (pathname === "/login" && !["/login", "/logout"].includes(path)) {
      fail(`${path} asks for a login`);
    }
    const tooWide = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    if (tooWide > 0) {
      fail(`${tooWide} px too wide`);
    }
    if (await page.getByRole("button", { name: "Try again" }).count()) {
      fail("shows an error message");
    }
  };
  return { context, page, visit };
}

async function check(browser, options, name) {
  const owner = await openTab(browser, options, name);
  await owner.page.goto(`${BASE}/api/oauth/spotify`);
  for (const path of OWNER_PAGES) {
    await owner.visit(path);
  }
  // One way through the popups: from the charts to a new playlist.
  await owner.visit("/top/songs");
  await owner.page
    .getByRole("button", { name: /^More for/ })
    .last()
    .click();
  await owner.page.getByRole("menuitem", { name: "Open in Spotify" }).waitFor();
  await owner.page.keyboard.press("Escape");
  await owner.page.getByRole("button", { name: "Make a playlist" }).click();
  await owner.page.getByRole("dialog").getByLabel("Name").fill("Invented");
  await owner.context.close();

  const guest = await openTab(browser, options, `${name}, guest`);
  for (const path of GUEST_PAGES) {
    await guest.visit(path);
  }
  await guest.context.close();
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch();
  await Promise.all(
    ["dark", "light"].flatMap((colorScheme) =>
      [1440, 390].map((width) =>
        check(
          browser,
          { colorScheme, viewport: { width, height: 850 } },
          `${colorScheme} ${width} px`,
        ),
      ),
    ),
  );
} catch (error) {
  failures.push(error.message);
} finally {
  await browser?.close();
  preview.kill();
  spotify.close();
}

const messages = new Set(failures);
messages.forEach((message) => console.error(message));
console.log(messages.size ? `${messages.size} problems` : "All pages are fine");
process.exitCode = messages.size ? 1 : 0;
