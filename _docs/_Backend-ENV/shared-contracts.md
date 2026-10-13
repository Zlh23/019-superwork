# Backend Shared Contracts

`Backend ENV/src/shared/` is a small set of public, stateless/request-scoped infrastructure contracts used by more than one Backend Domain. A shared file is not automatically public: only the functions listed here may be imported across Domains. Domain-specific rules, data models, and workflows must stay with their owning Domain.

## Request-local compilation file snapshot

Implementation: `Backend ENV/src/shared/compilationFiles.cjs`.

### Public operations

- `withCompilationFiles(operation)` executes a synchronous operation in an `AsyncLocalStorage` scope. Nested calls in the same async context reuse that scope. The scope is request/call-local and is discarded after the outer operation returns or throws.
- `readCompilationFile(file, encoding = "utf8")` reads the requested file. UTF-8 reads within a `withCompilationFiles()` scope are cached by resolved absolute path for that scope; other encodings and reads outside a scope go directly to `fs.readFileSync`.

### Allowed consumers

Workspace, ProjectDocuments, and FileRules may use this contract to share one consistent on-disk snapshot during a project read/validation operation. Compiler may use it only if its documented operation explicitly reads project files; current Compiler compilation should receive source from Workspace and should not access project files.

Gateway and DesignReview must not use this contract to read arbitrary project documents. Callers must not retain the scope's content or cache across requests.

## Controlled Flow text primitives

Implementation: `Backend ENV/src/shared/controlledFlowText.cjs`.

### Public operations

- `extractFlow(source)` returns the body of the first `controlled-flow` fenced block, or `null` if none exists.
- `splitIndent(raw)` expands tabs to two spaces, removes a trailing carriage return, and returns indentation depth plus trimmed content.

These are pure text primitives shared by ProjectDocuments assembly and Compiler parsing. They do not parse Flow syntax, own semantic rules, read files, or expose a cross-Domain callback.

## Boundary rule

Cross-Domain imports from `shared` are allowed only for the operations and consumers declared above. Adding a shared helper requires evidence of the same stable responsibility in more than one Domain; it must not be used to route around a Domain public Interface or move a Domain-owned rule into a generic utility.
