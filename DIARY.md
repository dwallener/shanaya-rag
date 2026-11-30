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

## v1.1 · Revising the passage selector

**Reconstruct the starting point.** On November 30, 2026, we replayed v1.0.0 before editing the engine. All 120 original records matched. BM25 missed six of the 16 answerable original test questions. Its first candidate already contained the required evidence on five misses. On the sixth, first_true ranked second behind a private bucket helper. The two-symbol question also needed a passage from the second candidate. These observations made the selection of evidence inside the first five results the scope of the change.

**Freeze the next test.** We inspected the same pinned upstream corpus and wrote 22 new questions, including ten named-symbol questions, eight behavior questions and four out-of-scope questions. Each answerable question specified the minimum source span, including both spans for a comparison. The fresh labels were committed before editing the engine. The original test set became a diagnostic and regression set for this release. [Fresh-label checkpoint](https://github.com/dwallener/shanaya-rag/commit/34ae506)

**Build the change using the old misses.** v1.0 usually selected a paragraph from the first symbol and scored it by overlap with the entire question. The new selector keeps the existing answer-or-abstain decision. Once the gate opens, it scores paragraphs by terms weighted by their rarity across paragraphs, adjacent query-word pairs and a modest symbol-rank prior. It removes named target identifiers from the passage query, normalizes word endings and a small number of expressions, and penalizes introductory cross-references such as “See also.” An explicitly named API can anchor the selection. Comparisons can return evidence for two named APIs. The design and wording rules were informed by the old misses. We froze the selector before running the fresh labels and kept it frozen after seeing their scores. [Selector checkpoint](https://github.com/dwallener/shanaya-rag/commit/035f72f)

| Original BM25 miss | Before | After | Evidence selected |
|---|---|---|---|
| When does sliding_window yield nothing? | recipes.py 830 | recipes.py 835 | The size condition replaces the general definition. |
| Which exceptions does filter_except propagate? | more.py 3585–3586 | more.py 3596–3597 | The paragraph describes exceptions outside the supplied list. |
| How do flatten and collapse differ in nesting depth? | recipes.py 282 and more.py 1224–1225 | recipes.py 277 and more.py 1224–1225 | Each definition now explains its own depth. |
| How do I flatten a single level? | recipes.py 282 | recipes.py 277 | The answer cites the one-level definition. |
| Which helper returns the first true value? | more.py 1045–1047 | recipes.py 595 | The second-ranked function contains the matching phrase. |
| Can I avoid generating and discarding duplicate permutations? | more.py 671–675 | more.py 667–669 | The answer explains duplicate avoidance rather than counting permutations. |

**Run the paired experiment.** The harness loaded the baseline implementation directly from the v1.0.0 tag and used the same index and questions for each engine. It verified all 120 historical rows, identical ranked candidates on all 208 method/question pairs, and recorded both answer texts and line spans. Each engine ran 52 questions in four modes. Complete support and abstention use the original scoring rule. Warm p95 timings include search and answer selection, with separate warm-up and ten timed repetitions for each engine. Absolute timings depend on run order and machine load.

| Method | Original supported, before → after | Fresh supported, before → after | Fresh correct abstentions, before → after |
|---|---:|---:|---:|
| BM25 | 10 → 16 of 16 | 7 → 12 of 18 | 3 → 3 of 4 |
| LSA vector | 7 → 10 of 16 | 6 → 9 of 18 | 3 → 3 of 4 |
| Hybrid | 10 → 14 of 16 | 7 → 11 of 18 | 2 → 2 of 4 |
| Hybrid + reranker | 8 → 13 of 16 | 7 → 12 of 18 | 2 → 2 of 4 |

**Interpret the new evidence.** BM25 gained five fresh named-symbol questions, rising from 2/10 to 7/10. Behavior questions stayed at 5/8, with identical successes. One gain was sort_together: the definition describes trimming inputs, while the later strict-mode paragraph names UnequalIterablesError. The six remaining answerable misses were take, grouper, the iequals/all_equal comparison, locate, windowed and nth_or_last. The gate abstained on take, locate and nth_or_last. The other three returned incomplete or mismatched passages. One fresh negative asked for a team's production memory budget. Both versions quoted bucket documentation, which can describe caching but cannot establish that team's budget. The paired casebook preserves every miss and every regression count. [Casebook](https://medvedgrad.dev/shanaya/#cases)

**Replay this release.** A full tagged clone provides the baseline implementation; the checked-in index supplies its exact corpus and vector model. The check verifies question-level results and quality aggregates. To record new timings, run the same evaluator without the check flag. The JSON files contain the timing environment and split-by-type metrics.

```sh
git checkout --detach v1.1.0
node scripts/evaluate.mjs --check
node scripts/ask.mjs 'When does sliding_window yield nothing?'
```

[Before records](https://medvedgrad.dev/shanaya/before.json) · [After records](https://medvedgrad.dev/shanaya/results.json) · [Release verification](https://github.com/dwallener/shanaya-rag/releases/tag/v1.1.0)

## v1.2 · Behavior questions

**Reproduce the 5/8.** The starting point was release v1.1.0, commit cf33813. We replayed its 208 records and traced the three BM25 behavior misses back to their top five symbols, the admission decision and the cited paragraph. The answer stage used two different scores. First, it decided whether to answer using overlap with the leading symbol alone. Only after admission did it rank the individual passages across the shortlist.

| Behavior requested | What v1.1 did | What changed in v1.2 |
|---|---|---|
| Yield the indexes of items satisfying a predicate | The top hit was substrings_indexes. Its leading passage had 0.12953 weighted coverage, below the 0.24 gate. The engine abstained before considering locate at rank two. | Normalizing index/indexes and pred/predicate lets the selector recognize the output and condition in locate. The selected paragraph clears the new evidence check. [more.py 2374–2375](https://github.com/more-itertools/more-itertools/blob/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools/more.py#L2374-L2375) |
| Fill a sliding window when it exceeds the input length | Windowed ranked first and passed the gate. The phrase “sliding window” favored the opening definition at line 871. It omitted what fills the missing values. | Giving the condition after “when” its own weight selects the fillvalue rule. [more.py 877–878](https://github.com/more-itertools/more-itertools/blob/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools/more.py#L877-L878) |
| Return the nth item, falling back to the last available item | The correct function and paragraph led retrieval. Its coverage was 0.23990352, just below the 0.24 threshold. Extra query words diluted the match. | The passage tokenizer recognizes “falling back to” as an alternative. The paragraph qualifies on its own evidence and states both choices. [more.py 254–255](https://github.com/more-itertools/more-itertools/blob/4998a257373f36e91edef7324572ed8df10f39d1/more_itertools/more.py#L254-L255) |

**Freeze fresh questions before editing.** We authored 18 questions describing desired behavior without naming the target API and four outside-corpus controls. Each answerable question has one labeled symbol and an inclusive source range. The labels cover 18 distinct helpers and were checked into Git before the engine changed. They come from the same authoring process and library as earlier evaluations. [Label checkpoint](https://github.com/dwallener/shanaya-rag/commit/ea40004)

**Try a second admission path.** We kept the old gate for already-admitted queries and allowed a previously declined query through if every selected passage matches at least two distinct normalized query terms and reaches 0.38 weighted term coverage. The number is a heuristic on the passage selector's vocabulary; the old 0.24 threshold uses a different vocabulary and weights. The first prototype chose adjacent for the index question, fixed windowed, and still abstained on nth_or_last. It also broke an existing split_at answer by emphasizing the condition following “when” in a question whose main request was to keep delimiters.

**Correct the prototype on the diagnostic data.** We normalized short predicate expressions, alternatives, inclusion wording and size comparisons. We limited the extra condition emphasis to questions starting with “what” that contain a subsequent “when”. In those questions the passage score adds 0.65 times coverage of the condition. The revised engine recovered all three misses, restored split_at and retained all other previously correct BM25 outcomes on the old cohorts. We froze the engine at 2667993 before scoring the fresh questions. [Engine checkpoint](https://github.com/dwallener/shanaya-rag/commit/2667993)

**Run the paired test.** The evaluator loaded both the engine and its passage selector from the v1.1.0 tag. The same four retrieval methods, pinned corpus, and strict line-span scorer ran against 74 questions per version. Historical replays reproduced all 208 v1.1 records. Every ranked list matched between versions across 296 pairs.

| Method on the fresh cohort | Supported before | Supported after | Correct abstentions before / after |
|---|---:|---:|---:|
| BM25 | 11/18 | 11/18 | 4/4 · 4/4 |
| LSA vector | 8/18 | 8/18 | 4/4 · 4/4 |
| Hybrid | 9/18 | 9/18 | 4/4 · 4/4 |
| Hybrid + reranker | 9/18 | 9/18 | 3/4 · 3/4 |

**Locate the fresh failures.** The BM25 success set was identical in both versions. Fifteen of 18 questions retrieved the required symbol in the top five. Nine had it first. The seven remaining misses divide into three observable failure modes.

| Failure on the fresh questions | Required helpers | Observed result |
|---|---|---|
| Required symbol absent from the top five | adjacent, exactly_n, partition | Both versions abstained. The selector had no labeled passage to choose. |
| Required symbol retrieved, different helper cited | strip, consume | Both targets ranked second. The assistant cited windowed_complete for trimming matching endpoints and numeric_range for advancing an iterator. |
| Required symbol retrieved, assistant abstained | only, unique_to_each | The targets ranked fifth and second. Neither version admitted an answer. |

The revised behavior rules repaired the three examples used to design them. This fresh evaluation did not demonstrate a broader gain. The recorded outcomes retain all failures, controls, and method-specific citations. The new engine was left frozen after inspecting them. [Before](https://medvedgrad.dev/shanaya/behavior-before.json) · [After](https://medvedgrad.dev/shanaya/behavior-after.json) · [Casebook](https://medvedgrad.dev/shanaya/#cases)

**Reconstruct the comparison.** Use a full clone with release tags. The replay checks every per-question outcome and all quality aggregates. Timings are measured again on the local machine. The site retains the earlier before/after JSON under its original filenames and offers both historical and current comparisons.

```sh
git checkout --detach v1.2.0
node scripts/evaluate.mjs --check
node scripts/ask.mjs 'How do I yield the indexes of items satisfying a predicate?'
node scripts/ask.mjs 'What does the sliding window helper with a fillvalue do when the window exceeds the length of the input?'
node scripts/ask.mjs 'Which utility returns the nth item, falling back to the last available item?'
```

[Public release and verification](https://github.com/dwallener/shanaya-rag/releases/tag/v1.2.0)
