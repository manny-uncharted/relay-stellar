import { build } from "esbuild";
await build({
  entryPoints: ["lab/worker.js"],
  bundle: true,
  platform: "browser",
  minify: true,
  outfile: "public/relay-worker.js",
});
