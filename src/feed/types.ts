import type { Candle, Tick, Timeframe } from "../core/types";
import type { FeedStatus } from "./shared-socket";
/** Provider-independent transport contract. The caller owns adapter disposal. */
export interface FeedAdapter {
  loadHistory(symbol: string, timeframe: Timeframe, from: number, to: number, signal: AbortSignal): Promise<readonly Candle[]>;
  subscribe(symbol: string, onTick: (tick: Tick) => void, onStatus: (status: FeedStatus) => void): () => void;
}
