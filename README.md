# Shanaya · Code retrieval lab

Ask a question about Python’s more-itertools, inspect the five retrieved symbols, and open the exact source lines behind the answer. The same retrieval engine runs in the browser, the command-line assistant and the evaluation harness.

[Live lab](https://medvedgrad.dev/shanaya/) · [Build diary for all three projects](DIARY.md) · [Question-by-question casebook](https://medvedgrad.dev/shanaya/#cases) · [Current paired results](site/behavior-after.json)

## Behavior questions, v1.2

BM25 found the required symbol in its first two results on all three v1.1 behavior misses. The rank-one confidence check blocked two answers. On the third, a definition outranked the condition that the question asked about. The revised assistant can admit strong evidence from any shortlisted passage and gives a condition more weight in questions phrased as “What … when …?”.

| BM25 outcome | v1.1 | v1.2 |
|---|---:|---:|
| Supported answers on the eight diagnostic behavior questions | 5/8 | 8/8 |
| Supported answers on 18 new behavior questions | 11/18 | 11/18 |
| Correct abstentions on four new outside-corpus controls | 4/4 | 4/4 |

The fresh comparison retained the same eleven successes and seven misses. Three required symbols were missing from the candidate lists. Four were available, with two incorrect answers and two abstentions. Both releases use the same corpus, top-five retrieval and citation scorer. The v1.2 diary includes the three original traces and the intermediate change that regressed a previously correct answer. [New questions and source spans](eval/behavior-v12.tsv) · [v1.1 baseline](site/behavior-before.json) · [v1.2 results](site/behavior-after.json) · [Historical passage comparison](https://medvedgrad.dev/shanaya/?comparison=1.1#bench)

## Passage selection, v1.1

One system implements the codebase assistant (#3), compares retrieval methods (#2), and scores cited evidence (#7). In v1.0 the public BM25 path missed six of 16 answerable test questions. Five already had the right symbol first. The sixth had the right symbol second. We kept the same index, retrievers, confidence gate and gold-span scoring rule, and changed how the assistant selects evidence from the retrieved symbols.

| BM25 question set | Fully supported before | Fully supported after | Newly supported | Regressions |
|---|---:|---:|---:|---:|
| Original test, used for diagnosis | 10/16 | 16/16 | 6 | 0 |
| Fresh named-symbol questions | 2/10 | 7/10 | 5 | 0 |
| Fresh behavior questions | 5/8 | 5/8 | 0 | 0 |

On four fresh out-of-scope questions, both versions abstained three times. Both gave a library-level answer to a question about a team's production memory budget. On the fresh behavior questions the very same five answers passed in each version.

The 22 fresh questions and their required source spans were committed before the selector changed. The selector was frozen before the first fresh scoring run. The two cohorts were written in-house using the same pinned library. Full support means every required span is covered and every returned citation matches a label. Other valid passages can score as misses. [Original labels](eval/questions.tsv) · [Fresh labels](eval/fresh.tsv) · [Before](site/before.json) · [After](site/results.json)

For example, asked when `sliding_window` yields nothing, the baseline cited the general definition at line 830. The new selector cites the short-input condition at line 835. The casebook pairs both answers and the required evidence for every question under all four retrieval methods. [Source](https://github.com/more-itertools/more-itertools/blob/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools/recipes.py#L829-L836)

## Reproduce

Node 22+ runs the assistant and evaluation with the checked-in index. No API key is required. Serve the site with any static HTTP server that serves ES modules as JavaScript.

```sh
git clone https://github.com/dwallener/shanaya-rag.git
cd shanaya-rag
node scripts/ask.mjs 'Why can unzip still require significant storage?'
SEARCH_MODE=vector node scripts/ask.mjs 'Why can unzip still require significant storage?'
node scripts/evaluate.mjs --check
python3 -m http.server 8000 --directory site --bind 127.0.0.1
```

Open <http://127.0.0.1:8000/>. The check reads the original engine from the v1.1.0 Git tag. Use a full clone with tags. It replays 296 paired trials, verifies the 208 historical v1.1 records, checks identical before/after retrieval lists, and compares the recorded answers, labels, metrics and transitions. Run `node scripts/evaluate.mjs` to replace the report with fresh timings. Search times include retrieval and extractive answer selection. The public table reads its timings from the report.

To rebuild the index, use Git, Node and Python 3.11 with NumPy. The builder checks HEAD and reads committed blobs at the pinned revision. It fits the projection using only upstream source.

```sh
git clone --depth 1 --branch v10.5.0 https://github.com/more-itertools/more-itertools.git /tmp/shanaya-corpus
python3 -m venv .venv
.venv/bin/pip install numpy==2.4.6
.venv/bin/python scripts/build.py /tmp/shanaya-corpus
node scripts/evaluate.mjs --check
```

Vector coordinates can differ in sign across linear algebra implementations. Compare rankings and answers with the replay check. The included index preserves the published model byte for byte.

### Optional generated answers

Set an OpenAI-compatible model server URL and model name to synthesize claims from the retrieved implementation. The CLI sends the question and bounded, numbered excerpts of the top five symbols to that endpoint. It verifies each returned line range against the lines actually supplied. A valid range alone cannot establish semantic support. The public site uses browser-local extractive answers, and the benchmark measures that path.

```sh
MODEL_BASE_URL=http://127.0.0.1:8080/v1 MODEL_NAME=your-model \
  node scripts/ask.mjs 'How does constrained_batches reject an oversized item in strict mode? Cite the implementation.'
```

## Project map

| Project | Implementation | Evidence |
|---|---|---|
| Codebase assistant | AST-based index builder, browser and CLI | Immutable source links, original snippets, optional generated claims |
| Hybrid search | BM25, corpus-trained 48-dimensional latent semantic analysis, reciprocal rank fusion and feature-based reranking | Four methods on identical inputs, per-type scores and p50/p95 timings |
| RAG evaluation | Frozen development/test TSV, line-span scorer and replay command | All 296 paired method/question records, answer-support and abstention outcomes |

The source corpus is distributed under the upstream MIT license. [Corpus notice](site/UPSTREAM-LICENSE.txt)
