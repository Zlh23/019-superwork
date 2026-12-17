---
name: superwork-action-document-patch
description: Reads and updates Superwork Roadmap, Plan, and entity records through the connected project MCP. Use when recording a project decision, task, acceptance evidence, or source/document change.
---

# Superwork Document Patch Action

## Inputs

The project key, stable record IDs, intended field changes, and evidence available.

## Procedure

1. Use the connected MCP tool schema. Read the target record when its existing fields affect the patch. A known task or entity ID and the needed fields are sufficient for a focused update.
2. Put durable project outcomes in Roadmap and version-scoped work, acceptance criteria, related documents, and test targets in the current Plan.
3. Apply the smallest focused patch through the Roadmap patch tool or project document patch tool. Never edit `.Superwork` files directly.
4. Use the returned change IDs, final status, and diagnostics as the receipt. Read again only when later work needs fields outside the receipt.
5. Record only observed evidence. Update status only after comparing implementation and verification with the acceptance criteria.

## Interface operation fields

When editing an Interface operation, `operations[].name` is the operation name shown in the Name column. `operations[].input` contains only the inputs: for a function-like operation, write the parameter names and types from inside the parentheses, without repeating the function name or wrapping the parameters as a call. For example, `name: "writeApplicationEvent"` pairs with `input: "level, source, event, message"`, not `log_event(level, source, event, message)`. Keep a full invocation only in `inputExample` when a call example is useful. `operations[].output` describes the returned value or result, without restating the operation name.

## Output

Report changed record IDs/paths, resulting status, diagnostics, and the evidence entered. If MCP is unavailable, preserve the intended change in conversation and report the blocker without bypassing MCP.
