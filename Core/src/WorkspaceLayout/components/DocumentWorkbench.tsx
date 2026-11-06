"use client";
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode,type RefObject} from "react";
import {useDocumentFocus} from "@/WorkspaceLayout/navigation/useDocumentFocus";
import type {FocusInput} from "@/WorkspaceLayout/navigation/model";
import {useFocusPresentation} from "@/WorkspaceLayout/navigation/useFocusPresentation";
import {useWorkbenchScrollEdges} from "@/WorkspaceLayout/useWorkbenchScrollEdges";
import {useProjectWorkspace} from "@/ProjectData/useProjectWorkspace";
import {EnvironmentPanel,DomainPanel} from "@/ProjectExplorer/components/EnvironmentPanel";
import {ProjectGraphView} from "@/ProjectExplorer/components/ProjectGraphView";
import {InterfaceFeatureDetails} from "@/ProjectExplorer/components/InterfaceFeatureDetails";
import {DataDetails} from "@/ProjectExplorer/components/DataDetails";
import {FeatureDetails} from "@/ProjectExplorer/components/FeatureDetails";
import {readFeatureFocus,writeFeatureFocus,type FeatureFocus} from "@/WorkspaceLayout/featureFocus";
import {buildSourceTree,SourceTree} from "@/ProjectExplorer/components/SourceTree";
import {ProjectDockBar} from "@/ProjectExplorer/components/ProjectDockBar";
import {SourceReader} from "@/ProjectExplorer/components/SourceReader";
import {focusToken} from "@/WorkspaceLayout/navigation/focusToken";
import type {LocalProjectOption,SuperworkData,SuperworkFeature,SuperworkInterface} from "@/ProjectData/localWorkspaceContract";
import {WorkspaceLayoutProvider} from "@/WorkspaceLayout/workspace/WorkspaceLayout";
import {WorkspaceSplit} from "@/shared/workspaceSplit";
import {colorsForDomains} from "@/ProjectExplorer/domainColors";
import { DiagnosticsConsolePanel } from "@/WorkspaceLayout/components/DiagnosticsConsolePanel";
import { RoadmapPanel } from "@/WorkspaceLayout/components/RoadmapPanel";
import { ProjectAgentSettingsWindow } from "@/WorkspaceLayout/components/ProjectAgentSettingsWindow";
import type { CurrentVersionDocumentReference } from "@/ProjectData/roadmapContract";
import type { ProjectDocumentComparisonSnapshot } from "@/ProjectData/projectDocumentComparison";
import { compareEntity } from "@/ProjectExplorer/documentComparison";
type Props={initialProjects:LocalProjectOption[];initialListError?:string};
type FeatureSelection={domainId:string;entityType:"Data"|"Feature"|"Interface";featureId:string};
function DomainContentFrame({ containerRef, scopeKey, heading }: { containerRef: RefObject<HTMLDivElement | null>; scopeKey: string; heading: ReactNode }) {
  const [frame, setFrame] = useState<{ points: string; color: string; headingTop: number; headingBottom: number; headingRight: number } | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const domain = container.querySelector<HTMLElement>(".workbench-selection-page .domain-design-distribution[data-distribution-level='Domain']");
    const middlePane = container.querySelector<HTMLElement>(".workbench-middle");
    const selectionHeader = container.querySelector<HTMLElement>(".workbench-selection-page > .workspace-split__header-row");
    const framedInterfaceArea = container.querySelector<HTMLElement>(".workbench-interface-selector");
    const sourcePanel = container.querySelector<HTMLElement>(".workbench-source-panel");
    let animation = 0;
    const measure = () => {
      if (!domain || !middlePane || !selectionHeader || !framedInterfaceArea) {
        setFrame(null);
        return;
      }
      const bounds = container.getBoundingClientRect();
      const d = domain.getBoundingClientRect();
      const m = middlePane.getBoundingClientRect();
      const h = selectionHeader.getBoundingClientRect();
      const s = framedInterfaceArea.getBoundingClientRect();
      selectionHeader.style.setProperty("--selection-header-height", `${h.height}px`);
      framedInterfaceArea.style.setProperty("--domain-interface-lift", `${h.height}px`);
      sourcePanel?.style.setProperty("--domain-interface-lift", `${h.height}px`);
      if (!d.width || !d.height || !m.width || !m.height || !h.width || !h.height || !s.width || !s.height) {
        setFrame(null);
        return;
      }
      const left = d.left - bounds.left + 0.5;
      // Anchor the frame to the shared selector/file header. The content pane starts
      // below this row, but the original outer frame has always reached its top edge.
      const top = Math.min(h.top, d.top) - bounds.top + 0.5;
      const middleLeft = m.left - bounds.left + 0.5;
      const sourceRight = s.right - bounds.left - 0.5;
      const middleRight = m.right - bounds.left - 0.5;
      const domainTop = d.top - bounds.top + 0.5;
      const sourceBottom = s.bottom - bounds.top - 0.5;
      const bottom = Math.min(bounds.height, Math.max(d.bottom, m.bottom) - bounds.top) - 0.5;
      const points = chamferPolygon([
        { x: middleLeft, y: top },
        { x: sourceRight, y: top },
        { x: sourceRight, y: sourceBottom },
        { x: middleRight, y: sourceBottom },
        { x: middleRight, y: bottom },
        { x: left, y: bottom },
        { x: left, y: domainTop },
        { x: middleLeft, y: domainTop },
      ], 8);
      const color = getComputedStyle(domain).getPropertyValue("--domain-accent").trim() || "#59677a";
      const headingTop = top + 9;
      const headingBottom = Math.max(8, bounds.bottom - h.bottom + 8);
      // Put the Domain marker on the vertical boundary between its content and
      // the Interface column. The Interface selector rises into the transparent
      // shared-header area while its controls occupy only the source column.
      const headingRight = Math.max(8, bounds.right - m.right + 12);
      setFrame(current => current?.points === points && current.color === color && current.headingTop === headingTop && current.headingBottom === headingBottom && current.headingRight === headingRight ? current : { points, color, headingTop, headingBottom, headingRight });
    };
    const scheduleMeasure = () => {
      cancelAnimationFrame(animation);
      animation = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(container);
    if (domain) observer.observe(domain);
    if (middlePane) observer.observe(middlePane);
    if (selectionHeader) observer.observe(selectionHeader);
    if (framedInterfaceArea) observer.observe(framedInterfaceArea);
    scheduleMeasure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(animation);
    };
  }, [containerRef, scopeKey]);

  return frame ? <>
    <svg className="domain-content-frame" aria-hidden="true">
      <polygon points={frame.points} fill="none" stroke={frame.color} strokeWidth="1" strokeLinejoin="miter" />
    </svg>
    <div className="domain-content-heading-stack" style={{top:frame.headingTop,bottom:frame.headingBottom,right:frame.headingRight}}>{heading}</div>
  </> : null;
}

type Point = { x: number; y: number };

function chamferPolygon(vertices: Point[], radius: number): string {
  const unique = vertices.filter((point, index) => {
    const next = vertices[(index + 1) % vertices.length];
    return Math.hypot(next.x - point.x, next.y - point.y) > 0.01;
  });
  const corners = unique.filter((point, index) => {
    const previous = unique[(index + unique.length - 1) % unique.length];
    const next = unique[(index + 1) % unique.length];
    const cross = (point.x - previous.x) * (next.y - point.y) - (point.y - previous.y) * (next.x - point.x);
    return Math.abs(cross) > 0.01;
  });
  return corners.flatMap((point, index) => {
    const previous = corners[(index + corners.length - 1) % corners.length];
    const next = corners[(index + 1) % corners.length];
    const previousLength = Math.hypot(previous.x - point.x, previous.y - point.y);
    const nextLength = Math.hypot(next.x - point.x, next.y - point.y);
    const inset = Math.min(radius, previousLength / 2, nextLength / 2);
    return [
      { x: point.x + (previous.x - point.x) / previousLength * inset, y: point.y + (previous.y - point.y) / previousLength * inset },
      { x: point.x + (next.x - point.x) / nextLength * inset, y: point.y + (next.y - point.y) / nextLength * inset },
    ];
  }).map(point => `${point.x},${point.y}`).join(" ");
}

export function DocumentWorkbench({initialProjects,initialListError=""}:Props) {
  return <WorkspaceLayoutProvider><DocumentWorkbenchContent initialProjects={initialProjects} initialListError={initialListError}/></WorkspaceLayoutProvider>;
}

function DocumentWorkbenchContent({initialProjects,initialListError=""}:Props) {
  const workspace=useProjectWorkspace(initialProjects,initialListError);
  const [agentSettingsOpen,setAgentSettingsOpen]=useState(false);
  const payload=workspace.project;
  const scopedEnvironments=payload?.environments || [];
  const navigation=useDocumentFocus(workspace.selected,scopedEnvironments,Boolean(payload));
  const [openFeatures,setOpenFeatures]=useState<FeatureFocus[]>([]);
  const [selectedSourceId,setSelectedSourceId]=useState("");
  const [selectedSourceLine,setSelectedSourceLine]=useState<number|null>(null);
  const [selectedFeatureSelection,setSelectedFeatureSelection]=useState<FeatureSelection|null>(null);
  const [selectedPlanVersion,setSelectedPlanVersion]=useState<{projectKey:string;value:string}>({projectKey:"",value:"current"});
  const activePlanVersion=selectedPlanVersion.projectKey===workspace.selected?selectedPlanVersion.value:"current";
  const [documentComparison,setDocumentComparison]=useState<{projectKey:string;targetVersion:string;enabled:boolean;loading:boolean;tag:string;snapshot:ProjectDocumentComparisonSnapshot|null;error:string}>({projectKey:"",targetVersion:"current",enabled:false,loading:false,tag:"",snapshot:null,error:""});
  const comparisonEnabled=documentComparison.projectKey===workspace.selected&&documentComparison.targetVersion===activePlanVersion&&documentComparison.enabled;
  const previousEnvironments=comparisonEnabled?documentComparison.snapshot?.environments||[]:[];
  const toggleDocumentComparison=useCallback(async()=>{
    if(comparisonEnabled){setDocumentComparison(state=>({...state,enabled:false}));return;}
    if(documentComparison.projectKey===workspace.selected&&documentComparison.targetVersion===activePlanVersion&&documentComparison.snapshot){setDocumentComparison(state=>({...state,enabled:true,error:""}));return;}
    const projectKey=workspace.selected;
    if(!projectKey)return;
    setDocumentComparison({projectKey,targetVersion:activePlanVersion,enabled:false,loading:true,tag:"",snapshot:null,error:""});
    try{
      const params=new URLSearchParams({projectKey});
      if(activePlanVersion.startsWith("tag:"))params.set("tag",activePlanVersion.slice(4));
      const response=await fetch(`/api/project/document-comparison?${params}`,{cache:"no-store"});
      const body=await response.json() as {previous?:ProjectDocumentComparisonSnapshot;error?:string};
      if(!response.ok||!body.previous)throw new Error(body.error||"读取上一版本文档失败");
      setDocumentComparison({projectKey,targetVersion:activePlanVersion,enabled:true,loading:false,tag:body.previous.tag,snapshot:body.previous,error:""});
    }catch(error){
      setDocumentComparison({projectKey,targetVersion:activePlanVersion,enabled:false,loading:false,tag:"",snapshot:null,error:error instanceof Error?error.message:"读取版本文档失败"});
    }
  },[activePlanVersion,comparisonEnabled,documentComparison.projectKey,documentComparison.snapshot,documentComparison.targetVersion,workspace.selected]);
  useEffect(()=>{
    if(documentComparison.projectKey&&documentComparison.projectKey!==workspace.selected){
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Comparison snapshots are scoped to the selected project.
      setDocumentComparison({projectKey:workspace.selected,targetVersion:"current",enabled:false,loading:false,tag:"",snapshot:null,error:""});
    }
  },[documentComparison.projectKey,workspace.selected]);
  const [readerMode,setReaderMode]=useState<"details"|"source">("details");
  const rootRef=useRef<HTMLDivElement>(null),mainSplitRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const url=new URL(window.location.href);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The initial Focus is restored from the browser URL.
    setSelectedSourceId(url.searchParams.get("source") || "");
    const readerMode=url.searchParams.get("reader");
    if(readerMode==="source"||readerMode==="details")setReaderMode(readerMode);
    else if(readerMode){
      url.searchParams.set("reader","details");
      window.history.replaceState(null,"",url.pathname+url.search);
    }
    const sourceLine=Number(url.searchParams.get("sourceLine"));
    setSelectedSourceLine(Number.isSafeInteger(sourceLine)&&sourceLine>0?sourceLine:null);
  },[]);
  const setReaderModeInUrl=useCallback((mode:"details"|"source")=>{
    setReaderMode(mode);
    const url=new URL(window.location.href);
    url.searchParams.set("reader",mode);
    window.history.replaceState(null,"",url.pathname+url.search);
  },[]);
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Feature expansion is external URL state on initial load.
    setOpenFeatures(readFeatureFocus(window.location.search));
  },[]);
  const setFeatureFocusInUrl=useCallback((features:FeatureFocus[])=>{
    setOpenFeatures(features);
    const url=new URL(window.location.href);
    writeFeatureFocus(url,features);
    window.history.replaceState(null,"",url.pathname+url.search);
  },[]);
  const clearReaderFocus=useCallback(()=>{setSelectedSourceId("");setSelectedSourceLine(null);setSelectedFeatureSelection(null);const url=new URL(window.location.href);url.searchParams.delete("source");url.searchParams.delete("sourceLine");window.history.replaceState(null,"",url.pathname+url.search);},[]);
  useFocusPresentation(rootRef,navigation.focus);useWorkbenchScrollEdges(rootRef);
  const view=navigation.documentView;
  const onDocsFocus=(target:FocusInput)=>{
    const sameDomain=target.envName===view.activeName&&(target.domain||"")===view.sectionId;
    if(!sameDomain){
      if(openFeatures.length)setFeatureFocusInUrl([]);
      setSelectedSourceId("");setSelectedFeatureSelection(null);
      const url=new URL(window.location.href);url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);
    }
    navigation.setDocsFocus(target);
  };
  const env=scopedEnvironments.find(item=>item.name===view.activeName);
  const domain=env?.domains.find(item=>item.name===view.sectionId);
  const previousSnapshot=comparisonEnabled?documentComparison.snapshot:null;
  const previousEnvironment=previousSnapshot?.environments.find(item=>item.id===env?.id);
  const previousDomain=previousEnvironment?.domains.find(item=>item.id===domain?.id);
  const domainNames=scopedEnvironments.flatMap(item=>item.domains.map(entry=>entry.name));
  const domainAccents=Object.fromEntries((payload?.project.projectGraph.domains||[]).map(item=>[item.name,item.accent]));
  const domainAccent=domain?colorsForDomains(domainNames,domainAccents)[domain.name]:undefined;
  const currentSourceFiles=domain?.sourceInventory.map(source=>source.path) || [];
  const focusedFeatureId=selectedFeatureSelection?.featureId||openFeatures[0]||"";
  const selection=selectedFeatureSelection?.domainId===domain?.id?selectedFeatureSelection:undefined;
  const dataEntry=domain?.data.find(item=>item.id===(selection?.entityType==="Data"?selection.featureId:focusedFeatureId));
  const featureEntry=domain?.features.find(item=>item.id===(selection?.entityType==="Feature"?selection.featureId:focusedFeatureId));
  const interfaceEntry=domain?.interfaces.find(item=>item.id===(selection?.entityType==="Interface"?selection.featureId:view.interfaceId));
  const previousDataEntry=previousDomain?.data.find(item=>item.id===(selection?.entityType==="Data"?selection.featureId:focusedFeatureId));
  const previousFeatureEntry=previousDomain?.features.find(item=>item.id===(selection?.entityType==="Feature"?selection.featureId:focusedFeatureId));
  const previousInterfaceEntry=previousDomain?.interfaces.find(item=>item.id===(selection?.entityType==="Interface"?selection.featureId:view.interfaceId));
  const currentReaderFeature:SuperworkData|SuperworkFeature|undefined=selection?.entityType==="Data"?(dataEntry||previousDataEntry):selection?.entityType==="Feature"?(featureEntry||previousFeatureEntry):!selection?dataEntry||featureEntry||previousDataEntry||previousFeatureEntry:undefined;
  const previousReaderFeature:SuperworkData|SuperworkFeature|undefined=selection?.entityType==="Data"?previousDataEntry:selection?.entityType==="Feature"?previousFeatureEntry:!selection?previousDataEntry||previousFeatureEntry:undefined;
  const currentReaderInterface:SuperworkInterface|undefined=selection?.entityType==="Interface"?(interfaceEntry||previousInterfaceEntry):!selection?interfaceEntry||previousInterfaceEntry:undefined;
  const previousReaderInterface=previousInterfaceEntry;
  const detailChange=comparisonEnabled?(currentReaderInterface?compareEntity(interfaceEntry,previousInterfaceEntry):currentReaderFeature?compareEntity(dataEntry||featureEntry,previousDataEntry||previousFeatureEntry):undefined):undefined;
  const readerSourceFiles=currentSourceFiles;
  const readerFileStats=domain?.sourceInventory||[];
  const selectedSourcePath=currentSourceFiles.find(sourcePath=>focusToken("s",sourcePath)===selectedSourceId)||"";
  const readerFocusLabel=currentReaderInterface?.title||currentReaderFeature?.title||selectedSourcePath||"";
  const selectSourceFile=(sourcePath:string|null,line?:number|null,selection:FeatureSelection|null=null,showSource=false)=>{setSelectedFeatureSelection(selection);const id=sourcePath?focusToken("s",sourcePath):"";
    if(showSource)setReaderModeInUrl("source");
    setSelectedSourceId(id);
    const selectedLine=Number.isSafeInteger(line)&&Number(line)>0?Number(line):null;
    setSelectedSourceLine(selectedLine);
    const url=new URL(window.location.href);
    if(id)url.searchParams.set("source",id);else url.searchParams.delete("source");
    if(id&&selectedLine)url.searchParams.set("sourceLine",String(selectedLine));else url.searchParams.delete("sourceLine");
    window.history.replaceState(null,"",url.pathname+url.search);
  };
  const selectFeatureDetails=(selection:FeatureSelection,fallback?:{path:string;line:number}|null)=>{
    setReaderModeInUrl("details");
    if(fallback)selectSourceFile(fallback.path,fallback.line,selection);
    else {setSelectedFeatureSelection(selection);setSelectedSourceId("");setSelectedSourceLine(null);}
  };
  const openRelatedDocument=(reference:CurrentVersionDocumentReference)=>{
    if(reference.kind==="environment"){
      const environment=scopedEnvironments.find(item=>item.id===reference.id);
      if(!environment)return;
      onDocsFocus({envName:environment.name});
      setFeatureFocusInUrl([]);
      setReaderModeInUrl("details");
      clearReaderFocus();
      return;
    }
    const domainId=reference.kind==="domain"?reference.id:reference.domainId;
    const targetDomain=scopedEnvironments.flatMap(item=>item.domains).find(item=>item.id===domainId);
    const targetEnvironment=targetDomain&&scopedEnvironments.find(item=>item.id===targetDomain.environmentId);
    if(!targetDomain||!targetEnvironment)return;
    onDocsFocus({envName:targetEnvironment.name,domain:targetDomain.name});
    if(reference.kind==="domain"){
      setFeatureFocusInUrl([]);
      setReaderModeInUrl("details");
      clearReaderFocus();
      return;
    }
    const entityType=reference.kind==="data"?"Data":reference.kind==="feature"?"Feature":"Interface";
    selectFeatureDetails({domainId:targetDomain.id,entityType,featureId:reference.id});
  };
  const activeWarnings=payload?.rootWarnings||[];
  const activeErrors=[...new Set([workspace.error,...(payload?.rootErrors||[])].filter(Boolean))];
  const projectGraph=payload?.project.projectGraph;
  const selectedProjectName=workspace.projects.find(project=>project.id===workspace.selected)?.name||workspace.selected;
  const environmentContent=scopedEnvironments.length===0||!projectGraph
    ? <main className="workbench-panel docs-workspace"><p className="workbench-empty">当前项目没有 Environment 文档</p></main>
    : <main className="workbench-panel docs-workspace"><EnvironmentPanel projectGraph={projectGraph} environments={scopedEnvironments} previousEnvironments={previousEnvironments} comparisonActive={comparisonEnabled} view={view} onDocsFocus={onDocsFocus}/></main>;
  const domainPanelProps={projectGraph,environments:scopedEnvironments,previousEnvironments,comparisonActive:comparisonEnabled,view,onDocsFocus,openFeatures,selectedEntity:selectedFeatureSelection,onOpenFeaturesChange:setFeatureFocusInUrl,onSelectFeature:(domainId:string,entityType:"Data"|"Feature",feature:SuperworkData|SuperworkFeature)=>{selectFeatureDetails({domainId,entityType,featureId:feature.id});},onSelectInterface:(domainId:string,feature:SuperworkInterface)=>{selectFeatureDetails({domainId,entityType:"Interface",featureId:feature.id});}};
  return <div ref={rootRef} className="workbench-root">
    <WorkspaceSplit id="workspaceShell" className="workbench-split" containerRef={mainSplitRef} style={{"--domain-accent":domainAccent} as CSSProperties} overlay={<DomainContentFrame containerRef={mainSplitRef} scopeKey={`${payload?.project.name}:${view.activeName}:${view.sectionId}`} heading={<DomainPanel {...domainPanelProps} part="polygonHeading"/>}/> }>
      <section className="workbench-card workbench-roadmap-pane" aria-label="项目里程与当前 Plan">
        {workspace.selected
          ? <RoadmapPanel key={workspace.selected} projectKey={workspace.selected} projectId={payload?.project.id||workspace.selected} projectName={payload?.project.name||selectedProjectName} environments={scopedEnvironments.map(({id,name})=>({id,name}))} domains={scopedEnvironments.flatMap(environment=>environment.domains)} roadmapRevision={workspace.roadmapRevision} testRunsRevision={workspace.testRunsRevision} onOpenDocument={openRelatedDocument} comparisonEnabled={comparisonEnabled} comparisonLoading={documentComparison.projectKey===workspace.selected&&documentComparison.targetVersion===activePlanVersion&&documentComparison.loading} comparisonTag={documentComparison.projectKey===workspace.selected?documentComparison.tag:""} comparisonError={documentComparison.projectKey===workspace.selected?documentComparison.error:""} onToggleComparison={()=>void toggleDocumentComparison()} onSelectedVersionChange={value=>setSelectedPlanVersion({projectKey:workspace.selected,value})} onOpenAgentSettings={()=>setAgentSettingsOpen(true)} taskToolbar={onOpenAgent => <>
              <ProjectDockBar projects={workspace.projects} selected={workspace.selected} loading={workspace.loading} onSelect={name=>{setAgentSettingsOpen(false);clearReaderFocus();setFeatureFocusInUrl([]);void workspace.requestProjectSnapshot(name);}}/>
              <DiagnosticsConsolePanel errors={activeErrors} warnings={activeWarnings}/>
              <button type="button" className="project-agent-trigger" onClick={onOpenAgent} aria-label="Agent 配置">
                Agent
              </button>
            </>}/>
          : <>
            <header className="project-plan-column__header project-plan-roadmap-header">
              <div className="workbench-task-toolbar" role="toolbar" aria-label="项目工具栏">
                <ProjectDockBar projects={workspace.projects} selected={workspace.selected} loading={workspace.loading} listError={workspace.projectListError} onSelect={name=>{setAgentSettingsOpen(false);clearReaderFocus();setFeatureFocusInUrl([]);void workspace.requestProjectSnapshot(name);}}/>
                <DiagnosticsConsolePanel errors={activeErrors} warnings={activeWarnings}/>
                <button type="button" className="project-agent-trigger" onClick={()=>setAgentSettingsOpen(true)} aria-label="Agent 配置">Agent</button>
              </div>
            </header>
            <p className="workbench-empty">选择项目以查看项目里程和当前 Plan</p>
          </>}
      </section>
      <WorkspaceSplit id="mainWorkbench" className="workbench-main-layout">
        <section className="workbench-card workbench-left" aria-label="项目详情与Environment">
          {workspace.error ? <p role="alert" className="workbench-error">{workspace.error}{workspace.retryable ? " · 正在自动重试" : ""}</p> : null}
          {projectGraph ? <WorkspaceSplit id="environmentColumn" className="workbench-left-content">
            <section className="workbench-project-summary workbench-project-summary--main" aria-label="项目详情">
              <section className="workbench-environment-diagram workbench-environment-diagram--project" aria-label="项目图"><ProjectGraphView graph={projectGraph} projectPurpose={payload.project.purposeMarkdown} previousProjectPurpose={previousSnapshot?.project.purposeMarkdown} comparisonActive={comparisonEnabled} onSelectEnvironment={envName => onDocsFocus({ envName })}/></section>
            </section>
            {environmentContent}
          </WorkspaceSplit> : <div className="workbench-left-content">{environmentContent}</div>}
        </section>
      <WorkspaceSplit id="selectionPage" className="workbench-selection-page" headerRow={[
        <DomainPanel key="domain-selector" {...domainPanelProps} part="selector"/>,
        null,
      ]}>
        <section className="workbench-card workbench-middle" aria-label="Domain 内容"><main className="workbench-panel docs-workspace"><DomainPanel {...domainPanelProps} part="content"/></main></section>
        <section className="workbench-card workbench-interface" aria-label="Interface 与源码">
          <WorkspaceSplit id="readerComposition" className="workbench-interface-layout">
            <WorkspaceSplit id="readerTop" className="workbench-reader-top">
              <DomainPanel {...domainPanelProps} part="interfaces"/>
              <section className="workbench-source-panel" aria-label="源码文件">
                <header className="workbench-source-panel__header"><span>源码文件</span>{workspace.liveStatus!=="connected"?<span className="workbench-live-status" role="status">{workspace.liveStatus==="reconnecting"?"实时同步中断，正在重连…":"正在连接实时同步…"}</span>:null}</header>
                <aside className="workbench-source-tree">
                  {readerSourceFiles.length ? <SourceTree node={buildSourceTree(readerSourceFiles,new Map(readerFileStats.map(item=>[item.path,item.lineCount])))} maxLines={Math.max(0,...readerFileStats.map(item=>item.lineCount))} selectedPath={selectedSourcePath} onFileSelect={path=>selectSourceFile(path,null,null,true)}/> : <p className="workbench-empty">此 Domain 尚无源码</p>}
                </aside>
              </section>
            </WorkspaceSplit>
            <section className="workbench-interface-reading" aria-label="阅读器">
              <div className="workbench-reading-tabs" role="tablist" aria-label="阅读器内容类型">
                <button type="button" role="tab" id="workbench-reading-tab-details" aria-controls="workbench-reading-panel" aria-selected={readerMode==="details"} className={`workbench-reading-tab${readerMode==="details"?" is-active":""}`} onClick={()=>setReaderModeInUrl("details")}><span aria-hidden="true">¶</span>详情</button>
                <button type="button" role="tab" id="workbench-reading-tab-source" aria-controls="workbench-reading-panel" aria-selected={readerMode==="source"} className={`workbench-reading-tab${readerMode==="source"?" is-active":""}`} onClick={()=>setReaderModeInUrl("source")}><span aria-hidden="true">&lt;/&gt;</span>源码</button>
                {readerFocusLabel?<span className="workbench-reading-focus" title={`当前阅读焦点：${readerFocusLabel}`}><span>关于</span><span className="workbench-reading-focus__label">{readerFocusLabel}</span></span>:null}
              </div>
              <div className="workbench-reading-panel" id="workbench-reading-panel" role="tabpanel" aria-labelledby={readerMode==="details"?"workbench-reading-tab-details":"workbench-reading-tab-source"}>
                {readerMode==="details"
                  ? selection?.entityType==="Interface"||(!selection&&view.interfaceId)
                    ? currentReaderInterface?<InterfaceFeatureDetails feature={currentReaderInterface} previousFeature={comparisonEnabled?previousReaderInterface:undefined} comparisonActive={comparisonEnabled} change={detailChange}/>:<p className="workbench-empty">找不到所选 Interface</p>
                    : selection?.entityType==="Data"||(!selection&&!!dataEntry)
                      ? currentReaderFeature&&"fields" in currentReaderFeature?<DataDetails data={currentReaderFeature} previousData={comparisonEnabled&&previousReaderFeature&&"fields" in previousReaderFeature?previousReaderFeature:undefined} comparisonActive={comparisonEnabled} change={detailChange}/>:<p className="workbench-empty">找不到所选 Data</p>
                      : selection?.entityType==="Feature"
                        ? currentReaderFeature&&"sections" in currentReaderFeature?<FeatureDetails feature={currentReaderFeature} previousFeature={comparisonEnabled&&previousReaderFeature&&"sections" in previousReaderFeature?previousReaderFeature:undefined} comparisonActive={comparisonEnabled} change={detailChange}/>:<p className="workbench-empty">找不到所选 Feature</p>
                        : <p className="workbench-empty">选择 Feature 或 Interface 查看详情</p>
                  : <SourceReader refreshKey={workspace.liveRevision} currentSourceFiles={currentSourceFiles} selectedFilePath={selectedSourcePath} sourceProject={workspace.selected} readCurrentSource targetSourceLine={selectedSourceLine}/>
                }
              </div>
            </section>
          </WorkspaceSplit>
        </section>
      </WorkspaceSplit>
      </WorkspaceSplit>
    </WorkspaceSplit>
    {agentSettingsOpen ? <ProjectAgentSettingsWindow onClose={()=>setAgentSettingsOpen(false)}/> : null}
  </div>;
}
