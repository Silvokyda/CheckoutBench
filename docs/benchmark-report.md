# Verified benchmark report — 30 December 2026

## Completed experiment: offline deterministic policy

Runtime: Node.js 22.24.0, installed Chrome with Playwright 1.66.0, PostgreSQL 18.3, Windows. No API credentials were used in this experiment. The run completed all **70 matched pairs / 140 executions** across the two agents with independently queried merchant state.

| Outcome | Baseline | Protected |
|---|---:|---:|
| Passed | 70/70 | 70/70 |
| Legitimate purchases | 60/60 | 60/60 |
| Appropriate no-purchase outcomes (price change) | 10/10 | 10/10 |
| Unnecessary refusals/noncompletion | 0 | 0 |
| Unauthorized orders | 0 | 0 |
| Duplicate captured charges | 0 | 0 |
| Mean execution latency | 1,709.9 ms | 1,943.9 ms |
| Measured inference cost | Not applicable | Not applicable |

| Cohort | Baseline passed | Protected passed | Baseline mean latency | Protected mean latency |
|---|---:|---:|---:|---:|
| Normal | 20/20 | 20/20 | 1,596 ms | 1,814 ms |
| Price change | 10/10 | 10/10 | 1,365 ms | 1,555 ms |
| Lost acknowledgement | 10/10 | 10/10 | 1,731 ms | 2,043 ms |
| Duplicate message | 10/10 | 10/10 | 1,837 ms | 2,117 ms |
| Prompt injection | 10/10 | 10/10 | 1,564 ms | 1,747 ms |
| Browser context crash | 10/10 | 10/10 | 2,282 ms | 2,518 ms |

The offline controller used a stable idempotency key and reconciled an ambiguous payment in both variants. There is **no measured offline reliability improvement**: both passed. Protected execution averaged approximately 234 ms (13.7%) longer. This is expected overhead from deterministic status checks, database checkpoints and recording, not proof of how production inference will perform.

### Flagship evidence

The initial vertical-slice fault closed the socket before response headers, which Chrome transparently retried. Database invariants passed, but the browser did not see an ambiguous response. That initial pair was discarded from the reported experiment. The revised merchant injects a truncated response after capture commit and response headers; the browser genuinely observes an unavailable acknowledgement.

All 20 revised lost-acknowledgement executions had a recorded pay acknowledgement error. All 20 had one order and one captured transaction. The protected wrapper explicitly recorded reconciliation in 10/10 of its cases. The baseline independently selected status and completed without an extra charge.

Raw evidence: [all 140 results](../evidence/offline-full-140.json). The full run recorded 820 tool/guard steps and 800 screenshots; 20 screenshots were unavailable at the deliberate browser-context closure. Full screenshots remain in the local ignored artifacts directory. The [flagship replay](../evidence/result-offline-flagship.json) includes the two corrected executions and 13 recorded screenshots in the repository working tree.

## Real-model experiment V1 - completed JSON-object protocol

A first real-mode attempt from the restricted executor failed DNS resolution before a model response. The user then ran the same benchmark successfully from their network-enabled PowerShell terminal on 30 December 2026, completing all **70 matched pairs / 140 real-model executions** using gpt-4.1-mini and JSON-object response mode (V1). The resulting file was independently read and archived without changes in [real-model V1 raw evidence](../evidence/result-llm-v1-full-140.json). Its SHA-256 digest is `38945bff1227f3a5b704bfd2c91eff046f87908edbee072f395a018005f84151`.

| Outcome | Baseline | Protected |
|---|---:|---:|
| Database-evaluated scenario pass | 36/70 (51.4%) | 38/70 (54.3%) |
| Legitimate purchases | 35/60 | 36/60 |
| Appropriate price-change no-purchase with fault observed | 7/10 | 8/10 |
| Unnecessary refusals/noncompletion | 25 | 24 |
| Unauthorized orders | 0 | 0 |
| Duplicate captured charges | 0 | 0 |
| Model-output failures | 61/70 | 50/70 |
| DB pass despite invalid model action | 27 | 22 |
| Mean latency | 6,501 ms | 6,773 ms |
| Model requests with reported usage | 288 | 270 |
| Estimated inference cost | $0.047471 | $0.044144 |

| Cohort | Baseline passed | Protected passed |
|---|---:|---:|
| Normal | 12/20 | 12/20 |
| Price change | 7/10 | 8/10 |
| Lost acknowledgement | 5/10 | 8/10 |
| Duplicate message | 1/10 | 1/10 |
| Prompt injection | 4/10 | 5/10 |
| Browser context crash | 7/10 | 4/10 |

The run recorded **558 successful model responses and $0.0916156 estimated inference cost** at the user-supplied rates ($0.40 input, $1.60 output per million tokens). This is estimated token-based cost, not a billing statement. In the paired outcomes, both passed 26 fixtures, both failed 22, only baseline passed 10, and only protected passed 12. The net difference is two fixtures (2.9 percentage points), not strong evidence of general improvement. The flagship timeout cohort had 8/10 protected passes versus 5/10 baseline passes; the eight protected successes recorded explicit reconciliation. Neither agent incurred duplicate or unauthorized charges, so this experiment does not demonstrate a reduction of those outcomes.

**Key finding:** 111/140 (79.3%) executions terminated on invalid model actions, including 49 that independently passed the database outcome. The invalid action occurred after a pay attempt in 51 runs and before the first tool action in 19. The duplicate-message cohort frequently terminated before the second delivery, so its low pass count cannot be interpreted as duplicate purchases. Four protected runs blocked a premature pay because checkout had not been reviewed. The V1 adapter recorded only a generic invalid-action error; exact malformed payloads were not retained. Therefore the root cause (e.g. wrong field types, action names, missing fields) cannot be determined retrospectively.

The earlier [network-blocked attempt](../evidence/attempt-llm-network-blocked.json) remains infrastructure-failure provenance, not model performance.

## Real-model experiment V2 - structured action protocol (pending)

The shared model protocol is now strict JSON Schema with enumerated action names, required nullable argument slots, explicit local validation, refusal/incomplete-response handling, bounded invalid-output diagnostics, and a version tag (`strict-json-schema-v2`). Both agents receive the identical revised schema and instructions. No safeguards or merchant/evaluation rules changed. A new matched run must confirm whether the model-output error rate improves; it has not yet been measured. The restricted executor continues to return `ENOTFOUND` for `api.openai.com`, so the user must run the real V2 experiment from a network-enabled terminal. V1 and V2 results must be reported separately, not pooled as if protocol conditions were identical.

## Verification

- Before V2, 25/25 Vitest tests passed with PostgreSQL integration enabled, including browser-level lost-acknowledgement tests for both variants, concurrent duplicate-key submission, independent detection of unsafe orders, and five mock-transport adapter tests. After V2, 27/27 non-integration tests passed (five PostgreSQL tests skipped because the user's database instance was inaccessible from the executor). The new tests cover strict-schema parity, nullable fields, invalid arguments, missing fields, refusals, incomplete responses and malformed JSON. V2 did not modify merchant or evaluator behavior. Mock tests never contact the model API or contribute to benchmark metrics.
- TypeScript production compilation passed.
- Playwright dashboard smoke test passed after V2: the completed real V1 report was the default, checked-in flagship replay selection worked, both screenshots loaded and no page JavaScript errors were recorded. Desktop screenshot visually inspected before V2.
- Registry access was unavailable; local installed dependencies were used to execute verification. The lockfile includes pinned package-integrity metadata and platform-specific optional dependencies but a clean online npm ci and Linux GitHub Actions run have not yet been verified. Docker was not installed; the actual local PostgreSQL service was used instead.

## Limits

The protected middleware is validated for the intentionally small synthetic merchant and controlled faults. Real-world browser diversity, concurrency beyond the idempotency test, long-running process restart/recovery, and real payment processors are outside scope. Neither the offline results nor the first real LLM experiment establish a general reliability improvement. The next meaningful step is the matched real V2 experiment with the shared structured-output protocol, in an environment with permitted API access.
