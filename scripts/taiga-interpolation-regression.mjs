import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import * as baseline from "../baseline/index.js";
import * as candidate from "../index.js";

const root = path.resolve("taiga-ui");
const tracked = execFileSync("git", ["ls-files", "-z"], {
  cwd: root,
  encoding: "utf8",
}).split("\0").filter(Boolean);
const files = [];
for (const file of tracked) {
  if (!/\.(?:html|ts)$/.test(file)) continue;
  const source = await fs.readFile(path.join(root, file), "utf8");
  if (file.endsWith(".html") || /\btemplate\s*:/.test(source)) {
    files.push({ file, source, parser: file.endsWith(".html") ? "angular" : "typescript" });
  }
}

const regressions = [];
const baselineErrors = [];
const changed = [];
const modes = ["css", "strict"];
let compared = 0;
for (const { file, source, parser } of files) {
  for (const htmlWhitespaceSensitivity of modes) {
    const options = { parser, htmlWhitespaceSensitivity, printWidth: 80 };
    let old;
    try {
      old = await baseline.format(source, options);
    } catch (error) {
      baselineErrors.push({ file, htmlWhitespaceSensitivity, error: String(error) });
      continue;
    }
    try {
      const next = await candidate.format(source, options);
      compared++;
      if (next !== old) {
        changed.push({ file, htmlWhitespaceSensitivity });
      }
      assert.equal(await candidate.format(next, options), next, "Not idempotent");
      if (next !== source) {
        const [originalAst, formattedAst] = await Promise.all(
          [source, next].map(async (text) => (await candidate.__debug.parse(text, options, { massage: true })).ast),
        );
        assert.deepEqual(formattedAst, originalAst, "AST changed");
      }
    } catch (error) {
      regressions.push({ file, htmlWhitespaceSensitivity, error: String(error).slice(0, 2000) });
    }
  }
}

const fixtures = [
  ["standalone plural", "<span i18n>{count, plural, =0 {No matching results} =1 {One matching result} other {Multiple matching results}}</span>"],
  ["standalone select", "<span i18n>{gender, select, male {Male author} female {Female author} other {Unknown author}}</span>"],
  ["adjacent ICU", "<span i18n>#{count, plural, =0 {No matching results} other {Multiple matching results}}!</span>"],
  ["nested ICU", "<span i18n>{count, plural, =0 {None} other {{gender, select, male {His results} other {Their results}}}}</span>"],
  ["literal interpolation", "<span ngNonBindable>#{{foo+bar}}</span>"],
  ["nested non-bindable", "<div ngNonBindable><span>#{{foo+bar}}</span></div><span>#{{foo+bar}}</span>"],
  ["pre literal whitespace", "<pre ngNonBindable>#{{foo   +bar}}</pre>"],
  ["pre interpolation", "<pre>#{{ label | i18n: 'A long fallback label for the translation' | async }}</pre>"],
];
for (const [name, source] of fixtures) {
  for (const htmlWhitespaceSensitivity of modes) {
    const options = { parser: "angular", htmlWhitespaceSensitivity, printWidth: 40 };
    try {
      const old = await baseline.format(source, options);
      const next = await candidate.format(source, options);
      assert.equal(await candidate.format(next, options), next, "Not idempotent");
      const [originalAst, formattedAst] = await Promise.all(
        [source, next].map(async (text) => (await candidate.__debug.parse(text, options, { massage: true })).ast),
      );
      assert.deepEqual(formattedAst, originalAst, "AST changed");
      if (name !== "pre interpolation") assert.equal(next, old, "Unexpected change from baseline");
      console.log("Fixture PASS", name, htmlWhitespaceSensitivity);
    } catch (error) {
      regressions.push({ file: name, htmlWhitespaceSensitivity, error: String(error).slice(0, 2000) });
    }
  }
}
const summary = {
  trackedHtml: files.filter(({ parser }) => parser === "angular").length,
  inlineTemplateCandidates: files.filter(({ parser }) => parser === "typescript").length,
  compared,
  changed: changed.length,
  baselineErrors: baselineErrors.length,
  regressions: regressions.length,
  fixtures: fixtures.length * modes.length,
};
console.log(JSON.stringify({ summary, changed, baselineErrors, regressions }, null, 2));
if (process.env.GITHUB_STEP_SUMMARY) {
  await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, "## Taiga UI regression\n\n```json\n" + JSON.stringify(summary, null, 2) + "\n```\n");
}
if (regressions.length) process.exitCode = 1;
