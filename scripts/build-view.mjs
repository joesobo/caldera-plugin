import { build } from "esbuild";

await build({
  entryPoints: ["browser/local-view.ts"],
  outfile: "dist/local-view.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
});
