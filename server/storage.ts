import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import { db } from "./db";
import {
  torNodes,
  trafficFlows,
  correlations,
  forensicReports,
  type TorNode,
  type InsertTorNode,
  type TrafficFlow,
  type InsertTrafficFlow,
  type Correlation,
  type InsertCorrelation,
  type ForensicReport,
  type InsertForensicReport,
  type DashboardStats,
  type CorrelationMetrics,
} from "@shared/schema";

export interface IStorage {
  // TOR Nodes
  getAllNodes(): Promise<TorNode[]>;
  getNodeById(id: string): Promise<TorNode | undefined>;
  createNode(node: InsertTorNode): Promise<TorNode>;
  // Insert new relays, update existing ones (matched by fingerprint), and
  // remove relays no longer present in the given set.
  upsertNodes(nodes: InsertTorNode[]): Promise<TorNode[]>;

  // Traffic Flows
  getAllFlows(): Promise<TrafficFlow[]>;
  getFlowById(id: string): Promise<TrafficFlow | undefined>;
  createFlow(flow: InsertTrafficFlow): Promise<TrafficFlow>;

  // Correlations
  getAllCorrelations(): Promise<Correlation[]>;
  getRecentCorrelations(limit: number): Promise<Correlation[]>;
  getCorrelationById(id: string): Promise<Correlation | undefined>;
  createCorrelation(correlation: InsertCorrelation): Promise<Correlation>;
  getCorrelationMetrics(): Promise<CorrelationMetrics>;

  // Forensic Reports
  getAllReports(): Promise<ForensicReport[]>;
  getReportById(id: string): Promise<ForensicReport | undefined>;
  createReport(report: InsertForensicReport): Promise<ForensicReport>;

  // Dashboard Stats
  getDashboardStats(): Promise<DashboardStats>;
}

export class SqliteStorage implements IStorage {
  // TOR Nodes
  async getAllNodes(): Promise<TorNode[]> {
    return db.select().from(torNodes).all();
  }

  async getNodeById(id: string): Promise<TorNode | undefined> {
    return db.select().from(torNodes).where(eq(torNodes.id, id)).get();
  }

  async createNode(insertNode: InsertTorNode): Promise<TorNode> {
    const node: TorNode = {
      id: randomUUID(),
      fingerprint: insertNode.fingerprint,
      nickname: insertNode.nickname,
      ipAddress: insertNode.ipAddress,
      orPort: insertNode.orPort,
      nodeType: insertNode.nodeType,
      flags: insertNode.flags ?? null,
      bandwidth: insertNode.bandwidth ?? null,
      country: insertNode.country ?? null,
      metadata: insertNode.metadata ?? null,
      lastSeen: new Date(),
    };
    db.insert(torNodes).values(node).run();
    return node;
  }

  async upsertNodes(insertNodes: InsertTorNode[]): Promise<TorNode[]> {
    const seenFingerprints = new Set(insertNodes.map((n) => n.fingerprint));
    const existingNodes = db.select().from(torNodes).all();
    const existingByFingerprint = new Map(
      existingNodes.map((n) => [n.fingerprint, n])
    );

    const result: TorNode[] = [];
    for (const insertNode of insertNodes) {
      const existing = existingByFingerprint.get(insertNode.fingerprint);
      if (existing) {
        const updated: TorNode = {
          ...existing,
          nickname: insertNode.nickname,
          ipAddress: insertNode.ipAddress,
          orPort: insertNode.orPort,
          nodeType: insertNode.nodeType,
          flags: insertNode.flags ?? null,
          bandwidth: insertNode.bandwidth ?? null,
          country: insertNode.country ?? null,
          metadata: insertNode.metadata ?? null,
          lastSeen: new Date(),
        };
        db.update(torNodes)
          .set(updated)
          .where(eq(torNodes.id, existing.id))
          .run();
        result.push(updated);
      } else {
        const node: TorNode = {
          id: randomUUID(),
          fingerprint: insertNode.fingerprint,
          nickname: insertNode.nickname,
          ipAddress: insertNode.ipAddress,
          orPort: insertNode.orPort,
          nodeType: insertNode.nodeType,
          flags: insertNode.flags ?? null,
          bandwidth: insertNode.bandwidth ?? null,
          country: insertNode.country ?? null,
          metadata: insertNode.metadata ?? null,
          lastSeen: new Date(),
        };
        db.insert(torNodes).values(node).run();
        result.push(node);
      }
    }

    // Relays no longer reported by the source are removed, not left stale.
    for (const existing of existingNodes) {
      if (!seenFingerprints.has(existing.fingerprint)) {
        db.delete(torNodes).where(eq(torNodes.id, existing.id)).run();
      }
    }

    return result;
  }

  // Traffic Flows
  async getAllFlows(): Promise<TrafficFlow[]> {
    return db
      .select()
      .from(trafficFlows)
      .all()
      .sort(
        (a, b) => (b.uploadedAt?.getTime() || 0) - (a.uploadedAt?.getTime() || 0)
      );
  }

  async getFlowById(id: string): Promise<TrafficFlow | undefined> {
    return db.select().from(trafficFlows).where(eq(trafficFlows.id, id)).get();
  }

  async createFlow(insertFlow: InsertTrafficFlow): Promise<TrafficFlow> {
    const flow: TrafficFlow = {
      id: randomUUID(),
      fileName: insertFlow.fileName,
      packetCount: insertFlow.packetCount,
      totalSize: insertFlow.totalSize,
      duration: insertFlow.duration ?? null,
      metadata: insertFlow.metadata ?? null,
      parsedData: insertFlow.parsedData ?? null,
      uploadedAt: new Date(),
    };
    db.insert(trafficFlows).values(flow).run();
    return flow;
  }

  // Correlations
  async getAllCorrelations(): Promise<Correlation[]> {
    return db
      .select()
      .from(correlations)
      .all()
      .sort(
        (a, b) => (b.timestamp?.getTime() || 0) - (a.timestamp?.getTime() || 0)
      );
  }

  async getRecentCorrelations(limit: number): Promise<Correlation[]> {
    const all = await this.getAllCorrelations();
    return all.slice(0, limit);
  }

  async getCorrelationById(id: string): Promise<Correlation | undefined> {
    return db.select().from(correlations).where(eq(correlations.id, id)).get();
  }

  async createCorrelation(
    insertCorrelation: InsertCorrelation
  ): Promise<Correlation> {
    const correlation: Correlation = {
      id: randomUUID(),
      entryNodeId: insertCorrelation.entryNodeId ?? null,
      exitNodeId: insertCorrelation.exitNodeId ?? null,
      trafficFlowId: insertCorrelation.trafficFlowId ?? null,
      correlationScore: insertCorrelation.correlationScore,
      confidence: insertCorrelation.confidence,
      metadata: insertCorrelation.metadata ?? null,
      timestamp: new Date(),
    };
    db.insert(correlations).values(correlation).run();
    return correlation;
  }

  async getCorrelationMetrics(): Promise<CorrelationMetrics> {
    const allCorrelations = db.select().from(correlations).all();
    const high = allCorrelations.filter((c) => c.confidence === "high").length;
    const medium = allCorrelations.filter((c) => c.confidence === "medium").length;
    const low = allCorrelations.filter((c) => c.confidence === "low").length;

    const avgScore =
      allCorrelations.length > 0
        ? Math.round(
            allCorrelations.reduce((sum, c) => sum + c.correlationScore, 0) /
              allCorrelations.length
          )
        : 0;

    return {
      totalCorrelations: allCorrelations.length,
      highConfidence: high,
      mediumConfidence: medium,
      lowConfidence: low,
      averageScore: avgScore,
    };
  }

  // Forensic Reports
  async getAllReports(): Promise<ForensicReport[]> {
    return db
      .select()
      .from(forensicReports)
      .all()
      .sort(
        (a, b) =>
          (b.generatedAt?.getTime() || 0) - (a.generatedAt?.getTime() || 0)
      );
  }

  async getReportById(id: string): Promise<ForensicReport | undefined> {
    return db
      .select()
      .from(forensicReports)
      .where(eq(forensicReports.id, id))
      .get();
  }

  async createReport(
    insertReport: InsertForensicReport
  ): Promise<ForensicReport> {
    const report: ForensicReport = {
      id: randomUUID(),
      title: insertReport.title,
      reportType: insertReport.reportType,
      nodeCount: insertReport.nodeCount ?? null,
      correlationCount: insertReport.correlationCount ?? null,
      confidenceAverage: insertReport.confidenceAverage ?? null,
      data: insertReport.data,
      exported: insertReport.exported ?? false,
      generatedAt: new Date(),
    };
    db.insert(forensicReports).values(report).run();
    return report;
  }

  // Dashboard Stats
  async getDashboardStats(): Promise<DashboardStats> {
    const allNodes = db.select().from(torNodes).all();
    const allCorrelations = db.select().from(correlations).all();
    const allFlows = db.select().from(trafficFlows).all();

    const entryNodes = allNodes.filter((n) => n.nodeType === "entry").length;
    const middleNodes = allNodes.filter((n) => n.nodeType === "middle").length;
    const exitNodes = allNodes.filter((n) => n.nodeType === "exit").length;

    const identifiedEntryNodes = new Set(
      allCorrelations.map((c) => c.entryNodeId).filter(Boolean)
    ).size;

    const avgConfidence =
      allCorrelations.length > 0
        ? Math.round(
            allCorrelations.reduce((sum, c) => sum + c.correlationScore, 0) /
              allCorrelations.length
          )
        : 0;

    return {
      totalNodes: allNodes.length,
      entryNodes,
      middleNodes,
      exitNodes,
      activeCorrelations: allCorrelations.length,
      identifiedEntryNodes,
      averageConfidence: avgConfidence,
      recentUploads: allFlows.length,
    };
  }
}

export const storage: IStorage = new SqliteStorage();
