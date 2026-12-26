// Runs the built server and client on one port, with a database copy and
// without Spotify. Everybody who can open the port is signed in as the user,
// so do not use this on a public network.
//
//   node apps/dev/preview.mjs --db <name> --user <id> [--port 4300]
//     [--mongo mongodb://127.0.0.1:27117] [--spotify http://127.0.0.1:4010] [--jobs]
import { spawn } from "node:child_process";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    db: { type: "string" },
    user: { type: "string" },
    port: { type: "string", default: "4300" },
    mongo: { type: "string", default: "mongodb://127.0.0.1:27117" },
    spotify: { type: "string" },
    jobs: { type: "boolean", default: false },
  },
});
if (!values.db || !values.user) {
  console.error("--db and --user are required");
  process.exit(1);
}

const apps = dirname(dirname(fileURLToPath(import.meta.url)));
const build = join(apps, "client/build");
const port = Number(values.port);
const apiPort = port + 1;

const server = spawn("node", ["build/index.js"], {
  cwd: join(apps, "server"),
  stdio: "inherit",
  env: {
    ...process.env,
    PORT: String(apiPort),
    CLIENT_ENDPOINT: `http://localhost:${port}`,
    API_ENDPOINT: `http://localhost:${port}/api`,
    MONGO_ENDPOINT: `${values.mongo}/${values.db}`,
    SPOTIFY_PUBLIC: "preview",
    SPOTIFY_SECRET: "preview",
    // Port 9 refuses all connections: nothing reaches the real Spotify.
    SPOTIFY_API_URL: `${values.spotify ?? "http://127.0.0.1:9"}/v1`,
    SPOTIFY_ACCOUNTS_URL: values.spotify ?? "http://127.0.0.1:9",
    OFFLINE_DEV_ID: values.user,
    ...(values.jobs ? {} : { DISABLE_JOBS: "true" }),
  },
});
server.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.kill();
    process.exit(0);
  });
}

const TYPES = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
  ".woff2": "font/woff2",
};

createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname.startsWith("/api/")) {
    const forwarded = request(
      {
        port: apiPort,
        method: req.method,
        path: req.url.slice("/api".length),
        headers: req.headers,
      },
      (answer) => {
        // The offline sign-in only sets a cookie. Go back to the app.
        const signedIn =
          pathname === "/api/oauth/spotify" && answer.statusCode === 204;
        res.writeHead(signedIn ? 302 : answer.statusCode, {
          ...answer.headers,
          ...(signedIn ? { location: "/" } : {}),
        });
        answer.pipe(res);
      },
    );
    forwarded.on("error", () => res.writeHead(502).end());
    req.pipe(forwarded);
    return;
  }
  if (pathname === "/variables.js") {
    res.writeHead(200, { "content-type": TYPES[".js"] });
    res.end('window.API_ENDPOINT = window.location.origin + "/api";');
    return;
  }
  const file = join(build, normalize(pathname));
  if (extname(file) && existsSync(file)) {
    res.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    });
    createReadStream(file).pipe(res);
    return;
  }
  res.writeHead(200, { "content-type": TYPES[".html"] });
  res.end(readFileSync(join(build, "index.html")));
}).listen(port, "0.0.0.0", () =>
  console.log(`Preview: http://localhost:${port}`),
);
