import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertTorNodeSchema, insertTrafficFlowSchema, insertForensicReportSchema } from "@shared/schema";
import multer from "multer";
import { parsePcap } from "./pcap/parser";
import { computePcapStats } from "./pcap/stats";
import {
  correlateTimingSeries,
  correlatePacketSizeHistograms,
} from "./analysis/correlation";

const upload = multer({ storage: multer.memoryStorage() });

export async function registerRoutes(app: Express): Promise<Server> {
  // Dashboard Stats
  app.get("/api/stats", async (_req, res) => {
    try {
      const stats = await storage.getDashboardStats();
      res.json(stats);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch stats" });
    }
  });

  // TOR Nodes Endpoints
  app.get("/api/tor-nodes", async (_req, res) => {
    try {
      const nodes = await storage.getAllNodes();
      res.json(nodes);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch nodes" });
    }
  });

  app.post("/api/tor-nodes/collect", async (_req, res) => {
    try {
      // Fetch from Onionoo API
      const response = await fetch("https://onionoo.torproject.org/details?limit=200");
      const data = await response.json();

      if (!data.relays || !Array.isArray(data.relays)) {
        return res.status(500).json({ error: "Invalid response from Onionoo API" });
      }

      // Process and categorize relays
      const nodesToInsert = data.relays.map((relay: any) => {
        const flags = relay.flags || [];
        let nodeType = "middle";

        if (flags.includes("Guard")) {
          nodeType = "entry";
        } else if (flags.includes("Exit")) {
          nodeType = "exit";
        }

        return {
          fingerprint: relay.fingerprint || "",
          nickname: relay.nickname || "Unknown",
          ipAddress: relay.or_addresses?.[0]?.split(":")?.[0] || "0.0.0.0",
          orPort: parseInt(relay.or_addresses?.[0]?.split(":")?.[1] || "9001"),
          nodeType,
          flags,
          bandwidth: relay.observed_bandwidth || 0,
          country: relay.country || null,
          metadata: {
            platform: relay.platform,
            version: relay.version,
            consensus_weight: relay.consensus_weight,
          },
        };
      });

      const nodes = await storage.upsertNodes(nodesToInsert);
      res.json({ success: true, count: nodes.length, nodes });
    } catch (error: any) {
      console.error("Error collecting TOR nodes:", error);
      res.status(500).json({ error: error.message || "Failed to collect TOR nodes" });
    }
  });

  // Traffic Flow Endpoints
  app.get("/api/traffic-flows", async (_req, res) => {
    try {
      const flows = await storage.getAllFlows();
      res.json(flows);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch traffic flows" });
    }
  });

  app.post("/api/traffic-flows/upload", upload.single("pcap"), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }

      const fileName = req.file.originalname;
      const fileSize = req.file.size;

      let parsed;
      try {
        parsed = parsePcap(req.file.buffer);
      } catch (parseError: any) {
        return res.status(400).json({ error: parseError.message || "Failed to parse PCAP file" });
      }

      const stats = computePcapStats(parsed.packets);

      const flowData = {
        fileName,
        packetCount: stats.packetCount,
        totalSize: fileSize,
        duration: Math.round(stats.durationSeconds),
        metadata: {
          linkType: parsed.linkType,
          protocolDistribution: stats.protocolDistribution,
        },
        parsedData: {
          packetSizeHistogram: stats.packetSizeHistogram,
          timeSeries: stats.timeSeries,
          interArrivalTimesMs: stats.interArrivalTimesMs,
          firstTimestampMs: stats.firstTimestampMs,
          lastTimestampMs: stats.lastTimestampMs,
        },
      };

      const flow = await storage.createFlow(flowData);

      res.json(flow);
    } catch (error: any) {
      console.error("Error uploading PCAP:", error);
      res.status(500).json({ error: error.message || "Failed to upload PCAP file" });
    }
  });

  // Correlation Run Endpoints
  app.get("/api/correlation-runs", async (_req, res) => {
    try {
      const runs = await storage.getAllCorrelationRuns();
      res.json(runs);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch correlation runs" });
    }
  });

  app.get("/api/correlation-runs/recent", async (_req, res) => {
    try {
      const runs = await storage.getRecentCorrelationRuns(10);
      res.json(runs);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch recent correlation runs" });
    }
  });

  app.get("/api/correlation-runs/metrics", async (_req, res) => {
    try {
      const metrics = await storage.getCorrelationMetrics();
      res.json(metrics);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch correlation metrics" });
    }
  });

  app.post("/api/correlation-runs", async (req, res) => {
    try {
      const { flowAId, flowBId } = req.body;

      if (!flowAId || !flowBId) {
        return res.status(400).json({ error: "flowAId and flowBId are required" });
      }
      if (flowAId === flowBId) {
        return res.status(400).json({ error: "Select two different flows for vantage A and B" });
      }

      const [flowA, flowB] = await Promise.all([
        storage.getFlowById(flowAId),
        storage.getFlowById(flowBId),
      ]);
      if (!flowA || !flowB) {
        return res.status(404).json({ error: "One or both traffic flows were not found" });
      }

      const parsedA = (flowA.parsedData || {}) as Record<string, any>;
      const parsedB = (flowB.parsedData || {}) as Record<string, any>;
      const timeSeriesA = Array.isArray(parsedA.timeSeries) ? parsedA.timeSeries : [];
      const timeSeriesB = Array.isArray(parsedB.timeSeries) ? parsedB.timeSeries : [];
      const histogramA = Array.isArray(parsedA.packetSizeHistogram) ? parsedA.packetSizeHistogram : [];
      const histogramB = Array.isArray(parsedB.packetSizeHistogram) ? parsedB.packetSizeHistogram : [];

      const pearsonTiming = correlateTimingSeries(timeSeriesA, timeSeriesB);
      const pearsonPacketSize = correlatePacketSizeHistograms(histogramA, histogramB);

      const run = await storage.createCorrelationRun({
        flowAId,
        flowBId,
        pearsonTiming,
        pearsonPacketSize,
        sampleSize: Math.min(timeSeriesA.length, timeSeriesB.length),
      });

      res.json(run);
    } catch (error: any) {
      console.error("Error creating correlation run:", error);
      res.status(500).json({ error: error.message || "Failed to create correlation run" });
    }
  });

  // Forensic Report Endpoints
  app.get("/api/reports", async (_req, res) => {
    try {
      const reports = await storage.getAllReports();
      res.json(reports);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch reports" });
    }
  });

  app.post("/api/reports/generate", async (req, res) => {
    try {
      const { title, reportType } = req.body;

      if (!title) {
        return res.status(400).json({ error: "Title is required" });
      }

      // Gather data for the report
      const nodes = await storage.getAllNodes();
      const runs = await storage.getAllCorrelationRuns();
      const flows = await storage.getAllFlows();

      const absPearsonSum = runs.reduce(
        (sum, r) => sum + (r.pearsonTiming !== null ? Math.abs(r.pearsonTiming) : 0),
        0
      );

      const reportData = {
        title,
        reportType: reportType || "full",
        nodeCount: nodes.length,
        correlationCount: runs.length,
        confidenceAverage:
          runs.length > 0 ? Math.round((absPearsonSum / runs.length) * 100) : 0,
        data: {
          nodes: nodes.slice(0, 50),
          correlationRuns: runs.slice(0, 20),
          flows: flows.slice(0, 10),
          summary: {
            totalNodes: nodes.length,
            entryNodes: nodes.filter((n) => n.nodeType === "entry").length,
            exitNodes: nodes.filter((n) => n.nodeType === "exit").length,
            strongCorrelationRuns: runs.filter(
              (r) => r.pearsonTiming !== null && Math.abs(r.pearsonTiming) >= 0.7
            ).length,
          },
        },
      };

      const report = await storage.createReport(reportData);
      res.json(report);
    } catch (error: any) {
      console.error("Error generating report:", error);
      res.status(500).json({ error: error.message || "Failed to generate report" });
    }
  });

  app.get("/api/reports/:id/export", async (req, res) => {
    try {
      const { id } = req.params;
      const report = await storage.getReportById(id);

      if (!report) {
        return res.status(404).json({ error: "Report not found" });
      }

      res.json(report);
    } catch (error) {
      res.status(500).json({ error: "Failed to export report" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
