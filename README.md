# Shanaya · Code retrieval lab

Ask a question about Python’s more-itertools, inspect the five retrieved symbols, and open the exact source lines behind the answer. The same retrieval engine runs in the browser, the command-line assistant and the evaluation harness.

[Live lab](https://medvedgrad.dev/shanaya/) · [Build diary for all three projects](DIARY.md) · [Question-by-question casebook](https://medvedgrad.dev/shanaya/#cases) · [Recorded results](site/results.json)

## What broke

“Why can unzip still require significant storage?” The vector baseline retrieved `always_reversible` and quoted a genuine warning about storing items to reverse them. The relevant warning belongs to `unzip` and describes buffering by `itertools.tee`. BM25 found it. Even the best first-result ranking left six questions without a fully supported answer. [Wrong passage](https://github.com/more-itertools/more-itertools/blob/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools/more.py#L2641-L2644) · [Required passage](https://github.com/more-itertools/more-itertools/blob/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools/more.py#L1881-L1883)

## Results

Twenty held-out questions include eight named-symbol lookups, eight behavior questions and four unanswerable questions. Ten separate development questions are also published. Recall@5 is the mean fraction of each answerable question’s labeled symbols retrieved. Top 1 counts a first result matching any required symbol. Complete support requires coverage of every labeled span and no unmatched citations.

| Method | Recall@5 | Top 1, named | Top 1, behavior | Fully supported | Unmatched citation among answered | Correct abstentions on absent |
|---|---:|---:|---:|---:|---:|---:|
| BM25 | 100% | 8/8 | 7/8 | 10/16 | 6/16 | 4/4 |
| LSA vector | 100% | 5/8 | 5/8 | 7/16 | 4/11 | 4/4 |
| Hybrid | 100% | 7/8 | 6/8 | 10/16 | 4/14 | 4/4 |
| Hybrid + reranker | 100% | 8/8 | 5/8 | 8/16 | 8/16 | 4/4 |

BM25 is the public default after comparing these results. Its top result matched a label on 15 of 16 answerable questions. Hybrid tied it on complete support and abstained on two additional answerable questions. Each recorded row includes the returned evidence, labels and five candidates. An unmatched citation is a proxy for an unsupported answer. Other passages can sometimes support the same conclusion. This evaluation concerns one small corpus and a hand-authored test set.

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

Open <http://127.0.0.1:8000/>. The check replays every trial and compares quality metrics and row contents to the recorded run. Run `node scripts/evaluate.mjs` to replace the report with fresh timings. Search times include retrieval and extractive answer selection. The public table reads its timings from the report.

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
| RAG evaluation | Frozen development/test TSV, line-span scorer and replay command | All 120 method/question records, answer-support and abstention outcomes |

The source corpus is distributed under the upstream MIT license. [Corpus notice](site/UPSTREAM-LICENSE.txt)
