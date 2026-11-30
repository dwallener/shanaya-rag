import { createEngine, modes } from "./engine.mjs";
const $ = (id) => document.getElementById(id);
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
async function json(name) {
  const res = await fetch("./" + name);
  if (!res.ok) throw new Error("Could not load " + name);
  return res.json();
}
const pct = (value) => (value * 100).toFixed(1).replace(/\.0$/, "") + "%";
try {
  const [data, report] = await Promise.all([
    json("index.json"),
    json("results.json"),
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
  $("caption").textContent =
    "Held-out set · 16 answerable questions + 4 outside the corpus";
  const bm = report.summary.bm25.test;
  $("finding").textContent =
    "All four methods retrieved every labeled symbol in the top five. BM25 ranked a relevant symbol first on " +
    Math.round(bm.hit1 * 16) +
    " of 16 answerable questions. Its answers cited all required evidence on " +
    Math.round(bm.supported * 16) +
    ".";
  for (const [key, label] of Object.entries(modes)) {
    const r = report.summary[key].test,
      tr = el("tr");
    for (const v of [
      label,
      pct(r.recall5),
      pct(r.hit1),
      pct(r.supported),
      r.p95.toFixed(2) + " ms",
    ])
      tr.append(el("td", v));
    $("metrics").append(tr);
    const option = el("option", label);
    option.value = key;
    $("caseMode").append(option);
  }
  const methods = $("methods");
  for (const t of [
    "Corpus. " +
      report.symbols +
      " Python functions, classes and methods from more-itertools v10.5.0. The assistant extracts a source paragraph and links directly to its lines. Expand a retrieved symbol to inspect its implementation.",
    "Search. BM25 scores token matches. The vector baseline projects queries into 48 latent dimensions learned from the corpus. Hybrid combines both lists by reciprocal rank. The reranker scores the leading hybrid candidates using identifier and passage matches.",
    "What broke. Asked why unzip can still require significant storage, vector search selected always_reversible. Its source describes caching items to reverse their order. BM25 found unzip and its warning about itertools.tee. The citation on the vector answer was genuine, but it explained the wrong function.",
    "A remaining miss. BM25 found sliding_window when asked when it yields nothing. The answer quoted the opening definition. The next paragraph gives the missing condition. The input has fewer than n items.",
    "Scoring. Each question has manually labeled symbols and required line spans. An answer passes when its citations cover every required span and each citation matches a label. Equivalent evidence elsewhere can score as a miss. Four out-of-scope questions test abstention. This small, author-labeled set measures this corpus.",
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
        r.split === $("split").value &&
        ($("type").value === "all" || r.type === $("type").value),
    );
    $("records").replaceChildren();
    for (const row of rows) {
      const box = el("details", undefined, "case"),
        heading = el("summary");
      const ok = row.gold.length ? row.complete : !row.answers.length;
      heading.append(
        el(
          "span",
          ok ? (row.gold.length ? "Supported" : "Abstained") : "Miss",
          "verdict" + (ok ? "" : " miss"),
        ),
        document.createTextNode(row.question),
      );
      box.append(heading);
      for (const a of row.answers) {
        const line = el("p", a.text + " ");
        line.append(cite(a.path, a.start, a.end));
        box.append(line);
      }
      if (!row.answers.length) box.append(el("p", "The assistant abstained."));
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
