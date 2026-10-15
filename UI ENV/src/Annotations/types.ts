/**
 * Annotations Domain local types.
 * Server-side annotation facts come from the App Bridge SourceAnnotationViewDTO.
 * This Domain owns only transient UI state and view-models.
 */
import type {
  SourceAnnotationViewDTO,
} from "@/shared/bridge/appBridge";
import type { RefObject } from "react";
import type { SourceAnnotationNavigationTarget, WorkspaceProject } from "@/Context/model";

/** Public composition input supplied by Layout; source facts stay in App Bridge. */
export type AnnotationWorkspaceInput = {
  projectName: string;
  projectSnapshot: (Pick<WorkspaceProject, "name"> & { sourceRevision?: string }) | null;
  rootRef: RefObject<HTMLDivElement | null>;
  revealAnnotation: (target: SourceAnnotationNavigationTarget) => void;
};

export type AnnotationOffset = {
  x: number;
  y: number;
};

export type AnnotationCardSize = {
  width: number;
  height: number;
};

/** Aggregate shape of the component's local state; only offsets are persisted. */
export type AnnotationsViewState = {
  project: string;
  view: SourceAnnotationViewDTO | null;
  selectedAnnotationKey: string | null;
  offsets: Record<string, AnnotationOffset>;
  cardSizes: Record<string, AnnotationCardSize>;
  geometryVersion: number;
  readError: string | null;
  writeError: string | null;
  isWriting: boolean;
  staleRevision: string | null;
};
