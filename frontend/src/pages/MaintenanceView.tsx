import React, { useState, useEffect } from "react";
import { ChevronDown, Check, Cloud, Lock } from "lucide-react";
import { fetchMaintenanceTickets, submitMaintenanceTicket, updateMaintenanceTicket } from "../services/api";

interface Ticket {
  id: string;
  room: string;
  category: string;
  details: string;
  status: "Open" | "In progress" | "Fixed";
}

interface MaintenanceViewProps {
  userRole: string;
}

const DEFAULT_TICKETS: Ticket[] = [
  { id: "TICK-101", room: "A202", category: "AC / Fan", details: "—", status: "Open" },
  { id: "TICK-102", room: "A203", category: "Projector", details: "No HDMI signal", status: "Fixed" },
  { id: "TICK-103", room: "A405", category: "AC / Fan", details: "Fan making noise", status: "Fixed" },
];

export const MaintenanceView: React.FC<MaintenanceViewProps> = ({ userRole }) => {
  const [room, setRoom] = useState("A202");
  const [selectedCategory, setSelectedCategory] = useState("AC / Fan");
  const [details, setDetails] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>(DEFAULT_TICKETS);

  const canProgressTickets = userRole !== "Student";

  const rooms = [
    "A202", "A203", "A209", "A210", "A212", "A219", "A222", "A225",
    "A301", "A303", "A304", "A308", "A310", "A312", "A319", "A321", "A322", "A325",
    "A401", "A403", "A404", "A405", "A407", "A408", "A409", "A410", "A411", "A413",
    "A420", "A422", "A423", "A426", "A501", "A503", "A504", "A505", "A507", "A508",
    "A509", "A510", "A511", "A513", "A520", "A522", "A525", "A526", "A622",
  ];

  const problemOptions = ["Projector", "AC / Fan", "Lights", "Wi-Fi", "Furniture", "Other"];

  useEffect(() => {
    async function load() {
      try {
        const apiTickets = await fetchMaintenanceTickets();
        if (Array.isArray(apiTickets) && apiTickets.length > 0) {
          setTickets(
            apiTickets.map((t: any) => ({
              id: t.id,
              room: t.room,
              category: t.category,
              details: t.description || "—",
              status:
                t.status === "RESOLVED" || t.status === "Fixed"
                  ? "Fixed"
                  : t.status === "IN_PROGRESS" || t.status === "In progress"
                    ? "In progress"
                    : "Open",
            }))
          );
          setCloudSynced(true);
        }
      } catch {
        setCloudSynced(false);
      }
    }
    load();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const desc = details.trim() || "—";
    try {
      const created = await submitMaintenanceTicket(
        {
          building: "Academic Block A",
          room,
          category: selectedCategory,
          priority: "MEDIUM",
          description: desc,
          reported_by: userRole,
        },
        userRole
      );
      setTickets((prev) => [
        { id: created.id, room: created.room, category: created.category, details: created.description || "—", status: "Open" },
        ...prev,
      ]);
      setCloudSynced(true);
      showToast(`Issue reported for ${room} (Cloud DB synced)`);
    } catch {
      const localTicket: Ticket = {
        id: `t-${Date.now()}`,
        room,
        category: selectedCategory,
        details: desc,
        status: "Open",
      };
      setTickets((prev) => [localTicket, ...prev]);
      showToast(`Issue reported for ${room}`);
    }
    setDetails("");
  };

  const handleNextStatus = async (ticketId: string, currentStatus: Ticket["status"]) => {
    if (!canProgressTickets) {
      showToast("IAM Policy: Switch role to Facilities Staff or Cloud Admin to progress tickets.");
      return;
    }
    const nextStatus: Ticket["status"] = currentStatus === "Open" ? "In progress" : "Fixed";
    try {
      await updateMaintenanceTicket(ticketId, { status: nextStatus as any }, userRole);
      setCloudSynced(true);
    } catch (err: any) {
      if (err?.message?.includes("IAM")) {
        showToast(err.message);
        return;
      }
    }
    setTickets((prev) =>
      prev.map((t) => (t.id === ticketId ? { ...t, status: nextStatus } : t))
    );
    showToast(`Ticket ${ticketId} marked as ${nextStatus}`);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[11px] font-bold tracking-wider text-cyan-400 uppercase flex items-center gap-2">
            <span>MAINTENANCE</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#0c1a28] border border-[#1d3954] text-cyan-300 normal-case">
              <Cloud size={10} />
              {cloudSynced ? "Cloud DB Synced" : "Local Session"}
            </span>
          </div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight mt-1">
            Report an issue
          </h1>
          <p className="text-slate-400 text-xs mt-1">
            Takes 10 seconds. The facilities team is notified instantly.
          </p>
        </div>

        <div className="px-3 py-1 rounded-full bg-[#121c29] border border-[#1d2d42] text-[11px] font-medium text-slate-300">
          Role: {userRole}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 p-5 rounded-2xl bg-[#0c1420] border border-[#182638] space-y-4">
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="text-slate-400 font-semibold block mb-1.5">Room</label>
              <div className="relative">
                <select
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  className="w-full appearance-none bg-[#09101a] border border-[#1e2f46] text-white text-xs font-semibold px-3 py-2.5 rounded-xl cursor-pointer focus:outline-none focus:border-cyan-500"
                >
                  {rooms.map((r) => (
                    <option key={r} value={r} className="bg-slate-900 text-white">
                      {r}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="text-slate-400 font-semibold block mb-2">Problem</label>
              <div className="flex flex-wrap gap-2">
                {problemOptions.map((opt) => (
                  <button
                    type="button"
                    key={opt}
                    onClick={() => setSelectedCategory(opt)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                      selectedCategory === opt
                        ? "bg-[#18535f] text-cyan-200 border border-[#2b7e90] shadow-sm"
                        : "bg-[#09101a] text-slate-400 border border-[#1b2b3f] hover:text-white hover:bg-slate-800"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-slate-400 font-semibold block mb-1.5">Details (optional)</label>
              <textarea
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="w-full bg-[#09101a] border border-[#1e2f46] text-white text-xs p-3 rounded-xl focus:outline-none focus:border-cyan-500 resize-none"
              ></textarea>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl font-bold text-xs bg-[#1db5a4] hover:bg-[#189e8f] text-slate-950 shadow-md transition-all cursor-pointer"
            >
              Submit report
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 p-6 rounded-2xl bg-[#0c1420] border border-[#182638] space-y-4">
          <h2 className="text-base font-bold text-white tracking-tight">Open tickets</h2>

          <div className="space-y-3">
            {tickets.map((t) => {
              const isOpen = t.status === "Open";
              const isInProgress = t.status === "In progress";
              const isFixed = t.status === "Fixed";

              return (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl border border-[#182638] bg-[#09101a] flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="px-3 py-1.5 rounded-xl bg-[#0e1d2c] border border-[#1c3650] text-cyan-300 font-mono font-bold text-xs">
                      {t.room}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{t.category}</div>
                      <div className="text-[11px] text-slate-500 truncate">{t.details}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 flex-shrink-0">
                    <span
                      className={`text-xs font-semibold ${
                        isOpen ? "text-rose-400" : isInProgress ? "text-amber-400" : "text-emerald-400"
                      }`}
                    >
                      {t.status}
                    </span>

                    {!isFixed && (
                      <button
                        onClick={() => handleNextStatus(t.id, t.status)}
                        className="px-2.5 py-1 rounded-lg bg-[#142232] hover:bg-[#1c3046] border border-[#223952] text-[11px] font-semibold text-slate-200 transition-all cursor-pointer inline-flex items-center gap-1"
                        title={canProgressTickets ? "Advance ticket workflow" : "Requires Facilities Staff / Admin role"}
                      >
                        {!canProgressTickets && <Lock size={10} className="text-amber-400" />}
                        <span>{isOpen ? "Next" : "Mark Fixed"}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {toastMessage && (
        <div className="fixed bottom-6 right-8 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-black/90 border border-slate-700 text-white text-xs font-medium shadow-2xl">
          <div className="w-4 h-4 rounded-full bg-white text-black flex items-center justify-center">
            <Check size={11} strokeWidth={3} />
          </div>
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
