/**
 * copies the compiled .node binary to the project root so `require('./index')`
 * can find it regardless of platform / architecture.
 */
import { copyFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { argv, platform, arch } from "node:process";

const debug = argv.includes("--debug");
const profile = debug ? "debug" : "release";

const root = new URL("..", import.meta.url).pathname;
const targetDir = join(root, "target", profile);

// napi-build outputs the file as lib<name>.dylib / lib<name>.so / <name>.dll
const candidates = [
  join(targetDir, "libweb_parser.dylib"),
  join(targetDir, "libweb_parser.so"),
  join(targetDir, "web_parser.dll"),
];

const dest = join(root, "web_parser.node");

let found = false;
for (const candidate of candidates) {
  if (existsSync(candidate)) {
    copyFileSync(candidate, dest);
    console.log(`Copied ${candidate} → ${dest}`);
    found = true;
    break;
  }
}

if (!found) {
  console.error(
    "Native binary not found. Run `cargo build [--release]` first.",
  );
  process.exit(1);
}
