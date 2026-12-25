// Real Pearson correlation between two traffic flows' derived series.
// No randomness anywhere in this file: every number here is a deterministic
// function of the two flows' actual parsed packet data.

export function pearsonCorrelation(x: number[], y: number[]): number | null {
  const n = Math.min(x.length, y.length);
  if (n < 2) return null;

  const xs = x.slice(0, n);
  const ys = y.slice(0, n);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let numerator = 0;
  let denomX = 0;
  let denomY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    numerator += dx * dy;
    denomX += dx * dx;
    denomY += dy * dy;
  }

  if (denomX === 0 || denomY === 0) return null; // one series is constant; r is undefined
  return numerator / Math.sqrt(denomX * denomY);
}

interface TimeSeriesPoint {
  second: number;
  packetCount: number;
  totalBytes: number;
}

interface SizeHistogramBucket {
  bucket: string;
  count: number;
}

// Aligns two flows' per-second packet counts by second index (not wall-clock
// time, since the two captures have independent start times) and truncates
// to the shorter series.
export function correlateTimingSeries(
  a: TimeSeriesPoint[],
  b: TimeSeriesPoint[]
): number | null {
  return pearsonCorrelation(
    a.map((p) => p.packetCount),
    b.map((p) => p.packetCount)
  );
}

// Both histograms come from computePcapStats with the same fixed bucket
// boundaries, so they are already aligned by index.
export function correlatePacketSizeHistograms(
  a: SizeHistogramBucket[],
  b: SizeHistogramBucket[]
): number | null {
  return pearsonCorrelation(
    a.map((h) => h.count),
    b.map((h) => h.count)
  );
}

export type CorrelationStrength = "high" | "medium" | "low";

export function classifyCorrelationStrength(r: number | null): CorrelationStrength {
  if (r === null) return "low";
  const abs = Math.abs(r);
  if (abs >= 0.7) return "high";
  if (abs >= 0.4) return "medium";
  return "low";
}
