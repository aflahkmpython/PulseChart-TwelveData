# Competitor research harness (not shipped)

Research-only code for `docs/benchmarks.md`. It is not imported by the library, demo, tests or build, and the repository does not depend on these packages.

To reproduce:

```sh
S=$(mktemp -d) && cp research/competitors/* bench/common.js bench/run.mjs "$S" && cd "$S"
npm init -y && npm i lightweight-charts@5.4.0 uplot@1.6.32 playwright-core@1.57.0
node /path/to/pulsechart/scripts/static-server.mjs . 4181 &
node run.mjs "http://127.0.0.1:4181/index.html?lib=lwc" lwc.json
node run.mjs "http://127.0.0.1:4181/index.html?lib=uplot" uplot.json
```

Workload parity:

- **Lightweight Charts** gets a candlestick series plus a volume histogram, which matches PulseChart's OHLC-and-volume view.
- **uPlot** has no built-in candlestick series. Its official candlestick example is demo code, not part of the package. It is measured as a **line of closes** and must not be read as an equivalent OHLC workload.
