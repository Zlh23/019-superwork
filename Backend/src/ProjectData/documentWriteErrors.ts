export class DocumentConflictError extends Error {
  readonly code = "REVISION_CONFLICT";
  constructor(message: string, readonly currentRevision: string) {
    super(message);
    this.name = "DocumentConflictError";
  }
}

export class DocumentValidationError extends Error {
  readonly code = "VALIDATION_ERROR";
  constructor(message: string) {
    super(message);
    this.name = "DocumentValidationError";
  }
}

export class DocumentPathError extends Error {
  readonly code = "PATH_ERROR";
  constructor(message: string) {
    super(message);
    this.name = "DocumentPathError";
  }
}

export class DocumentCommitError extends Error {
  readonly code = "COMMIT_FAILED";
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = "DocumentCommitError";
  }
}
