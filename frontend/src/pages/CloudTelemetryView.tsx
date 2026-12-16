import React, { useEffect, useState } from "react";
import {
  Cloud,
  Database,
  HardDrive,
  Cpu,
  ShieldCheck,
  RefreshCw,
  Upload,
  Activity,
  Lock,
  CheckCircle2,
  Server,
} from "lucide-react";
import {
  fetchCloudStatus,
  fetchCloudEvents,
  fetchCloudElasticity,
  fetchVersions,
  uploadWorkbookToCloud,
} from "../services/api";

interface CloudTelemetryViewProps {
  userRole: string;
}

const FALLBACK_ELASTICITY = {
  model_label: "ESTIMATED SERVERLESS ELASTICITY MODEL",
  always_on_vm_hours_per_week: 168,
  serverless_active_hours_per_week: 45,
  idle_compute_saved_percent: 73.2,
  profile: [
    { window: "00:00 – 07:00", label: "Overnight Idle", scheduled_classes: 0, estimated_rps: 0.2, replicas: 0, mode: "Scale-to-Zero" },
    { window: "07:00 – 09:00", label: "Pre-Class Warmup", scheduled_classes: 0, estimated_rps: 14, replicas: 1, mode: "Min Warm" },
    { window: "09:00 - 10:00", label: "Period 1 Peak", scheduled_classes: 174, estimated_rps: 78.3, replicas: 5, mode: "Auto-Scaled" },
    { window: "10:00 - 11:00", label: "Period 2 Peak", scheduled_classes: 168, estimated_rps: 75.6, replicas: 5, mode: "Auto-Scaled" },
    { window: "11:15 - 12:15", label: "Period 3 Peak", scheduled_classes: 162, estimated_rps: 72.9, replicas: 5, mode: "Auto-Scaled" },
    { window: "12:15 - 13:15", label: "Period 4", scheduled_classes: 148, estimated_rps: 66.6, replicas: 4, mode: "Auto-Scaled" },
    { window: "14:15 - 15:10", label: "Period 5", scheduled_classes: 142, estimated_rps: 63.9, replicas: 4, mode: "Auto-Scaled" },
    { window: "15:10 - 16:05", label: "Period 6", scheduled_classes: 136, estimated_rps: 61.2, replicas: 4, mode: "Auto-Scaled" },
    { window: "17:00 – 24:00", label: "Evening / Idle", scheduled_classes: 0, estimated_rps: 1.1, replicas: 0, mode: "Scale-to-Zero" },
  ],
};

const FALLBACK_VERSIONS = [
  {
    version_id: "v1.2-pub",
    name: "VERSION_17_SEPT_2026_PUBLISHED",
    sheet_source: "TIME TABLE",
    storage_uri: "gs://campus-ai-workbooks-private/v1.2-pub/V Final TimeTable 17th Sept 2026.xlsx",
    status: "PUBLISHED",
    is_current: true,
    total_sections: 42,
    description: "Authoritative Semester V timetable approved by Timetable Coordinator and Dean.",
  },
  {
    version_id: "v1.0-draft",
    name: "VERSION_15_SEPT_2026",
    sheet_source: "TIME TABLE 15-09-2026",
    storage_uri: "gs://campus-ai-workbooks-private/v1.0-draft/V Final TimeTable 17th Sept 2026.xlsx",
    status: "SUPERSEDED",
    is_current: false,
    total_sections: 42,
    description: "Initial draft containing prior CTVA/elective slot allocations.",
  },
];

export const CloudTelemetryView: React.FC<CloudTelemetryViewProps> = ({ userRole }) => {
  const [status, setStatus] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [elasticity, setElasticity] = useState<any>(FALLBACK_ELASTICITY);
  const [versions, setVersions] = useState<any[]>(FALLBACK_VERSIONS);
  const [cloudOnline, setCloudOnline] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [uploadResult, setUploadResult] = useState<string>("");
  const [uploadError, setUploadError] = useState<string>("");

  const isAdmin = userRole === "Cloud Admin";

  const loadAll = async () => {
    setRefreshing(true);
    try {
      const [st, ev, el, ver] = await Promise.all([
        fetchCloudStatus(),
        fetchCloudEvents(),
        fetchCloudElasticity(),
        fetchVersions(),
      ]);
      setStatus(st);
      setCloudOnline(true);
      if (Array.isArray(ev) && ev.length > 0) setEvents(ev);
      if (el) setElasticity(el);
      if (Array.isArray(ver) && ver.length > 0) setVersions(ver);
    } catch {
      setCloudOnline(false);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleWorkbookUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError("");
    setUploadResult("");
    try {
      const res = await uploadWorkbookToCloud(file, userRole);
      setUploadResult(
        `Ingested ${res.filename} → ${res.storage_uri} (${res.detected_sections} sections, ${res.detected_records} records, ${res.validation_issues_found} audit items)`
      );
      loadAll();
    } catch (err: any) {
      setUploadError(err.message || "Upload failed");
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="eyebrow mb-1">24BECSE501 · Cloud Computing & Technology</div>
          <h1 className="text-3xl md:text-4xl font-extrabold text-white tracking-tight">
            Cloud & Serverless Ops
          </h1>
          <p className="text-[var(--muted-foreground)] text-sm mt-1">
            Live cloud telemetry, serverless container auto-scaling, object storage versioning, and IAM role enforcement.
          </p>
        </div>

        <button
          onClick={loadAll}
          className="glass px-3.5 py-2 flex items-center gap-2 text-xs font-semibold text-white hover:border-cyan-500/50 transition-all cursor-pointer self-start md:self-auto"
        >
          <RefreshCw size={14} className={refreshing ? "animate-spin text-cyan-400" : "text-cyan-400"} />
          <span>{cloudOnline ? `Live Ping · ${status?.latency_ms}ms` : "Ping Cloud API"}</span>
        </button>
      </div>

      {/* 4 Cloud Infrastructure Pillar Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)] font-semibold">
            <span>Compute Tier (CaaS)</span>
            <Server size={16} className="text-cyan-400" />
          </div>
          <div className="text-base font-bold text-white">
            {status?.deployment_target || "Cloud Run Serverless"}
          </div>
          <div className="text-[11px] text-slate-400 font-mono">
            Region: {status?.region || "us-central1"} · Rev: {status?.revision || "edge"}
          </div>
        </div>

        <div className="glass p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)] font-semibold">
            <span>Database Tier (DBaaS)</span>
            <Database size={16} className="text-emerald-400" />
          </div>
          <div className="text-base font-bold text-white">
            {status?.architecture?.database_tier || "SQLite / Cloud SQL Postgres"}
          </div>
          <div className="text-[11px] text-slate-400">
            Tickets: {status?.live_counts?.maintenance_tickets ?? 3} · Overrides:{" "}
            {status?.live_counts?.room_reallocation_overrides ?? 0}
          </div>
        </div>

        <div className="glass p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)] font-semibold">
            <span>Object Storage</span>
            <HardDrive size={16} className="text-amber-400" />
          </div>
          <div className="text-base font-bold text-white truncate">
            {status?.architecture?.storage_tier || "GCS Private Workbook Bucket"}
          </div>
          <div className="text-[11px] text-slate-400">
            {versions.length} immutable `.xlsx` versions tracked
          </div>
        </div>

        <div className="glass p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)] font-semibold">
            <span>Security & IAM RBAC</span>
            <ShieldCheck size={16} className="text-teal-400" />
          </div>
          <div className="text-base font-bold text-white">Role: {userRole}</div>
          <div className="text-[11px] text-slate-400">
            Server-enforced `X-Campus-Role` · Secrets Backend-Only
          </div>
        </div>
      </div>

      {/* Serverless Elasticity & Scale-to-Zero Correlation */}
      <div className="glass p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <Cpu size={18} className="text-cyan-400" />
              <span>Serverless Elasticity vs Campus Schedule Load</span>
            </h2>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
              Correlates scheduled class density with Cloud Run auto-scaling container replicas (Scale-to-Zero overnight).
            </p>
          </div>
          <span className="chip text-emerald-300 border-emerald-700/60 bg-emerald-950/40">
            {elasticity.idle_compute_saved_percent}% Idle Compute Saved vs 24×7 VM
          </span>
        </div>

        <div className="space-y-2.5 pt-2">
          {elasticity.profile.map((slot: any, idx: number) => (
            <div key={idx} className="flex items-center justify-between gap-4 text-xs py-2 border-b border-[var(--border)] last:border-0">
              <div className="w-40 flex-shrink-0">
                <span className="font-mono font-bold text-white block">{slot.window}</span>
                <span className="text-[10px] text-slate-400">{slot.label}</span>
              </div>

              <div className="flex-1 hidden sm:block">
                <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      slot.replicas === 0
                        ? "bg-slate-600"
                        : "bg-gradient-to-r from-cyan-400 to-teal-400"
                    }`}
                    style={{ width: `${Math.max(4, (slot.replicas / 6) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="w-28 text-right font-mono text-slate-300">
                {slot.estimated_rps} req/s
              </div>

              <div className="w-32 text-right">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    slot.replicas === 0
                      ? "bg-slate-800 text-slate-400"
                      : slot.replicas >= 4
                        ? "bg-cyan-950 text-cyan-300 border border-cyan-800"
                        : "bg-emerald-950 text-emerald-300 border border-emerald-800"
                  }`}
                >
                  {slot.replicas} {slot.replicas === 1 ? "replica" : "replicas"} · {slot.mode}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Grid: Object Storage Versioning + Cloud Event Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Workbook Versioning & Cloud Storage Upload */}
        <div className="glass p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white">Object Storage Versions</h2>
              <p className="text-xs text-slate-400">Immutable Excel workbooks with SHA-256 verification</p>
            </div>

            <label
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                isAdmin
                  ? "bg-cyan-500 hover:bg-cyan-400 text-slate-950 cursor-pointer"
                  : "bg-slate-800 text-slate-400 cursor-not-allowed border border-slate-700"
              }`}
              title={isAdmin ? "Upload new .xlsx workbook to Cloud Storage" : "Requires Cloud Admin role"}
            >
              {isAdmin ? <Upload size={13} /> : <Lock size={13} />}
              <span>Upload .xlsx</span>
              <input
                type="file"
                accept=".xlsx,.xls"
                disabled={!isAdmin}
                onChange={handleWorkbookUpload}
                className="hidden"
              />
            </label>
          </div>

          {!isAdmin && (
            <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-800/50 text-[11px] text-amber-300 flex items-center gap-2">
              <Lock size={13} />
              <span>IAM Guard: Switch role in sidebar to <strong>Cloud Admin</strong> to upload & publish new workbooks.</span>
            </div>
          )}

          {uploadResult && (
            <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800 text-xs text-emerald-300 flex items-start gap-2">
              <CheckCircle2 size={15} className="mt-0.5 flex-shrink-0" />
              <span>{uploadResult}</span>
            </div>
          )}

          {uploadError && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800 text-xs text-rose-300">
              {uploadError}
            </div>
          )}

          <div className="space-y-2.5">
            {versions.map((v, i) => (
              <div key={i} className="p-3.5 rounded-xl bg-[#09101a] border border-[#182638] text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-white">{v.version_id} · {v.sheet_source}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      v.is_current
                        ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {v.status}
                  </span>
                </div>
                <div className="text-[11px] text-cyan-300/80 font-mono truncate">{v.storage_uri}</div>
                <div className="text-[11px] text-slate-400">{v.description}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Cloud Event Stream */}
        <div className="glass p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Activity size={17} className="text-cyan-400" />
                <span>Cloud Event & Audit Stream</span>
              </h2>
              <p className="text-xs text-slate-400">Real-time persistence & RBAC events across campus tiers</p>
            </div>
            <span className="chip text-[10px]">Pub/Sub Log</span>
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {events.length > 0 ? (
              events.map((ev, i) => (
                <div key={i} className="p-3 rounded-xl bg-[#09101a] border border-[#182638] text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-cyan-300">{ev.event_type}</span>
                    <span className="text-[10px] text-slate-500 font-mono">{ev.cloud_service}</span>
                  </div>
                  <div className="text-slate-200">{ev.message}</div>
                  <div className="text-[10px] text-slate-500 flex justify-between">
                    <span>Actor: {ev.actor_role}</span>
                    <span>{ev.resource}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-xs text-slate-500">
                {cloudOnline
                  ? "No cloud events logged yet. Occupy a room or update a maintenance ticket to generate live DB events."
                  : "Connect the FastAPI Cloud Run backend to stream live database & object storage audit events."}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
