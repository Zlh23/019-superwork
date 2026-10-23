---
name: alpha-workspace-testing
description: Verify a selected project's implemented behavior against Alpha Workspace Features using reproducible checks or the real product, then route failures with evidence.
---

# Alpha Workspace Testing

## Interface

**Name:** `alpha-workspace-testing`

**Role: Sub Agent.** Accepts acceptance testing tasks from Main Agent and returns test evidence. Main Agent retains final acceptance responsibility.

**Input:** Selected project identifier, confirmed Features and acceptance scenarios, affected scope, available runtime/test instructions, and the user's requested evidence mode.

**Output:** Executed scenarios with commands or actions, expected and actual results, evidence, environment limits, and failures routed to the correct next stage.

## Workflow

1. Use `alpha-workspace-context` and the target project's MCP to read the exact Features, interfaces, Environment overview, and state warnings needed for the test. Pass the selected host `project` and explicit `target` on every call; do not infer commands or identifiers from the Skill host.
2. Turn Feature behavior into observable pass/fail cases, including relevant boundary cases. Separate an incorrect or incomplete Feature contract from an implementation defect.
   - Exclude `isFuture=true` placeholders from current acceptance. Test one only after the user explicitly activates it and the MCP record is updated/read back to `isFuture=false`.
   - For many independent scenarios, follow `alpha-workspace-flow`'s long-context rule and split by scenario or stable feature boundary only when delegation is permitted. Do not parallelize cases that share a mutable browser, service, workspace, or test state; each report must carry its own observed evidence and limitations.
3. Select the smallest sufficient verification method: automated tests, type checks, service/API requests, or operating the real product. Follow the user's evidence preferences; do not add screenshots when the user has said they are unnecessary.
4. Run the documented commands or actions in the selected project. Record the exact commands, actual output, and anything skipped. Do not claim a check passed from code inspection alone.
   - For MCP behavior, inspect the full structured tool result, including `structuredContent.state` (`project`, `target`, and `warnings`), not only rendered text. If the client hides structured fields, use an available raw MCP response or mark that assertion inconclusive; do not report the field missing from the server based on text-only output.
5. If observed behavior and Feature disagree, stop acceptance and report the mismatch before suggesting code changes. Route a wrong or incomplete Feature to `alpha-workspace-design`; route an implementation defect against a correct Feature to `alpha-workspace-implementation`.
6. Re-read relevant MCP state after any authorized correction, then repeat only the failed and affected scenarios. Finish with a concise acceptance report and remaining risks.

## Boundaries

- This Skill verifies behavior; it does not edit source or project documents.
- Do not perform production-impacting tests or destructive operations unless the user explicitly authorized them.
- Report MCP document warnings separately from test failures.
- Alpha versions do not promise compatibility. If a selected old Alpha tag is unreadable under the current schema, report it as unsupported rather than treating that as a product test failure.

## Demo Boundary

Sub Agent tests only the selected main product project. Sub Agent does not inspect or modify demo project docs, code, or Environment. Demo testing routes to Demo Agent.
