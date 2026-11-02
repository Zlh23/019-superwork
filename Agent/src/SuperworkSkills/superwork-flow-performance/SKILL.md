---
name: superwork-flow-performance
description: Investigates Superwork memory use, slow rendering, repeated network requests, loading stalls, and runtime performance. Use when the user reports high resource use, lag, or excessive requests.
---

# Performance Investigation Flow

1. Load `superwork-action-project-context` and `superwork-action-performance-measurement` to establish the exact app, process, workload, and observable symptom.
2. Gather measurements before changing code: process memory/CPU, request frequency and payload, render/layout activity, and timing around the affected interaction.
3. Trace the measured work to its source, cache lifetime, subscriptions, and invalidation conditions. Use `superwork-action-technical-research` only when an external platform detail needs current verification.
4. Explain the verified cause and the proposed change. Implement only when requested; then follow `superwork-flow-implementation`.
5. Repeat the same measurement after the change and compare the observed behavior. Do not claim a percentage improvement without comparable measurements.
