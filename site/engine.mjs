import { passageSelector } from "./passages.mjs";
const stop = new Set(
  "a an and are as at be by can did do does for from how i if in into is it its of on or that the their them there these this to use using what when where which who will with would you your func meth class return returns iterable iterables function".split(
    " ",
  ),
);

export const modes = {
  bm25: "BM25",
  vector: "LSA vector",
  hybrid: "Hybrid",
  rerank: "Hybrid + reranker",
};

export function tokens(text) {
  const words = text.toLowerCase().match(/[a-z][a-z0-9_]+/g) || [];
  return words
    .flatMap((w) => (w.includes("_") ? [w, ...w.split("_")] : [w]))
    .filter((w) => w.length > 1 && !stop.has(w))
    .map((w) =>
      w.endsWith("ies")
        ? w.slice(0, -3) + "y"
        : w.length > 4 && w.endsWith("s") && !w.endsWith("ss")
          ? w.slice(0, -1)
          : w,
    );
}
export function documentTokens(d) {
  return tokens(
    [d.symbol, d.symbol, ...d.passages.map((p) => p.text), d.source].join(" "),
  );
}
function counts(words) {
  const c = new Map();
  for (const w of words) c.set(w, (c.get(w) || 0) + 1);
  return c;
}
function ranking(scores) {
  return scores
    .map((score, i) => ({ i, score }))
    .sort((a, b) => b.score - a.score || a.i - b.i);
}
function clean(s) {
  // Keep Python syntax inside inline literals, including unpacking stars.
  return s
    .split(/(``[\s\S]*?``)/g)
    .map((part, index) => {
      if (index % 2) return part.slice(2, -2);
      return part
        .replace(/:(?:func|meth|class|mod|exc|attr|data|obj):/g, "")
        .replace(/`/g, "")
        .replace(/\*([a-zA-Z_][a-zA-Z_0-9.]*)\*/g, "$1");
    })
    .join("")
    .replace(/:+$/, ".")
    .trim();
}
export function createEngine(data) {
  const { docs, model } = data;
  const selectEvidence = passageSelector(docs);
  const terms = docs.map(documentTokens).map(counts);
  const lengths = terms.map((c) => [...c.values()].reduce((a, b) => a + b, 0));
  const mean = lengths.reduce((a, b) => a + b, 0) / docs.length;
  const df = new Map();
  for (const c of terms)
    for (const w of c.keys()) df.set(w, (df.get(w) || 0) + 1);
  const idf = (w) =>
    Math.log(
      1 + (docs.length - (df.get(w) || 0) + 0.5) / ((df.get(w) || 0) + 0.5),
    );
  const tokenIndex = new Map(model.vocab.map((w, i) => [w, i]));
  const passageTerms = docs.map((d) =>
    d.passages.map((p) => new Set(tokens(p.text))),
  );
  function search(question, mode = "rerank") {
    if (!(mode in modes)) throw new Error("Unknown retrieval mode");
    const raw = new Set(
      question.toLowerCase().match(/[a-z_][a-z0-9_]*/g) || [],
    );
    const words = [...new Set(tokens(question))];
    const exact = docs.map(
      (d) =>
        raw.has(d.symbol.toLowerCase()) && !stop.has(d.symbol.toLowerCase()),
    );
    const lexical =
      mode === "vector"
        ? []
        : ranking(
            terms.map((c, i) =>
              words.reduce((sum, w) => {
                const f = c.get(w) || 0;
                return (
                  sum +
                  (idf(w) * f * 2.2) /
                    (f + 1.2 * (0.25 + (0.75 * lengths[i]) / mean))
                );
              }, 0),
            ),
          );
    let dense = [];
    if (mode !== "bm25") {
      const v = new Float64Array(model.dim);
      for (const w of words) {
        const j = tokenIndex.get(w);
        if (j === undefined) continue;
        const row = model.projection[j];
        for (let k = 0; k < v.length; k++) v[k] += row[k] * model.idf[j];
      }
      const norm = Math.hypot(...v) || 1;
      dense = ranking(
        model.vectors.map(
          (row) => row.reduce((s, x, k) => s + x * v[k], 0) / norm,
        ),
      );
    }
    let hits = mode === "vector" ? dense : lexical;
    if (mode === "hybrid" || mode === "rerank") {
      const scores = Array(docs.length).fill(0);
      for (const list of [lexical, dense])
        list.slice(0, 30).forEach(({ i, score }, rank) => {
          if (score > 0) scores[i] += 1 / (31 + rank);
        });
      hits = ranking(scores);
    }
    const weight = words.reduce((s, w) => s + idf(w), 0) || 1;
    function bestPassages(i) {
      return ranking(
        passageTerms[i].map((bag, j) => {
          const shared = words.reduce(
            (s, w) => s + (bag.has(w) ? idf(w) : 0),
            0,
          );
          return shared / weight + (j === 0 ? 0.055 : 0);
        }),
      );
    }
    if (mode === "rerank") {
      hits = hits
        .slice(0, 25)
        .filter((h) => h.score > 0)
        .map(({ i, score }) => ({
          i,
          score:
            score * 8 +
            Number(exact[i]) * 1.1 +
            (bestPassages(i)[0]?.score || 0) * 0.9,
        }))
        .sort((a, b) => b.score - a.score || a.i - b.i);
    }
    hits = hits.filter((h) => h.score > 0).slice(0, 5);
    // Preserve prior admission, and allow strong passage evidence across the shortlist.
    if (!hits.length) return { hits, answers: [] };
    const first = hits[0].i;
    const leading = bestPassages(first)[0];
    const coverage = leading
      ? leading.score - (leading.i === 0 ? 0.055 : 0)
      : 0;
    const admitted =
      leading &&
      (exact[first] ||
        (coverage >= 0.24 && words.some((w) => df.has(w) && idf(w) > 1.5)));
    const selected = selectEvidence(question, hits);
    if (
      !admitted &&
      !selected.every((p) => p.coverage >= 0.38 && p.matches >= 2)
    )
      return { hits, answers: [] };
    return {
      hits,
      answers: selected.map(({ i, p }) => ({
        i,
        symbol: docs[i].symbol,
        start: p.start,
        end: p.end,
        text: clean(p.text),
      })),
    };
  }
  return { search };
}
