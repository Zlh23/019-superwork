"use client";

import { createElement } from "react";
import type * as React from "react";
import { AnnotationWorkspace } from "./components/AnnotationWorkspace";
import type { AnnotationWorkspaceInput } from "./types";

export type { AnnotationWorkspaceInput } from "./types";

/** Public Annotations Domain renderer for Layout composition. */
export function renderAnnotations(input: AnnotationWorkspaceInput): React.ReactElement {
  return createElement(AnnotationWorkspace, {
    project: input.projectName,
    projectSnapshot: input.projectSnapshot,
    rootRef: input.rootRef,
    onRevealAnnotation: input.revealAnnotation,
  });
}
