#!/usr/bin/env node
/* global URL, process, console */
/**
 * Lists the files Monkey Bars keeps on the phone (#1379) with a hash of each, for apps/world/public/train/sw.js.
 * Run it after any change in apps/world/public/train/: `node scripts/train-shell.mjs`. A test fails until you do.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const DIR = new URL("../apps/world/public/train/", import.meta.url);
const NOT = /^(sw\.js|shell\.json|icon-.*|.*\.webmanifest)$/; // the phone asks for its icon only while there is a signal
const hash = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16);

/** The list as it should be for the files on disk. */
export function shell() {
  const files = {};
  for (const f of readdirSync(DIR).sort()) if (!NOT.test(f)) files[f === "index.html" ? "/train" : `/train/${f}`] = hash(readFileSync(new URL(f, DIR)));
  return { v: hash(JSON.stringify(files)), files };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(new URL("shell.json", DIR), `${JSON.stringify(shell(), null, 1)}\n`);
  console.log("wrote apps/world/public/train/shell.json");
}
