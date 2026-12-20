import type { ParsedPacket } from "./parser";

export interface PcapStats {
  packetCount: number;
  totalBytes: number;
  durationSeconds: number;
  firstTimestampMs: number | null;
  lastTimestampMs: number | null;
  protocolDistribution: Record<string, number>;
  packetSizeHistogram: { bucket: string; count: number }[];
  interArrivalTimesMs: number[];
  timeSeries: { second: number; packetCount: number; totalBytes: number }[];
}

const SIZE_BUCKETS = [64, 128, 256, 512, 1024, 1500];

export function computePcapStats(packets: ParsedPacket[]): PcapStats {
  if (packets.length === 0) {
    return {
      packetCount: 0,
      totalBytes: 0,
      durationSeconds: 0,
      firstTimestampMs: null,
      lastTimestampMs: null,
      protocolDistribution: {},
      packetSizeHistogram: [],
      interArrivalTimesMs: [],
      timeSeries: [],
    };
  }

  const firstTimestampMs = packets[0].timestampMs;
  const lastTimestampMs = packets[packets.length - 1].timestampMs;
  const totalBytes = packets.reduce((sum, p) => sum + p.originalLength, 0);

  const protocolDistribution: Record<string, number> = {};
  for (const p of packets) {
    protocolDistribution[p.protocol] = (protocolDistribution[p.protocol] ?? 0) + 1;
  }

  const histogramCounts = new Array(SIZE_BUCKETS.length + 1).fill(0);
  for (const p of packets) {
    const idx = SIZE_BUCKETS.findIndex((b) => p.originalLength <= b);
    histogramCounts[idx === -1 ? SIZE_BUCKETS.length : idx]++;
  }
  const packetSizeHistogram = histogramCounts.map((count, i) => ({
    bucket: i < SIZE_BUCKETS.length ? `<= ${SIZE_BUCKETS[i]}B` : `> ${SIZE_BUCKETS[SIZE_BUCKETS.length - 1]}B`,
    count,
  }));

  const interArrivalTimesMs: number[] = [];
  for (let i = 1; i < packets.length; i++) {
    interArrivalTimesMs.push(packets[i].timestampMs - packets[i - 1].timestampMs);
  }

  const timeSeriesMap = new Map<number, { packetCount: number; totalBytes: number }>();
  for (const p of packets) {
    const second = Math.floor((p.timestampMs - firstTimestampMs) / 1000);
    const entry = timeSeriesMap.get(second) ?? { packetCount: 0, totalBytes: 0 };
    entry.packetCount++;
    entry.totalBytes += p.originalLength;
    timeSeriesMap.set(second, entry);
  }
  const timeSeries = Array.from(timeSeriesMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([second, v]) => ({ second, ...v }));

  return {
    packetCount: packets.length,
    totalBytes,
    durationSeconds: Math.max(0, (lastTimestampMs - firstTimestampMs) / 1000),
    firstTimestampMs,
    lastTimestampMs,
    protocolDistribution,
    packetSizeHistogram,
    interArrivalTimesMs,
    timeSeries,
  };
}
