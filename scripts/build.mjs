import { copyFile } from "node:fs/promises";
import { build } from "esbuild";
for (const [pkg, file, alias] of [
  ["@fontsource-variable/newsreader", "newsreader-latin-wght-normal", "n"],
  ["@fontsource/ibm-plex-mono", "ibm-plex-mono-latin-400-normal", "m"],
]) {
  await copyFile(
    "node_modules/" + pkg + "/files/" + file + ".woff2",
    "public/" + alias + ".woff2",
  );
  await copyFile(
    "node_modules/" + pkg + "/LICENSE",
    "public/" + alias + "-license.txt",
  );
}
await build({
  entryPoints: ["wallet.js"],
  bundle: true,
  format: "esm",
  outfile: "public/sol.js",
  minify: true,
  legalComments: "external",
});
