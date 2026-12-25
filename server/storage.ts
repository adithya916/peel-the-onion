import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import { db } from "./db";
import {
  torNodes,
  trafficFlows,
  correlationRuns,
  forensicReports,
  type TorNode,
  type InsertTorNode,
  type TrafficFlow,
  type InsertTrafficFlow,
  type CorrelationRun,
  type InsertCorrelationRun,
  type ForensicReport,
  type InsertForensicReport,
  type DashboardStats,
  type CorrelationMetrics,
} from "@shared/schema";
import { classifyCorrelationStrength } from "./analysis/correlation";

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

  // Correlation Runs
  getAllCorrelationRuns(): Promise<CorrelationRun[]>;
  getRecentCorrelationRuns(limit: number): Promise<CorrelationRun[]>;
  getCorrelationRunById(id: string): Promise<CorrelationRun | undefined>;
  createCorrelationRun(run: InsertCorrelationRun): Promise<CorrelationRun>;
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

  // Correlation Runs
  async getAllCorrelationRuns(): Promise<CorrelationRun[]> {
    return db
      .select()
      .from(correlationRuns)
      .all()
      .sort(
        (a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)
      );
  }

  async getRecentCorrelationRuns(limit: number): Promise<CorrelationRun[]> {
    const all = await this.getAllCorrelationRuns();
    return all.slice(0, limit);
  }

  async getCorrelationRunById(id: string): Promise<CorrelationRun | undefined> {
    return db
      .select()
      .from(correlationRuns)
      .where(eq(correlationRuns.id, id))
      .get();
  }

  async createCorrelationRun(
    insertRun: InsertCorrelationRun
  ): Promise<CorrelationRun> {
    const run: CorrelationRun = {
      id: randomUUID(),
      flowAId: insertRun.flowAId,
      flowBId: insertRun.flowBId,
      pearsonTiming: insertRun.pearsonTiming ?? null,
      pearsonPacketSize: insertRun.pearsonPacketSize ?? null,
      sampleSize: insertRun.sampleSize,
      createdAt: new Date(),
    };
    db.insert(correlationRuns).values(run).run();
    return run;
  }

  async getCorrelationMetrics(): Promise<CorrelationMetrics> {
    const allRuns = db.select().from(correlationRuns).all();
    let strong = 0, moderate = 0, weak = 0, absSum = 0;

    for (const run of allRuns) {
      const strength = classifyCorrelationStrength(run.pearsonTiming);
      if (strength === "high") strong++;
      else if (strength === "medium") moderate++;
      else weak++;
      absSum += run.pearsonTiming !== null ? Math.abs(run.pearsonTiming) : 0;
    }

    return {
      totalRuns: allRuns.length,
      strongCorrelations: strong,
      moderateCorrelations: moderate,
      weakCorrelations: weak,
      averageAbsPearson:
        allRuns.length > 0 ? Math.round((absSum / allRuns.length) * 100) : 0,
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
    const allRuns = db.select().from(correlationRuns).all();
    const allFlows = db.select().from(trafficFlows).all();

    const entryNodes = allNodes.filter((n) => n.nodeType === "entry").length;
    const middleNodes = allNodes.filter((n) => n.nodeType === "middle").length;
    const exitNodes = allNodes.filter((n) => n.nodeType === "exit").length;

    const absSum = allRuns.reduce(
      (sum, r) => sum + (r.pearsonTiming !== null ? Math.abs(r.pearsonTiming) : 0),
      0
    );

    return {
      totalNodes: allNodes.length,
      entryNodes,
      middleNodes,
      exitNodes,
      totalFlows: allFlows.length,
      correlationRuns: allRuns.length,
      averageAbsPearson:
        allRuns.length > 0 ? Math.round((absSum / allRuns.length) * 100) : 0,
      recentUploads: allFlows.length,
    };
  }
}

export const storage: IStorage = new SqliteStorage();
