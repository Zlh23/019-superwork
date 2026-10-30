"use client";
import type {KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent} from "react";

export type ResizeDividerProps={
  className?:string;
  orientation:"vertical"|"horizontal";
  label:string;
  min:number;
  max:number;
  value:number;
  onValueChange:(value:number)=>void;
  onPointerDown?:(event:ReactPointerEvent<HTMLDivElement>)=>void;
  onPointerMove?:(event:ReactPointerEvent<HTMLDivElement>)=>void;
  onPointerUp?:(event:ReactPointerEvent<HTMLDivElement>)=>void;
  onPointerCancel?:(event:ReactPointerEvent<HTMLDivElement>)=>void;
};

export function ResizeDivider({className="",orientation,label,min,max,value,onValueChange,onPointerDown,onPointerMove,onPointerUp,onPointerCancel}:ResizeDividerProps){
  const onKeyDown=(event:ReactKeyboardEvent<HTMLDivElement>)=>{
    const negative=orientation==="vertical"?"ArrowLeft":"ArrowUp";
    const positive=orientation==="vertical"?"ArrowRight":"ArrowDown";
    let next:number|null=null;
    if(event.key==="Home")next=min;
    else if(event.key==="End")next=max;
    else if(event.key===negative)next=Math.max(min,value-0.02);
    else if(event.key===positive)next=Math.min(max,value+0.02);
    if(next===null)return;
    event.preventDefault();
    onValueChange(next);
  };
  const beginPointer=(event:ReactPointerEvent<HTMLDivElement>)=>{
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    onPointerDown?.(event);
  };
  const movePointer=(event:ReactPointerEvent<HTMLDivElement>)=>onPointerMove?.(event);
  const finishPointer=(event:ReactPointerEvent<HTMLDivElement>,callback?:ResizeDividerProps["onPointerUp"])=>{
    try{callback?.(event);}finally{
      try{if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);}catch{/* The divider may unmount during a drag. */}
    }
  };

  return <div
    className={`resize-divider resize-divider--${orientation}${className?` ${className}`:""}`}
    role="separator"
    aria-orientation={orientation}
    aria-valuemin={Math.round(min*100)}
    aria-valuemax={Math.round(max*100)}
    aria-valuenow={Math.round(value*100)}
    aria-label={label}
    tabIndex={0}
    onKeyDown={onKeyDown}
    onPointerDown={beginPointer}
    onPointerMove={movePointer}
    onPointerUp={event=>finishPointer(event,onPointerUp)}
    onPointerCancel={event=>finishPointer(event,onPointerCancel)}
  />;
}
