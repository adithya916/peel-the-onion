import { useQuery } from "@tanstack/react-query";
import { MetricCard } from "@/components/metric-card";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import {
  Activity,
  Database,
  GitBranch,
  Network,
  TrendingUp,
  FileText,
  ArrowRight,
  Shield
} from "lucide-react";
import { Link } from "wouter";
import { DashboardStats, CorrelationRun } from "@shared/schema";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function Dashboard() {
  const { data: stats, isLoading: statsLoading } = useQuery<DashboardStats>({
    queryKey: ["/api/stats"],
  });

  const { data: recentRuns, isLoading: runsLoading } = useQuery<CorrelationRun[]>({
    queryKey: ["/api/correlation-runs/recent"],
  });

  if (statsLoading) {
    return (
      <div className="p-8 space-y-8">
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i}>
              <CardHeader className="space-y-2">
                <Skeleton className="h-4 w-24" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-9 w-16" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-8 space-y-8 relative">
      <div className="absolute inset-0 data-grid opacity-5 pointer-events-none" />
      <div className="relative z-10">
        <h1 className="text-3xl font-bold font-mono uppercase tracking-wider text-primary neon-text">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-2 font-mono tracking-wide">
          TOR NETWORK FORENSIC ANALYSIS OVERVIEW
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Total Nodes"
          value={stats?.totalNodes || 0}
          icon={Database}
          change={`${stats?.entryNodes || 0} Entry, ${stats?.exitNodes || 0} Exit`}
        />
        <MetricCard
          title="Correlation Runs"
          value={stats?.correlationRuns || 0}
          icon={GitBranch}
        />
        <MetricCard
          title="Traffic Flows"
          value={stats?.totalFlows || 0}
          icon={FileText}
        />
        <MetricCard
          title="Avg |Pearson r|"
          value={`${stats?.averageAbsPearson || 0}%`}
          icon={TrendingUp}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-medium">Recent Correlation Runs</CardTitle>
            <CardDescription>Latest two-vantage Pearson correlation results</CardDescription>
          </CardHeader>
          <CardContent>
            {runsLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : !recentRuns || recentRuns.length === 0 ? (
              <div className="text-center py-12 relative">
                <div className="p-4 rounded-full bg-primary/5 border-2 border-primary/20 w-fit mx-auto mb-4 cyber-glow">
                  <Network className="w-12 h-12 text-primary drop-shadow-[0_0_8px_hsl(var(--primary))]" />
                </div>
                <p className="text-sm text-muted-foreground font-mono uppercase tracking-wide">No correlation runs yet</p>
                <Link href="/analysis">
                  <Button variant="outline" size="sm" className="mt-6" data-testid="button-upload-pcap">
                    Upload PCAP File
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                {recentRuns.slice(0, 5).map((run) => {
                  const abs = run.pearsonTiming !== null ? Math.abs(run.pearsonTiming) : 0;
                  const strength = abs >= 0.7 ? "high" : abs >= 0.4 ? "medium" : "low";
                  return (
                    <div
                      key={run.id}
                      className="flex items-center justify-between p-4 rounded-md border-2 border-primary/30 hover-elevate bg-card/50 backdrop-blur-sm transition-all duration-300 hover:border-primary/60 hover:shadow-lg hover:shadow-primary/20 relative overflow-hidden group"
                      data-testid={`correlation-${run.id}`}
                    >
                      <div className="absolute inset-0 holographic opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-mono text-foreground">
                            {run.flowAId.substring(0, 8)}...
                          </span>
                          <ArrowRight className="w-3 h-3 text-muted-foreground" />
                          <span className="text-sm font-mono text-foreground">
                            {run.flowBId.substring(0, 8)}...
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">
                          r = {run.pearsonTiming !== null ? run.pearsonTiming.toFixed(3) : "undefined"}
                        </p>
                      </div>
                      <StatusBadge type="confidence" value={strength} />
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-medium">Quick Actions</CardTitle>
            <CardDescription>Start analyzing TOR network traffic</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Link href="/collection">
              <Button className="w-full justify-start" variant="outline" data-testid="button-collect-nodes">
                <Database className="w-4 h-4 mr-2" />
                Collect TOR Node Data
              </Button>
            </Link>
            <Link href="/analysis">
              <Button className="w-full justify-start" variant="outline" data-testid="button-analyze-traffic">
                <Activity className="w-4 h-4 mr-2" />
                Analyze Traffic (Upload PCAP)
              </Button>
            </Link>
            <Link href="/topology">
              <Button className="w-full justify-start" variant="outline" data-testid="button-view-topology">
                <Network className="w-4 h-4 mr-2" />
                View Network Topology
              </Button>
            </Link>
            <Link href="/reports">
              <Button className="w-full justify-start" data-testid="button-generate-report">
                <Shield className="w-4 h-4 mr-2" />
                Generate Forensic Report
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-medium">Node Distribution</CardTitle>
          <CardDescription>TOR network node types breakdown</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-6">
            <div className="text-center">
              <div className="text-3xl font-bold tabular-nums text-chart-1">
                {stats?.entryNodes || 0}
              </div>
              <div className="mt-2">
                <StatusBadge type="node" value="entry" />
              </div>
            </div>
            <div className="text-center">
              <div className="text-3xl font-bold tabular-nums text-chart-2">
                {stats?.middleNodes || 0}
              </div>
              <div className="mt-2">
                <StatusBadge type="node" value="middle" />
              </div>
            </div>
            <div className="text-center">
              <div className="text-3xl font-bold tabular-nums text-chart-4">
                {stats?.exitNodes || 0}
              </div>
              <div className="mt-2">
                <StatusBadge type="node" value="exit" />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
