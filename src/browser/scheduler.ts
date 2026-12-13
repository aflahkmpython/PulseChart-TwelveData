export type FrameRequest=(callback:FrameRequestCallback)=>number;
export type FrameCancel=(id:number)=>void;
/** Coalesces invalidations and remains idle between state changes. */
export class RenderScheduler {
  private frame:number|undefined;
  private baseDirty=false;
  private overlayDirty=false;
  private destroyed=false;
  constructor(private readonly render:(base:boolean,overlay:boolean)=>void,private readonly request:FrameRequest=callback=>requestAnimationFrame(callback),private readonly cancel:FrameCancel=id=>cancelAnimationFrame(id)){}
  invalidate(base=true,overlay=true):void{if(this.destroyed)return;this.baseDirty ||= base;this.overlayDirty ||= overlay;if(this.frame===undefined&&(this.baseDirty||this.overlayDirty))this.frame=this.request(()=>{this.frame=undefined;if(this.destroyed)return;const b=this.baseDirty,o=this.overlayDirty;this.baseDirty=false;this.overlayDirty=false;this.render(b,o);});}
  destroy():void{if(this.destroyed)return;this.destroyed=true;if(this.frame!==undefined)this.cancel(this.frame);this.frame=undefined;this.baseDirty=false;this.overlayDirty=false;}
}
