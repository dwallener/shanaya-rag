// Evidence selection is separate from symbol retrieval. All five candidates
// retain their original rank in the UI and the retrieval metrics.
const filler = new Set(
  "a an and are as at be been but by can did do does for from how i if in into is it its of on or that the their them these this to use using what when where which who will with would you your helper utility function iterable iterables func meth class returns return".split(
    " ",
  ),
);

function words(text) {
  return (
    text
      .toLowerCase()
      .replace(
        /\b(?:like normal|as usual|propagates?|propagated|re-?raised?)\b/g,
        " propagate ",
      )
      .replace(/\b(?:throw(?:n|ing)?|threw)\s+(?:them\s+)?away\b/g, " discard ")
      .replace(/\b(?:indices|indexes)\b/g, "index")
      .replace(/\bpred\b/g, "predicate")
      .replace(
        /\b(?:satisfying|satisfies|satisfy) (?:a |the )?predicate\b/g,
        "predicate",
      )
      .replace(/\bfall(?:s|ing)? back to\b/g, "or")
      .replace(/\b(?:keep|includes?|included)\b/g, "include")
      .replace(
        /\b(?:exceeds?|larger than|greater than|longer than)\b/g,
        "larger",
      )
      .replace(/\bsingle\b/g, "one")
      .replace(/\bwithout\b/g, "not")
      .replace(/\b([a-z]+?)ies\b/g, "$1y")
      .match(/[a-z0-9]+/g) || []
  )
    .filter((w) => !filler.has(w))
    .map((w) =>
      w.length > 4 ? w.replace(/(?:ing|ed|es|s)$/, "").replace(/e$/, "") : w,
    );
}
function pairs(tokens) {
  return new Set(tokens.slice(1).map((w, i) => tokens[i] + " " + w));
}
export function passageSelector(docs) {
  const freq = new Map();
  let count = 0;
  const features = docs.map((doc) =>
    doc.passages.map((p, index) => {
      const terms = words(p.text),
        bag = new Set(terms);
      for (const t of bag) freq.set(t, (freq.get(t) || 0) + 1);
      count++;
      return {
        p,
        bag,
        bigrams: pairs(terms),
        intro: index === 0,
        referral: /^(see (also|:)|for a variant|for a related)/i.test(p.text),
      };
    }),
  );
  const weight = (t) => Math.log(1 + (count + 1) / ((freq.get(t) || 0) + 1));
  return function select(question, hits) {
    const names = new Set(
      question.toLowerCase().match(/[a-z_]\w*(?:\.[a-z_]\w*)*/g) || [],
    );
    const named = hits.filter((h) => names.has(docs[h.i].symbol.toLowerCase()));
    const comparison = /\b(between|compare|versus|vs\.?|differ\w*)\b/i.test(
      question,
    );
    const targets = comparison && named.length >= 2 ? named.slice(0, 2) : [];
    const anchored = named.filter(
      (h) => h === hits[0] || docs[h.i].symbol.includes("_"),
    );
    const pool = targets.length
      ? targets
      : anchored.length
        ? anchored.slice(0, 1)
        : hits;
    const mentioned = (targets.length ? targets : anchored.slice(0, 1)).map(
      (h) => docs[h.i].symbol.toLowerCase(),
    );
    const stripped = question
      .toLowerCase()
      .replace(/[a-z_]\w*(?:\.[a-z_]\w*)*/g, (w) =>
        mentioned.includes(w) ? " " : w,
      );
    const terms = words(stripped),
      query = new Set(terms),
      bigrams = pairs(terms);
    const total = [...query].reduce((s, t) => s + weight(t), 0) || 1;
    // When a caller describes a helper and then asks about an edge case,
    // give the condition its own coverage score.
    const condition =
      /^\s*what\b/i.test(stripped) && stripped.match(/\S.+?\bwhen\s+(.+)/i);
    const focus = new Set(condition ? words(condition[1]) : []);
    const focusTotal = [...focus].reduce((s, t) => s + weight(t), 0) || 1;
    const candidates = [];
    for (const hit of pool) {
      const { i } = hit;
      let best;
      for (const f of features[i]) {
        let shared = 0,
          ordered = 0,
          matches = 0;
        for (const t of query) {
          if (!f.bag.has(t)) continue;
          shared += weight(t);
          matches++;
        }
        for (const b of bigrams) if (f.bigrams.has(b)) ordered++;
        const coverage = shared / total;
        const focusMatch = [...focus].reduce(
          (s, t) => s + (f.bag.has(t) ? weight(t) : 0),
          0,
        );
        const score =
          coverage +
          (0.65 * focusMatch) / focusTotal +
          (0.32 * ordered) / Math.max(1, bigrams.size) +
          (f.intro ? 0.055 : 0) -
          (f.referral ? 0.34 : 0) +
          0.15 / (1 + hits.indexOf(hit));
        if (!best || score > best.score)
          best = { i, p: f.p, score, coverage, matches };
      }
      if (best) candidates.push(best);
    }
    if (targets.length) return candidates;
    return candidates.sort((a, b) => b.score - a.score).slice(0, 1);
  };
}
