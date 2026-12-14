# Vector vs hybrid search

Document: sample-manual.pdf (16 pages, 16 chunks). 17 answerable and 4 unanswerable questions.

| Metric | Vector only | Hybrid |
|---|---|---|
| Correct page ranked 1st (Hit@1) | 12/17 (71%) | 16/17 (94%) |
| Correct page in top 4 (Hit@4) | 16/17 (94%) | 17/17 (100%) |
| Mean reciprocal rank (MRR, max 1.00) | 0.79 | 0.96 |
| Real questions that reach the LLM with the right page | 12/17 (71%) | 16/17 (94%) |
| Unanswerable questions correctly refused | 2/4 (50%) | 2/4 (50%) |
