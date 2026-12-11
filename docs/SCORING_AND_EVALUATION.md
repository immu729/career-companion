# Scoring and evaluation

## Evidence and aggregation

The score shown as **Career Companion compatibility estimate** combines only applicable criteria. Skill evidence comes from canonical names or accepted aliases in an owned resume revision. User-confirmed edits retain a distinct source label. A learning goal does not count as experience. The JD parser keeps separate mandatory, preferred and uncertain requirements. A recognized alternative group is evidenced by any member. Repeated mentions keep their excerpts and share one requirement.

| Criterion | Default weight | Value calculation |
| --- | ---: | --- |
| Required skills | 35 | Fraction of distinct required skill or alternative groups evidenced. |
| Preferred skills | 10 | Fraction of distinct preferred groups evidenced. |
| Semantic alignment | 25 | Mean of each selected JD passage's best candidate cosine, clipped to [0, 1]. |
| Experience | 15 | Union of supported employment date intervals divided by the strongest specified experience minimum, capped at 1. Year-only ranges approximate inclusive calendar years. Dates cannot establish technology-specific tenure. |
| Projects | 10 | Best cosine per explicitly requested project or portfolio passage, averaged across passages. No project evidence yields 0. |
| Education | 5 | Fraction of applicable education criteria with an explicitly stated completed credential at the requested level and a directly recognized field where specified. Equivalence requires review. |

Unspecified or unavailable components get zero applicable weight. Specified criteria with missing evidence can contribute zero while keeping their weight. Uncertain skill priority and explicitly excluded requirements stay out of named skill coverage. A zero denominator yields a null score and an explanation. A scoped configuration can change future weights through Admin.

**Score = 100 × sum of applicable weight × component value ÷ total applicable weight.**

For example, with required skill coverage 0.75, preferred skill coverage 0, alignment 0.60, half the requested duration, and no project or education criterion, the numerator is 26.25 + 0 + 15 + 7.5 = 48.75. The denominator is 85. The contributions are 30.88, 0, 17.65 and 8.82 percentage points. The exact score is 57.35 and the display rounds to **57%**.

Known dates and explicit qualification phrases use deterministic rules. Experience requirements with different contexts share the strongest minimum; overlapping date ranges count once. Different preferred credentials can appear in the extraction while only applicable evaluation rules contribute to the score. Use the displayed evidence and uncertainty when a JD is vague.

## Embeddings and fallback

The sentence encoder uses sentence-transformers/all-MiniLM-L6-v2 at **c9745ed1d9f207416be6d2e6f8de32d1f16199bf**, with the repository's pinned tokenizer and model artifact hashes. ONNX Runtime loads the CPU model once. Token windows of up to 254 content tokens retain the later parts of long passages. Attention-masked mean pooling and L2 normalization yield 384-dimensional vectors. Cosines below zero contribute zero. Similarity cannot verify a named skill.

The API bounds and deduplicates selected passages, removes contact and protected-characteristic cues, and records when line limits apply. Model input uses up to 28 candidate passages, 12 project passages, 12 semantic target passages, and 6 project target passages per role. Candidate and project embeddings are reused per request. The NLP service batches cache misses and caches target vectors by scoped ID, text digest and model revision for 15 minutes, with a 256-entry bound.

- **Hybrid** uses genuine MiniLM embeddings for semantic and project comparisons with rule-based components.
- **TF-IDF fallback** uses scikit-learn word unigram/bigram TF-IDF and cosine for the same passage comparisons when the service is up but MiniLM is unavailable.
- **Canonical keyword fallback** applies the available rule components when the NLP service is unreachable or timed out. Semantic and computational project similarity are omitted. A project criterion with no project evidence can still receive zero.
- **Legacy keyword match** preserves the original stored score under the prior algorithm.

The mode, reason, model or algorithm version, and applied weights travel with the saved result and report. Ranks sort by full-precision score, mandatory gap count, title, then stable ID. The evaluator uses the same target fixtures for all methods and orders tied evaluation scores by ID.

## Reproduction and results

From the project root, start MongoDB and NLP, seed skills, then run **node evaluation/run.cjs**. The command compares three methods on identical resume–job pairs. The standalone canonical baseline uses unweighted canonical coverage across explicit skill groups. The TF-IDF baseline uses only the lexical similarity component. Hybrid uses the complete compatibility estimate.

The fixture set contains 4 synthetic resumes, 7 synthetic jobs and 28 human-readable relevance judgments on a 0–3 scale. Five separate snippets test JD skill priority extraction. The Kai Sen walkthrough is held out of the evaluation resumes. Relevance was assigned from task and evidence overlap using the grade definitions in the fixture.

| Metric | Result |
| --- | ---: |
| Resume skill precision | 0.9444 |
| Resume skill recall | 1.0000 |
| JD skill group and priority precision | 1.0000 |
| JD skill group and priority recall | 0.9444 |
| Canonical keyword mean NDCG@3 | 1.0000 |
| TF-IDF mean NDCG@3 | 0.9930 |
| Hybrid mean NDCG@3 | 1.0000 |

NDCG@3 discounts each graded result by its rank among the first three items, then normalizes against the ideal order. One resume's “UI intern” title produced an unsupported UI-design alias. Terraform was absent from the seeded dictionary and its mandatory requirement remained visible as an uncategorized phrase. TF-IDF ranked the platform job ahead of the data analysis role for the text-retrieval profile because the shared vocabulary was stronger in that comparison. The raw JSON includes extraction cases, relevance rankings and per-call timings.

On a Linux x64 AMD EPYC 7763 executor with two available CPUs, Node 24.22.3, and the local ONNX model, NLP model startup measured 587.4 ms. The first run against seven target jobs with a cold target cache took 242.3 ms end to end in the evaluator. The repeated run with targets cached took 46.8 ms. These timings include JavaScript scoring logic and the local HTTP round trip and vary with load. The dataset is small and shares recognizable skills with the curated job catalog, so perfect scores on these examples do not establish general hiring quality or a ranking advantage for embeddings.

[Raw measured results](../evaluation/results/local.json) · [Labeled fixtures](../evaluation/fixtures/held-out-v1.json)
