/** Server-side, credit-aware REST scheduler with bounded retry and request coalescing. */
export class RequestScheduler {
  private nextSlot=0;
  private readonly active=new Map<string,Promise<unknown>>();
  constructor(private readonly creditsPerMinute:number,private readonly now:()=>number=Date.now,private readonly wait:(ms:number,signal:AbortSignal)=>Promise<void>=async(ms,signal)=>{
    if(signal.aborted)throw signal.reason;
    await new Promise<void>((resolve,reject)=>{const id=setTimeout(()=>{signal.removeEventListener("abort",abort);resolve();},ms);const abort=()=>{clearTimeout(id);reject(signal.reason);};signal.addEventListener("abort",abort,{once:true});});
  }){if(!Number.isFinite(creditsPerMinute)||creditsPerMinute<=0||creditsPerMinute>610)throw new RangeError("REST credit limit");}
  run<T>(key:string,signal:AbortSignal,request:()=>Promise<T>):Promise<T>{
    const existing=this.active.get(key);if(existing)return existing as Promise<T>;
    const task=(async()=>{for(let attempt=0;attempt<3;attempt++){
      if(signal.aborted)throw signal.reason;
      const slot=Math.max(this.now(),this.nextSlot);this.nextSlot=slot+60_000/this.creditsPerMinute;
      if(slot>this.now())await this.wait(slot-this.now(),signal);
      try{return await request();}catch(error){if(signal.aborted||attempt===2)throw error;
        const hint=typeof error==="object"&&error!==null&&"retryAfterMs" in error?Number(error.retryAfterMs):0;
        await this.wait(Math.max(Number.isFinite(hint)?hint:0,Math.min(500*2**attempt,5000)),signal);
      }
    }throw new Error("unreachable");})();
    this.active.set(key,task);void task.finally(()=>{if(this.active.get(key)===task)this.active.delete(key);}).catch(()=>{});return task;
  }
}
