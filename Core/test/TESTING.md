# Test reporting

Run the complete suite with `npm test` from `Core`. The runner keeps Node's readable terminal output and also consumes the structured `node:test` event stream. Each completed case is stored in `Core/test-results/superwork-runs/<projectKey>/<runId>.json` and submitted to the local Core endpoint when it is available. The ignored local report remains readable by the Test window and MCP if Core was closed during the run.

Existing tests receive a stable ID derived from their test file and title. New tests can attach target IDs, an expected result, and semantic review metadata through the small helper. The reporter always writes an actual result: captured diagnostics/output when present, otherwise the observed Node.js test-runner result. Missing expected or actual evidence prevents a passing release report.

```js
import { superworkTest } from "../testKit.mjs";

superworkTest(
  {
    testId: "test-interface-example",
    targetIds: ["example-interface"],
    requiresReview: false,
    expectedOutput: "The interface returns the requested project snapshot.",
  },
  import.meta.url,
  "describes the behavior being checked",
  () => {
    // assertions
  },
);
```

Set `requiresReview: true` only when an Agent must judge meaning that assertions cannot determine. The report keeps the runner's result separate from that review; an Agent records its conclusion through `resolve_test_review` with a rationale and evidence.

Each test case has exactly three outcomes: passed, failed, or untested. A skipped, todo, missing, or incomplete case is untested. Every case records its expected result, actual runner result, and any assertion diagnostics, exception, stdout, or stderr. The Test window follows Project → Environment → Domain → Interface order; target groups can be collapsed, and a target without a case remains visibly untested.

The Test window shows complete run history and evidence. MCP clients can call `run_project_tests` with a Project, Environment, Domain, or Interface target; Environment and Domain scopes include descendants, and a shared test file runs all its cases. `list_project_test_runs` returns the latest ten summaries by default. `run_project_tests` returns at most five non-passing case previews, with expected and actual output capped at 400 characters each. `read_project_test_run` returns at most five cases per page by default (up to 50 when explicitly requested); use `offset`/`limit` or select one `testId`. Output is previewed and raw events are omitted unless `includeRaw: true` is requested with a `testId`. The complete report remains stored for the UI and explicit evidence retrieval. Tag release still requires a full Project-scope passing report for the exact current commit; a scoped run cannot satisfy the gate.
