"use client";
import {useCallback,useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {MAIN_SPLIT_DEFAULT,DOCUMENT_SPLIT_DEFAULT,clampMainSplit,clampDocumentSplit,readPersistedLayout,writePersistedLayout} from "../layoutSettings";
export function useWorkbenchLayout() {
  const [ratios,setRatios]=useState({mainSplit:MAIN_SPLIT_DEFAULT,documentSplit:DOCUMENT_SPLIT_DEFAULT});
  const draggingRef=useRef<"main"|"documents"|null>(null);
  useEffect(()=>{
    const saved=readPersistedLayout();
    // Restore external browser preferences after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if(saved)setRatios({mainSplit:saved.mainSplit,documentSplit:saved.documentSplit});
  },[]);
  const setMainSplit=useCallback((value:number)=>{const mainSplit=clampMainSplit(value);setRatios(current=>({...current,mainSplit}));writePersistedLayout({mainSplit});},[]);
  const setDocumentSplit=useCallback((value:number)=>{const documentSplit=clampDocumentSplit(value);setRatios(current=>({...current,documentSplit}));writePersistedLayout({documentSplit});},[]);
  const beginDrag=useCallback((edge:"main"|"documents",event:ReactPointerEvent)=>{event.preventDefault();draggingRef.current=edge;event.currentTarget.setPointerCapture(event.pointerId);},[]);
  const endDrag=useCallback((event:ReactPointerEvent)=>{draggingRef.current=null;try{event.currentTarget.releasePointerCapture(event.pointerId);}catch{/* Already released. */}},[]);
  return {...ratios,setMainSplit,setDocumentSplit,beginDrag,endDrag,draggingRef};
}
