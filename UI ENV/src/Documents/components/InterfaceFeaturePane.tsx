"use client";

import {getFeatureId,type FeatureFocus} from "@/Context/featureFocus";
import type {Feature,DesignReading} from "@/shared/bridge/appBridge";
import {MarkdownView} from "./MarkdownView";
import {interfaceMethodName} from "@/Documents/interfaceMethodName";
import {buildFeatureLineStats,featureOwnerKey,FeatureSourceStats,type FeatureLineStats} from "./DesignDescription";
import type {ProjectSnapshotDTO} from "@/shared/bridge/appBridge";
import {featureContentChanged} from "@/Layout/versionComparison";
import {ChangeBadge} from "./ChangeBadge";

const INTERFACE_GROUP="Interface";
type Group=DesignReading["featureGroups"][number];
type Status="added"|"removed"|"modified"|undefined;
function groupFor(reading:DesignReading|undefined):Group|undefined {
  return reading?.featureGroups.find(group=>group.title===INTERFACE_GROUP);
}
function statusFor(current:Feature|undefined,previous:Feature|undefined):Status {
  if(!previous&&current)return "added";
  if(previous&&!current)return "removed";
  if(current&&previous&&featureContentChanged(current,previous))return "modified";
  return undefined;
}
export function InterfaceFeaturePane({reading,previousReading,comparisonActive=false,aspectPath="",currentOwnership,previousOwnership,sourceDiffFiles=[],lineStats:sharedLineStats,openFeatures=[],onOpenFeaturesChange,onSelect}:{reading?:DesignReading;previousReading?:DesignReading;comparisonActive?:boolean;aspectPath?:string;currentOwnership?:ProjectSnapshotDTO["sourceOwnership"];previousOwnership?:ProjectSnapshotDTO["sourceOwnership"];sourceDiffFiles?:Array<{path:string;patch:string;binary?:boolean}>;lineStats?:FeatureLineStats;openFeatures?:FeatureFocus[];onOpenFeaturesChange?:(features:FeatureFocus[])=>void;onSelect?:(feature:Feature,isCurrent:boolean)=>void}) {
  const current=groupFor(reading)?.features||[];
  const previous=groupFor(previousReading)?.features||[];
  const lineStats=sharedLineStats||buildFeatureLineStats(reading,previousReading,comparisonActive,aspectPath,currentOwnership,previousOwnership,sourceDiffFiles);
  const interfaceCount=current.filter(feature=>!feature.isFuture).length;
  const currentByName=new Map(current.map(feature=>[feature.summary,feature]));
  const previousByName=new Map(previous.map(feature=>[feature.summary,feature]));
  const names=[...new Set([...currentByName.keys(),...(comparisonActive?previousByName.keys():[])])];
  const interfaceChanges={added:0,removed:0,modified:0};
  if(comparisonActive)for(const name of names){const status=statusFor(currentByName.get(name),previousByName.get(name));if(status)interfaceChanges[status]++;}
  if(!names.length)return <section className="interface-feature-pane design-topic" aria-label="Interface"><div className="design-topic__heading"><MarkdownView markdown={INTERFACE_GROUP}/><span className="distribution-navigation__changes feature-group__changes" aria-label={String(interfaceCount)+" 个 Interface"}>{interfaceCount}</span><ChangeBadge {...interfaceChanges} className="distribution-navigation__changes feature-group__changes"/></div><div className="design-topic__body"><p className="workbench-empty">此 Aspect 尚无 Interface</p></div></section>;
  return <section className="interface-feature-pane design-topic" aria-label="Interface Feature Group" data-entity-type="FeatureGroup" data-group-title={INTERFACE_GROUP}>
    <div className="design-topic__heading"><MarkdownView markdown={INTERFACE_GROUP}/><span className="distribution-navigation__changes feature-group__changes" aria-label={String(interfaceCount)+" 个 Interface"}>{interfaceCount}</span><ChangeBadge {...interfaceChanges} className="distribution-navigation__changes feature-group__changes"/></div>
    <div className="design-topic__body">
      {names.map(name=>{
        const item=currentByName.get(name),old=previousByName.get(name),chosen=item||old;
        if(!chosen)return null;
        const status=comparisonActive?statusFor(item,old):undefined;
        const marker=status==="added"?"+":status==="removed"?"−":status==="modified"?"~":"";
        const future=chosen.isFuture===true;
        const featureId=getFeatureId(name),isFocused=openFeatures.includes(featureId);
        const statKey=featureOwnerKey(INTERFACE_GROUP,name);
        const lineStat=item?lineStats.current.get(statKey):lineStats.previous.get(statKey);
        const select=()=>{onOpenFeaturesChange?.([featureId]);onSelect?.(chosen,!!item);};
        return <section key={name} className={`feature-card${future?" is-future":""}${marker?" has-version-change":""}${marker==="+"?" is-version-added":marker==="−"?" is-version-removed":""}`} data-entity-type="Feature" data-selected={isFocused} data-focused={isFocused}>
          <div className="feature-card__title" role="button" tabIndex={0} aria-pressed={isFocused} onClick={select} onKeyDown={event=>{if(event.repeat)return;if(event.key==="Enter"||event.key===" "){event.preventDefault();select();}}}>
            {marker?<span className={`version-change-marker${marker==="+"?" diff-added":marker==="−"?" diff-removed":" diff-modified"}`} aria-hidden="true">{marker}</span>:null}<MarkdownView markdown={chosen.title||interfaceMethodName(name)}/><FeatureSourceStats stat={lineStat} maxLineCount={lineStats.maxLineCount} comparisonActive={comparisonActive}/>
          </div>
        </section>;
      })}
    </div>
  </section>;
}
