# Market Intelligence Overview

Application-only calculations live in `demo/market-intelligence.ts`; the chart library only exposes copied canonical 1m candles over an explicit range. The Overview reads at most 1,500 recent candles per update, never downsampled display geometry. A gap resets indicator warm-up. The active provisional candle supplies the displayed current price but is excluded from indicator initialization. No value is a prediction or recommendation.

## Formulas and missing-data rules

- SMA 20: arithmetic mean of 20 finalized contiguous closes. EMA 20/50: seed with the SMA of the first full period, then `EMA_t = close_t × 2/(n+1) + EMA_(t-1) × (1−2/(n+1))`.
- RSI 14: seed average gain and loss from 14 consecutive close changes. Wilder update is `(previous × 13 + current gain or loss)/14`. RSI is `100 − 100/(1+average gain/average loss)`; zero losses yields 100, and a flat series yields 50.
- MACD: EMA 12 minus EMA 26; signal is EMA 9 of MACD values. The first signal needs 34 contiguous finalized closes. Each EMA is updated in one pass.
- Bias: four observed conditions vote: latest price above EMA 20, EMA 20 above EMA 50, RSI at least 50, and MACD at least its signal. Three or four positive votes are bullish, zero or one bearish, two neutral. Any unavailable condition makes the result “insufficient data”. Alignment is the proportion of the four conditions agreeing with the majority direction, not prediction confidence.
- Performance return at 5m, 15m, 1h or 24h is `latest close / close at exactly latest timestamp minus window − 1`. Missing target timestamps or nonfinal target bars give N/A. The current price can be provisional and is labelled.
- Recent levels use the high and low of finalized 1m candles in the last 60 minutes. Position is `(current price−low)/(high−low)` when high exceeds low. Volatility is the sample standard deviation of contiguous 1m close-to-close log returns in that window, with at least two returns; no annualization. These are observed levels, not confirmed support or resistance.
- The data-quality card reuses Data Integrity Lens coverage, gaps, event time and connection state. Missing provider volume remains N/A.

The Overview is bounded to 1,500 source candles even when paging has loaded more. After a historical correction, the next integrity update re-reads that bounded window and recalculates indicators. Other inspector tabs and the live-only authorization gate remain intact.
