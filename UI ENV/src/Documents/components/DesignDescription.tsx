"use client";

import type { DesignReading, LegacyDemoSourceClaim, ProjectSnapshotDTO, SourceClaim } from "@/shared/bridge/appBridge";
import { MarkdownView } from "./MarkdownView";
import {getFeatureId,type FeatureFocus} from "@/Context/featureFocus";
import {ChangeBadge,describeFeatureChanges} from "./ChangeBadge";
import {featureContentChanged} from "@/Layout/versionComparison";

type Feature={summary:string;descriptionMarkdown:string;isFuture?:boolean;title?:string};
type FeatureGroup={title:string;features:Feature[]};
const STATE_GROUP="State";
type OwnerRangeMap = ProjectSnapshotDTO["sourceOwnership"];
export type FeatureLineStat = { lineCount:number; addedLines:number; removedLines:number };
export type FeatureLineStats = {current:Map<string,FeatureLineStat>;previous:Map<string,FeatureLineStat>;maxLineCount:number};
type SourceDiffFile = { path:string; patch:string; binary?:boolean };
export const featureOwnerKey=(groupTitle:string,summary:string)=>JSON.stringify([groupTitle,summary]);
function claimMatchesFeature(claim:SourceClaim|LegacyDemoSourceClaim,aspectPath:string,groupTitle:string,summary:string) {
  if(!("owner" in claim))return false;
  const owner=claim.owner;
  if(owner.aspect!==aspectPath)return false;
  if(owner.kind==="feature")return owner.groupTitle===groupTitle&&owner.featureSummary===summary;
  return groupTitle==="Interface"&&owner.kind==="interface"&&owner.signature===summary;
}
function ownedLineCount(ownership:OwnerRangeMap|undefined,aspectPath:string,groupTitle:string,summary:string) {
  let count=0;
  for(const record of Object.values(ownership||{})) {
    if(Array.isArray(record))continue;
    for(const claim of record.claims)if(claimMatchesFeature(claim,aspectPath,groupTitle,summary))
      count+=claim.ranges.reduce((total,[start,end])=>total+end-start+1,0);
  }
  return count;
}
function lineIsOwned(ownership:OwnerRangeMap|undefined,path:string,line:number,aspectPath:string,groupTitle:string,summary:string) {
  const record=ownership?.[path];
  if(!record||Array.isArray(record))return false;
  return record.claims.some(claim=>claimMatchesFeature(claim,aspectPath,groupTitle,summary)&&claim.ranges.some(([start,end])=>line>=start&&line<=end));
}
function featureDiffCounts(files:SourceDiffFile[],currentOwnership:OwnerRangeMap|undefined,previousOwnership:OwnerRangeMap|undefined,aspectPath:string,groupTitle:string,summary:string) {
  let addedLines=0,removedLines=0;
  for(const file of files) {
    if(file.binary)continue;
    let oldLine=0,newLine=0,inHunk=false;
    for(const line of file.patch.split("\n")) {
      const hunk=line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if(hunk){oldLine=Number(hunk[1]);newLine=Number(hunk[2]);inHunk=true;continue;}
      if(!inHunk||line.startsWith("diff --git ")||line.startsWith("--- ")||line.startsWith("+++ "))continue;
      if(line.startsWith("+")) {if(lineIsOwned(currentOwnership,file.path,newLine,aspectPath,groupTitle,summary))addedLines+=1;newLine+=1;}
      else if(line.startsWith("-")) {if(lineIsOwned(previousOwnership,file.path,oldLine,aspectPath,groupTitle,summary))removedLines+=1;oldLine+=1;}
      else if(line.startsWith(" ")) {oldLine+=1;newLine+=1;}
    }
  }
  return {addedLines,removedLines};
}
export function buildFeatureLineStats(reading:DesignReading|undefined,previousReading:DesignReading|undefined,comparisonActive:boolean,aspectPath:string,currentOwnership:OwnerRangeMap|undefined,previousOwnership:OwnerRangeMap|undefined,diffFiles:SourceDiffFile[]):FeatureLineStats {
  const current=new Map<string,FeatureLineStat>(),previous=new Map<string,FeatureLineStat>();
  for(const group of reading?.featureGroups||[])for(const feature of group.features)current.set(featureOwnerKey(group.title,feature.summary),{lineCount:ownedLineCount(currentOwnership,aspectPath,group.title,feature.summary),addedLines:0,removedLines:0});
  for(const group of previousReading?.featureGroups||[])for(const feature of group.features)previous.set(featureOwnerKey(group.title,feature.summary),{lineCount:ownedLineCount(previousOwnership,aspectPath,group.title,feature.summary),addedLines:0,removedLines:0});
  if(comparisonActive)for(const key of new Set([...current.keys(),...previous.keys()])) {
    const pair=JSON.parse(key) as [string,string];
    const changes=featureDiffCounts(diffFiles,currentOwnership,previousOwnership,aspectPath,pair[0],pair[1]);
    if(current.has(key)){current.get(key)!.addedLines=changes.addedLines;current.get(key)!.removedLines=changes.removedLines;}
    if(previous.has(key))previous.get(key)!.removedLines=changes.removedLines;
  }
  const visibleKeys=new Set([...current.keys(),...previous.keys()]);
  const visibleCounts=[...visibleKeys].map(key=>Math.max(current.get(key)?.lineCount||0,previous.get(key)?.lineCount||0));
  return {current,previous,maxLineCount:Math.max(0,...visibleCounts)};
}
export function FeatureSourceStats({stat,maxLineCount,comparisonActive}:{stat?:FeatureLineStat;maxLineCount:number;comparisonActive:boolean}) {
  if(!stat||stat.lineCount===0&&stat.addedLines===0&&stat.removedLines===0)return null;
  return <span className="feature-card__source-stats" aria-label={stat.lineCount+" 行源码"+(comparisonActive?", 新增 "+stat.addedLines+" 行，删除 "+stat.removedLines+" 行":"")}>
    <span className="feature-card__source-count">{stat.lineCount} 行</span>
    {comparisonActive&&stat.addedLines>0?<span className="feature-card__source-change diff-added">+{stat.addedLines}</span>:null}
    {comparisonActive&&stat.removedLines>0?<span className="feature-card__source-change diff-removed">−{stat.removedLines}</span>:null}
    <span className="feature-card__source-bar" aria-hidden="true"><span style={{height:(maxLineCount?Math.max(0,Math.min(100,stat.lineCount/maxLineCount*100)):0)+"%"}}/></span>
  </span>;
}
type FeatureGroupChangeCounts={added:number;removed:number;modified:number};
export function FeatureGroupHeading({title,count,changes,removed=false}:{title:string;count:number;changes?:FeatureGroupChangeCounts;removed?:boolean}) {
  const hasChanges=!!changes&&(changes.added>0||changes.removed>0||changes.modified>0);
  return <div className="design-topic__heading" aria-label={hasChanges?`${title}，${describeFeatureChanges(changes!.added,changes!.removed,changes!.modified)}`:undefined}>
    {removed?<span className="version-change-marker diff-removed" aria-hidden="true">−</span>:null}
    <MarkdownView markdown={title}/>
    <span className="distribution-navigation__changes feature-group__changes" aria-label={`${count} 个 ${title}`} data-feature-count="true">{count}</span>
    {hasChanges?<ChangeBadge added={changes!.added} removed={changes!.removed} modified={changes!.modified} className="distribution-navigation__changes feature-group__changes"/>:null}
  </div>;
}
function FeatureCard({ feature, previous, comparisonActive, lineStat, maxLineCount, selected, onSelect }: { feature?: Feature; previous?: Feature; comparisonActive:boolean; lineStat?:FeatureLineStat; maxLineCount:number; selected?:boolean; onSelect?:(summary:string)=>void }) {
  const marker=!comparisonActive?"":feature && previous
    ? (feature.summary===previous.summary && !featureContentChanged(feature,previous)?"":"~")
    : feature ? "+" : previous ? "−" : "";
  const summary=feature?.summary || previous?.summary || "";
  const isFuture=(feature??previous)?.isFuture===true;
  return (
    <section className={`feature-card${isFuture?" is-future":""}${marker?" has-version-change":""}${marker==="+"?" is-version-added":marker==="−"?" is-version-removed":""}`} data-entity-type="Feature" data-selected={!!selected} data-focused={!!selected}>
      <div className="feature-card__title" role="button" tabIndex={0} aria-pressed={!!selected} onClick={()=>onSelect?.(summary)} onKeyDown={event=>{if(event.repeat)return;if(event.key==="Enter"||event.key===" "){event.preventDefault();onSelect?.(summary);}}}>
        {marker?<span className={`version-change-marker${marker==="+"?" diff-added":marker==="−"?" diff-removed":marker==="~"?" diff-modified":""}`} aria-hidden="true">{marker}</span>:null}<MarkdownView markdown={summary} /><FeatureSourceStats stat={lineStat} maxLineCount={maxLineCount} comparisonActive={comparisonActive}/>
      </div>
    </section>
  );
}

function FeatureGroupCard({ group, previous, comparisonActive, lineStats, maxLineCount, openFeatures, onOpenFeaturesChange, onSelectFeature }: { group: FeatureGroup; previous?:FeatureGroup; comparisonActive:boolean; lineStats:FeatureLineStats;maxLineCount:number;openFeatures?:FeatureFocus[]; onOpenFeaturesChange?:(features:FeatureFocus[])=>void; onSelectFeature?:(groupTitle:string,summary:string)=>void }) {
  const removed=comparisonActive&&!group.features.length&&!!previous?.features.length;
  const currentFeatures=new Map(group.features.map(feature=>[feature.summary,feature]));
  const previousFeatures=new Map((previous?.features || []).map(feature=>[feature.summary,feature]));
  const features=[...new Set([...currentFeatures.keys(),...(comparisonActive?[...previousFeatures.keys()]:[])])].sort();
  const featureChanges=comparisonActive?{
    added:[...currentFeatures.keys()].filter(summary=>!previousFeatures.has(summary)).length,
    removed:[...previousFeatures.keys()].filter(summary=>!currentFeatures.has(summary)).length,
    modified:[...currentFeatures.keys()].filter(summary=>{const old=previousFeatures.get(summary),now=currentFeatures.get(summary);return !!old&&!!now&&featureContentChanged(now,old);}).length,
  }:undefined;
  const count=group.features.length;
  return (
    <section className={`design-topic${removed?" is-removed":""}`} data-entity-type="FeatureGroup">
      <FeatureGroupHeading title={group.title} count={count} changes={featureChanges} removed={removed}/>
      <div className="design-topic__body">
        {features.map(summary => {
          const currentFeature=currentFeatures.get(summary),previousFeature=previousFeatures.get(summary);
          const featureId=getFeatureId(summary);
          const isOpen=openFeatures?.includes(featureId);
          const select=onOpenFeaturesChange&&openFeatures ? ()=>onOpenFeaturesChange([featureId]) : undefined;
          const key=featureOwnerKey(group.title,summary);
          const lineStat=currentFeature?lineStats.current.get(key):lineStats.previous.get(key);
          return <FeatureCard key={summary} feature={currentFeature} previous={previousFeature} comparisonActive={comparisonActive} lineStat={lineStat} maxLineCount={maxLineCount} selected={isOpen} onSelect={value=>{select?.();onSelectFeature?.(group.title,value);}}/>;
        }) }
      </div>
    </section>
  );
}

export function StateFeaturePane({ reading, previousReading, comparisonActive=false, aspectPath="", currentOwnership, previousOwnership, sourceDiffFiles=[], lineStats:sharedLineStats, openFeatures=[], onOpenFeaturesChange, onSelectFeature }: { reading?:DesignReading; previousReading?:DesignReading; comparisonActive?:boolean; aspectPath?:string; currentOwnership?:OwnerRangeMap; previousOwnership?:OwnerRangeMap; sourceDiffFiles?:SourceDiffFile[]; lineStats?:FeatureLineStats; openFeatures?:FeatureFocus[]; onOpenFeaturesChange?:(features:FeatureFocus[])=>void; onSelectFeature?:(summary:string)=>void }) {
  const current=reading?.featureGroups.find(group=>group.title===STATE_GROUP)?.features||[];
  const previous=previousReading?.featureGroups.find(group=>group.title===STATE_GROUP)?.features||[];
  const lineStats=sharedLineStats||buildFeatureLineStats(reading,previousReading,comparisonActive,aspectPath,currentOwnership,previousOwnership,sourceDiffFiles);
  const currentByName=new Map(current.map(feature=>[feature.summary,feature]));
  const previousByName=new Map(previous.map(feature=>[feature.summary,feature]));
  const names=[...new Set([...currentByName.keys(),...(comparisonActive?previousByName.keys():[])])].sort();
  const changes={
    added:comparisonActive?[...currentByName.keys()].filter(name=>!previousByName.has(name)).length:0,
    removed:comparisonActive?[...previousByName.keys()].filter(name=>!currentByName.has(name)).length:0,
    modified:comparisonActive?[...currentByName.keys()].filter(name=>{const now=currentByName.get(name),old=previousByName.get(name);return !!now&&!!old&&featureContentChanged(now,old);}).length:0,
  };
  const count=current.length;
  return <section className="state-feature-pane design-topic" aria-label="State Feature Group" data-entity-type="FeatureGroup" data-group-title={STATE_GROUP}>
    <FeatureGroupHeading title={STATE_GROUP} count={count} changes={changes}/>
    <div className="design-topic__body">
      {names.length===0?<p className="workbench-empty">此 Aspect 尚无 State Feature</p>:null}
      {names.map(name=>{
        const item=currentByName.get(name),old=previousByName.get(name);
        const featureId=getFeatureId(name),selected=openFeatures.includes(featureId);
        const key=featureOwnerKey(STATE_GROUP,name);
        const lineStat=item?lineStats.current.get(key):lineStats.previous.get(key);
        return <FeatureCard key={name} feature={item} previous={old} comparisonActive={comparisonActive} lineStat={lineStat} maxLineCount={lineStats.maxLineCount} selected={selected} onSelect={value=>{onOpenFeaturesChange?.([featureId]);onSelectFeature?.(value);}}/>;
      })}
    </div>
  </section>;
}

export function DesignDescription({ reading, previousReading, comparisonActive=false, aspectPath="", currentOwnership, previousOwnership, sourceDiffFiles=[], lineStats:sharedLineStats, openFeatures, onOpenFeaturesChange, onSelectFeature, excludeGroupTitles=[] }: { reading?: DesignReading; previousReading?:DesignReading; comparisonActive?:boolean; aspectPath?:string;currentOwnership?:OwnerRangeMap;previousOwnership?:OwnerRangeMap;sourceDiffFiles?:SourceDiffFile[];lineStats?:FeatureLineStats;openFeatures?:FeatureFocus[]; onOpenFeaturesChange?:(features:FeatureFocus[])=>void; onSelectFeature?:(groupTitle:string,summary:string)=>void;excludeGroupTitles?:string[] }) {
  const currentGroups=new Map((reading?.featureGroups || []).map(group=>[group.title,group]));
  const previousGroups=new Map((previousReading?.featureGroups || []).map(group=>[group.title,group]));
  const titles=[...new Set([...currentGroups.keys(),...(comparisonActive?[...previousGroups.keys()]:[])])].filter(title=>!excludeGroupTitles.includes(title));
  const lineStats=sharedLineStats||buildFeatureLineStats(reading,previousReading,comparisonActive,aspectPath,currentOwnership,previousOwnership,sourceDiffFiles);
  return (
    <div className="design-description">
      {titles.map(title => {
        const group=currentGroups.get(title) || {title,features:[]};
        const previous=comparisonActive?previousGroups.get(title):undefined;
        if (!group.features.length && !previous?.features.length) return null;
        return <FeatureGroupCard key={title} group={group} previous={previous} comparisonActive={comparisonActive} lineStats={lineStats} maxLineCount={lineStats.maxLineCount} openFeatures={openFeatures} onOpenFeaturesChange={onOpenFeaturesChange} onSelectFeature={onSelectFeature}/>;
      })}
    </div>
  );
}
