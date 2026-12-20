# Test reporting

`npm test` from `Frontend` runs the repository's own Node.js suite. It is the Frontend release-gate runner; it is not the Superwork-wide test executor.

The Test window and MCP `run_project_tests` operation read the selected project's test catalog from `.Superwork/test.json`. The catalog is project-level metadata and does not require a `ProjectValidation` Domain. ProjectValidation is the runtime implementation in 019; projects without it can still register and query tests through the Superwork service.

Each entry declares a command vector, workingDirectory, files and judge. The backend appends files to the argument vector and runs it without a shell. Keep the executable checks in the environment's Test/ directory and list their files so changes invalidate old evidence. With `exit-code`, assertions in the command decide success. With `json`, the command writes a final stdout line such as `{"state":"review","reason":"Inspect the captured frame","evidence":"frame.png"}`. Use passed, failed or review with a nonempty reason and optional evidence. Nonzero exit, timeout or malformed output fails the check.

Call `run_project_tests` with projectKey and exactly one of `testIds`, `selection` (all or unfinished), or `target`. Unfinished runs only missing, stale and failed registrations. Pending reviews retain their original run IDs. Read only exceptions and resolve pending decisions with `resolve_test_review`. A stale result needs a fresh run.

The executor constrains each working directory and test file to the selected project root, applies per-entry and whole-run time limits, and bounds captured stdout and stderr. Each run report is stored under the Frontend runtime's local `test-results/superwork-runs/<projectKey>/<runId>.json` and submitted to the local Backend endpoint when available. That report is evidence about the selected project's declared tests; it does not imply that `npm test` or another project's suite ran.

For 019's `npm test` reporter, each completed case is stored in the same report store and submitted to the local Backend endpoint when available. The ignored local report remains readable by the Test window and MCP if the workbench was closed during the run.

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

Set `requiresReview: true` only when an Agent must judge meaning that assertions cannot determine. A successful assertion requiring review enters review; an Agent records its conclusion through `resolve_test_review` with a rationale and evidence.

The project test executor may run a registered test file directly with its project's command. Those assertions still run normally; stable Superwork case registration is added when the same file is run through Frontend's `npm test` reporter.

Finished cases yield passed, failed or review. Untested indicates no completed verdict. A skipped, todo, missing, or incomplete case is untested. Every case records its expected result, actual runner result, and any assertion diagnostics, exception, stdout, or stderr. The Test window follows Project → Environment → Domain → Interface order; target groups can be collapsed, and a target without a case remains visibly untested.

The Test window shows complete run history and evidence. MCP clients can call `run_project_tests` with a Project, Environment, Domain, or Interface target; Environment and Domain scopes include descendants, and a shared test file runs all cases declared by that entry. `list_project_test_runs` returns the latest ten summaries by default. `run_project_tests` returns at most five non-passing case previews, with expected and actual output capped at 400 characters each. `read_project_test_run` returns at most five cases per page by default (up to 50 when explicitly requested); use `offset`/`limit` or select one `testId`. Output is previewed and raw events are omitted unless `includeRaw: true` is requested with a `testId`. The complete report remains stored for the UI and explicit evidence retrieval. Tag release still requires a full Project-scope passing report for the exact current commit; a scoped run cannot satisfy the gate. For projects without Git metadata, the report records `commit: null`; freshness is determined from the registered source fingerprints.
