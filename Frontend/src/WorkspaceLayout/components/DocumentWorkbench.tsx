"use client";
import { OwnedTests } from "../../ProjectTestView/components/OwnedTests";
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode,type RefObject} from "react";
import {useDocumentFocus} from "../navigation/useDocumentFocus";
import { focusToken, readFeatureFocus, writeFeatureFocus, type FeatureFocus, type FocusInput } from "../navigation/focusModel";
import {useFocusPresentation} from "../navigation/useFocusPresentation";
import {useWorkbenchScrollEdges} from "../useWorkbenchScrollEdges";
import {useProjectWorkspace} from "../useProjectWorkspace";
import {EnvironmentPanel,DomainPanel} from "../../ProjectExplorer/components/EnvironmentPanel";
import {ProjectGraphView} from "../../ProjectExplorer/components/ProjectGraphView";
import {InterfaceFeatureDetails} from "../../ProjectExplorer/components/InterfaceFeatureDetails";
import {DataDetails} from "../../ProjectExplorer/components/DataDetails";
import {FeatureDetails} from "../../ProjectExplorer/components/FeatureDetails";
import {FeaturePrototypePanel} from "../../ProjectExplorer/components/FeaturePrototypePanel";
import {ProjectDockBar} from "../../ProjectExplorer/components/ProjectDockBar";
import {SourceReader} from "../../ProjectExplorer/components/SourceReader";
import type {LocalProjectOption,SuperworkData,SuperworkFeature,SuperworkInterface} from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import {WorkspaceLayoutProvider} from "../workspace/WorkspaceLayout";
import {WorkspaceLayoutTree, type SplitDefinition} from "../../shared/workspaceSplit";
import {WORKBENCH_LAYOUT_TREE} from "../../shared/workbenchLayoutTree";
import {colorsForDomains} from "../../ProjectExplorer/displayModel";
import { DiagnosticsConsolePanel } from "./DiagnosticsConsolePanel";
import { ProjectWorkflowOverlay } from "./ProjectWorkflowOverlay";
import { RoadmapPanel } from "./RoadmapPanel";
import type { CurrentVersionDocumentReference, CurrentVersionTask } from "../../../../Backend/src/ProjectData/roadmapContract";
import type { ProjectDocumentComparisonSnapshot } from "../../../../Backend/src/ProjectData/projectDocumentComparison";
import type { CurrentTestStatus } from "../../../../Backend/src/ProjectValidation/testRunContract";
import { deriveTestStatusIndicators } from "../../ProjectTestView/testPresentation";
import { compareEntity } from "../../ProjectExplorer/documentComparison";
type Props={initialProjects:LocalProjectOption[];initialListError?:string};
type FeatureSelection={domainId:string;entityType:"Data"|"Feature"|"Interface";featureId:string};
function DomainContentFrame({ containerRef, scopeKey, heading }: { containerRef: RefObject<HTMLDivElement | null>; scopeKey: string; heading: ReactNode }) {
  const [frame, setFrame] = useState<{ headingTop: number; headingBottom: number; headingRight: number } | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const domain = container.querySelector<HTMLElement>(".workbench-domain-column .domain-design-distribution[data-distribution-level='Domain']");
    const middlePane = container.querySelector<HTMLElement>(".workbench-middle");
    const selectionHeader = container.querySelector<HTMLElement>(".workbench-domain-column__header");
    let animation = 0;
    const measure = () => {
      if (!domain || !middlePane || !selectionHeader) {
        setFrame(null);
        return;
      }
      const bounds = container.getBoundingClientRect();
      const m = middlePane.getBoundingClientRect();
      const h = selectionHeader.getBoundingClientRect();
      if (!m.width || !m.height || !h.width || !h.height) {
        setFrame(null);
        return;
      }
      const headingTop = Math.min(h.top, domain.getBoundingClientRect().top) - bounds.top + 9.5;
      const headingBottom = Math.max(8, bounds.bottom - h.bottom + 8);
      const headingRight = Math.max(8, bounds.right - m.right + 12);
      setFrame(current => current?.headingTop === headingTop && current.headingBottom === headingBottom && current.headingRight === headingRight ? current : { headingTop, headingBottom, headingRight });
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
    scheduleMeasure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(animation);
    };
  }, [containerRef, scopeKey]);

  return frame ? <div className="domain-content-heading-stack" style={{top:frame.headingTop,bottom:frame.headingBottom,right:frame.headingRight}}>{heading}</div> : null;
}

export function DocumentWorkbench({initialProjects,initialListError=""}:Props) {
  return <WorkspaceLayoutProvider><DocumentWorkbenchContent initialProjects={initialProjects} initialListError={initialListError}/></WorkspaceLayoutProvider>;
}

function DocumentWorkbenchContent({initialProjects,initialListError=""}:Props) {
  const workspace=useProjectWorkspace(initialProjects,initialListError);
  const payload=workspace.project;
  const [testStatusState,setTestStatusState]=useState<{projectKey:string;status:CurrentTestStatus|null}|null>(null);
  useEffect(()=>{
    const projectKey=workspace.selected;
    if(!projectKey) return;
    const controller=new AbortController();
    void fetch("/api/test-runs/current?"+new URLSearchParams({projectKey}),{signal:controller.signal})
      .then(response=>{if(!response.ok)throw new Error("测试状态读取失败");return response.json() as Promise<CurrentTestStatus>;})
      .then(value=>{if(!controller.signal.aborted)setTestStatusState({projectKey,status:value});})
      .catch(()=>{if(!controller.signal.aborted)setTestStatusState({projectKey,status:null});});
    return ()=>controller.abort();
  },[workspace.selected,workspace.testRunsRevision]);
  const testStatus=workspace.selected&&testStatusState?.projectKey===workspace.selected?testStatusState.status:null;
  const scopedEnvironments=useMemo(()=>payload?.environments ?? [],[payload?.environments]);
  const featureTestIndicators=useMemo(()=>testStatus
    ? deriveTestStatusIndicators(testStatus.ownedTests??[],testStatus.cases,scopedEnvironments)
    : {features:new Map(),domains:new Map(),environments:new Map()},[scopedEnvironments,testStatus]);
  const navigation=useDocumentFocus(workspace.selected,scopedEnvironments,Boolean(payload));
  const [openFeatures,setOpenFeatures]=useState<FeatureFocus[]>([]);
  const [selectedSourceId,setSelectedSourceId]=useState("");
  const [selectedSourceLine,setSelectedSourceLine]=useState<number|null>(null);
  const [selectedFeatureSelection,setSelectedFeatureSelection]=useState<FeatureSelection|null>(null);
  const [selectedExternalInterface,setSelectedExternalInterface]=useState<{externalEnvironmentId:string;interfaceId:string}|null>(null);
  const [taskFocus, setTaskFocus] = useState<{ projectKey: string; id: string; title: string } | null>(null);
  const [taskReaderTarget, setTaskReaderTarget] = useState<HTMLDivElement | null>(null);
  const focusedTask = taskFocus?.projectKey === workspace.selected ? taskFocus : null;
  const [selectedPlanVersion,setSelectedPlanVersion]=useState<{projectKey:string;value:string}>({projectKey:"",value:"current"});
  const [projectWorkflowProjectKey,setProjectWorkflowProjectKey]=useState<string|null>(null);
  const [projectWorkflowBounds,setProjectWorkflowBounds]=useState<{top:number;left:number;width:number;height:number}|null>(null);
  const [projectWorkflowToggleBounds,setProjectWorkflowToggleBounds]=useState<{top:number;left:number;width:number;height:number}|null>(null);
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
  const [readerMode,setReaderMode]=useState<"details"|"tests"|"prototype">("details");
  const rootRef=useRef<HTMLDivElement>(null),mainSplitRef=useRef<HTMLDivElement>(null);
  const [toolbarActionsTarget,setToolbarActionsTarget]=useState<HTMLDivElement|null>(null);
  const [toolbarVersionTarget,setToolbarVersionTarget]=useState<HTMLDivElement|null>(null);
  const projectWorkflowOpen=projectWorkflowProjectKey===workspace.selected&&Boolean(workspace.selected);
  const closeProjectWorkflow=useCallback(()=>setProjectWorkflowProjectKey(null),[]);
  const toggleProjectWorkflow=useCallback(()=>setProjectWorkflowProjectKey(current=>current===workspace.selected?null:workspace.selected),[workspace.selected]);
  useLayoutEffect(()=>{
    const root=rootRef.current;
    if(!root)return;
    let animation=0;
    const measure=()=>{
      const anchor=root.querySelector<HTMLElement>(".project-graph__purpose-trigger-anchor");
      if(!anchor){setProjectWorkflowToggleBounds(current=>current?null:current);return;}
      const rootBounds=root.getBoundingClientRect();
      const anchorBounds=anchor.getBoundingClientRect();
      const next={top:anchorBounds.top-rootBounds.top,left:anchorBounds.left-rootBounds.left,width:anchorBounds.width,height:anchorBounds.height};
      setProjectWorkflowToggleBounds(current=>current&&Object.keys(next).every(key=>current[key as keyof typeof next]===next[key as keyof typeof next])?current:next);
    };
    const schedule=()=>{cancelAnimationFrame(animation);animation=requestAnimationFrame(measure);};
    const observer=new ResizeObserver(schedule);
    observer.observe(root);
    if(mainSplitRef.current)observer.observe(mainSplitRef.current);
    const anchor=root.querySelector<HTMLElement>(".project-graph__purpose-trigger-anchor");
    if(anchor)observer.observe(anchor);
    window.addEventListener("resize",schedule);
    window.addEventListener("scroll",schedule,true);
    measure();
    return()=>{observer.disconnect();cancelAnimationFrame(animation);window.removeEventListener("resize",schedule);window.removeEventListener("scroll",schedule,true);};
  },[workspace.selected,payload?.project.name,navigation.documentView.activeName,navigation.documentView.sectionId]);
  useEffect(()=>{
    const url=new URL(window.location.href);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The initial Focus is restored from the browser URL.
    setSelectedSourceId(url.searchParams.get("source") || "");
    const readerMode=url.searchParams.get("reader");
    if(readerMode==="details"||readerMode==="tests"||readerMode==="prototype")setReaderMode(readerMode);
    else if(readerMode){
      url.searchParams.set("reader","details");
      window.history.replaceState(null,"",url.pathname+url.search);
    }
    const sourceLine=Number(url.searchParams.get("sourceLine"));
    setSelectedSourceLine(Number.isSafeInteger(sourceLine)&&sourceLine>0?sourceLine:null);
  },[]);
  const setReaderModeInUrl=useCallback((mode:"details"|"tests"|"prototype")=>{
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
  useLayoutEffect(()=>{
    if(!projectWorkflowOpen)return;
    const root=rootRef.current;
    const split=mainSplitRef.current;
    const middle=split?.querySelector<HTMLElement>(".workbench-middle");
    if(!root||!split||!middle)return;
    const measure=()=>{
      const rootBounds=root.getBoundingClientRect();
      const splitBounds=split.getBoundingClientRect();
      const middleBounds=middle.getBoundingClientRect();
      const next={top:splitBounds.top-rootBounds.top,left:splitBounds.left-rootBounds.left,width:middleBounds.right-splitBounds.left,height:splitBounds.height};
      setProjectWorkflowBounds(current=>current&&Object.keys(next).every(key=>current[key as keyof typeof next]===next[key as keyof typeof next])?current:next);
    };
    const observer=new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(split);
    observer.observe(middle);
    measure();
    return()=>observer.disconnect();
  },[projectWorkflowOpen,workspace.selected]);
  const clearReaderFocus=useCallback(()=>{setTaskFocus(null);setSelectedSourceId("");setSelectedSourceLine(null);setSelectedFeatureSelection(null);setSelectedExternalInterface(null);const url=new URL(window.location.href);url.searchParams.delete("source");url.searchParams.delete("sourceLine");window.history.replaceState(null,"",url.pathname+url.search);},[]);
  useFocusPresentation(rootRef,navigation.focus);useWorkbenchScrollEdges(rootRef);
  const view=navigation.documentView;
  const onDocsFocus=(target:FocusInput)=>{
    setTaskFocus(null);
    setSelectedExternalInterface(null);
    const sameDomain=target.envName===view.activeName&&(target.domain||"")===view.sectionId;
    if(!sameDomain){
      if(openFeatures.length)setFeatureFocusInUrl([]);
      setSelectedSourceId("");setSelectedFeatureSelection(null);
      const url=new URL(window.location.href);url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);
    }
    if (target.interface) setSelectedFeatureSelection(null);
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
  const externalInterfaceRecord=selectedExternalInterface
    ? payload?.project.projectGraph.externalEnvironments.find(item=>item.id===selectedExternalInterface.externalEnvironmentId)?.interfaces?.find(item=>item.id===selectedExternalInterface.interfaceId)
    : undefined;
  const externalInterfaceEntry=externalInterfaceRecord ? {...externalInterfaceRecord,scope:"external" as const} : undefined;
  const testOwner = domain && (selection?.entityType === "Feature" && featureEntry
    ? { kind: "feature" as const, domainId: domain.id, id: featureEntry.id }
    : externalInterfaceRecord && selectedExternalInterface
      ? { kind: "interface" as const, externalEnvironmentId: selectedExternalInterface.externalEnvironmentId, id: externalInterfaceRecord.id }
      : (!selection || selection.entityType === "Interface") && interfaceEntry
        ? { kind: "interface" as const, domainId: domain.id, id: interfaceEntry.id }
      : undefined);
  const ownerKey = (owner: typeof testOwner) => owner
    ? `${owner.kind}:${owner.id}:${"externalEnvironmentId" in owner ? owner.externalEnvironmentId : owner.domainId}`
    : "";
  const currentTestOwners = testStatus?.ownedTests ?? [];
  const hasOwnedTests = Boolean(testOwner && currentTestOwners.some(test => ownerKey(test.owner) === ownerKey(testOwner)));
  const previousDataEntry=previousDomain?.data.find(item=>item.id===(selection?.entityType==="Data"?selection.featureId:focusedFeatureId));
  const previousFeatureEntry=previousDomain?.features.find(item=>item.id===(selection?.entityType==="Feature"?selection.featureId:focusedFeatureId));
  const previousInterfaceEntry=previousDomain?.interfaces.find(item=>item.id===(selection?.entityType==="Interface"?selection.featureId:view.interfaceId));
  const currentReaderFeature:SuperworkData|SuperworkFeature|undefined=selection?.entityType==="Data"?(dataEntry||previousDataEntry):selection?.entityType==="Feature"?(featureEntry||previousFeatureEntry):!selection?dataEntry||featureEntry||previousDataEntry||previousFeatureEntry:undefined;
  const previousReaderFeature:SuperworkData|SuperworkFeature|undefined=selection?.entityType==="Data"?previousDataEntry:selection?.entityType==="Feature"?previousFeatureEntry:!selection?previousDataEntry||previousFeatureEntry:undefined;
  const currentReaderInterface:SuperworkInterface|undefined=externalInterfaceEntry || (selection?.entityType==="Interface"?(interfaceEntry||previousInterfaceEntry):!selection?interfaceEntry||previousInterfaceEntry:undefined);
  const previousExternalInterfaceRecord=comparisonEnabled&&selectedExternalInterface
    ? previousSnapshot?.project.projectGraph.externalEnvironments.find(item=>item.id===selectedExternalInterface.externalEnvironmentId)?.interfaces?.find(item=>item.id===selectedExternalInterface.interfaceId)
    : undefined;
  const previousReaderInterface=previousExternalInterfaceRecord ? {...previousExternalInterfaceRecord,scope:"external" as const} : previousInterfaceEntry;
  const selectedSourcePath=currentSourceFiles.find(sourcePath=>focusToken("s",sourcePath)===selectedSourceId)||"";
  const readerModeAvailable: boolean | null = focusedTask
    ? readerMode === "details"
    : readerMode === "details"
      ? true
      : readerMode === "tests"
        ? testStatusState?.projectKey === workspace.selected ? hasOwnedTests : null
        : selection?.entityType === "Feature" && currentReaderFeature && "prototype" in currentReaderFeature
          ? Boolean(currentReaderFeature.prototype)
          : false;
  const activeReaderMode = readerModeAvailable === true ? readerMode : "details";
  useEffect(() => {
    if (readerMode !== "details" && readerModeAvailable === false) setReaderModeInUrl("details");
  }, [readerMode, readerModeAvailable, setReaderModeInUrl]);
  const detailChange=comparisonEnabled?(currentReaderInterface?compareEntity(currentReaderInterface,previousReaderInterface):currentReaderFeature?compareEntity(dataEntry||featureEntry,previousDataEntry||previousFeatureEntry):undefined):undefined;
  const readerFocusLabel=focusedTask?.title||currentReaderInterface?.title||currentReaderFeature?.title||selectedSourcePath||"";
  const selectSourceFile=(sourcePath:string|null,line?:number|null,selection:FeatureSelection|null=null,showSource=false)=>{setTaskFocus(null);setSelectedFeatureSelection(selection);const id=sourcePath?focusToken("s",sourcePath):"";
    if(showSource)setReaderModeInUrl("details");
    setSelectedSourceId(id);
    const selectedLine=Number.isSafeInteger(line)&&Number(line)>0?Number(line):null;
    setSelectedSourceLine(selectedLine);
    const url=new URL(window.location.href);
    if(id)url.searchParams.set("source",id);else url.searchParams.delete("source");
    if(id&&selectedLine)url.searchParams.set("sourceLine",String(selectedLine));else url.searchParams.delete("sourceLine");
    window.history.replaceState(null,"",url.pathname+url.search);
  };
  const selectFeatureDetails=(selection:FeatureSelection,fallback?:{path:string;line:number}|null)=>{
    setTaskFocus(null);
    const feature=selection.entityType==="Feature"?scopedEnvironments.flatMap(item=>item.domains).find(item=>item.id===selection.domainId)?.features.find(item=>item.id===selection.featureId):undefined;
    if(readerMode==="prototype"&&feature?.prototype) { /* Keep the prototype tab when changing between Features that have prototypes. */ }
    else if(readerMode!=="tests")setReaderModeInUrl("details");
    if(fallback)selectSourceFile(fallback.path,fallback.line,selection);
    else {setSelectedFeatureSelection(selection);setSelectedSourceId("");setSelectedSourceLine(null);}
  };
  const selectTask = (task: CurrentVersionTask) => {
    clearReaderFocus();
    if (openFeatures.length) setFeatureFocusInUrl([]);
    if (view.interfaceId) navigation.setDocsFocus({ envName: view.activeName, domain: view.sectionId });
    setTaskFocus({ projectKey: workspace.selected, id: task.id, title: task.title });
    setReaderModeInUrl("details");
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
    : <main className="workbench-panel docs-workspace"><EnvironmentPanel projectKey={workspace.selected} projectGraph={projectGraph} environments={scopedEnvironments} previousEnvironments={previousEnvironments} comparisonActive={comparisonEnabled} view={view} onDocsFocus={onDocsFocus} onSelectExternalInterface={(externalEnvironmentId, interfaceId)=>{
      const external=projectGraph.externalEnvironments.find(item=>item.id===externalEnvironmentId);
      const contract=external?.interfaces.find(item=>item.id===interfaceId);
      const caller=contract?.callers[0];
      const callerDomain=caller&&projectGraph.domains.find(item=>item.id===caller.domainId);
      const callerEnvironment=callerDomain&&projectGraph.environments.find(item=>item.id===callerDomain.environmentId);
      if(callerDomain&&callerEnvironment){onDocsFocus({envName:callerEnvironment.name,domain:callerDomain.name});setSelectedFeatureSelection(null);setSelectedExternalInterface({externalEnvironmentId,interfaceId});setReaderModeInUrl("details");}
    }} testIndicators={featureTestIndicators}/></main>;
  const domainPanelProps={projectGraph,environments:scopedEnvironments,previousEnvironments,comparisonActive:comparisonEnabled,view,onDocsFocus,testIndicators:featureTestIndicators,onSelectSourceFile:(domainName:string,path:string)=>{onDocsFocus({envName:view.activeName,domain:domainName});selectSourceFile(path,null,null,true);},openFeatures,selectedEntity:selectedFeatureSelection,onOpenFeaturesChange:setFeatureFocusInUrl,onSelectFeature:(domainId:string,entityType:"Data"|"Feature",feature:SuperworkData|SuperworkFeature)=>{selectFeatureDetails({domainId,entityType,featureId:feature.id});},onSelectInterface:(domainId:string,feature:SuperworkInterface)=>{selectFeatureDetails({domainId,entityType:"Interface",featureId:feature.id});}};
  const projectToolbar=<div className="workbench-task-toolbar workbench-global-toolbar" role="toolbar" aria-label="项目工具栏">
    <ProjectDockBar projects={workspace.projects} selected={workspace.selected} loading={workspace.loading} listError={workspace.projectListError} onSelect={name=>{clearReaderFocus();setFeatureFocusInUrl([]);void workspace.requestProjectSnapshot(name);}}/>
    <div className="workbench-global-toolbar-actions" ref={setToolbarActionsTarget}>
      <div className="workbench-global-toolbar-version-slot" ref={setToolbarVersionTarget}/>
      <DiagnosticsConsolePanel errors={activeErrors} warnings={activeWarnings}/>
    </div>
  </div>;
  const readerPane = <section className="workbench-card workbench-reader-pane" aria-label="文档阅读器">
    <section className="workbench-interface-reading" aria-label="阅读器">
      <div className="workbench-reading-tabs" role="tablist" aria-label="阅读器内容类型">
        <button type="button" role="tab" id="workbench-reading-tab-details" aria-controls="workbench-reading-panel" aria-selected={activeReaderMode==="details"} className={`workbench-reading-tab${activeReaderMode==="details"?" is-active":""}`} onClick={()=>setReaderModeInUrl("details")}><span aria-hidden="true">¶</span>详情</button>
        {!focusedTask && testStatusState?.projectKey === workspace.selected && hasOwnedTests ? <button type="button" role="tab" id="workbench-reading-tab-tests" aria-controls="workbench-reading-panel" aria-selected={activeReaderMode==="tests"} className={`workbench-reading-tab${activeReaderMode==="tests"?" is-active":""}`} onClick={()=>setReaderModeInUrl("tests")}>测试</button> : null}
        {!focusedTask && selection?.entityType==="Feature"&&currentReaderFeature&&"prototype" in currentReaderFeature&&currentReaderFeature.prototype?<button type="button" role="tab" id="workbench-reading-tab-prototype" aria-controls="workbench-reading-panel" aria-selected={activeReaderMode==="prototype"} className={`workbench-reading-tab workbench-reading-tab--prototype${activeReaderMode==="prototype"?" is-active":""}`} onClick={()=>setReaderModeInUrl("prototype")}><span aria-hidden="true">★</span>原型</button>:null}
        {readerFocusLabel?<span className="workbench-reading-focus" title={`当前阅读焦点：${readerFocusLabel}`}><span>关于</span><span className="workbench-reading-focus__label">{readerFocusLabel}</span></span>:null}
      </div>
      <div className="workbench-reading-panel" id="workbench-reading-panel" role="tabpanel" aria-labelledby={`workbench-reading-tab-${activeReaderMode}`}>
        {focusedTask ? <div className="workbench-task-reader" ref={setTaskReaderTarget}/> : activeReaderMode==="tests"
          ? testOwner
            ? <OwnedTests key={workspace.selected} projectKey={workspace.selected} owner={testOwner} revision={workspace.testRunsRevision}/>
            : <p className="workbench-empty">选择 Feature 或 Interface 查看测试</p>
          : activeReaderMode==="prototype"
            ? selection?.entityType==="Feature"&&currentReaderFeature&&"sections" in currentReaderFeature&&"prototype" in currentReaderFeature
              ? <FeaturePrototypePanel feature={currentReaderFeature} domainId={selection.domainId} previousFeature={comparisonEnabled&&previousReaderFeature&&"sections" in previousReaderFeature?previousReaderFeature:undefined} comparisonActive={comparisonEnabled}/>
              : <p className="workbench-empty">所选 Feature 没有原型实验</p>
          : activeReaderMode==="details"
            ? selectedSourcePath
              ? <SourceReader refreshKey={workspace.liveRevision} currentSourceFiles={currentSourceFiles} selectedFilePath={selectedSourcePath} sourceProject={workspace.selected} readCurrentSource targetSourceLine={selectedSourceLine}/>
              : externalInterfaceEntry||selection?.entityType==="Interface"||(!selection&&view.interfaceId)
              ? currentReaderInterface?<InterfaceFeatureDetails feature={currentReaderInterface} previousFeature={comparisonEnabled?previousReaderInterface:undefined} comparisonActive={comparisonEnabled} change={detailChange}/>:<p className="workbench-empty">找不到所选 Interface</p>
              : selection?.entityType==="Data"||(!selection&&!!dataEntry)
                ? currentReaderFeature&&"fields" in currentReaderFeature?<DataDetails data={currentReaderFeature} previousData={comparisonEnabled&&previousReaderFeature&&"fields" in previousReaderFeature?previousReaderFeature:undefined} comparisonActive={comparisonEnabled} change={detailChange}/>:<p className="workbench-empty">找不到所选 Data</p>
                : selection?.entityType==="Feature"
                  ? currentReaderFeature&&"sections" in currentReaderFeature?<FeatureDetails feature={currentReaderFeature} previousFeature={comparisonEnabled&&previousReaderFeature&&"sections" in previousReaderFeature?previousReaderFeature:undefined} comparisonActive={comparisonEnabled} change={detailChange}/>:<p className="workbench-empty">找不到所选 Feature</p>
                  : <p className="workbench-empty">选择任务、Feature 或 Interface 查看详情</p>
          : null
        }
      </div>
    </section>
  </section>;
  const renderRegion = (id: string, nestedLayout: SplitDefinition | null): ReactNode => {
    switch (id) {
      case "visualData": return <section className="workbench-card workbench-left" aria-label="展示数据">
        {workspace.error ? <p role="alert" className="workbench-error">{workspace.error}{workspace.retryable ? " · 正在自动重试" : ""}</p> : null}
        {projectGraph && nestedLayout ? <WorkspaceLayoutTree definition={nestedLayout} splitProps={{environmentColumn:{className:"workbench-left-content"}}} renderRegion={(region) => region === "projectSummary"
        ? <section className="workbench-project-summary workbench-project-summary--main" aria-label="项目图"><section className="workbench-environment-diagram workbench-environment-diagram--project" aria-label="项目图"><ProjectGraphView projectKey={workspace.selected} graph={projectGraph} projectPurpose={payload!.project.purposeMarkdown} workflows={payload!.project.workflows} previousProjectPurpose={previousSnapshot?.project.purposeMarkdown} comparisonActive={comparisonEnabled} onSelectEnvironment={envName => onDocsFocus({ envName })}/></section></section>
          : region === "environment" ? environmentContent : null}/>
          : <div className="workbench-left-content">{environmentContent}</div>}
      </section>;
      case "domainContent": return <section className="workbench-card workbench-middle workbench-domain-column" aria-label="Domain 内容">
        <header className="workbench-domain-column__header"><DomainPanel {...domainPanelProps} part="selector"/></header>
        <main className="workbench-panel docs-workspace"><DomainPanel {...domainPanelProps} part="content" layoutDefinition={nestedLayout ?? undefined}/></main>
      </section>;
      case "rightWorkspace": return <section className="workbench-right-workspace" aria-label="项目与文档工作区">
        <header className="workbench-global-toolbar-row">{projectToolbar}</header>
        <section className="workbench-card workbench-primary-pane" aria-label="项目与文档">{nestedLayout ? <WorkspaceLayoutTree definition={nestedLayout} splitProps={{roadmapReaderSections:{className:"workbench-primary-pane__content",style:{"--domain-accent":domainAccent} as CSSProperties}}} renderRegion={region => region === "roadmap"
          ? <section className="workbench-roadmap-pane" aria-label="项目里程">
            {workspace.selected
              ? <RoadmapPanel key={workspace.selected} projectKey={workspace.selected} projectId={payload?.project.id||workspace.selected} projectName={payload?.project.name||selectedProjectName} environments={scopedEnvironments.map(({id,name})=>({id,name}))} externalEnvironments={payload?.project.projectGraph.externalEnvironments} domains={scopedEnvironments.flatMap(environment=>environment.domains)} roadmapRevision={workspace.roadmapRevision} testRunsRevision={workspace.testRunsRevision} onOpenDocument={openRelatedDocument} comparisonEnabled={comparisonEnabled} comparisonLoading={documentComparison.projectKey===workspace.selected&&documentComparison.targetVersion===activePlanVersion&&documentComparison.loading} comparisonTag={documentComparison.projectKey===workspace.selected?documentComparison.tag:""} comparisonError={documentComparison.projectKey===workspace.selected?documentComparison.error:""} onToggleComparison={()=>void toggleDocumentComparison()} onSelectedVersionChange={value=>{setTaskFocus(null);setSelectedPlanVersion({projectKey:workspace.selected,value});}} readerTaskId={focusedTask?.id} readerTarget={focusedTask ? taskReaderTarget : null} onSelectTask={selectTask} toolbarActionsTarget={toolbarActionsTarget} toolbarVersionTarget={toolbarVersionTarget}/>
              : <p className="workbench-empty">选择项目以查看项目里程和当前 Plan</p>}
          </section>
          : region === "documentReader" ? readerPane : null}/>:null}</section>
      </section>;
      default: throw new Error(`Unknown workbench region: ${id}`);
    }
  };
  return <div ref={rootRef} className="workbench-root"><WorkspaceLayoutTree definition={WORKBENCH_LAYOUT_TREE} splitProps={{workspaceShell:{className:"workbench-split",containerRef:mainSplitRef,style:{"--domain-accent":domainAccent} as CSSProperties,overlay:<DomainContentFrame containerRef={mainSplitRef} scopeKey={`${payload?.project.name}:${view.activeName}:${view.sectionId}`} heading={<DomainPanel {...domainPanelProps} part="polygonHeading"/>}/>}}} renderRegion={renderRegion}/>{projectWorkflowToggleBounds&&payload?.project?<button type="button" className="project-graph__purpose-trigger" style={projectWorkflowToggleBounds} aria-label={projectWorkflowOpen?"关闭项目说明":"打开项目说明"} aria-expanded={projectWorkflowOpen} onClick={toggleProjectWorkflow}>{projectWorkflowOpen?"关闭":"项目说明"}</button>:null}{projectWorkflowOpen&&projectWorkflowBounds&&payload?.project?<ProjectWorkflowOverlay projectName={payload.project.name} purposeMarkdown={payload.project.purposeMarkdown} workflows={payload.project.workflows} style={projectWorkflowBounds} onClose={closeProjectWorkflow}/>:null}</div>;
}
