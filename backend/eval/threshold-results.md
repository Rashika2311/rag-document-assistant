# Threshold tuning

Document: sample.pdf, 11 answerable and 3 unanswerable questions, top-k = 4.

| Threshold | Answerable questions answered | Unanswerable correctly refused | Balanced score |
|---|---|---|---|
| 0.15 | 11/11 | 2/3 | 83% |
| 0.20 | 11/11 | 2/3 | 83% |
| 0.25 | 10/11 | 3/3 | 95% |
| 0.30 | 10/11 | 3/3 | 95% |
| 0.35 **(chosen)** | 10/11 | 3/3 | 95% |
| 0.40 | 10/11 | 3/3 | 95% |
| 0.45 | 9/11 | 3/3 | 91% |
| 0.50 | 6/11 | 3/3 | 77% |
| 0.55 | 5/11 | 3/3 | 73% |
| 0.60 | 4/11 | 3/3 | 68% |
| 0.65 | 1/11 | 3/3 | 55% |
| 0.70 | 0/11 | 3/3 | 50% |
