import { useState, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { GitBranch, FileUp, CheckCircle2, AlertCircle, Info } from "lucide-react";
import { CorrelationRun, CorrelationMetrics, TrafficFlow } from "@shared/schema";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

// Mirrors server/analysis/correlation.ts's classifyCorrelationStrength thresholds,
// for display purposes only -- the real coefficient is always computed server-side.
function classifyStrength(r: number | null): "high" | "medium" | "low" {
  if (r === null) return "low";
  const abs = Math.abs(r);
  if (abs >= 0.7) return "high";
  if (abs >= 0.4) return "medium";
  return "low";
}

function formatR(r: number | null): string {
  return r === null ? "undefined" : r.toFixed(3);
}

interface VantageUploadProps {
  label: string;
  file: File | null;
  uploadedFlow: TrafficFlow | null;
  onFileSelected: (file: File) => void;
  onClear: () => void;
  disabled: boolean;
}

function VantageUpload({ label, file, uploadedFlow, onFileSelected, onClear, disabled }: VantageUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const f = event.target.files?.[0];
    if (!f) return;
    if (!/\.(pcap|cap)$/i.test(f.name)) {
      toast({
        title: "Invalid File Type",
        description: "Please select a .pcap or .cap file. .pcapng is not supported.",
        variant: "destructive",
      });
      return;
    }
    onFileSelected(f);
  };

  return (
    <div className="border-2 border-dashed rounded-lg p-6 text-center hover-elevate">
      <input
        ref={inputRef}
        type="file"
        accept=".pcap,.cap"
        onChange={handleChange}
        className="hidden"
        data-testid={`input-vantage-${label.toLowerCase()}`}
      />
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-3">
        Vantage {label}
      </p>
      {!file && !uploadedFlow ? (
        <div className="space-y-3">
          <FileUp className="w-8 h-8 text-muted-foreground mx-auto" />
          <Button
            onClick={() => inputRef.current?.click()}
            variant="outline"
            size="sm"
            disabled={disabled}
            data-testid={`button-browse-vantage-${label.toLowerCase()}`}
          >
            Select PCAP File
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {uploadedFlow ? (
            <CheckCircle2 className="w-8 h-8 text-chart-5 mx-auto" />
          ) : (
            <FileUp className="w-8 h-8 text-foreground mx-auto" />
          )}
          <p className="text-sm font-medium text-foreground">{file?.name || uploadedFlow?.fileName}</p>
          {uploadedFlow && (
            <p className="text-xs text-muted-foreground">
              {uploadedFlow.packetCount.toLocaleString()} packets, {uploadedFlow.duration ?? 0}s
            </p>
          )}
          <Button
            onClick={onClear}
            variant="outline"
            size="sm"
            disabled={disabled}
            data-testid={`button-clear-vantage-${label.toLowerCase()}`}
          >
            Clear
          </Button>
        </div>
      )}
    </div>
  );
}

export default function NodeCorrelation() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [fileA, setFileA] = useState<File | null>(null);
  const [fileB, setFileB] = useState<File | null>(null);
  const [flowA, setFlowA] = useState<TrafficFlow | null>(null);
  const [flowB, setFlowB] = useState<TrafficFlow | null>(null);
  const [result, setResult] = useState<CorrelationRun | null>(null);

  const { data: flows } = useQuery<TrafficFlow[]>({ queryKey: ["/api/traffic-flows"] });
  const { data: runs, isLoading: runsLoading } = useQuery<CorrelationRun[]>({
    queryKey: ["/api/correlation-runs"],
  });
  const { data: metrics, isLoading: metricsLoading } = useQuery<CorrelationMetrics>({
    queryKey: ["/api/correlation-runs/metrics"],
  });

  const runCorrelation = useMutation({
    mutationFn: async () => {
      if (!fileA || !fileB) throw new Error("Select both vantage A and vantage B files");

      const uploadOne = async (file: File) => {
        const formData = new FormData();
        formData.append("pcap", file);
        const res = await apiRequest("POST", "/api/traffic-flows/upload", formData);
        return (await res.json()) as TrafficFlow;
      };

      const [uploadedA, uploadedB] = await Promise.all([uploadOne(fileA), uploadOne(fileB)]);
      setFlowA(uploadedA);
      setFlowB(uploadedB);

      const res = await apiRequest("POST", "/api/correlation-runs", {
        flowAId: uploadedA.id,
        flowBId: uploadedB.id,
      });
      return (await res.json()) as CorrelationRun;
    },
    onSuccess: async (run) => {
      setResult(run);
      await queryClient.invalidateQueries({ queryKey: ["/api/correlation-runs"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/correlation-runs/metrics"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/traffic-flows"] });
      toast({
        title: "Correlation Computed",
        description: `Pearson timing correlation: r = ${formatR(run.pearsonTiming)}`,
      });
    },
    onError: (error: Error) => {
      toast({ title: "Correlation Failed", description: error.message, variant: "destructive" });
    },
  });

  const reset = () => {
    setFileA(null);
    setFileB(null);
    setFlowA(null);
    setFlowB(null);
    setResult(null);
  };

  const canRun = fileA && fileB && !runCorrelation.isPending;

  const chartData = (() => {
    const tsA = ((flowA?.parsedData as any)?.timeSeries || []) as { second: number; packetCount: number }[];
    const tsB = ((flowB?.parsedData as any)?.timeSeries || []) as { second: number; packetCount: number }[];
    const len = Math.max(tsA.length, tsB.length);
    const points = [];
    for (let i = 0; i < len; i++) {
      points.push({
        second: i,
        vantageA: tsA[i]?.packetCount ?? null,
        vantageB: tsB[i]?.packetCount ?? null,
      });
    }
    return points;
  })();

  const flowsById = new Map((flows || []).map((f) => [f.id, f]));

  return (
    <div className="p-8 space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Node Correlation</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Upload two packet captures and compute a real Pearson correlation between their traffic timing and packet-size distributions.
        </p>
      </div>

      <Alert data-testid="alert-scope-disclosure">
        <Info className="h-4 w-4" />
        <AlertTitle>What this actually demonstrates</AlertTitle>
        <AlertDescription className="mt-2 space-y-1 text-sm">
          <p>
            This page computes a real Pearson correlation coefficient between two uploaded PCAP files' per-second
            packet-count series and packet-size distributions. It is a demonstration of the statistical technique
            behind traffic confirmation attacks -- it is <strong>not</strong> a working TOR deanonymization tool.
          </p>
          <p>
            It does not capture live network traffic, does not touch the TOR network, and a high correlation between
            two files proves only that their timing/size patterns are statistically similar -- nothing about real
            anonymity guarantees.
          </p>
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-medium">Two-Vantage Upload</CardTitle>
          <CardDescription>
            Select a capture for each vantage point, then run the correlation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <VantageUpload
              label="A"
              file={fileA}
              uploadedFlow={flowA}
              onFileSelected={setFileA}
              onClear={() => { setFileA(null); setFlowA(null); setResult(null); }}
              disabled={runCorrelation.isPending}
            />
            <VantageUpload
              label="B"
              file={fileB}
              uploadedFlow={flowB}
              onFileSelected={setFileB}
              onClear={() => { setFileB(null); setFlowB(null); setResult(null); }}
              disabled={runCorrelation.isPending}
            />
          </div>
          <div className="flex gap-2 justify-center">
            <Button
              onClick={() => runCorrelation.mutate()}
              disabled={!canRun}
              data-testid="button-run-correlation"
            >
              {runCorrelation.isPending ? (
                <>
                  <div className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <GitBranch className="w-4 h-4 mr-2" />
                  Run Correlation
                </>
              )}
            </Button>
            {(fileA || fileB || result) && (
              <Button onClick={reset} variant="outline" disabled={runCorrelation.isPending} data-testid="button-reset">
                Reset
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {result && (
        <Card data-testid="card-correlation-result">
          <CardHeader>
            <CardTitle className="text-lg font-medium">Result</CardTitle>
            <CardDescription>Computed from {result.sampleSize} aligned per-second samples</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Timing Correlation</p>
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-bold tabular-nums">{formatR(result.pearsonTiming)}</span>
                  <StatusBadge type="confidence" value={classifyStrength(result.pearsonTiming)} />
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Packet-Size Correlation</p>
                <span className="text-2xl font-bold tabular-nums">{formatR(result.pearsonPacketSize)}</span>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Sample Size</p>
                <span className="text-2xl font-bold tabular-nums">{result.sampleSize}</span>
              </div>
            </div>

            {chartData.length > 0 && (
              <div className="h-64 w-full">
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">
                  Per-Second Packet Count, Overlaid
                </p>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="second" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                    <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: 6,
                      }}
                    />
                    <Legend />
                    <Line type="monotone" dataKey="vantageA" name="Vantage A" stroke="hsl(var(--chart-1))" strokeWidth={2} dot={false} connectNulls />
                    <Line type="monotone" dataKey="vantageB" name="Vantage B" stroke="hsl(var(--chart-3))" strokeWidth={2} dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Total Runs
            </CardTitle>
          </CardHeader>
          <CardContent>
            {metricsLoading ? <Skeleton className="h-9 w-16" /> : (
              <div className="text-3xl font-bold tabular-nums">{metrics?.totalRuns || 0}</div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Strong (|r| &ge; 0.7)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {metricsLoading ? <Skeleton className="h-9 w-16" /> : (
              <div className="text-3xl font-bold tabular-nums text-chart-5">{metrics?.strongCorrelations || 0}</div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Moderate (0.4-0.7)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {metricsLoading ? <Skeleton className="h-9 w-16" /> : (
              <div className="text-3xl font-bold tabular-nums text-chart-4">{metrics?.moderateCorrelations || 0}</div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Avg |r|
            </CardTitle>
          </CardHeader>
          <CardContent>
            {metricsLoading ? <Skeleton className="h-9 w-16" /> : (
              <div className="text-3xl font-bold tabular-nums">{metrics?.averageAbsPearson || 0}%</div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-medium">Correlation History</CardTitle>
          <CardDescription>Past correlation runs, most recent first</CardDescription>
        </CardHeader>
        <CardContent>
          {runsLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
            </div>
          ) : !runs || runs.length === 0 ? (
            <div className="text-center py-12">
              <GitBranch className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No correlation runs yet. Upload two files above to start.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {runs.map((run) => (
                <div key={run.id} className="border rounded-lg p-4 flex items-center justify-between" data-testid={`run-${run.id}`}>
                  <div>
                    <p className="text-sm font-mono text-foreground">
                      {flowsById.get(run.flowAId)?.fileName || run.flowAId.slice(0, 8)}
                      {" "}&harr;{" "}
                      {flowsById.get(run.flowBId)?.fileName || run.flowBId.slice(0, 8)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {run.createdAt ? format(new Date(run.createdAt), "MMM dd, yyyy HH:mm:ss") : "N/A"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold tabular-nums">r = {formatR(run.pearsonTiming)}</span>
                    <StatusBadge type="confidence" value={classifyStrength(run.pearsonTiming)} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
