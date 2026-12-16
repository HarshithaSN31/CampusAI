import {
  TimetableSectionGrid,
  RoomStat,
  ConflictItem,
  MaintenanceTicket,
} from "../types/campus";
import publishedTimetableData from "../data/published_timetable.json";

const DEFAULT_LOCAL_API = "http://localhost:8000/api";

export function getApiBase(): string {
  const configured = import.meta.env.VITE_API_URL;
  if (configured) return configured.replace(/\/+$/, "");
  if (typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
    return DEFAULT_LOCAL_API;
  }
  return "";
}

function buildHeaders(role?: string, isJson: boolean = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (isJson) headers["Content-Type"] = "application/json";
  if (role) headers["X-Campus-Role"] = role;
  return headers;
}

export async function fetchHealth() {
  const base = getApiBase();
  if (!base) throw new Error("No cloud backend URL configured");
  const start = performance.now();
  const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error("Backend unhealthy");
  const data = await res.json();
  return { ...data, latency_ms: Math.round(performance.now() - start) };
}

export async function fetchSections(): Promise<string[]> {
  const base = getApiBase();
  if (base) {
    try {
      const res = await fetch(`${base}/timetable/sections`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.sections) && data.sections.length > 0) return data.sections;
      }
    } catch {
      // Fall back to bundled sections
    }
  }
  return Object.keys(publishedTimetableData as Record<string, TimetableSectionGrid>).sort();
}

export async function fetchTimetableGrid(
  section: string,
  version: string = "VERSION_17_SEPT_2026_PUBLISHED"
): Promise<TimetableSectionGrid & { data_origin?: "CLOUD_API" | "EDGE_CACHE" }> {
  const base = getApiBase();
  if (base) {
    try {
      const res = await fetch(
        `${base}/timetable?section=${encodeURIComponent(section)}&version=${encodeURIComponent(version)}`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (res.ok) {
        const data = await res.json();
        return { ...data, data_origin: "CLOUD_API" };
      }
    } catch {
      // Fall back to edge-cached timetable JSON
    }
  }
  const fallback = (publishedTimetableData as Record<string, TimetableSectionGrid>)[section.toUpperCase()];
  if (!fallback) throw new Error(`Section ${section} not found`);
  return { ...fallback, data_origin: "EDGE_CACHE" };
}

export async function fetchRooms(): Promise<RoomStat[]> {
  const base = getApiBase();
  if (!base) return [];
  const res = await fetch(`${base}/rooms`);
  return res.json();
}

export async function fetchUtilizationAnalytics() {
  const base = getApiBase();
  if (!base) return null;
  const res = await fetch(`${base}/analytics/utilization`);
  return res.json();
}

export async function fetchConflicts(): Promise<{ summary: any; conflicts: ConflictItem[] }> {
  const base = getApiBase();
  if (!base) return { summary: {}, conflicts: [] };
  const res = await fetch(`${base}/conflicts`);
  return res.json();
}

export async function fetchRoomOverrides(): Promise<Record<string, any>> {
  const base = getApiBase();
  if (!base) return {};
  const res = await fetch(`${base}/rooms/overrides`, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) return {};
  const data = await res.json();
  return data.overrides || {};
}

export async function occupyRoomOverride(
  payload: { day: string; period: number; room: string; section: string; subject: string; note?: string },
  role: string
) {
  const base = getApiBase();
  if (!base) throw new Error("Offline mode");
  const res = await fetch(`${base}/rooms/occupy`, {
    method: "POST",
    headers: buildHeaders(role),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Permission denied");
  }
  return res.json();
}

export async function releaseRoomOverride(day: string, period: number, room: string, role: string) {
  const base = getApiBase();
  if (!base) throw new Error("Offline mode");
  const res = await fetch(
    `${base}/rooms/occupy?day=${encodeURIComponent(day)}&period=${period}&room=${encodeURIComponent(room)}`,
    {
      method: "DELETE",
      headers: buildHeaders(role, false),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Permission denied");
  }
  return res.json();
}

export async function askCampusAI(message: string, role: string, section: string) {
  const base = getApiBase();
  if (base) {
    try {
      const res = await fetch(`${base}/ai/chat`, {
        method: "POST",
        headers: buildHeaders(role),
        body: JSON.stringify({ message, role, section }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) return await res.json();
    } catch {
      // Fallback handled below
    }
  }
  return localFallbackAssistant(message, section);
}

function localFallbackAssistant(prompt: string, section: string) {
  const lower = prompt.toLowerCase();
  const secMatch = lower.match(/5cse\d{2}/);
  const targetSec = secMatch ? secMatch[0].toUpperCase() : section;
  const grid = (publishedTimetableData as Record<string, TimetableSectionGrid>)[targetSec];

  if (lower.includes("cloud") || lower.includes("serverless") || lower.includes("docker")) {
    return {
      answer:
        "### CampusAI Cloud Computing Architecture\n\n" +
        "• **Frontend Tier**: React + Vite SPA served via CDN / Vercel Edge.\n" +
        "• **Compute Tier**: Stateless FastAPI container on **Google Cloud Run** (auto-scaling with scale-to-zero overnight).\n" +
        "• **Database Tier**: Managed SQL persistence (SQLite locally / Cloud SQL PostgreSQL in production).\n" +
        "• **Object Storage**: Versioned `.xlsx` workbook repository (`15-Sept` draft vs `17-Sept` published) with SHA-256 checksums.",
      sources: [{ mode: "Edge Fallback Architecture Spec", section: targetSec }],
      data_version: "Edge Cache + Cloud Architecture Spec",
      uncertainty: "Live backend telemetry unavailable in offline/edge mode; showing verified architecture metadata.",
      suggested_followups: ["What is my next class?", "Show Friday timetable", "Where is my ML lab?"],
    };
  }

  if (grid && (lower.includes("lab") || lower.includes("mll") || lower.includes("cctl") || lower.includes("bdtl"))) {
    const labs = grid.entries.filter((e) => e.session_type === "LAB");
    const lines = labs.map(
      (l) => `• **${l.subject}** (${l.subject_name}): **${l.weekday}** ${l.start_time}–${l.end_time} in **${l.room || "TBD"}** (${l.lab_group})`
    );
    return {
      answer: `Scheduled laboratory sessions for **${targetSec}**:\n\n${lines.join("\n")}`,
      sources: labs.map((l) => ({ source_sheet: l.source_sheet, source_row: l.source_row, subject: l.subject, room: l.room })),
      data_version: "17-Sept-2026 (Edge Cached Timetable)",
      uncertainty: "Served from edge-cached timetable bundle.",
      suggested_followups: ["What is my next class?", "Show Friday timetable"],
    };
  }

  const daysMap: Record<string, string> = {
    mon: "MON", monday: "MON", tue: "TUE", tuesday: "TUE", wed: "WED", wednesday: "WED",
    thu: "THUR", thur: "THUR", thursday: "THUR", fri: "FRI", friday: "FRI",
  };
  let targetDay = "MON";
  for (const [k, v] of Object.entries(daysMap)) {
    if (lower.includes(k)) {
      targetDay = v;
      break;
    }
  }

  if (grid) {
    const dayEntries = grid.entries
      .filter((e) => e.weekday === targetDay)
      .sort((a, b) => a.period_number - b.period_number);
    if (lower.includes("next class") && dayEntries.length > 0) {
      const first = dayEntries[0];
      return {
        answer: `Next scheduled class for **${targetSec}** on **${first.weekday}** is **${first.subject}** (${first.subject_name}) at **${first.start_time}–${first.end_time}** in **${first.room || "TBD"}**.`,
        sources: [{ source_sheet: first.source_sheet, source_row: first.source_row, subject: first.subject, room: first.room }],
        data_version: "17-Sept-2026 (Edge Cached Timetable)",
        uncertainty: "Scheduled entry only; sensor occupancy is unmetered.",
        suggested_followups: [`Show Friday timetable for ${targetSec}`, "Where is my ML lab?"],
      };
    }
    if (dayEntries.length > 0) {
      const lines = dayEntries.map(
        (e) => `• **${e.start_time}–${e.end_time}**: **${e.subject}** — Room: **${e.room || "TBD"}** (${e.faculty || "Dept Faculty"})`
      );
      return {
        answer: `### Timetable for ${targetSec} on ${targetDay}\n\n${lines.join("\n")}`,
        sources: dayEntries.map((e) => ({ source_sheet: e.source_sheet, source_row: e.source_row, subject: e.subject, room: e.room })),
        data_version: "17-Sept-2026 (Edge Cached Timetable)",
        uncertainty: "Served from edge-cached timetable bundle.",
        suggested_followups: ["Where is my ML lab?", "Explain the Cloud Computing architecture"],
      };
    }
  }

  return {
    answer: `Ask me about **${targetSec}** timetables, labs, or CampusAI's **Cloud Computing architecture**.`,
    sources: [{ dataset: "17-Sept-2026 Edge Cache" }],
    data_version: "17-Sept-2026 (Edge Cached Timetable)",
    uncertainty: "Grounded strictly in verified CSE timetable records.",
    suggested_followups: ["What is my next class?", "Show Friday timetable", "Explain the Cloud Computing architecture"],
  };
}

export async function fetchMaintenanceTickets(): Promise<MaintenanceTicket[]> {
  const base = getApiBase();
  if (!base) throw new Error("Offline mode");
  const res = await fetch(`${base}/maintenance`, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) throw new Error("Failed to fetch tickets");
  return res.json();
}

export async function submitMaintenanceTicket(data: Partial<MaintenanceTicket>, role: string) {
  const base = getApiBase();
  if (!base) throw new Error("Offline mode");
  const res = await fetch(`${base}/maintenance`, {
    method: "POST",
    headers: buildHeaders(role),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to submit ticket");
  }
  return res.json();
}

export async function updateMaintenanceTicket(ticketId: string, data: Partial<MaintenanceTicket>, role: string) {
  const base = getApiBase();
  if (!base) throw new Error("Offline mode");
  const res = await fetch(`${base}/maintenance/${ticketId}`, {
    method: "PATCH",
    headers: buildHeaders(role),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Permission denied");
  }
  return res.json();
}

export async function fetchVersions() {
  const base = getApiBase();
  if (!base) return [];
  const res = await fetch(`${base}/admin/timetable/versions`, { signal: AbortSignal.timeout(3000) });
  return res.json();
}

export async function fetchCloudStatus() {
  const base = getApiBase();
  if (!base) throw new Error("No cloud backend configured");
  const start = performance.now();
  const res = await fetch(`${base}/cloud/status`, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error("Cloud status unavailable");
  const data = await res.json();
  return { ...data, latency_ms: Math.round(performance.now() - start) };
}

export async function fetchCloudEvents() {
  const base = getApiBase();
  if (!base) return [];
  const res = await fetch(`${base}/cloud/events`, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) return [];
  const data = await res.json();
  return data.events || [];
}

export async function fetchCloudElasticity() {
  const base = getApiBase();
  if (!base) return null;
  const res = await fetch(`${base}/cloud/elasticity`, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) return null;
  return res.json();
}

export async function uploadWorkbookToCloud(file: File, role: string) {
  const base = getApiBase();
  if (!base) throw new Error("Cloud backend URL required to upload workbooks");
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${base}/admin/timetable/upload`, {
    method: "POST",
    headers: buildHeaders(role, false),
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Upload failed");
  }
  return res.json();
}
