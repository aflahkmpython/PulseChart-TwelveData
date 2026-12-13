export type GestureCallbacks={pan:(dx:number)=>void;zoom:(factor:number,x:number)=>void;hover:(x:number,y:number)=>void;clearHover:()=>void};
/** Pointer and wheel translation only; viewport math stays in ChartState. */
export class ChartInteractions {
  private readonly pointers=new Map<number,{x:number;y:number}>();
  private readonly abort=new AbortController();
  private lastSingleX:number|undefined;
  private lastPinch:{distance:number;midpoint:number}|undefined;
  constructor(private readonly surface:HTMLElement,private readonly callbacks:GestureCallbacks){
    if(typeof surface.addEventListener!=="function")return;
    surface.style.touchAction="none";
    const opts={signal:this.abort.signal};
    surface.addEventListener("pointerdown",this.down,opts);surface.addEventListener("pointermove",this.move,opts);
    surface.addEventListener("pointerup",this.end,opts);surface.addEventListener("pointercancel",this.end,opts);
    surface.addEventListener("lostpointercapture",this.end,opts);surface.addEventListener("pointerleave",this.leave,opts);
    surface.addEventListener("wheel",this.wheel,{signal:this.abort.signal,passive:false});
  }
  private local(event:PointerEvent|WheelEvent):{x:number;y:number}{const r=this.surface.getBoundingClientRect();return{x:event.clientX-r.left,y:event.clientY-r.top};}
  private pinch():{distance:number;midpoint:number}|undefined{const p=[...this.pointers.values()];if(p.length<2)return;const a=p[0]!,b=p[1]!;return{distance:Math.hypot(a.x-b.x,a.y-b.y),midpoint:(a.x+b.x)/2};}
  private down=(event:PointerEvent):void=>{if(event.pointerType==="mouse"&&event.button!==0)return;const p=this.local(event);this.pointers.set(event.pointerId,p);this.surface.setPointerCapture?.(event.pointerId);if(this.pointers.size===1){this.lastSingleX=p.x;this.lastPinch=undefined;this.callbacks.hover(p.x,p.y);}else if(this.pointers.size===2){this.lastSingleX=undefined;this.lastPinch=this.pinch();this.callbacks.clearHover();}};
  private move=(event:PointerEvent):void=>{const p=this.local(event);if(!this.pointers.has(event.pointerId)){if(event.pointerType!=="touch")this.callbacks.hover(p.x,p.y);return;}this.pointers.set(event.pointerId,p);if(this.pointers.size===1){if(this.lastSingleX!==undefined)this.callbacks.pan(p.x-this.lastSingleX);this.lastSingleX=p.x;this.callbacks.hover(p.x,p.y);}else{const next=this.pinch();const old=this.lastPinch;if(next&&old&&old.distance>0&&next.distance>0){this.callbacks.pan(next.midpoint-old.midpoint);this.callbacks.zoom(next.distance/old.distance,next.midpoint);}this.lastPinch=next;}};
  private end=(event:PointerEvent):void=>{if(!this.pointers.delete(event.pointerId))return;if(this.surface.hasPointerCapture?.(event.pointerId))this.surface.releasePointerCapture(event.pointerId);if(this.pointers.size===1){const p=[...this.pointers.values()][0]!;this.lastSingleX=p.x;this.lastPinch=undefined;this.callbacks.hover(p.x,p.y);}else if(this.pointers.size===0){this.lastSingleX=undefined;this.lastPinch=undefined;this.callbacks.clearHover();}else this.lastPinch=this.pinch();};
  private leave=():void=>{if(this.pointers.size===0)this.callbacks.clearHover();};
  private wheel=(event:WheelEvent):void=>{const p=this.local(event);const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?this.surface.clientHeight:1);if(!Number.isFinite(delta))return;event.preventDefault();this.callbacks.zoom(Math.exp(Math.max(-5,Math.min(5,-delta*.001))),p.x);};
  destroy():void{this.abort.abort();this.pointers.clear();this.lastSingleX=undefined;this.lastPinch=undefined;this.callbacks.clearHover();}
}
