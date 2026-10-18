"use client";

import {useEffect,useRef} from "react";
import type { DesignReading } from "@/shared/bridge/appBridge";
import { MarkdownView } from "./MarkdownView";
import {VersionedDetail} from "@/Layout/components/VersionedDetail";
import {getFeatureId,type FeatureFocus} from "@/Context/featureFocus";
import {ChangeBadge,describeFeatureChanges} from "./ChangeBadge";

type Feature={summary:string;descriptionMarkdown:string};
type FeatureGroup={title:string;features:Feature[]};
function FeatureCard({ feature, previous, comparisonActive, currentVersionLabel, previousVersionLabel, open, onOpenChange }: { feature?: Feature; previous?: Feature; comparisonActive:boolean; currentVersionLabel?:string; previousVersionLabel?:string; open?:boolean; onOpenChange?:(open:boolean)=>void }) {
  const marker=!comparisonActive?"":feature && previous
    ? (feature.summary===previous.summary && feature.descriptionMarkdown.trim()===previous.descriptionMarkdown.trim()?"":"~")
    : feature ? "+" : previous ? "−" : "";
  const summary=feature?.summary || previous?.summary || "";
  const details=marker==="~"
    ? <VersionedDetail currentLabel={currentVersionLabel || "当前版本"} previousLabel={previousVersionLabel || "历史版本"} current={<MarkdownView markdown={feature!.descriptionMarkdown}/>} previous={<MarkdownView markdown={previous!.descriptionMarkdown}/>}/>
    : feature
      ? <MarkdownView markdown={feature.descriptionMarkdown}/>
      : previous
        ? <MarkdownView markdown={previous.descriptionMarkdown}/>
        : null;
  return (
    <details open={open} onToggle={event=>onOpenChange?.(event.currentTarget.open)} className={`feature-card${marker?" has-version-change":""}${marker==="+"?" is-version-added":marker==="−"?" is-version-removed":""}`} data-entity-type="Feature">
      <summary>{marker?<span className={`version-change-marker${marker==="+"?" diff-added":marker==="−"?" diff-removed":marker==="~"?" diff-modified":""}`} aria-hidden="true">{marker}</span>:null}<MarkdownView markdown={summary} /></summary>
      <div className="feature-card__body">{details}</div>
    </details>
  );
}

function FeatureGroupCard({ group, previous, comparisonActive, currentVersionLabel, previousVersionLabel, openFeatures, onOpenFeaturesChange }: { group: FeatureGroup; previous?:FeatureGroup; comparisonActive:boolean; currentVersionLabel?:string; previousVersionLabel?:string; openFeatures?:FeatureFocus[]; onOpenFeaturesChange?:(features:FeatureFocus[])=>void }) {
  const removed=comparisonActive&&!group.features.length&&!!previous?.features.length;
  const currentFeatures=new Map(group.features.map(feature=>[feature.summary,feature]));
  const previousFeatures=new Map((previous?.features || []).map(feature=>[feature.summary,feature]));
  const features=[...new Set([...currentFeatures.keys(),...(comparisonActive?[...previousFeatures.keys()]:[])])].sort();
  const featureChanges=comparisonActive?{
    added:[...currentFeatures.keys()].filter(summary=>!previousFeatures.has(summary)).length,
    removed:[...previousFeatures.keys()].filter(summary=>!currentFeatures.has(summary)).length,
  }:undefined;
  const hasFeatureChanges=!!featureChanges&&(featureChanges.added>0||featureChanges.removed>0);
  const groupFeatureIds=features.map(getFeatureId);
  const focusedFeatures=openFeatures?.filter(item=>groupFeatureIds.includes(item)) || [];
  const groupRef=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{if(focusedFeatures.length&&groupRef.current)groupRef.current.open=true;},[focusedFeatures.length]);
  const onGroupToggle=(open:boolean)=>{
    if(open || !focusedFeatures.length || !openFeatures || !onOpenFeaturesChange)return;
    onOpenFeaturesChange(openFeatures.filter(item=>!groupFeatureIds.includes(item)));
  };
  return (
    <details ref={groupRef} onToggle={event=>onGroupToggle(event.currentTarget.open)} className={`design-topic${removed?" is-removed":""}`} data-entity-type="FeatureGroup">
      <summary aria-label={hasFeatureChanges?`${group.title}，${describeFeatureChanges(featureChanges!.added,featureChanges!.removed)}`:undefined}>
        {removed?<span className="version-change-marker diff-removed" aria-hidden="true">−</span>:null}
        <MarkdownView markdown={group.title} />
        {hasFeatureChanges?<ChangeBadge added={featureChanges!.added} removed={featureChanges!.removed} className="distribution-navigation__changes feature-group__changes"/>:null}
      </summary>
      <div className="design-topic__body">
        {features.map(summary => {
          const currentFeature=currentFeatures.get(summary),previousFeature=previousFeatures.get(summary);
          const featureId=getFeatureId(summary);
          const isOpen=openFeatures?.includes(featureId);
          const onOpenChange=onOpenFeaturesChange&&openFeatures ? (open:boolean)=>{
            const next=open
              ? [...openFeatures.filter(item=>item!==featureId),featureId]
              : openFeatures.filter(item=>item!==featureId);
            onOpenFeaturesChange(next);
          } : undefined;
          return <FeatureCard key={summary} feature={currentFeature} previous={previousFeature} comparisonActive={comparisonActive} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} open={isOpen} onOpenChange={onOpenChange}/>;
        }) }
      </div>
    </details>
  );
}

export function DesignDescription({ reading, previousReading, comparisonActive=false, currentVersionLabel, previousVersionLabel, openFeatures, onOpenFeaturesChange }: { reading?: DesignReading; previousReading?:DesignReading; comparisonActive?:boolean; currentVersionLabel?:string; previousVersionLabel?:string; openFeatures?:FeatureFocus[]; onOpenFeaturesChange?:(features:FeatureFocus[])=>void }) {
  const currentGroups=new Map((reading?.featureGroups || []).map(group=>[group.title,group]));
  const previousGroups=new Map((previousReading?.featureGroups || []).map(group=>[group.title,group]));
  const titles=[...new Set([...currentGroups.keys(),...(comparisonActive?[...previousGroups.keys()]:[])])];
  return (
    <div className="design-description">
      {titles.map(title => {
        const group=currentGroups.get(title) || {title,features:[]};
        const previous=comparisonActive?previousGroups.get(title):undefined;
        if (!group.features.length && !previous?.features.length) return null;
        return <FeatureGroupCard key={title} group={group} previous={previous} comparisonActive={comparisonActive} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} openFeatures={openFeatures} onOpenFeaturesChange={onOpenFeaturesChange}/>;
      })}
    </div>
  );
}
