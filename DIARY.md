# Build diary

Three projects share one corpus, one question set and one public demo. This is a reconstruction from the development run of November 30, 2026. Commands below replay checkpoints. Git commits group the resulting artifacts by purpose. The incorrect first renderer was observed before the first commit.

[Live assistant and benchmark](https://medvedgrad.dev/shanaya/) · [Reproduction instructions](https://github.com/dwallener/shanaya-rag#reproduce)

## 1. Codebase assistant

**Choose a public input.** The project workspace started empty. We selected more-itertools because neighboring helpers expose observably different behavior, its docstrings describe edge cases, and its MIT license permits redistribution. We resolved tag v10.5.0 to commit `4998a257373f36e91edef7324572ed8df10f39d1`. The corpus comprises the two implementation modules, more.py and recipes.py. Tests, release infrastructure and third-party documentation are outside its scope.

**Build the index.** The Python AST identified top-level functions, classes and direct methods. Class headers and methods received separate ranges. Each record retained the source, file path and original line numbers. Docstring paragraphs became extractive answer candidates. Replaying the build produced 226 symbol records and 1,655 vocabulary entries. [Pinned input](https://github.com/more-itertools/more-itertools/tree/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools)

**Ask and inspect.** “What happens to strings inside collapse?” returned the paragraph explaining that binary and text strings are left intact. The browser linked to lines 1231–1232. A billing-history question produced an abstention. Expanding a candidate shows its complete indexed source, including executable code. [Source check](https://github.com/more-itertools/more-itertools/blob/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools/more.py#L1231-L1232)

**Catch a rendering error.** While checking the unzip answer, we found that removing all asterisks to clean reStructuredText changed the Python expression `zip(*iterable)` into `zip(iterable)`. We changed the renderer to protect inline literals before stripping prose markup, reran all four methods, and verified the corrected CLI output. The symbol ranking and answer-support counts stayed the same. The stored answer text preserves the unpacking operator.

**Test synthesis separately.** We passed the top five retrieved symbols to a local Qwen model with numbered evidence and requested claims with line spans. Asked how strict batching rejects an oversized item, it reported a ValueError and cited lines 4709–4711. Those lines compute the item length, check strict mode and raise the exception. This was one end-to-end synthesis check. The scored public assistant quotes source passages. [Implementation](https://github.com/more-itertools/more-itertools/blob/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools/more.py#L4709-L4711)

```sh
node scripts/ask.mjs 'What happens to strings inside collapse?'
node scripts/ask.mjs 'Why can unzip still require significant storage?'
node scripts/ask.mjs 'Which database stores the billing history for each subscriber?'
```

## 2. Hybrid search engine

**Construct four comparable paths.** We tokenized identifiers and their underscore-separated components. BM25 scores the symbol name, passages and implementation with k1 = 1.2 and b = 0.75. A full SVD of the normalized, corpus-only log-frequency × IDF matrix supplied 48 latent dimensions. The browser projects the query and ranks symbols by cosine similarity. Reciprocal rank fusion combines the first 30 positive results in each list using 1/(30 + one-based rank). The fourth path reranks the first 25 fused candidates using the fusion score, an exact identifier feature and IDF-weighted passage overlap. Neither path reads evaluation labels.

**Observe a development failure.** “How can I limit the cache size of seekable?” put seekable.relative_seek first under vector search, and the answer stage abstained. Hybrid recovered seekable and the paragraph about maxlen. The first-result failure suggested that lexical evidence mattered for named APIs. We retained every mode for comparison. [Required lines](https://github.com/more-itertools/more-itertools/blob/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools/more.py#L2870-L2872)

**Check transfer on held-out questions.** For the unzip storage question, vector search answered with always_reversible. Both docstrings mention significant storage. BM25 and hybrid found the itertools.tee warning in unzip. On a behavioral question about removing only serial duplicates, the reranker promoted the function named only over unique_justseen. Its exact-name bonus treated ordinary English as an identifier. The published version keeps this result visible.

```sh
SEARCH_MODE=vector node scripts/ask.mjs 'Why can unzip still require significant storage?'
SEARCH_MODE=hybrid node scripts/ask.mjs 'Why can unzip still require significant storage?'
SEARCH_MODE=rerank node scripts/ask.mjs 'How can I remove only serial duplicates and preserve order?'
```

**Choose the default.** All methods reached 100% recall@5. BM25 ranked a labeled symbol first on 8/8 named and 7/8 behavioral questions. The reranker reached 8/8 and 5/8 respectively. We chose BM25 as the default after observing this comparison. The held-out numbers therefore describe this comparison and do not independently validate the later choice of default. [Engine checkpoint](https://github.com/dwallener/shanaya-rag/commit/2256975)

## 3. RAG evaluation harness

**Define the questions before the first scored run.** We inspected upstream source, wrote 10 development and 20 held-out questions, and recorded the symbol and minimum supporting line range for each answerable question. One comparison requires evidence from two symbols. The split contains six outside-corpus questions overall. The same authoring process produced both sets. Some wording overlaps with the docstrings. [Labels and split](https://github.com/dwallener/shanaya-rag/blob/9cec1c5/eval/questions.tsv)

**Separate retrieval from support.** For each of 30 questions the runner executed all four methods. It checked that every gold range exists inside an indexed passage, measured recall@5 and first-result relevance, compared each answer citation with the gold spans, and recorded abstentions. Unmatched citations among answers provide an unsupported-answer proxy. Exact-span scoring can miss valid alternative evidence. A separate timing loop measured ten warm runs per question after warm-up.

**Inspect a miss with successful retrieval.** BM25 ranked sliding_window first for “When does sliding_window yield nothing?” Its answer selected the definition at line 830. The condition about fewer than n items occurs at line 835. That trial passes first-result and top-five retrieval, then fails the answer-support check. [Definition and condition](https://github.com/more-itertools/more-itertools/blob/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools/recipes.py#L829-L836)

**Record and replay.** On the 16 held-out answerable questions, complete-support counts were 10 for BM25, 7 for vector, 10 for hybrid and 8 for the reranker. All four abstained on all four held-out negatives. The JSON preserves the full ranked list up to five, returned answer text, cited spans, gold spans and outcome for every trial. Replaying the checked-in index reproduced all 120 rows and quality aggregates. Timings vary with the machine. [Recorded run](https://github.com/dwallener/shanaya-rag/blob/9cec1c5/site/results.json)

```sh
node scripts/evaluate.mjs --check
```

## Release and reconstruction

The browser runs the same engine as the CLI. Its default question, method selector, original source links, expandable code and casebook work with static assets. Only the contents of site/ belong in the web directory. The reproducible source, labels and scripts live in the public GitHub repository.

To regenerate the web edition of this diary after editing the Markdown, run the following command from the repository root. The relative stylesheet and links support hosting below /shanaya/.

```sh
python3 scripts/render_diary.py
```

**Release checkpoint.** The source release is tagged `v1.0.0`. The deployment copies the committed site directory to the public route as a unit. A clean checkout of the tag contains the model, corpus, raw evaluation rows, browser UI and rendered diary. The recorded artifacts can be checked independently with these SHA-256 digests.

| Artifact | SHA-256 |
|---|---|
| eval/questions.tsv | `5e593789c57ffb28eff96938469f33ac8d8d9509d8eeed1788c2c4935c928b3a` |
| site/index.json | `942ee0a20492074fea551d436151c18270362b74094f09b1089c33e59456bcb4` |
| site/results.json | `02c22ae4dc7fb070829510ff9de815991f2f50011e9d9b0194f2c1a4a342f533` |

```sh
git checkout --detach v1.0.0
shasum -a 256 eval/questions.tsv site/index.json site/results.json
node scripts/evaluate.mjs --check
```
