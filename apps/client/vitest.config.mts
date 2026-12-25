import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./test/setup.ts"],
    environment: "happy-dom",
    // The texts of the charts and lists depend on it.
    env: { TZ: "Europe/Berlin" },
    maxWorkers: 3,
  },
});
