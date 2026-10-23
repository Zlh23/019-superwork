"use client";
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode,type RefObject} from "react";
import {useContextController} from "@/Context/useContextController";
import type {FocusInput} from "@/Context/model";
import {useContextFocus} from "@/Context/useContextFocus";
import {useDocumentScrollEdges} from "@/Documents/useDocumentScrollEdges";
import {EnvironmentPanel,AspectPanel} from "@/Documents/components/EnvironmentPanel";
import {MarkdownView} from "@/Documents/components/MarkdownView";
import {StateFeatureDetails} from "@/Documents/components/StateFeatureDetails";
import {getFeatureId,readFeatureFocus,writeFeatureFocus,type FeatureFocus} from "@/Context/featureFocus";
import {buildSourceTree,SourceTree} from "@/Documents/components/SourceTree";
import {ProjectDockBar} from "@/Context/ProjectDockBar";
import {WarningFloat} from "@/Layout/components/WarningFloat";
import {VersionComparison, type DemoComparisonDTO} from "@/Layout/components/VersionComparison";
import {VersionedTextDetail} from "@/Layout/components/VersionedTextDetail";
import {VersionHistoryControl} from "@/Documents/components/VersionHistoryControl";
import {TestCaseCard} from "@/Layout/components/TestCaseCard";
import {SourceDiff, useSourceDiffState, type SourceDiffState} from "@/Documents/components/SourceDiff";
import {interfaceMethodName} from "@/Documents/interfaceMethodName";
import {ChangeBadge} from "@/Documents/components/ChangeBadge";
import {countFeatureChanges} from "@/Layout/versionComparison";
const EMPTY_SOURCE_READER_STATE:SourceDiffState={files:[],aspectStatus:"unchanged",addedLines:0,removedLines:0,error:"",loading:false};
import {focusToken} from "@/Context/focusToken";
import type {DesignReading,Feature,HistoricalProjectSnapshotDTO,TestCase,TestOwner} from "@/shared/bridge/appBridge";
import {FloatingPagePreview} from "@/Layout/components/FloatingPagePreview";
import {missingRuntimeConfigurationWarning} from "@/Documents/components/OverviewSectionsView";
import {type FloatingPreviewTarget,type FloatingPreviewWindow} from "@/shared/environmentRuntime";
import {WorkspaceLayoutProvider,WorkspaceSplit} from "@/Layout/workspace/WorkspaceLayout";
import {colorsForAspects,colorsForDomains} from "@/shared/domainColors";
import type {EnvironmentDoc,SourceOwner} from "@/shared/bridge/appBridge";
import { DiagnosticsConsolePanel } from "@/Layout/components/DiagnosticsConsolePanel";
type Props={initialProjects:string[];initialListError?:string};
type CompleteTestCase=TestCase&Required<Pick<TestCase,"scenario"|"input"|"expectedOutput"|"evidence">>;
function hasCompleteTestDetails(test:TestCase):test is CompleteTestCase{
  return typeof test.scenario==="string"&&!!test.scenario.trim()
    &&typeof test.input==="string"&&!!test.input.trim()
    &&typeof test.expectedOutput==="string"&&!!test.expectedOutput.trim()
    &&typeof test.evidence==="string"&&!!test.evidence.trim();
}
function isBackendUnavailableError(error:string){
  return /Backend 服务暂不可用|fetch failed|failed to fetch|ECONNREFUSED|ECONNRESET/i.test(error);
}
function splitInterfaceDetailMarkdown(markdown:string,signature:string){
  const sections:{input:string;output:string;description:string}={input:"",output:"",description:""};
  let active:keyof typeof sections|""="";
  for(const line of markdown.split(/\r?\n/)){
    const heading=line.match(/^##\s+(输入|输出|描述)\s*#*\s*$/u);
    if(heading){active=heading[1]==="输入"?"input":heading[1]==="输出"?"output":"description";continue;}
    const duplicateSignatureHeading=line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/u)?.[1]?.replace(/`/gu,"").trim();
    if(active==="description"&&duplicateSignatureHeading===signature.trim())continue;
    if(active)sections[active]+=(sections[active]?"\n":"")+line;
  }
  for(const key of Object.keys(sections) as Array<keyof typeof sections>)sections[key]=sections[key].trim();
  return sections;
}
function InterfaceFeatureDetails({title,previousTitle,signature,previousSignature,markdown,previousMarkdown,comparisonActive,currentLabel,previousLabel,currentPresent,previousPresent}:{title?:string;previousTitle?:string;signature:string;previousSignature?:string;markdown:string;previousMarkdown?:string;comparisonActive:boolean;currentLabel:string;previousLabel:string;currentPresent:boolean;previousPresent:boolean}){
  const visibleTitle=title||previousTitle||"Interface 详情";
  const visibleSignature=signature||previousSignature||"";
  const titleChanged=comparisonActive&&!!title&&!!previousTitle&&title!==previousTitle;
  const signatureChanged=comparisonActive&&!!signature&&!!previousSignature&&signature!==previousSignature;
  const currentSections=splitInterfaceDetailMarkdown(markdown,signature);
  const previousSections=splitInterfaceDetailMarkdown(previousMarkdown||"",previousSignature||signature);
  const fields:[keyof typeof currentSections,string][]=[["input","输入"],["output","输出"],["description","描述"]];
  return <section className="interface-feature-details" aria-label="Interface 信息">
    <header className="interface-feature-details__header">
      {titleChanged?<div className="interface-feature-details__title is-changed"><del>{previousTitle}</del><h2>{title}</h2></div>:<h2>{visibleTitle}</h2>}
      {signatureChanged?<div className="interface-feature-details__signature is-changed"><del>{previousSignature}</del><code>{signature}</code></div>:visibleSignature?<code className="interface-feature-details__signature">{visibleSignature}</code>:null}
    </header>
    <div className="interface-feature-details__sections">
      {fields.map(([key,label])=>{
        const current=currentSections[key],previous=previousSections[key];
        const changed=comparisonActive&&current!==previous;
        return <section className="interface-feature-details__section" key={key} aria-label={label}>
          <h3>{label}</h3>
          {changed
            ? <VersionedTextDetail currentLabel={currentLabel} previousLabel={previousLabel} currentText={current||null} previousText={previous||null} currentPresent={currentPresent} previousPresent={previousPresent} entityName="Interface" showHeader={false}/>
            : <MarkdownView className="interface-feature-details__markdown" markdown={current||previous||""}/>}
        </section>;
      })}
    </div>
  </section>;
}
function DomainAspectFrame({ containerRef, scopeKey, heading }: { containerRef: RefObject<HTMLDivElement | null>; scopeKey: string; heading: ReactNode }) {
  const [frame, setFrame] = useState<{ points: string; color: string; headingTop: number; headingBottom: number; headingRight: number } | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const domain = container.querySelector<HTMLElement>(".env-domains-slot");
    const aspect = container.querySelector<HTMLElement>(".workbench-middle");
    const selectionHeader = container.querySelector<HTMLElement>(".workbench-selection-page > .workspace-split__header-row");
    const framedInterfaceArea = container.querySelector<HTMLElement>(".workbench-interface-selector");
    let animation = 0;
    const measure = () => {
      if (!domain || !aspect || !selectionHeader || !framedInterfaceArea) {
        setFrame(null);
        return;
      }
      const bounds = container.getBoundingClientRect();
      const d = domain.getBoundingClientRect();
      const a = aspect.getBoundingClientRect();
      const h = selectionHeader.getBoundingClientRect();
      const s = framedInterfaceArea.getBoundingClientRect();
      if (!d.width || !d.height || !a.width || !a.height || !h.width || !h.height || !s.width || !s.height) {
        setFrame(null);
        return;
      }
      const left = d.left - bounds.left + 0.5;
      // Anchor the frame to the shared selector/file header. The content pane starts
      // below this row, but the original outer frame has always reached its top edge.
      const top = Math.min(h.top, d.top) - bounds.top + 0.5;
      const aspectLeft = a.left - bounds.left + 0.5;
      const sourceRight = s.right - bounds.left - 0.5;
      const aspectRight = a.right - bounds.left - 0.5;
      const domainTop = d.top - bounds.top + 0.5;
      const sourceBottom = s.bottom - bounds.top - 0.5;
      const bottom = Math.min(bounds.height, Math.max(d.bottom, a.bottom) - bounds.top) - 0.5;
      const points = chamferPolygon([
        { x: aspectLeft, y: top },
        { x: sourceRight, y: top },
        { x: sourceRight, y: sourceBottom },
        { x: aspectRight, y: sourceBottom },
        { x: aspectRight, y: bottom },
        { x: left, y: bottom },
        { x: left, y: domainTop },
        { x: aspectLeft, y: domainTop },
      ], 8);
      const color = getComputedStyle(domain).getPropertyValue("--domain-accent").trim() || "#59677a";
      const headingTop = top + 9;
      const headingBottom = Math.max(8, bounds.bottom - h.bottom + 8);
      const headingRight = Math.max(8, bounds.right - s.right + 12);
      setFrame(current => current?.points === points && current.color === color && current.headingTop === headingTop && current.headingBottom === headingBottom && current.headingRight === headingRight ? current : { points, color, headingTop, headingBottom, headingRight });
    };
    const scheduleMeasure = () => {
      cancelAnimationFrame(animation);
      animation = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(container);
    if (domain) observer.observe(domain);
    if (aspect) observer.observe(aspect);
    if (selectionHeader) observer.observe(selectionHeader);
    if (framedInterfaceArea) observer.observe(framedInterfaceArea);
    scheduleMeasure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(animation);
    };
  }, [containerRef, scopeKey]);

  return frame ? <>
    <svg className="domain-aspect-frame" aria-hidden="true">
      <polygon points={frame.points} fill="none" stroke={frame.color} strokeWidth="1" strokeLinejoin="miter" />
    </svg>
    <div className="domain-aspect-heading-stack" style={{top:frame.headingTop,bottom:frame.headingBottom,right:frame.headingRight}}>{heading}</div>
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
  const workspace=useContextController(initialProjects);
  const [projects,setProjects]=useState(initialProjects);
  const [projectListError,setProjectListError]=useState(initialListError);
  const [refreshingProjects,setRefreshingProjects]=useState(false);
  const [floatingPreviews,setFloatingPreviews]=useState<FloatingPreviewWindow[]>([]);
  const [openFeatures,setOpenFeatures]=useState<FeatureFocus[]>([]);
  const [comparisonTag,setComparisonTag]=useState("");
  const [demoComparisonTag,setDemoComparisonTag]=useState("");
  const [comparisonLoading,setComparisonLoading]=useState(false);
  const [historyProject,setHistoryProject]=useState<HistoricalProjectSnapshotDTO|null>(null);
  const [demoComparison,setDemoComparison]=useState<DemoComparisonDTO|null>(null);
  const [comparisonFocus,setComparisonFocus]=useState<FocusInput|null>(null);
  const [selectedSourceId,setSelectedSourceId]=useState("");
  const [selectedSourceLine,setSelectedSourceLine]=useState<number|null>(null);
  const [selectedSourceOwner,setSelectedSourceOwner]=useState<SourceOwner|null>(null);
  const [readerMode,setReaderMode]=useState<"details"|"source"|"tests">("details");
  const nextPreviewId=useRef(1);
  const rootRef=useRef<HTMLDivElement>(null),mainSplitRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const tag=new URL(window.location.href).searchParams.get("compareTag") || "";
    const url=new URL(window.location.href);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The initial Focus is restored from the browser URL.
    setSelectedSourceId(url.searchParams.get("source") || "");
    const readerMode=url.searchParams.get("reader");
    if(readerMode==="source"||readerMode==="details"||readerMode==="tests")setReaderMode(readerMode);
    const sourceLine=Number(url.searchParams.get("sourceLine"));
    setSelectedSourceLine(Number.isSafeInteger(sourceLine)&&sourceLine>0?sourceLine:null);
    let changedUrl=false;
    if(url.searchParams.has("demoFrom")){url.searchParams.delete("demoFrom");changedUrl=true;}
    if(url.searchParams.has("demoTo")){url.searchParams.delete("demoTo");changedUrl=true;}
    if(changedUrl)window.history.replaceState(null,"",url.pathname+url.search);
    if(tag){
      setComparisonTag(tag);
    }
    const demoTag=url.searchParams.get("demoCompareTag") || "";
    if(demoTag){
      setDemoComparisonTag(demoTag);
    }
  },[]);
  const setReaderModeInUrl=useCallback((mode:"details"|"source"|"tests")=>{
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
  const setComparisonTagInUrl=useCallback((tag:string)=>{
    const url=new URL(window.location.href);
    if(tag)url.searchParams.set("compareTag",tag);else url.searchParams.delete("compareTag");
    window.history.replaceState(null,"",url.pathname+url.search);
    setComparisonTag(tag);
  },[]);
  const setDemoComparisonTagInUrl=useCallback((tag:string)=>{
    const url=new URL(window.location.href);
    if(tag)url.searchParams.set("demoCompareTag",tag);else url.searchParams.delete("demoCompareTag");
    window.history.replaceState(null,"",url.pathname+url.search);
    setDemoComparisonTag(tag);
  },[]);
  const resetComparisonState=useCallback(()=>{
    setComparisonTagInUrl("");
    setDemoComparisonTagInUrl("");
    setHistoryProject(null);
    setDemoComparison(null);
    setComparisonFocus(null);
    setSelectedSourceId("");setSelectedSourceOwner(null);
    const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);
  },[setComparisonTagInUrl,setDemoComparisonTagInUrl]);
  const handleHistoryProjectChange=useCallback((project:HistoricalProjectSnapshotDTO|null)=>{
    setHistoryProject(project);
  },[]);
  const handleDemoComparisonChange=useCallback((comparison:DemoComparisonDTO|null)=>setDemoComparison(comparison),[]);
  useContextFocus(rootRef,workspace.focus);useDocumentScrollEdges(rootRef);
  const payload=workspace.project;
  const scopedEnvironments=payload?.environments.filter((item:EnvironmentDoc)=>item.scope===workspace.workbenchView) || [];
  const activeHistoryProject=workspace.workbenchView==="main"?historyProject:null;
  const historicalEnvironments=activeHistoryProject?.environments.filter((item:EnvironmentDoc)=>item.scope===workspace.workbenchView) || [];
  const view=comparisonFocus ? {activeName:comparisonFocus.envName,sectionId:comparisonFocus.domain || "",ifaceSig:comparisonFocus.interface || "",designTab:comparisonFocus.internalFile || ""} : workspace.documentView;
  const onDocsFocus=(target:FocusInput)=>{
    const sameAspect=target.envName===view.activeName&&(target.domain||"")===view.sectionId&&(target.internalFile||"")===view.designTab;
    if(!sameAspect){
      if(openFeatures.length)setFeatureFocusInUrl([]);
      setSelectedSourceId("");setSelectedSourceOwner(null);
      const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);
    }
    const targetEnv=scopedEnvironments.find(item=>item.name===target.envName);
    const targetDomain=targetEnv?.parts.domains.find(item=>item.name===target.domain);
    const targetAspect=targetDomain?.documents?.find(item=>`__document__:${item.path}`===target.internalFile);
    const targetInterface=targetAspect?.reading?.featureGroups.find(group=>group.title==="Interface")?.features.some(item=>item.summary===target.interface);
    const currentHasTarget=!!targetEnv&&(!target.domain||!!targetDomain)&&(!target.internalFile||!!targetAspect)&&(!target.interface||targetInterface);
    if(activeHistoryProject&&!currentHasTarget){setComparisonFocus(target);return;}
    setComparisonFocus(null);
    workspace.setDocsFocus(target);
  };
  const env=scopedEnvironments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const selectedAspectPath=view.designTab.replace(/^__document__:/,"");
  const aspect=selectedAspectPath?domain?.documents?.find(item=>item.path===selectedAspectPath):domain?.documents?.[0];
  const previousEnv=historicalEnvironments.find(item=>item.name===view.activeName);
  const previousDomain=previousEnv?.parts.domains.find(item=>item.name===view.sectionId);
  const previousAspect=selectedAspectPath?previousDomain?.documents?.find(item=>item.path===selectedAspectPath):previousDomain?.documents?.find(item=>item.path===aspect?.path) || previousDomain?.documents?.[0];
  const activeEnv=env||previousEnv,activeDomain=domain||previousDomain,activeAspect=aspect||previousAspect;
  const domainNames=[...scopedEnvironments,...historicalEnvironments].flatMap(item=>item.parts.domains.map(entry=>entry.name));
  const domainAccent=activeDomain?colorsForDomains(domainNames)[activeDomain.name]:undefined;
  const domainColors=colorsForDomains(domainNames);
  const sourceAspectDisplay=Object.fromEntries([...(payload?.environments||[]),...historicalEnvironments].flatMap(environment=>environment.parts.domains.flatMap(sourceDomain=>{const aspectColors=colorsForAspects((sourceDomain.documents||[]).map(document=>document.aspect));return (sourceDomain.documents||[]).map(document=>[document.path,{domain:sourceDomain.name,aspect:document.aspect,color:domainColors[sourceDomain.name]||"var(--color-domain-fallback)",aspectColor:aspectColors[document.aspect]}]);})));
  const currentVersionLabel=payload?.projectVersionLabel || "当前版本";
  const previousVersionLabel=activeHistoryProject?.tag || "历史版本";
  const currentSourceFiles=aspect?.resolvedImplementationFiles || [];
  const previousSourceFiles=previousAspect?.resolvedImplementationFiles || [];
  const activeAspectPath=activeEnv&&activeDomain&&activeAspect?`${activeEnv.name}.${activeDomain.name}.${activeAspect.aspect}`:"";
  const readerInterfaceSignature=selectedSourceOwner?(selectedSourceOwner.kind==="interface"?selectedSourceOwner.signature:""):view.ifaceSig;
  const interfaceTitlePairs=[...historicalEnvironments,...(payload?.environments||[])].flatMap(environment=>environment.parts.domains.flatMap(sourceDomain=>(sourceDomain.documents||[]).flatMap(document=>{
    const features=document.reading?.featureGroups.find(group=>group.title==="Interface")?.features||[];
    return features.map(feature=>[JSON.stringify([document.path,feature.summary]),feature.title||interfaceMethodName(feature.summary)] as const);
  })));
  const interfaceTitles=Object.fromEntries(interfaceTitlePairs);
  const findInterfaceFeature=(reading?:DesignReading):Feature|undefined=>reading?.featureGroups.find(group=>group.title==="Interface")?.features.find(feature=>feature.summary===readerInterfaceSignature);
  const currentReaderInterface=findInterfaceFeature(aspect?.reading);
  const previousReaderInterface=findInterfaceFeature(previousAspect?.reading);
  const featureOwner=selectedSourceOwner?.kind==="feature"&&selectedSourceOwner.aspect===activeAspectPath?selectedSourceOwner:undefined;
  const findFocusedFeature=(reading?:DesignReading):Feature|undefined=>{
    if(!reading||readerInterfaceSignature)return undefined;
    for(const group of reading.featureGroups){
      const match=group.features.find(feature=>featureOwner?group.title===featureOwner.groupTitle&&feature.summary===featureOwner.featureSummary:getFeatureId(feature.summary)===openFeatures[0]);
      if(match)return match;
    }
    return undefined;
  };
  const currentReaderFeature=findFocusedFeature(aspect?.reading);
  const previousReaderFeature=findFocusedFeature(previousAspect?.reading);
  const readerTestOwner:TestOwner|undefined=readerInterfaceSignature&&activeAspectPath
    ?{kind:"feature",aspect:activeAspectPath,groupTitle:"Interface",featureSummary:readerInterfaceSignature}
    :featureOwner
      ?{kind:"feature",aspect:featureOwner.aspect,groupTitle:featureOwner.groupTitle,featureSummary:featureOwner.featureSummary}
      :currentReaderFeature&&activeAspectPath
        ?{kind:"feature",aspect:activeAspectPath,groupTitle:aspect?.reading?.featureGroups.find(group=>group.features.includes(currentReaderFeature))?.title||"",featureSummary:currentReaderFeature.summary}
        :undefined;
  const focusedTests=readerTestOwner?Object.entries(payload?.testOwnership||{}).flatMap(([path,record])=>record.claims.filter(claim=>claim.owner.kind==="feature"&&claim.owner.aspect===readerTestOwner.aspect&&claim.owner.groupTitle===readerTestOwner.groupTitle&&claim.owner.featureSummary===readerTestOwner.featureSummary).flatMap(claim=>claim.tests.map(test=>({path,...test,sha256:record.sha256})))):[];
  const completeFocusedTests:Array<TestCase&Required<Pick<TestCase,"scenario"|"input"|"expectedOutput"|"evidence">>&{path:string;sha256:string}>=focusedTests.flatMap(test=>{
    if(!hasCompleteTestDetails(test))return [];
    return [{...test,scenario:test.scenario,input:test.input,expectedOutput:test.expectedOutput,evidence:test.evidence}];
  });
  const incompleteFocusedTestCount=focusedTests.length-completeFocusedTests.length;
  const featureMarkdown=(feature:Feature|undefined)=>{
    if(!feature)return "";
    const lines=feature.descriptionMarkdown.replace(/\r\n?/g,"\n").split("\n");
    const heading=lines[0]?.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/)?.[1]?.replace(/`/g,"").trim();
    return heading===feature.summary.trim()?lines.slice(1).join("\n").trimStart():feature.descriptionMarkdown;
  };
  const currentInterfaceMarkdown=featureMarkdown(currentReaderInterface);
  const previousInterfaceMarkdown=featureMarkdown(previousReaderInterface);
  const currentFeatureMarkdown=featureMarkdown(currentReaderFeature);
  const previousFeatureMarkdown=featureMarkdown(previousReaderFeature);
  const featureStatusChanged=!!currentReaderFeature&&!!previousReaderFeature&&(currentReaderFeature.isFuture??false)!==(previousReaderFeature.isFuture??false);
  const readerSourceFiles=[...new Set([...currentSourceFiles,...previousSourceFiles])];
  const readerFileStats=[...(aspect?.resolvedImplementationFileStats||[]),...(previousAspect?.resolvedImplementationFileStats||[]).filter(item=>!aspect?.resolvedImplementationFileStats?.some(current=>current.path===item.path))];
  const selectedSourcePath=currentSourceFiles.find(sourcePath=>focusToken("s",sourcePath)===selectedSourceId)||previousSourceFiles.find(sourcePath=>focusToken("s",sourcePath)===selectedSourceId)||"";
  const readerFocusLabel=selectedSourceOwner?.kind==="feature"?selectedSourceOwner.featureSummary:selectedSourceOwner?.kind==="interface"?(interfaceTitles[JSON.stringify([selectedSourceOwner.aspect,selectedSourceOwner.signature])]||interfaceMethodName(selectedSourceOwner.signature)):view.ifaceSig?(currentReaderInterface?.title||interfaceMethodName(view.ifaceSig)):currentReaderFeature?.summary||previousReaderFeature?.summary||selectedSourcePath||"";
  const sourceOwnershipRecord=selectedSourcePath?(payload?.sourceOwnership[selectedSourcePath]??activeHistoryProject?.sourceOwnership[selectedSourcePath]):undefined;
  const selectedSourceClaims=Array.isArray(sourceOwnershipRecord)?[]:sourceOwnershipRecord?.claims||[];
  const selectSourceFile=(sourcePath:string|null,line?:number|null,owner:SourceOwner|null=null)=>{setSelectedSourceOwner(owner);const id=sourcePath?focusToken("s",sourcePath):"";
    setSelectedSourceId(id);
    const selectedLine=Number.isSafeInteger(line)&&Number(line)>0?Number(line):null;
    setSelectedSourceLine(selectedLine);
    const url=new URL(window.location.href);
    if(id)url.searchParams.set("source",id);else url.searchParams.delete("source");
    if(id&&selectedLine)url.searchParams.set("sourceLine",String(selectedLine));else url.searchParams.delete("sourceLine");
    window.history.replaceState(null,"",url.pathname+url.search);
  };
  const sourceFilesForOwner=(owner:SourceOwner)=>payload?Object.entries(payload.sourceOwnership).flatMap(([path,record])=>{
    if(Array.isArray(record))return [];
    const ranges=record.claims.filter(claim=>"owner" in claim&&JSON.stringify(claim.owner)===JSON.stringify(owner)).flatMap(claim=>claim.ranges);
    return ranges.length?[{path,line:Math.min(...ranges.map(([start])=>start)),aspect:owner.aspect}]:[];
  }):[];
  const sourceOwnerFiles=selectedSourceOwner?sourceFilesForOwner(selectedSourceOwner):[];
  const selectedSourceFileIndex=sourceOwnerFiles.findIndex(file=>file.path===selectedSourcePath);
  const selectSourceOwner=(owner:SourceOwner,fallback?:{path:string;line:number}|null)=>{
    const files=sourceFilesForOwner(owner);
    const firstFile=files[0];
    if(firstFile)selectSourceFile(firstFile.path,firstFile.line,owner);
    else if(fallback)selectSourceFile(fallback.path,fallback.line,owner);
    else {setSelectedSourceOwner(owner);}
  };
  const selectSourceOwnerFile=(index:number)=>{
    const file=sourceOwnerFiles[index];
    if(file)selectSourceFile(file.path,file.line,selectedSourceOwner);
  };
  const demoSourceDiffState:SourceDiffState|undefined=demoComparison?{files:demoComparison.files.map(file=>({...file})),aspectStatus:demoComparison.files.length?"modified":"unchanged",addedLines:demoComparison.addedLines,removedLines:demoComparison.removedLines,error:"",loading:false}:undefined;
  const mainSourceDiffState=useSourceDiffState({project:workspace.selected,tag:activeHistoryProject?.tag||"",aspect:activeAspectPath,enabled:!!activeHistoryProject&&!!activeAspectPath});
  const comparisonSourceDiffState=activeHistoryProject?mainSourceDiffState:workspace.workbenchView==="demo"&&demoComparison?demoSourceDiffState:undefined;
  const activeDiagnostics=payload?.diagnosticsByTarget?.[workspace.workbenchView];
  const runtimeWarningsFor=(scope:"main"|"demo")=>(payload?.environments||[])
    .filter(environment=>environment.scope===scope)
    .map(environment=>missingRuntimeConfigurationWarning(environment.name,environment.parts.overview?.startup,environment.execution))
    .filter((warning):warning is string=>warning!==null);
  const activeWarnings=[...(activeDiagnostics?.warnings??(workspace.workbenchView==="main"?payload?.warnings||[]:[])),...runtimeWarningsFor(workspace.workbenchView)];
  const activeErrors=activeDiagnostics?.errors??(workspace.workbenchView==="main"?payload?.errors||[]:[]);
  const mainWarnings=[...(payload?.diagnosticsByTarget?.main.warnings??payload?.warnings??[]),...runtimeWarningsFor("main")];
  const demoWarnings=[...(payload?.diagnosticsByTarget?.demo.warnings??[]),...runtimeWarningsFor("demo")];
  const mainFeatureChanges=activeHistoryProject?countFeatureChanges((payload?.environments||[]).filter(environment=>environment.scope==="main").flatMap(environment=>environment.parts.domains.flatMap(domain=>domain.documents||[])),activeHistoryProject.environments.filter(environment=>environment.scope==="main").flatMap(environment=>environment.parts.domains.flatMap(domain=>domain.documents||[]))):undefined;
  const demoFileChanges=demoComparison?.files.reduce((counts,file)=>{counts[file.status]+=1;return counts;},{added:0,removed:0,modified:0});
  const floatingPreviewCounts=floatingPreviews.reduce<Record<string,number>>((counts,preview)=>{counts[preview.environmentName]=(counts[preview.environmentName]||0)+1;return counts;},{});
  const openFloatingPreview=(target:FloatingPreviewTarget)=>setFloatingPreviews(current=>[...current,{...target,id:nextPreviewId.current++,minimized:false}]);
  const closeFloatingPreview=(id:number)=>setFloatingPreviews(current=>current.filter(preview=>preview.id!==id));
  const minimizeFloatingPreview=(id:number)=>setFloatingPreviews(current=>current.map(preview=>preview.id===id?{...preview,minimized:true}:preview));
  const activateFloatingPreview=(id:number)=>setFloatingPreviews(current=>{const selected=current.find(preview=>preview.id===id);return selected?[...current.filter(preview=>preview.id!==id),{...selected,minimized:false}]:current;});
  const minimizedPreviewItems=floatingPreviews.filter(preview=>preview.minimized);
  const minimizedPreviewCounts=new Map<string,number>();
  for(const preview of minimizedPreviewItems)minimizedPreviewCounts.set(preview.environmentName,(minimizedPreviewCounts.get(preview.environmentName)||0)+1);
  const minimizedPreviewIndexes=new Map<string,number>();
  const minimizedPreviews=minimizedPreviewItems.map(preview=>{
    const index=(minimizedPreviewIndexes.get(preview.environmentName)||0)+1;
    minimizedPreviewIndexes.set(preview.environmentName,index);
    const count=minimizedPreviewCounts.get(preview.environmentName)||0;
    return {id:preview.id,environmentName:preview.environmentName,label:`${preview.environmentName}${count>1?` · ${index}`:""}`};
  });
  const refreshProjectDirectory=useCallback(async()=>{
    if(refreshingProjects)return;
    setRefreshingProjects(true);
    setProjectListError("");
    try{
      const response=await fetch("/api/projects",{cache:"no-store"});
      const data=await response.json() as {projects?:unknown;error?:string};
      if(!response.ok)throw new Error(data.error||"项目目录读取失败");
      if(!Array.isArray(data.projects)||data.projects.some(name=>typeof name!=="string"))throw new Error("项目目录响应格式无效");
      const nextProjects=data.projects as string[];
      setProjects(nextProjects);
      if(workspace.selected&&nextProjects.includes(workspace.selected)){
        await workspace.requestProjectSnapshot(workspace.selected);
      }else if(workspace.selected){
        resetComparisonState();
        setFeatureFocusInUrl([]);
        setSelectedSourceId("");
        setSelectedSourceLine(null);
        setSelectedSourceOwner(null);
        await workspace.requestProjectSnapshot("");
      }else{
        const requestedProject=new URL(window.location.href).searchParams.get("project")||"";
        if(requestedProject&&nextProjects.includes(requestedProject))await workspace.requestProjectSnapshot(requestedProject);
      }
    }catch(error){
      setProjectListError(error instanceof Error?error.message:"项目目录读取失败");
    }finally{
      setRefreshingProjects(false);
    }
  },[refreshingProjects,workspace.selected,workspace.requestProjectSnapshot,resetComparisonState,setFeatureFocusInUrl]);
  const environmentContent=scopedEnvironments.length===0&&historicalEnvironments.length===0
    ? <main className="workbench-panel docs-workspace"><p className="workbench-empty">当前没有 scope={workspace.workbenchView} 的 Environment 文档{workspace.workbenchView==="demo" ? "（Demo 模式）" : ""}</p></main>
    : <main className="workbench-panel docs-workspace"><EnvironmentPanel projectName={workspace.selected} target={workspace.workbenchView} environments={scopedEnvironments} previousEnvironments={historicalEnvironments} comparisonActive={!!activeHistoryProject} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} view={view} onDocsFocus={onDocsFocus} floatingPreviewCounts={floatingPreviewCounts} onOpenFloatingPreview={openFloatingPreview}/></main>;
  const currentProjectSummaryPresent=!!payload?.projectDoc.headText;
  const previousProjectSummaryPresent=!!activeHistoryProject?.projectDoc.headText;
  const currentProjectSummary=payload?.projectDoc.markdown ?? "";
  const previousProjectSummary=activeHistoryProject?.projectDoc.markdown ?? "";
  const projectSummaryChanged=currentProjectSummary!==previousProjectSummary;
  const showProjectSummary=workspace.workbenchView==="main"&&(currentProjectSummaryPresent||!!activeHistoryProject&&previousProjectSummaryPresent);
  const showDemoSummary=workspace.workbenchView==="demo"&&!!payload?.demoDoc.headText;
  const aspectPanelProps={environments:scopedEnvironments,previousEnvironments:historicalEnvironments,comparisonActive:!!activeHistoryProject,view,onDocsFocus,openFeatures,onOpenFeaturesChange:setFeatureFocusInUrl,currentOwnership:payload?.sourceOwnership,previousOwnership:activeHistoryProject?.sourceOwnership,sourceDiffFiles:comparisonSourceDiffState?.files,onSelectFeature:(aspectPath:string,groupTitle:string,summary:string)=>{selectSourceOwner({kind:"feature",aspect:aspectPath,groupTitle,featureSummary:summary});},onSelectInterface:(aspectPath:string,feature:Feature,isCurrent:boolean)=>{const owner:SourceOwner={kind:"interface",aspect:aspectPath,signature:feature.summary};if(isCurrent)selectSourceOwner(owner,feature.implementation);else if(feature.implementation)selectSourceFile(feature.implementation.path,feature.implementation.line,owner);else setSelectedSourceOwner(owner);}};
  return <div ref={rootRef} className={`workbench-root${workspace.workbenchView==="demo" ? " workbench-demo-theme" : ""}`}>
    <WorkspaceSplit id="workspace" className="workbench-split" containerRef={mainSplitRef} style={{"--domain-accent":domainAccent} as CSSProperties} overlay={<DomainAspectFrame containerRef={mainSplitRef} scopeKey={`${payload?.name}:${workspace.workbenchView}:${view.activeName}:${view.sectionId}`} heading={<AspectPanel {...aspectPanelProps} part="polygonHeading"/>}/> }>
        <section className="workbench-card workbench-left" aria-label="Environment 和 Domain 内容">
          <header className="workbench-toolbar" aria-label="Environment 项目工具栏">
            <div className="workbench-toolbar-row workbench-toolbar-row--primary">
              <ProjectDockBar projects={projects} selected={workspace.selected} loading={workspace.loading||refreshingProjects} listError={projectListError} onRetryBackend={()=>{void refreshProjectDirectory();}} onSelect={name=>{resetComparisonState();setFeatureFocusInUrl([]);setSelectedSourceId("");setSelectedSourceLine(null);const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");url.searchParams.delete("sourceLine");window.history.replaceState(null,"",url.pathname+url.search);void workspace.requestProjectSnapshot(name);}}/>
              {workspace.selected ? <button type="button" className="workbench-refresh" aria-label="重新读取项目目录和当前项目" title="刷新" disabled={refreshingProjects} onClick={()=>{resetComparisonState();setFeatureFocusInUrl([]);void refreshProjectDirectory();}}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 7v5h-5M4.9 9a7.5 7.5 0 0 1 12.7-2.4L20 12M4 17v-5h5m10.1 3a7.5 7.5 0 0 1-12.7 2.4L4 12"/></svg></button> : null}
              <div className="workbench-view-toggle" role="group" aria-label="切换显示模式">
              <button type="button" className={`workbench-view-btn${workspace.workbenchView==="main" ? " is-active" : ""}`} aria-pressed={workspace.workbenchView==="main"} aria-label={`Main，${mainWarnings.length} 条警告${mainFeatureChanges?`，新增 ${mainFeatureChanges.added}，移除 ${mainFeatureChanges.removed}，修改 ${mainFeatureChanges.modified} 个 Feature`:""}`} onClick={()=>{setHistoryProject(null);setDemoComparison(null);setFeatureFocusInUrl([]);setComparisonFocus(null);setSelectedSourceId("");setSelectedSourceOwner(null);setSelectedSourceLine(null);const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");url.searchParams.delete("sourceLine");window.history.replaceState(null,"",url.pathname+url.search);workspace.setWorkbenchView("main");}}>Main{mainFeatureChanges?<ChangeBadge {...mainFeatureChanges} className="distribution-navigation__changes workbench-change-badge"/>:null}<span className="workbench-warning-badge" data-count={mainWarnings.length} aria-hidden="true">{mainWarnings.length}</span></button>
              <button type="button" className={`workbench-view-btn${workspace.workbenchView==="demo" ? " is-active" : ""}`} aria-pressed={workspace.workbenchView==="demo"} aria-label={`Demo，${demoWarnings.length} 条警告${demoFileChanges?`，新增 ${demoFileChanges.added}，移除 ${demoFileChanges.removed}，修改 ${demoFileChanges.modified} 个文件`:""}`} onClick={()=>{setHistoryProject(null);setDemoComparison(null);setFeatureFocusInUrl([]);setComparisonFocus(null);setSelectedSourceId("");setSelectedSourceOwner(null);setSelectedSourceLine(null);const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");url.searchParams.delete("sourceLine");window.history.replaceState(null,"",url.pathname+url.search);if(workspace.workbenchView==="demo"){workspace.setWorkbenchView("main");}else{workspace.setWorkbenchView("demo");}}}>Demo{demoFileChanges?<ChangeBadge {...demoFileChanges} className="distribution-navigation__changes workbench-change-badge"/>:null}<span className="workbench-warning-badge" data-count={demoWarnings.length} aria-hidden="true">{demoWarnings.length}</span></button>
              </div>
            </div>
            {workspace.selected ? <div className="workbench-toolbar-row workbench-toolbar-row--versions">
              <div className="workbench-version-context">
                <span className="workbench-current-version">{workspace.workbenchView==="main" ? currentVersionLabel : "Demo 当前版本"}</span>
                {comparisonLoading ? <span role="status" className="version-comparison-loading">读取中…</span> : null}
              </div>
              <VersionComparison key={`${workspace.selected}:${workspace.workbenchView}`} projectId={workspace.selected} source={workspace.workbenchView==="demo"?"demo":"project"} currentVersionLabel={currentVersionLabel} showCurrentVersion={false} showClose={false} initialTag={workspace.workbenchView==="demo"?demoComparisonTag:comparisonTag} onSelectedTagChange={workspace.workbenchView==="demo"?setDemoComparisonTagInUrl:setComparisonTagInUrl} onHistoryLoadingChange={setComparisonLoading} onClose={resetComparisonState} onHistoryProjectChange={handleHistoryProjectChange} onDemoComparisonChange={handleDemoComparisonChange}/>
            </div> : null}
          </header>
          {workspace.error ? <p role="alert" className="workbench-error">{workspace.error}{isBackendUnavailableError(workspace.error)?<button type="button" className="workbench-backend-retry" disabled={refreshingProjects||workspace.loading} onClick={()=>{void refreshProjectDirectory();}}>{refreshingProjects?"正在重试…":"重新尝试连接后端"}</button>:null}</p> : null}
          {showProjectSummary||showDemoSummary ? <WorkspaceSplit id="environmentColumn" className="workbench-left-content">
            {showProjectSummary ? <section className="workbench-project-summary workbench-project-summary--main" aria-label="项目详情"><div className="workbench-project-summary__heading"><h2>项目详情</h2>{payload?.versionHistory ? <VersionHistoryControl history={payload.versionHistory} projectName={payload.name}/> : null}</div>{activeHistoryProject&&projectSummaryChanged?<VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={currentProjectSummaryPresent?currentProjectSummary:null} previousText={previousProjectSummaryPresent?previousProjectSummary:null} currentPresent={currentProjectSummaryPresent} previousPresent={previousProjectSummaryPresent} entityName="项目详情" showHeader={false}/>:currentProjectSummaryPresent?<MarkdownView markdown={currentProjectSummary}/>:activeHistoryProject&&previousProjectSummaryPresent?<VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={null} previousText={previousProjectSummary} currentPresent={false} previousPresent entityName="项目详情" showHeader={false}/>:null}</section> : <section className="workbench-project-summary" aria-label="Demo 详情"><h2>Demo 详情</h2><MarkdownView markdown={payload!.demoDoc.markdown}/></section>}
            {environmentContent}
          </WorkspaceSplit> : <div className="workbench-left-content">{environmentContent}</div>}
        </section>
      <WorkspaceSplit id="selectionPage" className="workbench-selection-page" headerRow={[
        <AspectPanel key="aspect-selector" {...aspectPanelProps} part="selector"/>,
        <div key="selection-actions" className="workbench-selection-actions"><DiagnosticsConsolePanel project={workspace.selected} target={workspace.workbenchView} activeEnvironment={view.activeName} errors={activeErrors} warnings={activeWarnings}/></div>,
      ]}>
        <section className="workbench-card workbench-middle" aria-label="Aspect 内容"><main className="workbench-panel docs-workspace"><AspectPanel {...aspectPanelProps} part="content"/></main></section>
        <section className="workbench-card workbench-interface" aria-label="Interface 与源码">
          <WorkspaceSplit id="readerComposition" className="workbench-interface-layout">
            <WorkspaceSplit id="readerTop" className="workbench-reader-top">
              <AspectPanel {...aspectPanelProps} part="interfaces"/>
              <section className="workbench-source-panel" aria-label="源码文件">
                <header className="workbench-source-panel__header">源码文件</header>
                <aside className="workbench-source-tree">
                  {readerSourceFiles.length ? <SourceTree node={buildSourceTree(readerSourceFiles,new Map(readerFileStats.map(item=>[item.path,item.lineCount])))} maxLines={Math.max(0,...readerFileStats.map(item=>item.lineCount))} selectedPath={selectedSourcePath} onFileSelect={path=>selectSourceFile(path)}/> : <p className="workbench-empty">此 Aspect 尚无源码</p>}
                </aside>
              </section>
            </WorkspaceSplit>
            <section className="workbench-interface-reading" aria-label="阅读器">
              <div className="workbench-reading-tabs" role="tablist" aria-label="阅读器内容类型">
                <button type="button" role="tab" id="workbench-reading-tab-details" aria-controls="workbench-reading-panel" aria-selected={readerMode==="details"} className={`workbench-reading-tab${readerMode==="details"?" is-active":""}`} onClick={()=>setReaderModeInUrl("details")}><span aria-hidden="true">¶</span>详情</button>
                <button type="button" role="tab" id="workbench-reading-tab-source" aria-controls="workbench-reading-panel" aria-selected={readerMode==="source"} className={`workbench-reading-tab${readerMode==="source"?" is-active":""}`} onClick={()=>setReaderModeInUrl("source")}><span aria-hidden="true">&lt;/&gt;</span>源码</button>
                <button type="button" role="tab" id="workbench-reading-tab-tests" aria-controls="workbench-reading-panel" aria-selected={readerMode==="tests"} className={`workbench-reading-tab${readerMode==="tests"?" is-active":""}`} onClick={()=>setReaderModeInUrl("tests")}><span aria-hidden="true">✓</span>测试{readerTestOwner?` · ${focusedTests.length}`:""}</button>
                {readerFocusLabel?<span className="workbench-reading-focus" title={`当前阅读焦点：${readerFocusLabel}`}><span>关于</span><span className="workbench-reading-focus__label">{readerFocusLabel}</span></span>:null}
              </div>
              <div className="workbench-reading-panel" id="workbench-reading-panel" role="tabpanel" aria-labelledby={readerMode==="details"?"workbench-reading-tab-details":readerMode==="source"?"workbench-reading-tab-source":"workbench-reading-tab-tests"}>
                {readerMode==="tests"
                  ? !readerTestOwner?<p className="workbench-empty">选择 Feature 或 Interface 查看关联测试</p>:focusedTests.length?<div className="workbench-reading-tests" aria-label="Feature 测试">{completeFocusedTests.map((test,index)=><TestCaseCard key={`${test.path}:${test.name}:${JSON.stringify(test.ranges)}`} project={workspace.selected} target={workspace.workbenchView} aspect={readerTestOwner.aspect} path={test.path} test={test} index={index}/>)}{incompleteFocusedTestCount>0?<p className="workbench-reading-test-warning" role="alert">有 {incompleteFocusedTestCount} 条测试缺少必填内容，已隐藏。每条测试必须有场景标题、示例输入、预期输出、可定位的实际测试代码和验证依据。</p>:null}</div>:<p className="workbench-empty">当前 Feature 尚未关联测试</p>
                  : readerMode==="details"
                  ? readerInterfaceSignature
                    ? !currentReaderInterface&&!previousReaderInterface?<p className="workbench-empty">找不到所选 Interface</p>:<InterfaceFeatureDetails title={currentReaderInterface?.title} previousTitle={previousReaderInterface?.title} signature={currentReaderInterface?.summary||readerInterfaceSignature} previousSignature={previousReaderInterface?.summary} markdown={currentInterfaceMarkdown} previousMarkdown={previousInterfaceMarkdown} comparisonActive={!!activeHistoryProject} currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentPresent={!!currentReaderInterface} previousPresent={!!previousReaderInterface}/>
                    : currentReaderFeature||previousReaderFeature
                      ? <><StateFeatureDetails state={currentReaderFeature?.state} previousState={previousReaderFeature?.state} comparisonActive={!!activeHistoryProject}/>{activeHistoryProject&&featureStatusChanged?<VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={currentReaderFeature?.isFuture===true?"未来占位":"当前 Feature"} previousText={previousReaderFeature?.isFuture===true?"未来占位":"当前 Feature"} currentPresent={!!currentReaderFeature} previousPresent={!!previousReaderFeature} entityName="Feature" contentLabel="状态" showHeader={false}/>:null}{activeHistoryProject&&currentReaderFeature&&previousReaderFeature&&currentFeatureMarkdown!==previousFeatureMarkdown?<VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={currentFeatureMarkdown||null} previousText={previousFeatureMarkdown||null} currentPresent previousPresent entityName="Feature" showHeader={false}/>:<MarkdownView className="workbench-reading-details" markdown={currentFeatureMarkdown||previousFeatureMarkdown}/>}</>
                      : <p className="workbench-empty">选择 Feature 或 Interface 查看详情</p>
                  : comparisonSourceDiffState
                    ? <SourceDiff state={comparisonSourceDiffState} view="selected" currentSourceFiles={currentSourceFiles} currentFileStats={aspect?.resolvedImplementationFileStats||[]} previousSourceFiles={previousSourceFiles} previousFileStats={previousAspect?.resolvedImplementationFileStats||[]} sourceClaims={selectedSourceClaims} aspectDisplay={sourceAspectDisplay} interfaceTitles={interfaceTitles} selectedFileId={selectedSourceId} sourceProject={workspace.selected} aspectPath={activeAspectPath} readCurrentSource targetSourceLine={selectedSourceLine} selectedOwner={selectedSourceOwner} ownerFiles={sourceOwnerFiles} activeOwnerFileIndex={selectedSourceFileIndex} onOwnerFileChange={selectSourceOwnerFile}/>
                    : <SourceDiff state={EMPTY_SOURCE_READER_STATE} view="selected" currentSourceFiles={currentSourceFiles} currentFileStats={aspect?.resolvedImplementationFileStats||[]} sourceClaims={selectedSourceClaims} aspectDisplay={sourceAspectDisplay} interfaceTitles={interfaceTitles} selectedFileId={selectedSourceId} sourceProject={workspace.selected} aspectPath={activeAspectPath} readCurrentSource targetSourceLine={selectedSourceLine} selectedOwner={selectedSourceOwner} ownerFiles={sourceOwnerFiles} activeOwnerFileIndex={selectedSourceFileIndex} onOwnerFileChange={selectSourceOwnerFile}/>
                }
              </div>
            </section>
          </WorkspaceSplit>
        </section>
      </WorkspaceSplit>
    </WorkspaceSplit>
    <FloatingPagePreview windows={floatingPreviews} onClose={closeFloatingPreview} onMinimize={minimizeFloatingPreview} onActivate={activateFloatingPreview}/>
    <WarningFloat warnings={[]} minimizedPreviews={minimizedPreviews} onRestore={activateFloatingPreview}/>
  </div>;
}
