// Bundles the React client into public/app.js (no bundler needed at runtime).
import { build } from "esbuild";
import { mkdirSync } from "node:fs";

mkdirSync("public", { recursive: true });
await build({
  entryPoints: ["src/client/main.tsx"],
  bundle: true,
  minify: true,
  format: "iife",
  outfile: "public/app.js",
  jsx: "automatic",
  loader: { ".tsx": "tsx" },
});
console.log("built public/app.js");
