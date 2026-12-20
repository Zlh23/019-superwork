---
name: superwork-action-feature-prototype
description: Defines and runs a small independent experiment for a Feature when a difficult capability needs a direct feasibility check or fault reproduction.
---

# Feature Prototype

Use a prototype only when a Feature needs a direct low-level feasibility check or a repeatable reproduction of a difficult fault. A prototype is optional and stays independent from the production application and formal test results.

## Record and location

1. Add a nonempty Markdown `prototype` field to the Feature through Superwork MCP. Register a feature-owned Test Catalog entry with `prototype: true`.
2. Describe the question, minimum dependencies and input, steps, command, expected observation, and failure condition.
3. Put experiment files under `Test/prototypes/<domainId>/<featureId>/` inside the test-owning Environment. The stable IDs determine the path. Keep unrelated prototypes separate. The Prototype entry must declare files from that directory. A missing directory or declared file makes the test fail.
4. Recreate the directory and files from the recorded steps in a clean temporary copy. Run the command and check both the expected observation and a failing input when applicable.
5. The Prototype entry is a special formal test. Its run result contributes to the owning Feature's test status and task completion gate. Opening the Prototype tab never executes it.

## Finish

Record the observed result and the exact command. A failed feasibility check is a valid result when it clearly answers the recorded question. Remove the Feature field when the prototype is no longer useful. Existing experiment files are left for the project owner to manage.
