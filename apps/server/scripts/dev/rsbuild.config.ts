import { defineConfig } from "@rsbuild/core";

// Bundles the development scripts, so that they can use the server code.
export default defineConfig({
  source: {
    entry: {
      createDatabase: "./scripts/dev/createDatabase.ts",
      addImages: "./scripts/dev/addImages.ts",
      benchmarkImport: "./scripts/dev/benchmarkImport.ts",
      moveGenres: "./scripts/dev/moveGenres.ts",
    },
  },
  output: { distPath: "./build-dev", target: "node" },
});
