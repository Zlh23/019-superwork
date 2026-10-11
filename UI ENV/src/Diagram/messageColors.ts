import type { ActorCenter } from "./scene/types";
import type { SequenceMessageRole } from "../shared/bridge/Compiler/flow/types";

export function colorForMessage(
  role: SequenceMessageRole,
  fromActor: ActorCenter | null,
  toActor: ActorCenter | null,
): string {
  if (role === "annotate") return "#9aa4b2";
  if (role === "request") return (toActor && toActor.color) || "#c4b5a0";
  if (role === "sub") {
    return (
      (toActor && !toActor.isLink && toActor.color) ||
      (toActor && toActor.color) ||
      ""
    );
  }
  if (role === "return" || role === "payload") {
    return (
      (fromActor && !fromActor.isLink && fromActor.color) ||
      (fromActor && fromActor.color) ||
      ""
    );
  }
  return (
    (toActor && !toActor.isLink && toActor.color) ||
    (toActor && toActor.color) ||
    ""
  );
}
