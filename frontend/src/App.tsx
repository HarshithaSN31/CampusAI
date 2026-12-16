import React, { useState, useEffect } from "react";
import { AppSidebar } from "./components/AppSidebar";
import { DashboardView } from "./pages/DashboardView";
import { TimetableView } from "./pages/TimetableView";
import { RoomFinderView } from "./pages/RoomFinderView";
import { EnergyView } from "./pages/EnergyView";
import { MaintenanceView } from "./pages/MaintenanceView";
import { CloudTelemetryView } from "./pages/CloudTelemetryView";
import { AskAIChatView } from "./pages/AskAIChatView";
import { fetchSections } from "./services/api";

export function App() {
  const [currentTab, setCurrentTab] = useState<string>("rooms");
  const [userRole, setUserRole] = useState<string>("Cloud Admin");
  const [selectedSection, setSelectedSection] = useState<string>("5CSE01");
  const [sections, setSections] = useState<string[]>([
    "5CSE01", "5CSE02", "5CSE03", "5CSE04", "5CSE05", "5CSE06", "5CSE07", "5CSE08",
    "5CSE09", "5CSE10", "5CSE11", "5CSE12", "5CSE13", "5CSE14", "5CSE15", "5CSE16",
    "5CSE17", "5CSE18", "5CSE19", "5CSE20", "5CSE21", "5CSE22", "5CSE23", "5CSE24",
    "5CSE25", "5CSE26", "5CSE27", "5CSE28", "5CSE29", "5CSE30", "5CSE31", "5CSE32",
    "5CSE33", "5CSE34", "5CSE35", "5CSE36", "5CSE37", "5CSE38", "5CSE39", "5CSE40",
    "5CSE41", "5CSE42",
  ]);

  useEffect(() => {
    async function load() {
      try {
        const list = await fetchSections();
        if (list && list.length > 0) setSections(list);
      } catch {
        // Keep default 42 sections
      }
    }
    load();
  }, []);

  const renderView = () => {
    switch (currentTab) {
      case "dashboard":
        return <DashboardView onNavigate={setCurrentTab} />;
      case "timetable":
        return (
          <TimetableView
            selectedSection={selectedSection}
            setSelectedSection={setSelectedSection}
            sections={sections}
          />
        );
      case "rooms":
        return <RoomFinderView userRole={userRole} />;
      case "energy":
        return <EnergyView />;
      case "maintenance":
        return <MaintenanceView userRole={userRole} />;
      case "ai_chat":
        return <AskAIChatView userRole={userRole} selectedSection={selectedSection} />;
      case "cloud":
        return <CloudTelemetryView userRole={userRole} />;
      default:
        return <RoomFinderView userRole={userRole} />;
    }
  };

  return (
    <div className="min-h-screen bg-[#070c14] text-slate-100 flex font-sans antialiased">
      <AppSidebar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        userRole={userRole}
        setUserRole={setUserRole}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact mobile nav */}
        <div className="md:hidden flex items-center justify-between gap-2 px-4 py-3 bg-[#0a1017] border-b border-[#1a2332] overflow-x-auto">
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {[
              { id: "dashboard", label: "Dashboard" },
              { id: "timetable", label: "Timetable" },
              { id: "rooms", label: "Rooms" },
              { id: "energy", label: "Energy" },
              { id: "maintenance", label: "Maint." },
              { id: "ai_chat", label: "AI" },
              { id: "cloud", label: "Cloud" },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setCurrentTab(item.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                  currentTab === item.id
                    ? "bg-[#133038] text-cyan-300 border border-[#1d4d5a]"
                    : "text-slate-400"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <select
            value={userRole}
            onChange={(e) => setUserRole(e.target.value)}
            className="bg-[#09101a] border border-[#1c2e44] text-cyan-300 text-[10px] font-semibold px-2 py-1 rounded-lg flex-shrink-0"
          >
            <option value="Student">Student</option>
            <option value="Faculty">Faculty</option>
            <option value="Facilities Staff">Facilities Staff</option>
            <option value="Cloud Admin">Cloud Admin</option>
          </select>
        </div>

        <main className="flex-1 max-w-7xl w-full mx-auto p-6 md:p-8">{renderView()}</main>

        <footer className="border-t border-[#141e2e] py-4 px-8 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>CampusAI — Smart Campus Intelligence Platform</span>
          <span className="font-mono text-[11px]">Academic Year 2026–2027 · Semester V · Cloud Computing Ready</span>
        </footer>
      </div>
    </div>
  );
}

export default App;
