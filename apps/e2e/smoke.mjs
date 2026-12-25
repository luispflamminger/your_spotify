// Opens every page of the built app in both colour schemes, on a computer and
// on a phone. It fails if a page has an error in the console, a request that
// fails, an error message, or horizontal scrolling. Then people who listen in
// very different ways open the pages about their music on a phone, in their
// language and time zone: no text may be cut off or contain "NaN".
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
// Few plays, right-to-left names, Asian names, no home country, long titles.
const PERSONAS = ["newcomer", "rtl", "kpop", "traveller", "classical"];
const ids = await seed(`${MONGO}/${DATABASE}`, PERSONAS);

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
const PERSONA_PAGES = [
  "/",
  "/?gname=All",
  "/insights",
  "/insights/rhythm",
  "/insights/places",
  "/insights/genres",
  "/insights/discovery",
  "/insights/records",
  "/recap",
  "/library",
  "/playlists",
  "/radar",
];
const INSIGHT_REPORTS = ["life", "rhythm", "places", "discovery", "records"];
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
  {
    stdio: ["ignore", "ignore", "inherit"],
    // No job runs, so nothing uses the key.
    env: { ...process.env, JAMBASE_API_KEY: "invented" },
  },
);

async function waitForServer() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const answer = await fetch(`${BASE}/api/global/preferences`).catch(
      () => undefined,
    );
    if (answer?.ok) {
      return;
    }
    await sleep(250);
  }
  throw new Error("The server did not start");
}

const sleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Texts that nobody can read, or that a program wrote by mistake. */
function findBadTexts() {
  const root = document.querySelector("[role=dialog]") ?? document.body;
  const problems = [];
  const [mistake] =
    /\b(NaN|undefined|Infinity|null|Invalid Date)\b/.exec(root.innerText) ?? [];
  if (mistake) {
    problems.push(`shows "${mistake}"`);
  }
  const isCut = (node) => {
    // On the back of a book, a line goes from top to bottom.
    if (getComputedStyle(node.parentElement).writingMode !== "horizontal-tb") {
      return false;
    }
    const range = document.createRange();
    range.selectNodeContents(node);
    const { left, right, width, height } = range.getBoundingClientRect();
    if (width === 0 || height === 0) {
      return false;
    }
    for (let box = node.parentElement; box; box = box.parentElement) {
      const style = getComputedStyle(box);
      if (
        style.visibility === "hidden" ||
        style.opacity === "0" ||
        // Only for screen readers.
        style.clipPath !== "none" ||
        // These may be longer than their box.
        style.textOverflow === "ellipsis" ||
        style.webkitLineClamp !== "none" ||
        ["auto", "scroll"].includes(style.overflowX)
      ) {
        return false;
      }
      if (style.overflowX !== "visible") {
        const edge = box.getBoundingClientRect();
        if (left < edge.left - 2 || right > edge.right + 2) {
          return true;
        }
      }
    }
    // The slides of a recap have margins, except for what is only decoration.
    const margin =
      root === document.body || node.parentElement.closest("[aria-hidden=true]")
        ? -2
        : 6;
    return left < margin || right > innerWidth - margin;
  };
  // The letters of an Arabic word are joined: closer together, they overlap.
  const isSqueezed = ({ data, parentElement }) => {
    const { letterSpacing, fontSize, clipPath } =
      getComputedStyle(parentElement);
    return (
      /(?=\p{L})\p{Script=Arabic}/u.test(data) &&
      clipPath === "none" &&
      parseFloat(letterSpacing) < -0.025 * parseFloat(fontSize)
    );
  };
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const { currentNode: node } = texts;
    if (node.data.trim() && isCut(node)) {
      problems.push(`cuts off "${node.data.trim().slice(0, 40)}"`);
    }
    if (isSqueezed(node)) {
      problems.push(`squeezes "${node.data.trim().slice(0, 40)}"`);
    }
  }
  // The words of a large headline are boxes with a space between them.
  const words = [...root.querySelectorAll("[class*=mask]")].map((word) => ({
    text: word.textContent,
    size: parseFloat(getComputedStyle(word).fontSize),
    box: word.getBoundingClientRect(),
  }));
  for (const { text, size, box } of words) {
    const isStuck = words.some(
      (next) =>
        Math.abs(next.box.top - box.top) < size / 2 &&
        next.box.left > box.left &&
        next.box.left - box.right < 0.1 * size,
    );
    if (isStuck) {
      problems.push(`has no space after "${text}"`);
    }
  }
  return problems;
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

  let pending = 0;
  page.on("request", () => {
    pending += 1;
  });
  for (const end of ["requestfinished", "requestfailed"]) {
    page.on(end, () => {
      pending -= 1;
    });
  }
  /** Much faster than waiting for half a second without a request. */
  const settle = async () => {
    for (let quiet = 0, step = 0; quiet < 3 && step < 400; step += 1) {
      await sleep(25);
      const isLoading =
        pending > 0 ||
        (await page
          .evaluate(() =>
            // A long list keeps a placeholder below the visible part.
            [
              ...document.querySelectorAll(
                "[aria-label=Loading], [class*=skeleton]",
              ),
            ].some((box) => box.getBoundingClientRect().top < innerHeight),
          )
          // The page went to another address.
          .catch(() => true));
      quiet = isLoading ? 0 : quiet + 1;
    }
  };

  const visit = async (path) => {
    pending = 0;
    await page.goto(BASE + path);
    await settle();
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
  return { context, page, visit, settle, fail };
}

async function check(browser, options, name) {
  const owner = await openTab(browser, options, name);
  await owner.page.goto(`${BASE}/api/oauth/spotify`);
  for (const path of OWNER_PAGES) {
    await owner.visit(path);
    await findProblems(owner, path);
  }
  await watchRecap(owner, "all");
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

async function findProblems(tab, place) {
  const problems = await tab.page.evaluate(findBadTexts);
  problems.forEach((problem) => tab.fail(`${place} ${problem}`));
}

/** Goes through all slides of a recap and reads them. */
async function watchRecap(tab, period) {
  const answer = await tab.page.request.get(`${BASE}/api/recap/${period}`);
  const { slides } = await answer.json();
  await tab.page.goto(`${BASE}/recap/${period}?slide=opening`);
  await tab.settle();
  for (const { kind } of slides) {
    await tab.page.waitForURL((url) => url.searchParams.get("slide") === kind);
    // The address changes first, then comes the new slide, then the old leaves.
    await tab.page.waitForFunction(() => {
      const [slide, ...others] = document.querySelectorAll(
        "[role=dialog] > section",
      );
      if (!slide || others.length > 0 || slide.dataset.read) {
        return false;
      }
      slide.dataset.read = "yes";
      return true;
    });
    await findProblems(tab, kind);
    await tab.page.keyboard.press("ArrowRight");
  }
}

/** One of the people of apps/server/test/personas.ts, on a phone. */
async function checkPersona(browser, { name, timezone, locale, token }, index) {
  const get = async (path) => {
    const response = await fetch(`${BASE}/api${path}`, {
      headers: { cookie: `token=${token}` },
    });
    return response.json();
  };
  // The first visit starts these in the background.
  while (
    (
      await Promise.all(
        INSIGHT_REPORTS.map((report) => get(`/insights/${report}`)),
      )
    ).some(({ updating }) => updating)
  ) {
    await sleep(200);
  }
  const tab = await openTab(
    browser,
    {
      viewport: { width: 390, height: 844 },
      colorScheme: index % 2 ? "light" : "dark",
      timezoneId: timezone,
      locale,
    },
    name,
  );
  await tab.context.addCookies([{ name: "token", value: token, url: BASE }]);
  for (const path of PERSONA_PAGES) {
    await tab.visit(path);
    await findProblems(tab, path);
  }

  const { years } = await get("/recap/periods");
  await watchRecap(tab, years[0].period);
  await tab.context.close();
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch();
  const personas = Promise.all(
    ids.personas.map((persona, index) =>
      checkPersona(browser, persona, index).catch((error) =>
        failures.push(`${persona.name}: ${error.message}`),
      ),
    ),
  );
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
  await personas;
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
