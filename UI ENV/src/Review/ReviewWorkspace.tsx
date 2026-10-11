"use client";
import {useMemo, type RefObject} from "react";
import type {WorkspaceProject, FocusInput, AnnotationNavigationTarget} from "@/Context/model";
import {AnnotationWorkspace} from "./components/AnnotationWorkspace";
import {ReviewNotifications} from "./components/ReviewNotifications";
export type ReviewProps = {
  focus?:import("@/Context/model").WorkspaceFocus | null;
  projectName:string; project:WorkspaceProject | null; rootRef:RefObject<HTMLDivElement | null>;
  onDocsFocus:(focus:FocusInput)=>void; onStageSelect:(stage:string)=>void;
  onAnnotationNavigate:(target:AnnotationNavigationTarget)=>void;
};
export function ReviewWorkspace(props:ReviewProps) {
  const domainAliases = useMemo(() => {
    const names = new Set(props.project?.environments.find(env=>env.name === "UI ENV")?.parts.domains.map(domain=>domain.name));
    return Object.fromEntries([["Annotation","Review"]].filter(([oldName,newName])=>!names.has(oldName) && names.has(newName)));
  }, [props.project]);
  return <><AnnotationWorkspace domainAliases={domainAliases} project={props.projectName} rootRef={props.rootRef} onNavigate={target=>props.onAnnotationNavigate({...target,envName:target.environment || ""})} />
    <ReviewNotifications key={props.projectName} {...props} /></>;
}
