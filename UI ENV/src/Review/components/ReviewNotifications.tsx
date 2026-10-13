"use client";
import {ProjectTypes} from "./ProjectTypes";
import {ProjectOverviewCard} from "@/Documents/components/ProjectOverviewCard";
import {TestsTree} from "@/Documents/components/TestsTree";
import {useEffect,useRef,useState} from "react";
import type {ReviewProps} from "../ReviewWorkspace";
type WorkspaceNotice = { kind: "error" | "warn"; text: string };

function WorkspaceDiagnostics({ notices, project, onDocsFocus, focus }: { notices: WorkspaceNotice[] } & Pick<ReviewProps,"project"|"onDocsFocus"|"focus">) {
  const [activeKind, setActiveKind] = useState<WorkspaceNotice["kind"] | "overview" | "tests" | "types">(notices.some(n => n.kind === "error") ? "error" : "warn");
  const [expanded, setExpanded] = useState(true);
  const [size, setSize] = useState<{width:number;height:number} | null>(null);
  const [typeTarget, setTypeTarget] = useState<{envName:string;name:string;revision:number} | null>(null);
  const sizing = useRef<{x:number;y:number;width:number;height:number;left:number;top:number} | null>(null);
  useEffect(() => {
    const reveal=(event:Event)=>{const target=(event as CustomEvent<{envName:string;name:string}>).detail;
      if(!project?.environments.some(env=>env.name===target.envName && env.types?.[target.name]))return;
      setTypeTarget({...target,revision:Date.now()});setActiveKind("types");setExpanded(true);
    };
    window.addEventListener("workspace-type-reveal",reveal);
    return ()=>window.removeEventListener("workspace-type-reveal",reveal);
  },[project]);
  const [position, setPosition] = useState<{x: number; y: number} | null>(null);
  const panel = useRef<HTMLElement>(null);
  const dragged = useRef(false);
  const drag = useRef<{x: number; y: number; left: number; top: number} | null>(null);
  const clampPosition = (x: number, y: number) => {
    const box = panel.current?.getBoundingClientRect();
    return {x: Math.max(0, Math.min(x, window.innerWidth - (box?.width || 460))), y: Math.max(0, Math.min(y, window.innerHeight - (box?.height || 100)))};
  };
  useEffect(() => {
    const resize = () => setPosition(current => current ? clampPosition(current.x, current.y) : null);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const visible = notices.filter(item => item.kind === activeKind);
  const labels = {overview: "项目概览", tests: "测试", types:"类型", error: "错误", warn: "警告"};
  return (
    <section ref={panel} style={{...(position ? {left: position.x, top: position.y, right: "auto"} : {}),...(size ? {width:size.width,height:expanded ? size.height : "auto",maxHeight:"calc(100vh - 12px)"} : {})}} className={`workspace-diagnostics workspace-diagnostics-${activeKind}`} role="status" aria-live="polite" aria-label="项目浮动窗口">
      <div className="workspace-diagnostics-tabs" role="tablist" aria-label="浮动窗口页签"
        onPointerDown={event=>{if(event.button!==0)return;dragged.current=false;const box=panel.current!.getBoundingClientRect();drag.current={x:event.clientX,y:event.clientY,left:box.left,top:box.top};}}
        onPointerMove={event=>{const origin=drag.current;if(!origin)return;if(!dragged.current && Math.hypot(event.clientX-origin.x,event.clientY-origin.y)<4)return;dragged.current=true;event.currentTarget.setPointerCapture(event.pointerId);setPosition(clampPosition(origin.left+event.clientX-origin.x,origin.top+event.clientY-origin.y));}}
        onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}
        onClickCapture={event=>{if(dragged.current){event.preventDefault();event.stopPropagation();dragged.current=false;}}}>
        {(["overview", "error", "warn", "tests", "types"] as const).map(kind => <button key={kind} type="button" role="tab" aria-selected={activeKind === kind} className={activeKind === kind ? "is-active" : ""} onClick={() => {setExpanded(value=>activeKind===kind ? !value : true);setActiveKind(kind);}}>
          <span>{labels[kind]}</span>{kind === "overview" || kind === "tests" || kind === "types" ? null : <span className="workspace-diagnostics-count">{notices.filter(item => item.kind === kind).length}</span>}
        </button>)}

      </div>
      {expanded ? <div className="workspace-diagnostics-body" role="tabpanel">
        {activeKind === "overview" ? <ProjectOverviewCard doc={project?.projectDoc || null} types={Object.assign({},...(project?.environments || []).map(env=>env.types || {}))}/> : activeKind === "types" ? <ProjectTypes project={project} focus={focus} onDocsFocus={target=>{setTypeTarget(null);onDocsFocus(target);}} target={typeTarget}/> : activeKind === "tests" ? <TestsTree node={project?.testTree} focus={focus} onNavigate={onDocsFocus}/> : visible.length ? <ul>{visible.map((item, index) => <li key={`${item.text}:${index}`}>{item.text}</li>)}</ul> : <p>没有{labels[activeKind]}</p>}
      </div> : null}
      {expanded ? <div className="workspace-diagnostics-resize" role="separator" aria-label="调整浮动窗口大小"
        onPointerDown={event=>{if(event.button!==0)return;event.preventDefault();const box=panel.current!.getBoundingClientRect();setPosition({x:box.left,y:box.top});sizing.current={x:event.clientX,y:event.clientY,width:box.width,height:box.height,left:box.left,top:box.top};event.currentTarget.setPointerCapture(event.pointerId);}}
        onPointerMove={event=>{const origin=sizing.current;if(!origin)return;setSize({width:Math.max(Math.min(320,window.innerWidth-origin.left),Math.min(origin.width+event.clientX-origin.x,window.innerWidth-origin.left)),height:Math.max(Math.min(160,window.innerHeight-origin.top),Math.min(origin.height+event.clientY-origin.y,window.innerHeight-origin.top))});}}
        onPointerUp={()=>{sizing.current=null;}} onPointerCancel={()=>{sizing.current=null;}}/> : null}
    </section>
  );
}

export function ReviewNotifications({project,onDocsFocus,focus}:ReviewProps) {
  const notices:WorkspaceNotice[]=[...(project?.errors || []).map(text=>({kind:"error" as const,text})),...(project?.warnings || []).map(text=>({kind:"warn" as const,text}))];
  return <WorkspaceDiagnostics notices={notices} project={project} focus={focus} onDocsFocus={onDocsFocus}/>;
}
