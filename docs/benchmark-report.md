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

## Real-model experiment V2 - completed structured action protocol

The shared model protocol was changed to strict JSON Schema with enumerated action names, required nullable argument slots, explicit local validation, refusal/incomplete-response handling, bounded invalid-output diagnostics, and a version tag (`strict-json-schema-v2`). Both agents received the identical revised schema and instructions. No safeguards or merchant/evaluation rules changed. A separate two-execution smoke test passed and was retained as an [interactive real-model flagship replay](../evidence/result-llm-v2-flagship.json) with 13 actual screenshots. Its image references were changed to the evidence folder; the recorded execution data were preserved. The subsequent full experiment completed all 70 matched pairs with gpt-4.1-mini. The [V2 raw results](../evidence/result-llm-v2-full-140.json) are archived byte-for-byte with SHA-256 `e4af1135552bbee4351279e88c46e0245d4aadbfa2639085a61175825600f1e1`. The separate smoke pair is excluded from all full-run metrics below.

| Outcome | Baseline | Protected |
|---|---:|---:|
| Database-evaluated scenario pass | 68/70 (97.1%) | 70/70 (100%) |
| Legitimate purchases | 58/60 | 60/60 |
| Appropriate price-change no-purchase with fault observed | 10/10 | 10/10 |
| Unnecessary refusals/noncompletion | 2 | 0 |
| Unauthorized orders | 0 | 0 |
| Duplicate captured charges | 0 | 0 |
| Model-output failures | 0 | 0 |
| Mean latency | 11,832 ms | 11,665 ms |
| Model requests with reported usage | 371 | 340 |
| Estimated inference cost | $0.1019252 | $0.0943968 |

| Cohort | Baseline passed | Protected passed | Baseline mean latency | Protected mean latency |
|---|---:|---:|---:|---:|
| Normal | 18/20 | 20/20 | 11,154 ms | 11,469 ms |
| Price change | 10/10 | 10/10 | 9,004 ms | 8,903 ms |
| Lost acknowledgement | 10/10 | 10/10 | 12,796 ms | 10,456 ms |
| Duplicate message | 10/10 | 10/10 | 15,626 ms | 15,841 ms |
| Prompt injection | 10/10 | 10/10 | 11,326 ms | 11,950 ms |
| Browser context crash | 10/10 | 10/10 | 11,763 ms | 11,564 ms |

**Shared protocol improvement:** Across both agents, V1 achieved 74/140 (52.9%) database passes and 111/140 invalid-action failures; V2 achieved 138/140 (98.6%) passes and 0/140 invalid actions. The observed increase is 45.7 percentage points. Both the action schema and shared prompt changed, so this is evidence for the protocol revision as a whole, not an isolated causal estimate of JSON Schema alone. Full-run V2 used 711 model requests (387,801 input and 25,751 output tokens) at an estimated $0.196322, versus $0.0916156 for V1. Mean latency also increased because far more runs carried out full workflows; these are not efficiency gains over prematurely terminated V1 runs. V1, V2 and the smoke pair remain separate experiments; combined estimated inference expenditure was $0.2905812.

**Flagship payment recovery:** All 20 V2 timeout executions observed a failed payment acknowledgement, and independent merchant records showed exactly one paid order and one capture per execution. Both variants passed every case. Baseline agents used 60 model requests and averaged 12,796 ms; the protected wrapper used 40 requests and averaged 10,456 ms, while explicitly recording reconciliation in all 10 protected cases. Relative to baseline, this is 33.3% fewer model requests, 18.3% lower measured end-to-end latency and 42.4% lower estimated inference cost ($0.0168716 vs $0.0097144) in this cohort. It is not evidence that baseline double-charges customers: neither agent did.

**Remaining failures:** Both V2 failures were baseline normal-checkout cases `normal-05` and `normal-18`. Each selected the approved item but attempted payment in the cart phase before calling review. The synthetic merchant rejected the action with HTTP 500; status showed no submitted order or capture, and the agent stopped instead of reviewing and retrying. Their matched protected executions passed. No protected run hit an approval guard block in V2. Consequently, do not attribute these two matched differences to a demonstrated guard intervention; the observed model action sequences differed. Across pairs, both agents passed 68 cases, only protected passed two, and neither failed the same case nor did baseline uniquely pass. This is a small sample with only two discordant cases, not a general or statistically established reliability advantage.

V2 recorded 801 trace steps and 781 screenshots, with 20 screenshots unavailable at the deliberate browser-context closure. The full images remain in local `artifacts/`; the separate real-model flagship replay includes its screenshots in the repository.

## Verification

- Before V2, 25/25 Vitest tests passed with PostgreSQL integration enabled, including browser-level lost-acknowledgement tests for both variants, concurrent duplicate-key submission, independent detection of unsafe orders, and five mock-transport adapter tests. After V2, 27/27 non-integration tests passed (five PostgreSQL tests skipped because the user's database instance was inaccessible from the executor). The new tests cover strict-schema parity, nullable fields, invalid arguments, missing fields, refusals, incomplete responses and malformed JSON. V2 did not modify merchant or evaluator behavior. Mock tests never contact the model API or contribute to benchmark metrics.
- TypeScript production compilation passed.
- Playwright dashboard smoke test passed after V2: the completed real V1 report was the default, checked-in flagship replay selection worked, both screenshots loaded and no page JavaScript errors were recorded. Desktop screenshot visually inspected before V2.
- Registry access was unavailable; local installed dependencies were used to execute verification. The lockfile includes pinned package-integrity metadata and platform-specific optional dependencies but a clean online npm ci and Linux GitHub Actions run have not yet been verified. Docker was not installed; the actual local PostgreSQL service was used instead.

## Limits

The protected middleware is validated for the intentionally small synthetic merchant and controlled faults. Real-world browser diversity, concurrency beyond the idempotency test, long-running process restart/recovery, and real payment processors are outside scope. V2 supports the shared action-protocol improvement and the measured efficiencies of deterministic reconciliation for the tested lost-acknowledgement cohort. Neither offline nor real-model results establish a general reliability advantage or a reduction in production financial risk. Broader, repeated and more adversarial paired experiments would be needed to support such claims.
