import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// TOR Node/Relay Schema
export const torNodes = sqliteTable("tor_nodes", {
  id: text("id").primaryKey(),
  fingerprint: text("fingerprint").notNull().unique(),
  nickname: text("nickname").notNull(),
  ipAddress: text("ip_address").notNull(),
  orPort: integer("or_port").notNull(),
  nodeType: text("node_type").notNull(), // 'entry', 'middle', 'exit'
  flags: text("flags", { mode: "json" }).$type<string[]>(),
  bandwidth: integer("bandwidth"),
  country: text("country"),
  lastSeen: integer("last_seen", { mode: "timestamp" }),
  metadata: text("metadata", { mode: "json" }).$type<Record<string, unknown>>(),
});

// Traffic Flow Schema
export const trafficFlows = sqliteTable("traffic_flows", {
  id: text("id").primaryKey(),
  fileName: text("file_name").notNull(),
  uploadedAt: integer("uploaded_at", { mode: "timestamp" }),
  packetCount: integer("packet_count").notNull(),
  totalSize: integer("total_size").notNull(),
  duration: integer("duration"), // in seconds
  metadata: text("metadata", { mode: "json" }).$type<Record<string, unknown>>(),
  parsedData: text("parsed_data", { mode: "json" }).$type<Record<string, unknown>>(),
});

// Correlation Run Schema — a real Pearson correlation between two uploaded
// traffic flows ("vantage A" and "vantage B"), not a pairing of TOR nodes.
export const correlationRuns = sqliteTable("correlation_runs", {
  id: text("id").primaryKey(),
  flowAId: text("flow_a_id").notNull().references(() => trafficFlows.id),
  flowBId: text("flow_b_id").notNull().references(() => trafficFlows.id),
  pearsonTiming: real("pearson_timing"), // -1..1, or null if undefined (constant series)
  pearsonPacketSize: real("pearson_packet_size"),
  sampleSize: integer("sample_size").notNull(), // number of aligned points used for the timing correlation
  createdAt: integer("created_at", { mode: "timestamp" }),
});

// Forensic Report Schema
export const forensicReports = sqliteTable("forensic_reports", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  generatedAt: integer("generated_at", { mode: "timestamp" }),
  reportType: text("report_type").notNull(), // 'full', 'summary', 'node-specific'
  nodeCount: integer("node_count"),
  correlationCount: integer("correlation_count"),
  confidenceAverage: integer("confidence_average"),
  data: text("data", { mode: "json" }).notNull().$type<Record<string, unknown>>(),
  exported: integer("exported", { mode: "boolean" }).default(false),
});

// Insert Schemas
export const insertTorNodeSchema = createInsertSchema(torNodes).omit({
  id: true,
  lastSeen: true,
});

export const insertTrafficFlowSchema = createInsertSchema(trafficFlows).omit({
  id: true,
  uploadedAt: true,
});

export const insertCorrelationRunSchema = createInsertSchema(correlationRuns).omit({
  id: true,
  createdAt: true,
});

export const insertForensicReportSchema = createInsertSchema(forensicReports).omit({
  id: true,
  generatedAt: true,
});

// TypeScript Types
export type TorNode = typeof torNodes.$inferSelect;
export type InsertTorNode = z.infer<typeof insertTorNodeSchema>;

export type TrafficFlow = typeof trafficFlows.$inferSelect;
export type InsertTrafficFlow = z.infer<typeof insertTrafficFlowSchema>;

export type CorrelationRun = typeof correlationRuns.$inferSelect;
export type InsertCorrelationRun = z.infer<typeof insertCorrelationRunSchema>;

export type ForensicReport = typeof forensicReports.$inferSelect;
export type InsertForensicReport = z.infer<typeof insertForensicReportSchema>;

// Additional types for frontend use
export interface NetworkTopologyNode {
  id: string;
  fingerprint: string;
  nickname: string;
  ipAddress: string;
  nodeType: 'entry' | 'middle' | 'exit';
  x?: number;
  y?: number;
  connections: string[];
}

export interface CorrelationMetrics {
  totalRuns: number;
  strongCorrelations: number; // |r| >= 0.7, timing
  moderateCorrelations: number; // 0.4 <= |r| < 0.7
  weakCorrelations: number; // |r| < 0.4 or undefined
  averageAbsPearson: number; // 0-100, mean of |pearsonTiming| across runs
}

export interface DashboardStats {
  totalNodes: number;
  entryNodes: number;
  middleNodes: number;
  exitNodes: number;
  totalFlows: number;
  correlationRuns: number;
  averageAbsPearson: number; // 0-100, mean of |pearsonTiming| across all runs
  recentUploads: number;
}
