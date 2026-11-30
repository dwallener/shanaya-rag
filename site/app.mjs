import { createEngine, modes } from "./engine.mjs?v=1.1.0";
const $ = (id) => document.getElementById(id);
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
async function json(name) {
  const res = await fetch("./" + name + "?v=1.1.0");
  if (!res.ok) throw new Error("Could not load " + name);
  return res.json();
}
const pct = (value) => (value * 100).toFixed(1).replace(/\.0$/, "") + "%";
try {
  const [data, report, before] = await Promise.all([
    json("index.json"),
    json("results.json"),
    json("before.json"),
  ]);
  if (data.rev !== report.revision)
    throw new Error("Mismatched research artifacts");
  const engine = createEngine(data);
  function cite(path, start, end) {
    const link = el(
      "a",
      path.split("/").pop() + " · L" + start + (start !== end ? "–" + end : ""),
      "citation",
    );
    link.href =
      "https://github.com/" +
      data.repo +
      "/blob/" +
      data.rev +
      "/" +
      path +
      "#L" +
      start +
      "-L" +
      end;
    return link;
  }
  function showAnswer() {
    const q = $("q").value.trim();
    if (!q) {
      $("answer").textContent =
        "Enter a question about the indexed Python package.";
      $("ranks").replaceChildren();
      $("timing").textContent = "";
      return;
    }
    const start = performance.now();
    const { answers, hits } = engine.search(q, $("mode").value);
    $("timing").textContent =
      modes[$("mode").value] +
      " · " +
      (performance.now() - start).toFixed(1) +
      " ms";
    $("answer").replaceChildren();
    $("ranks").replaceChildren();
    if (!answers.length)
      $("answer").textContent =
        "The indexed source did not provide a confident answer. You can inspect the retrieved code below.";
    for (const a of answers) {
      const box = el("div", undefined, "result");
      box.append(
        el("span", a.symbol, "symbol"),
        el("p", a.text, "excerpt"),
        cite(data.docs[a.i].path, a.start, a.end),
      );
      $("answer").append(box);
    }
    if (!hits.length) $("ranks").textContent = "No matching symbols.";
    hits.forEach(({ i }, rank) => {
      const d = data.docs[i],
        box = el("details", undefined, "rank");
      box.append(
        el("summary", rank + 1 + ". " + d.symbol),
        cite(d.path, d.start, d.end),
        el("pre", d.source),
      );
      $("ranks").append(box);
    });
  }
  $("query").addEventListener("submit", (e) => {
    e.preventDefault();
    showAnswer();
  });
  $("mode").addEventListener("change", showAnswer);
  document.querySelectorAll("[data-q]").forEach((b) =>
    b.addEventListener("click", () => {
      $("q").value = b.dataset.q;
      showAnswer();
    }),
  );
  $("submit").disabled = false;
  showAnswer();
  const splitNames = {
    fresh: "Fresh questions",
    test: "Original test questions",
    dev: "Development questions",
  };
  const rowKey = (r) => JSON.stringify([r.mode, r.split, r.question]);
  const prior = new Map(before.rows.map((r) => [rowKey(r), r]));
  const originalMisses = new Set(
    before.rows
      .filter(
        (r) =>
          r.mode === "bm25" &&
          r.split === "test" &&
          r.gold.length &&
          !r.complete,
      )
      .map((r) => r.question),
  );
  function renderBench() {
    const split = $("benchSplit").value;
    const sample = report.transitions.bm25[split];
    const total =
      sample.retained + sample.gained + sample.lost + sample.stillMissed;
    $("caption").textContent =
      splitNames[split] +
      " · " +
      total +
      " answerable + " +
      sample.absentTotal +
      " outside the corpus";
    $("metrics").replaceChildren();
    for (const [mode, label] of Object.entries(modes)) {
      const c = report.transitions[mode][split],
        a = before.summary[mode][split],
        b = report.summary[mode][split];
      const tr = el("tr");
      for (const value of [
        label,
        pct(b.recall5),
        pct(b.hit1),
        c.retained + c.lost + "/" + total,
        c.retained + c.gained + "/" + total,
        c.absentBefore +
          "/" +
          c.absentTotal +
          " · " +
          c.absentAfter +
          "/" +
          c.absentTotal,
        a.p95.toFixed(2) + " · " + b.p95.toFixed(2),
      ])
        tr.append(el("td", value));
      $("metrics").append(tr);
    }
  }
  $("finding").textContent =
    "BM25 recovered all six original misses. On fresh questions, supported answers rose from 7 of 18 to 12 of 18. All five fresh gains were on named-symbol questions. Behavior questions stayed at 5 of 8. Both versions answered one out-of-scope question about a production memory budget.";
  for (const [mode, label] of Object.entries(modes)) {
    const opt = el("option", label);
    opt.value = mode;
    $("caseMode").append(opt);
  }
  $("benchSplit").addEventListener("change", renderBench);
  renderBench();
  const methods = $("methods");
  for (const t of [
    "Corpus. " +
      report.symbols +
      " Python functions, classes and methods from more-itertools v10.5.0. The assistant extracts a source paragraph and links directly to its lines. Expand a retrieved symbol to inspect its implementation.",
    "Search. BM25 scores token matches. The vector baseline projects queries into 48 latent dimensions learned from the corpus. Hybrid combines both lists by reciprocal rank. The reranker scores the leading hybrid candidates using identifier and passage matches.",
    "Passage selection. The revised selector scores query words and adjacent word pairs in individual paragraphs across up to five retrieved symbols. A named API anchors the search. Cross-references receive a penalty. Both versions use the same confidence gate.",
    "Experiment. The original six misses informed the design. We committed 22 fresh questions and their required line spans before changing the engine, then froze the selector before scoring them. The corpus, retrieval order and evidence-scoring rule stayed fixed.",
    "Scoring. A supported answer must cover all required line spans and contain no citation outside the labels. Equivalent evidence elsewhere can score as a miss. Abstentions are scored separately on questions outside the corpus. The samples were authored for this one library.",
    "Timing. " +
      report.runtime +
      " on " +
      report.cpu +
      "; ten warm repetitions per question. p95 includes retrieval and extractive answer selection. Network transfer, startup and optional model synthesis are excluded.",
  ])
    methods.append(el("p", t));
  function renderCases() {
    const rows = report.rows.filter(
      (r) =>
        r.mode === $("caseMode").value &&
        ($("split").value === "misses"
          ? r.split === "test" && originalMisses.has(r.question)
          : r.split === $("split").value) &&
        ($("type").value === "all" || r.type === $("type").value),
    );
    $("records").replaceChildren();
    for (const row of rows) {
      const box = el("details", undefined, "case"),
        heading = el("summary");
      const old = prior.get(rowKey(row));
      const verdict = (r) => (r.gold.length ? r.complete : !r.answers.length);
      const ok = verdict(row),
        was = verdict(old);
      const status = ok
        ? was
          ? row.gold.length
            ? "Retained"
            : "Abstained"
          : "Recovered"
        : was
          ? "Regressed"
          : "Still missed";
      heading.append(
        el("span", status, "verdict" + (ok ? "" : " miss")),
        document.createTextNode(" " + row.question),
      );
      box.append(heading);
      for (const [label, trial] of [
        ["Before · v1.0", old],
        ["After · v1.1", row],
      ]) {
        box.append(el("h3", label));
        for (const a of trial.answers) {
          const line = el("p", a.symbol + " — " + a.text + " ");
          line.append(cite(a.path, a.start, a.end));
          box.append(line);
        }
        if (!trial.answers.length)
          box.append(el("p", "The assistant abstained."));
      }
      const labels = el("p", "Required evidence · ");
      if (!row.gold.length) labels.append("Outside the indexed corpus.");
      for (const g of row.gold) {
        labels.append(g.symbol + " ", cite(g.path, g.start, g.end));
      }
      box.append(
        labels,
        el("p", "Top five · " + row.hits.map((h) => h.symbol).join(", ")),
      );
      $("records").append(box);
    }
  }
  for (const id of ["caseMode", "split", "type"])
    $(id).addEventListener("change", renderCases);
  renderCases();
} catch (error) {
  $("answer").textContent =
    "The research files could not be loaded. Reload the page to try again.";
  console.error(error);
}
