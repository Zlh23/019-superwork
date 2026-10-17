"use client";
import {useCallback,useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {DOCUMENT_SPLIT_DEFAULT,MAIN_SPLIT_DEFAULT,readPersistedLayout,writePersistedLayout,type HorizontalPaneWidths} from "../layoutSettings";

const initialPaneWidths=():HorizontalPaneWidths=>[
  MAIN_SPLIT_DEFAULT*DOCUMENT_SPLIT_DEFAULT,
  MAIN_SPLIT_DEFAULT*(1-DOCUMENT_SPLIT_DEFAULT),
  1-MAIN_SPLIT_DEFAULT,
];

const normalize=(widths:HorizontalPaneWidths):HorizontalPaneWidths=>{
  const total=widths.reduce((sum,width)=>sum+width,0);
  return total>0?widths.map(width=>width/total) as HorizontalPaneWidths:initialPaneWidths();
};

function resizeDivider(widths:HorizontalPaneWidths,dividerIndex:0|1,targetRatio:number,containerWidth:number):HorizontalPaneWidths {
  const availableWidth=Math.max(0,containerWidth-16);
  if(!availableWidth)return widths;
  const minima=[220,260,220];
  const scale=Math.min(1,availableWidth/minima.reduce((sum,width)=>sum+width,0));
  const minWidths=minima.map(width=>width*scale);
  const paneWidths=widths.map(width=>width*availableWidth);
  const boundary=paneWidths.slice(0,dividerIndex+1).reduce((sum,width)=>sum+width,0);
  const target=Math.max(0,Math.min(availableWidth,targetRatio*availableWidth));
  let remaining=Math.abs(target-boundary);
  if(remaining<0.01)return widths;

  if(target>boundary){
    for(let index=dividerIndex+1;index<paneWidths.length&&remaining>0;index++){
      const compressed=Math.min(remaining,Math.max(0,paneWidths[index]-minWidths[index]));
      paneWidths[index]-=compressed;
      paneWidths[dividerIndex]+=compressed;
      remaining-=compressed;
    }
  }else{
    for(let index=dividerIndex;index>=0&&remaining>0;index--){
      const compressed=Math.min(remaining,Math.max(0,paneWidths[index]-minWidths[index]));
      paneWidths[index]-=compressed;
      paneWidths[dividerIndex+1]+=compressed;
      remaining-=compressed;
    }
  }
  return normalize(paneWidths as HorizontalPaneWidths);
}

export function useWorkbenchLayout() {
  const [paneWidths,setPaneWidths]=useState<HorizontalPaneWidths>(initialPaneWidths);
  const paneWidthsRef=useRef(paneWidths);
  const updatePaneWidths=useCallback((next:HorizontalPaneWidths)=>{
    paneWidthsRef.current=next;
    setPaneWidths(next);
    const mainSplit=next[0]+next[1];
    writePersistedLayout({mainSplit,documentSplit:mainSplit>0?next[0]/mainSplit:DOCUMENT_SPLIT_DEFAULT});
  },[]);
  useEffect(()=>{
    const saved=readPersistedLayout();
    // Restore external browser preferences after hydration.
    if(saved){
      const restored=normalize([saved.mainSplit*saved.documentSplit,saved.mainSplit*(1-saved.documentSplit),1-saved.mainSplit]);
      paneWidthsRef.current=restored;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPaneWidths(restored);
    }
  },[]);
  const resizeHorizontalDivider=useCallback((index:0|1,targetRatio:number,containerWidth:number)=>{
    updatePaneWidths(resizeDivider(paneWidthsRef.current,index,targetRatio,containerWidth));
  },[updatePaneWidths]);
  const beginDrag=useCallback((event:ReactPointerEvent)=>{event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);},[]);
  const endDrag=useCallback((event:ReactPointerEvent)=>{try{event.currentTarget.releasePointerCapture(event.pointerId);}catch{/* Already released. */}},[]);
  return {paneWidths,resizeHorizontalDivider,beginDrag,endDrag};
}
