#!/usr/bin/env node
//* =========================================
//*  STYLES.MJS - SCSS build helper used by makefile.mak
//*
//*  node scripts/styles.mjs styles            compile every out-of-date .scss
//*  node scripts/styles.mjs style  <name>     compile static/css/<name>.scss if out of date
//*  node scripts/styles.mjs force  [name]     compile even if up to date (one file or all)
//*  node scripts/styles.mjs rm     <name>     delete <name>.css and <name>.css.map
//*  node scripts/styles.mjs clear             delete every compiled .css / .css.map
//*
//*  green  = compiled      yellow = already up to date (skipped)      red = removed / failed
//*  "Out of date" includes changes in files pulled in with @use / @import (e.g. global.scss).
//*  Set NO_COLOR=1 to turn colors off.
//* =========================================

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CSS_DIR = path.join(ROOT, "static", "css");
const REL = (p) => path.relative(ROOT, p).split(path.sep).join("/");

const useColor = !process.env.NO_COLOR;
const paint = (code) => (text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
const green = paint("32");
const yellow = paint("33");
const red = paint("31");
const dim = paint("90");
const bold = paint("1");

const SASS_ARGS = ["--style=expanded"]; // source maps stay on (the compiled css points at them)

//? Every .scss in static/css (files starting with "_" are partials: never compiled on their own)
function allSources() {
  return fs
    .readdirSync(CSS_DIR)
    .filter((f) => f.endsWith(".scss") && !f.startsWith("_"))
    .sort()
    .map((f) => f.replace(/\.scss$/, ""));
}

function paths(name) {
  const clean = name.replace(/\.(s?css|css\.map)$/, "");
  return {
    name: clean,
    scss: path.join(CSS_DIR, clean + ".scss"),
    css: path.join(CSS_DIR, clean + ".css"),
    map: path.join(CSS_DIR, clean + ".css.map"),
  };
}

//? Newest modification time of a .scss and everything it @use / @import / @forward (recursively)
function newestSourceTime(file, seen = new Set()) {
  if (seen.has(file) || !fs.existsSync(file)) return 0;
  seen.add(file);
  let newest = fs.statSync(file).mtimeMs;
  const text = fs.readFileSync(file, "utf8");
  const deps = [...text.matchAll(/@(?:use|import|forward)\s+["']([^"']+)["']/g)].map((m) => m[1]);
  for (const dep of deps) {
    if (/^(https?:|url\()/.test(dep) || dep.startsWith("sass:")) continue;
    const base = path.resolve(path.dirname(file), dep);
    const dir = path.dirname(base);
    const leaf = path.basename(base).replace(/\.s?css$/, "");
    for (const candidate of [`${leaf}.scss`, `_${leaf}.scss`, `${leaf}/_index.scss`]) {
      const full = path.join(dir, candidate);
      if (fs.existsSync(full)) {
        newest = Math.max(newest, newestSourceTime(full, seen));
        break;
      }
    }
  }
  return newest;
}

function isOutOfDate(p) {
  if (!fs.existsSync(p.css)) return true;
  return newestSourceTime(p.scss) > fs.statSync(p.css).mtimeMs;
}

function runSass(list) {
  const args = ["sass", ...SASS_ARGS, ...list.map((p) => `${REL(p.scss)}:${REL(p.css)}`)];
  //? shell: true so "npx" resolves to npx.cmd on Windows
  const res = spawnSync("npx", args, { cwd: ROOT, shell: true, encoding: "utf8" });
  return { ok: res.status === 0, output: `${res.stdout || ""}${res.stderr || ""}`, error: res.error };
}

function compile(names, { force = false } = {}) {
  const items = names.map(paths);
  const missing = items.filter((p) => !fs.existsSync(p.scss));
  missing.forEach((p) => console.log(red(`  [??] NOT FOUND  ${REL(p.scss)}`)));

  const existing = items.filter((p) => fs.existsSync(p.scss));
  const todo = existing.filter((p) => force || isOutOfDate(p));
  const skipped = existing.filter((p) => !todo.includes(p));

  skipped.forEach((p) => console.log(yellow(`  [--] UP TO DATE ${REL(p.scss)}`) + dim("  (not recompiled)")));
  if (todo.length === 0) {
    summary(0, skipped.length, missing.length);
    return missing.length === 0;
  }

  console.log(dim(`  compiling ${todo.length} file${todo.length > 1 ? "s" : ""} with dart-sass...`));
  //? One file per sass run, so a broken file is reported on its own and doesn't hide the others
  let failed = missing.length;
  let compiled = 0;
  for (const p of todo) {
    const { ok, output, error } = runSass([p]);
    if (ok) {
      compiled++;
      console.log(green(`  [OK] COMPILED  ${REL(p.scss)} -> ${REL(p.css)}`));
      //? sass deprecation warnings etc. are still worth seeing
      const warnings = cleanOutput(output);
      if (warnings) console.log(yellow(indent(warnings)));
    } else {
      failed++;
      console.log(red(`  [XX] FAILED    ${REL(p.scss)}`));
      console.log(red(indent(error ? String(error.message) : cleanOutput(output))));
    }
  }
  summary(compiled, skipped.length, failed);
  return failed === 0;
}

function remove(names) {
  let removed = 0;
  for (const name of names) {
    const p = paths(name);
    for (const file of [p.css, p.map]) {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
        removed++;
        console.log(red(`  [RM] REMOVED   ${REL(file)}`));
      } else {
        console.log(dim(`  [  ] NOT THERE  ${REL(file)}`));
      }
    }
  }
  console.log(removed ? red(bold(`  ${removed} file${removed > 1 ? "s" : ""} removed`)) : yellow("  nothing to remove"));
  return true;
}

function clearAll() {
  const compiled = fs
    .readdirSync(CSS_DIR)
    .filter((f) => f.endsWith(".css") || f.endsWith(".css.map"))
    .map((f) => f.replace(/\.css(\.map)?$/, ""));
  return remove([...new Set(compiled)]);
}

function summary(compiled, skipped, failed) {
  const parts = [green(`${compiled} compiled`), yellow(`${skipped} up to date`)];
  if (failed) parts.push(red(`${failed} failed`));
  console.log("  " + parts.join(dim(" | ")));
}

//? Drops npm's own chatter ("npm warn exec ... will be installed") from sass output
const cleanOutput = (text) =>
  text
    .split(/\r?\n/)
    .filter((l) => l.trim() && !/^npm (warn|notice)/i.test(l.trim()))
    .join("\n");

const indent = (text) =>
  text
    .split(/\r?\n/)
    .map((l) => "      " + l)
    .join("\n");

function usage() {
  console.log(`${bold("usage")}: make <command> [name]   (or: node scripts/styles.mjs <command> [name])

  ${green("styles")}           compile every .scss that changed
  ${green("style")} <name>     compile static/css/<name>.scss if it changed
  ${green("force")} [name]     recompile even if nothing changed (one file, or all)
  ${red("rm")} <name>        delete <name>.css and its .map
  ${red("clear")}            delete every compiled .css and .map`);
}

//* --- ENTRY ---
const [command, name] = process.argv.slice(2);
let ok = true;

switch (command) {
  case "styles":
    ok = compile(allSources());
    break;
  case "style":
    if (!name) {
      console.log(red("  missing file name, e.g. make style aboutme"));
      ok = false;
    } else ok = compile([name]);
    break;
  case "force":
    ok = compile(name ? [name] : allSources(), { force: true });
    break;
  case "rm":
    if (!name) {
      console.log(red("  missing file name, e.g. make rm aboutme"));
      ok = false;
    } else ok = remove([name]);
    break;
  case "clear":
    ok = clearAll();
    break;
  default:
    usage();
}

process.exitCode = ok ? 0 : 1;
