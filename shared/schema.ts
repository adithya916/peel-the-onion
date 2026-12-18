import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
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

// Correlation Result Schema
export const correlations = sqliteTable("correlations", {
  id: text("id").primaryKey(),
  entryNodeId: text("entry_node_id").references(() => torNodes.id),
  exitNodeId: text("exit_node_id").references(() => torNodes.id),
  trafficFlowId: text("traffic_flow_id").references(() => trafficFlows.id),
  correlationScore: integer("correlation_score").notNull(), // 0-100
  confidence: text("confidence").notNull(), // 'high', 'medium', 'low'
  timestamp: integer("timestamp", { mode: "timestamp" }),
  metadata: text("metadata", { mode: "json" }).$type<Record<string, unknown>>(),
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

export const insertCorrelationSchema = createInsertSchema(correlations).omit({
  id: true,
  timestamp: true,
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

export type Correlation = typeof correlations.$inferSelect;
export type InsertCorrelation = z.infer<typeof insertCorrelationSchema>;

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
  totalCorrelations: number;
  highConfidence: number;
  mediumConfidence: number;
  lowConfidence: number;
  averageScore: number;
}

export interface DashboardStats {
  totalNodes: number;
  entryNodes: number;
  middleNodes: number;
  exitNodes: number;
  activeCorrelations: number;
  identifiedEntryNodes: number;
  averageConfidence: number;
  recentUploads: number;
}
