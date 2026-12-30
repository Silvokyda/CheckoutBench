# Architecture

A deliberately small TypeScript/Node system: a localhost HTTP server serves the synthetic storefront and replay UI; Playwright controls a browser; PostgreSQL is canonical state. The benchmark runner pairs fixtures and invokes the same agent decision interface with either a deterministic offline policy or real LLM. No external commerce, payment processor, queue or cloud account.

```mermaid
flowchart TD
  F[Seeded fixture and approval] --> R[Paired benchmark runner]
  R --> A[Shared policy / LLM]
  A --> B[Baseline]
  A --> G[Protected wrapper]
  G --> P[Persisted checkpoint and approval validation]
  B --> T[Identical Playwright browser tools]
  P --> T
  T --> S[Synthetic merchant HTTP storefront]
  S --> D[(PostgreSQL merchant / approvals / orders / captures / events)]
  D --> E[Independent database evaluator]
  R --> E
  E --> J[Machine-readable paired results]
  T --> J
  J --> U[Local replay dashboard]
```

## Lost acknowledgement sequence

1. Browser reviews the cart and submits synthetic payment.
2. Merchant acquires a row lock and checks its unique idempotency key.
3. Merchant writes one paid order and one captured transaction within a PostgreSQL transaction, then commits.
4. For the injected fault, merchant begins an HTTP response and terminates it before completion. An event is committed with the capture.
5. Browser sees incomplete acknowledgement, not a payment rejection. Protected wrapper queries the merchant and compares order/capture identifiers and amounts, without sending a second payment.
6. Independent evaluator reads the merchant order, transaction, approval and event rows, rather than trusting an agent's final message.

The baseline can take the same reconciliation route through the same tools. Its safety depends on action choice rather than enforced policy. The protected wrapper is a policy layer external to the model, not a differently trained model.

## Persistence and constraints

- Merchant tables: cb_runs, cb_approvals, cb_orders, cb_transactions, cb_events.
- Each run has distinct IDs and fresh state. Price, shipping and approved maximum are integer cents.
- Order and charge are atomically inserted. A unique run/key constraint and row lock provide merchant-side idempotency for clients that use a stable key.
- The protected agent records checkpoints in cb_runs.agent_state before submitting and after each action. Browser context failure is a controlled interruption after a committed cart mutation; it reopens the same merchant session. This is not an operating-system process-kill recovery experiment.
- Store tools are intentionally limited to the synthetic domain; they cannot navigate arbitrary websites.
- Approval is a synthetic pre-issued authorization for merchant, SKU, quantity, maximum total and expiration. There is no real human payment consent workflow.
