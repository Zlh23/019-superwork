# App Bridge

Backend ENV and UI ENV are separate processes. UI ENV calls Backend ENV over HTTP; the browser uses UI's same-origin `/api/*` proxy. UI must not import Backend runtime code, and the environments do not share an installed dependency tree.

## Normative contract

[`app-bridge.openapi.yaml`](./app-bridge.openapi.yaml) is the **single normative wire contract** for Alpha 1.0.001. It defines the paths, methods, query parameters, request and response JSON, statuses, SSE event, payload version, and version-freeze rules. The rendered type tables in Environment docs are implementation references and must not define a competing contract.

The frozen surface consists of:

- `GET /api/projects` and `GET /api/project?name=...`
- `POST /api/project` with mutually exclusive Control Flow and StageMap request branches
- `GET /api/project/updates` with `project-update` SSE notifications; UI then refetches the snapshot
- `GET /api/annotations?project=...` and `POST /api/annotations` for reading the current set and toggling a solution

MCP is an Agent ↔ Backend protocol and is outside this contract. `modelVersion: 4` identifies the current Flow/StageMap payload shape; it is not the Alpha release version or an App Bridge protocol version. Package versions are also separate.

During Alpha 1.0.001, changes to routes, methods, wire fields, requiredness, nullability, enums, status codes, SSE event names, or notification/refetch semantics require a new three-digit suffix chosen by the main agent. Changing the `Alpha 1.0` prefix requires explicit user instruction. Internal fixes are allowed while preserving wire behavior.

```controlled-flow
declare bridge App

  out plain({{AppPayload}})
  in plain({{AppPayload}})
```
