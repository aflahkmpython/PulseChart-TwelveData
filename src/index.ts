/** Phase 0 package entry. The chart API is implemented incrementally in later phases. */
export const packageName = "pulsechart" as const;

export type { Candle, Tick, Gap, Timeframe } from "./core/types";
export type { FeedAdapter } from "./feed/types";
export { TickAggregator, bucketStart } from "./core/aggregate";
export { SeriesStore, validateCandle } from "./core/series-store";
export { TimeScale, PriceScale, timeframeMs } from "./core/scales";
export { ChartState } from "./core/state";
export { detectGaps, transitionGap } from "./core/gaps";
export { candleGeometry, gapOverlays, crosshair } from "./core/geometry";
export { aggregateCandles } from "./core/timeframe";
export { analyzeRange,exportAnalytics } from "./core/analytics";
export type { RangeAnalytics,AnalyticalSnapshot } from "./core/analytics";
export { DataIntegrity } from "./core/integrity";
export type { DataHealth,IntegrityEvent,ConnectionHealth } from "./core/integrity";
export type { TimeRange, PriceRange } from "./core/scales";
export type { ChartSnapshot } from "./core/state";
export type { ExpectedSession } from "./core/gaps";
export type { Dimensions, PlotArea, AxisTick, CandleGeometry, CrosshairGeometry, GapOverlay } from "./core/geometry";
export { createChart, PulseChart } from "./browser/chart";
export type { ChartOptions } from "./browser/chart";
export type { ChartColors, RenderStats } from "./browser/canvas-renderer";
