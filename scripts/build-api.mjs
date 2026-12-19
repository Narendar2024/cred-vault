import { build } from "esbuild";

await build({
  entryPoints: ["server/vercel.ts"],
  outfile: "api/index.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  target: "node20",
});
