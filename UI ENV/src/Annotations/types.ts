/**
 * Annotations Domain local types.
 * Server-side annotation facts come from the App Bridge SourceAnnotationViewDTO.
 * This Domain owns only transient UI state and view-models.
 */
import type {
  SourceAnnotationViewDTO,
} from "@/shared/bridge/appBridge";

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
