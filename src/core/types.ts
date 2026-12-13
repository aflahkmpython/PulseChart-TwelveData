/** Canonical portable types. All times are UTC epoch milliseconds. */
export type Candle = {
  /** Bucket start. */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  /** Null means unavailable, never zero-filled. */
  v: number | null;
  /** Internal monotone revision for accepted changes. */
  rev: number;
  closed?: boolean;
};

export type Tick = {
  symbol: string;
  /** Provider event time. */
  t: number;
  price: number;
  dayVolume?: number;
};

export type Gap = {
  from: number;
  to: number;
  state: "missing" | "backfilling" | "filled" | "unavailable";
};

export type Timeframe = "1m" | "5m" | "15m" | "1h";
