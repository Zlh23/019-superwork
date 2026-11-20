---
name: superwork-action-project-structure-diagnostics
description: Inspects project hierarchy, document diagnostics, source ownership, and registered test coverage. Use to locate structural Superwork issues before semantic review.
---

# Project Structure Diagnostics Action

## Inputs

The project key and requested diagnostic scope.

## Procedure

1. Read the full project map and diagnostics through MCP; use scoped reads only when the request is explicitly limited.
2. Check diagnostic severity, affected entity/path, and the validator's stated reason. Inspect the corresponding record and source when interpretation matters.
3. Report missing or duplicate entities, invalid parent references, graph bindings, source directories, and test target references with exact IDs.
4. Keep static structure findings separate from semantic questions that require following source behavior and callers.
5. For each diagnostic finding, separate **Observed facts** (direct output or behavior), **Inferences** (what those facts support and why), and **Unverified hypotheses** (plausible explanations not yet checked). Attach each item to the exact diagnostic, log, test/run result, source location, or observation, including environment and time for live observations.
6. Before recommending a change, list the competing explanations and run the smallest safe check whose outcomes differ between them. Record what each possible result would imply; if the check is inconclusive, retain the hypotheses rather than promoting one to fact.
7. If an external policy, device, service, or application is inaccessible, state what access was attempted, what boundary blocked it, and which claim remains unverified. Do not infer target-environment behavior from a mock, fake, or unavailable environment.

## Diagnostic note format

Use these headings in a diagnostic report so evidence and certainty remain visible:

- **Observed facts:** direct output or behavior, each with a log/test/run/source locator or an environment-and-time-stamped observation.
- **Inferences:** the fact references and reasoning that support each conclusion; keep the conclusion no stronger than its evidence.
- **Unverified hypotheses:** plausible alternatives, the evidence still missing, and the check that could test each one.
- **Minimal discriminating check:** the smallest safe check, why its possible outcomes separate the alternatives, and the observed result.
- **Access limits:** what target access was attempted, the boundary that prevented verification, and the conclusion that remains unverified. Write “none” when there is no access limitation.

## Output

Return error/warning counts, categorized findings with record IDs and file paths, the observed-fact/inference/unverified-hypothesis split and evidence links, the minimal discriminating checks and their results, inspected scope, and semantic follow-up still needed.
