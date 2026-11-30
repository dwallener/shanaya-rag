import fs from "node:fs";
import { createEngine, modes } from "../site/engine.mjs";

const data = JSON.parse(
  fs.readFileSync(new URL("../site/index.json", import.meta.url)),
);
const args = process.argv.slice(2);
const question = args.join(" ").trim();
if (!question) {
  console.error('Usage: node scripts/ask.mjs "Your question"');
  process.exit(2);
}
const mode = process.env.SEARCH_MODE || "bm25";
if (!Object.hasOwn(modes, mode)) throw new Error("Unknown SEARCH_MODE");
const { hits, answers } = createEngine(data).search(question, mode);
const url = (d, s, e) =>
  "https://github.com/" +
  data.repo +
  "/blob/" +
  data.rev +
  "/" +
  d.path +
  "#L" +
  s +
  "-L" +
  e;
if (!process.env.MODEL_BASE_URL) {
  for (const a of answers)
    console.log(
      a.symbol + " — " + a.text + "\n" + url(data.docs[a.i], a.start, a.end),
    );
  if (!answers.length) console.log("Insufficient evidence.");
} else {
  if (!process.env.MODEL_NAME)
    throw new Error("Set MODEL_NAME for the OpenAI-compatible model server");
  // Offer actual implementation alongside prose. Preserve original line numbers when truncating.
  const sources = hits.map(({ i }, j) => {
    const d = data.docs[i],
      rows = d.source.split("\n");
    const visible = rows
      .map((text, k) => ({ line: d.start + k, text }))
      .filter((_, k) => k < 32 || k >= rows.length - 32);
    return { id: j + 1, d, visible };
  });
  const context = sources
    .map(
      (s) =>
        "SOURCE " +
        s.id +
        " " +
        s.d.path +
        " " +
        s.d.symbol +
        "\n" +
        s.visible.map((l) => l.line + " " + l.text).join("\n"),
    )
    .join("\n\n");
  const request = {
    model: process.env.MODEL_NAME,
    temperature: 0,
    max_tokens: 900,
    stream: false,
    messages: [
      {
        role: "system",
        content:
          'Answer the question using only the numbered source lines supplied. Return a JSON object with a claims array. Each claim has text (one concise factual sentence), id (source number), start and end (inclusive integer line numbers supporting this sentence). Cite implementation lines when asked how code works. If the sources do not answer the question, return {"claims":[]}. /no_think',
      },
      { role: "user", content: question + "\n\n" + context },
    ],
  };
  const res = await fetch(
    process.env.MODEL_BASE_URL.replace(/\/$/, "") + "/chat/completions",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(120000),
    },
  );
  if (!res.ok) throw new Error("Model HTTP " + res.status);
  const raw = (await res.json()).choices?.[0]?.message?.content || "";
  const claims = JSON.parse(
    raw
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .trim()
      .replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g, ""),
  ).claims;
  if (!Array.isArray(claims))
    throw new Error("Model returned an invalid claims array");
  const lines = claims.map(({ text, id, start, end }) => {
    const s = sources.find((x) => x.id === id);
    if (
      !s ||
      typeof text !== "string" ||
      !text.trim() ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      end < start ||
      s.visible.filter((l) => l.line >= start && l.line <= end).length !==
        end - start + 1
    )
      throw new Error("Model cited lines outside its evidence");
    return text + "\n" + url(s.d, start, end);
  });
  console.log(lines.join("\n\n") || "Insufficient evidence.");
}
