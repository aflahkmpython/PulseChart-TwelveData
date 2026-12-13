import type { Tick } from "../core/types";
export type FeedStatus="connecting"|"connected"|"disconnected"|"reconnecting"|"stale"|"unavailable"|"degraded";
export type SocketState="idle"|"connecting"|"open"|"reconnecting"|"degraded"|"destroyed";
type Subscriber={tick:(tick:Tick)=>void;status:(state:FeedStatus)=>void};
type Entry={listeners:Set<Subscriber>;acknowledged:boolean};
export type SocketOptions={maxSymbols?:number;maxConnections?:number;maxRetries?:number;heartbeatMs?:number;staleMs?:number;random?:()=>number;socketFactory?:(url:string)=>WebSocket};
/** One upstream Twelve Data connection, shared across symbol subscribers. */
export class SharedTwelveSocket {
  private readonly entries=new Map<string,Entry>();
  private socket:WebSocket|undefined;
  private stateValue:SocketState="idle";
  private generation=0;
  private retries=0;
  private reconnectTimer:ReturnType<typeof setTimeout>|undefined;
  private heartbeatTimer:ReturnType<typeof setInterval>|undefined;
  private staleTimer:ReturnType<typeof setInterval>|undefined;
  private lastMessage=0;
  private readonly maxSymbols:number;
  private readonly maxRetries:number;
  private readonly heartbeatMs:number;
  private readonly staleMs:number;
  private readonly random:()=>number;
  private readonly socketFactory:(url:string)=>WebSocket;
  constructor(private readonly key:string,options:SocketOptions={}){
    if(!key)throw new TypeError("credential required");
    if((options.maxConnections??1)<1||(options.maxConnections??1)>3)throw new RangeError("connection limit");
    this.maxSymbols=options.maxSymbols??500;this.maxRetries=options.maxRetries??8;this.heartbeatMs=options.heartbeatMs??10_000;this.staleMs=options.staleMs??45_000;this.random=options.random??Math.random;this.socketFactory=options.socketFactory??(url=>new WebSocket(url));
    if(!Number.isInteger(this.maxSymbols)||this.maxSymbols<1||this.maxSymbols>500||!Number.isInteger(this.maxRetries)||this.maxRetries<0||this.heartbeatMs<1000||this.staleMs<this.heartbeatMs)throw new RangeError("socket options");
  }
  get state():SocketState{return this.stateValue;}
  get symbols():number{return this.entries.size;}
  get connectionCount():number{return this.socket&&this.socket.readyState!==WebSocket.CLOSED?1:0;}
  subscribe(symbol:string,onTick:(tick:Tick)=>void,onStatus:(status:FeedStatus)=>void):()=>void{
    if(this.stateValue==="destroyed")throw new Error("socket manager destroyed");
    if(!symbol||symbol.includes(","))throw new TypeError("symbol");
    let entry=this.entries.get(symbol);
    if(!entry){if(this.entries.size>=this.maxSymbols)throw new RangeError("WebSocket subscription credit limit");entry={listeners:new Set(),acknowledged:false};this.entries.set(symbol,entry);}
    const listener:Subscriber={tick:onTick,status:onStatus};entry.listeners.add(listener);
    onStatus(entry.acknowledged?"connected":this.stateValue==="degraded"?"degraded":this.stateValue==="reconnecting"?"reconnecting":"connecting");
    if(this.stateValue==="open"&&!entry.acknowledged)this.send("subscribe",symbol);
    else this.connect();
    let released=false;
    return()=>{if(released)return;released=true;const current=this.entries.get(symbol);current?.listeners.delete(listener);if(current?.listeners.size===0){this.entries.delete(symbol);if(this.stateValue==="open")this.send("unsubscribe",symbol);}if(!this.entries.size)this.closeIdle();};
  }
  private notify(status:FeedStatus):void{for(const entry of this.entries.values())for(const listener of entry.listeners)listener.status(status);}
  private connect():void{
    if(!this.entries.size||this.socket||this.reconnectTimer||this.stateValue==="destroyed"||this.stateValue==="degraded")return;
    this.stateValue=this.retries?"reconnecting":"connecting";this.notify(this.retries?"reconnecting":"connecting");
    const generation=++this.generation;
    try{const socket=this.socketFactory(`wss://ws.twelvedata.com/v1/quotes/price?apikey=${encodeURIComponent(this.key)}`);this.socket=socket;
      socket.onopen=()=>{if(generation!==this.generation)return;this.stateValue="open";this.lastMessage=Date.now();for(const [symbol,entry] of this.entries){entry.acknowledged=false;this.send("subscribe",symbol);}this.heartbeatTimer=setInterval(()=>{if(this.stateValue==="open")this.send("heartbeat");},this.heartbeatMs);this.staleTimer=setInterval(()=>{if(this.stateValue==="open"&&Date.now()-this.lastMessage>this.staleMs){this.notify("stale");socket.close();}},this.heartbeatMs);};
      socket.onmessage=event=>{if(generation!==this.generation)return;this.lastMessage=Date.now();this.message(String(event.data));};
      socket.onerror=()=>{if(generation===this.generation&&socket.readyState!==WebSocket.CLOSED)socket.close();};
      socket.onclose=()=>{if(generation!==this.generation)return;this.socket=undefined;this.clearIntervals();if(!this.entries.size){this.stateValue="idle";return;}this.notify("disconnected");this.retry();};
    }catch{this.socket=undefined;this.retry();}
  }
  private message(raw:string):void{
    let value:unknown;try{value=JSON.parse(raw);}catch{return;}if(!value||typeof value!=="object")return;const data=value as Record<string,unknown>;
    if(data.event==="subscribe-status"){
      for(const item of Array.isArray(data.success)?data.success:[]){const symbol=(item as Record<string,unknown>).symbol;if(typeof symbol!=="string")continue;const entry=this.entries.get(symbol);if(entry){entry.acknowledged=true;this.retries=0;for(const listener of entry.listeners)listener.status("connected");}}
      for(const item of Array.isArray(data.fails)?data.fails:[]){const symbol=(item as Record<string,unknown>).symbol;if(typeof symbol!=="string")continue;const entry=this.entries.get(symbol);if(entry)for(const listener of entry.listeners)listener.status("unavailable");}
      return;
    }
    if(data.event!=="price"||typeof data.symbol!=="string")return;const entry=this.entries.get(data.symbol);if(!entry?.acknowledged)return;
    const t=Number(data.timestamp)*1000,price=Number(data.price),dayVolume=data.day_volume==null?undefined:Number(data.day_volume);
    if(!Number.isSafeInteger(t)||t<0||!Number.isFinite(price)||price<=0||(dayVolume!==undefined&&(!Number.isFinite(dayVolume)||dayVolume<0)))return;
    const tick:Tick=dayVolume===undefined?{symbol:data.symbol,t,price}:{symbol:data.symbol,t,price,dayVolume};for(const listener of entry.listeners)listener.tick(tick);
  }
  private send(action:string,symbol?:string):void{if(this.socket?.readyState!==WebSocket.OPEN)return;this.socket.send(JSON.stringify(symbol?{action,params:{symbols:symbol}}:{action}));}
  private clearIntervals():void{if(this.heartbeatTimer)clearInterval(this.heartbeatTimer);if(this.staleTimer)clearInterval(this.staleTimer);this.heartbeatTimer=undefined;this.staleTimer=undefined;}
  private retry():void{if(!this.entries.size||this.stateValue==="destroyed")return;if(this.retries>=this.maxRetries){this.stateValue="degraded";this.notify("degraded");return;}this.stateValue="reconnecting";const delay=Math.min(500*2**this.retries,30_000)+Math.floor(this.random()*250);this.retries++;this.reconnectTimer=setTimeout(()=>{this.reconnectTimer=undefined;this.connect();},delay);}
  private closeIdle():void{this.generation++;if(this.reconnectTimer)clearTimeout(this.reconnectTimer);this.reconnectTimer=undefined;this.clearIntervals();const socket=this.socket;this.socket=undefined;if(socket&&socket.readyState!==WebSocket.CLOSED)socket.close();this.stateValue="idle";this.retries=0;}
  destroy():void{if(this.stateValue==="destroyed")return;this.closeIdle();this.entries.clear();this.stateValue="destroyed";}
}
