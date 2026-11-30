import fs from "node:fs";
import { performance } from "node:perf_hooks";
import os from "node:os";
import { createEngine, modes } from "../site/engine.mjs";

const file = (path) => new URL("../" + path, import.meta.url);
const data = JSON.parse(fs.readFileSync(file("site/index.json")));
const engine = createEngine(data);
const trials = fs
  .readFileSync(file("eval/questions.tsv"), "utf8")
  .trim()
  .split("\n")
  .slice(1)
  .map((line) => {
    const [split, type, question, label] = line.split("\t");
    const gold =
      label === "-"
        ? []
        : label.split(",").map((item) => {
            const [symbol, range] = item.split("@");
            const [start, end] = range.split("-").map(Number);
            const d = data.docs.find(
              (d) => d.symbol === symbol && d.start <= start && d.end >= end,
            );
            if (!d || !d.passages.some((p) => p.start <= start && p.end >= end))
              throw new Error("Invalid evidence: " + item);
            return { symbol, start, end, path: d.path };
          });
    return { question, type, split, gold };
  });
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
function summarize(rows) {
  const known = rows.filter((r) => r.gold.length),
    absent = rows.filter((r) => !r.gold.length);
  const answered = rows.filter((r) => r.answers.length);
  const times = rows.flatMap((r) => r.times).sort((a, b) => a - b);
  return {
    n: rows.length,
    recall5: mean(known.map((r) => r.recall)),
    hit1: mean(
      known.map((r) =>
        Number(r.gold.some((g) => g.symbol === r.hits[0]?.symbol)),
      ),
    ),
    supported: mean(known.map((r) => Number(r.complete))),
    unsupported: mean(answered.map((r) => Number(!r.allSupported))),
    abstention: mean(absent.map((r) => Number(!r.answers.length))),
    p50: times[Math.floor(times.length * 0.5)],
    p95: times[Math.ceil(times.length * 0.95) - 1],
  };
}
const summary = {},
  rows = [];
for (const mode of Object.keys(modes)) {
  const batch = [];
  for (const trial of trials) {
    const { hits, answers } = engine.search(trial.question, mode);
    const retrieved = hits.map((h) => ({
      symbol: data.docs[h.i].symbol,
      path: data.docs[h.i].path,
      start: data.docs[h.i].start,
      end: data.docs[h.i].end,
    }));
    const cited = answers.map(({ i, ...a }) => ({
      ...a,
      path: data.docs[i].path,
    }));
    const covers = (a, g) =>
      a.symbol === g.symbol &&
      a.path === g.path &&
      a.start <= g.start &&
      a.end >= g.end;
    batch.push({
      ...trial,
      mode,
      hits: retrieved,
      answers: cited,
      times: [],
      recall: trial.gold.length
        ? trial.gold.filter((g) => retrieved.some((h) => h.symbol === g.symbol))
            .length / trial.gold.length
        : null,
      complete:
        trial.gold.length > 0 &&
        trial.gold.every((g) => cited.some((a) => covers(a, g))) &&
        cited.every((a) => trial.gold.some((g) => covers(a, g))),
      allSupported: cited.every((a) => trial.gold.some((g) => covers(a, g))),
    });
  }
  for (let pass = 0; pass < 11; pass++)
    for (let i = 0; i < batch.length; i++) {
      const row = batch[(i + pass) % batch.length],
        start = performance.now();
      engine.search(row.question, mode);
      if (pass > 0) row.times.push(performance.now() - start);
    }
  summary[mode] = {};
  for (const split of ["dev", "test"]) {
    const subset = batch.filter((r) => r.split === split);
    summary[mode][split] = summarize(subset);
    summary[mode][split].byType = Object.fromEntries(
      ["symbol", "behavior", "absent"].map((t) => [
        t,
        summarize(subset.filter((r) => r.type === t)),
      ]),
    );
  }
  rows.push(...batch.map(({ times, ...r }) => r));
}
const report = {
  revision: data.rev,
  symbols: data.docs.length,
  runtime: process.version,
  cpu: os.cpus()[0].model,
  repetitions: 10,
  summary,
  rows,
};
if (process.argv.includes("--check")) {
  const { deepStrictEqual } = await import("node:assert/strict");
  const saved = JSON.parse(fs.readFileSync(file("site/results.json")));
  deepStrictEqual(rows, saved.rows);
  const quality = (s) =>
    JSON.parse(
      JSON.stringify(s, (k, v) => (["p50", "p95"].includes(k) ? undefined : v)),
    );
  deepStrictEqual(quality(summary), quality(saved.summary));
  deepStrictEqual(
    [report.revision, report.symbols],
    [saved.revision, saved.symbols],
  );
  console.log(
    "All 120 recorded rankings, answers, citations and quality aggregates reproduced.",
  );
} else {
  fs.writeFileSync(
    file("site/results.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
}
for (const [mode, v] of Object.entries(summary))
  console.log(mode, JSON.stringify(v.test));
