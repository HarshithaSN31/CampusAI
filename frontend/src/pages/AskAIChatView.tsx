import React, { useState } from "react";
import { BotMessageSquare, Send, Sparkles, FileSpreadsheet, HelpCircle, ArrowRight } from "lucide-react";
import { askCampusAI } from "../services/api";

interface AskAIChatViewProps {
  userRole: string;
  selectedSection: string;
}

interface ChatItem {
  id: string;
  sender: "user" | "ai";
  text: string;
  sources?: any[];
  uncertainty?: string;
  followups?: string[];
}

export const AskAIChatView: React.FC<AskAIChatViewProps> = ({ userRole, selectedSection }) => {
  const [messages, setMessages] = useState<ChatItem[]>([
    {
      id: "init",
      sender: "ai",
      text: `Hello! I am **CampusAI**, grounded in the official **Semester V (2026–2027)** CSE timetable and live cloud architecture.\n\nAsk me about your schedule, labs, room clashes, or how CampusAI uses Cloud Computing.`,
      sources: [{ dataset: "17-Sept-2026 Published Timetable + Cloud Telemetry" }],
      uncertainty: "Grounded strictly in verified workbook records.",
      followups: [
        "What is my next class?",
        "Where is my ML lab?",
        "Show Friday timetable",
        "Explain the Cloud Computing architecture",
      ],
    },
  ]);
  const [inputVal, setInputVal] = useState("");
  const [loading, setLoading] = useState(false);

  const sendPrompt = async (q?: string) => {
    const text = (q || inputVal).trim();
    if (!text || loading) return;

    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, sender: "user", text }]);
    setInputVal("");
    setLoading(true);
    try {
      const res = await askCampusAI(text, userRole, selectedSection);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: "ai",
          text: res.answer,
          sources: res.sources || [],
          uncertainty: res.uncertainty,
          followups: res.suggested_followups || [],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, sender: "ai", text: "Unable to query assistant right now." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <div className="eyebrow mb-1">Cloud AI Proxy · RAG Grounded</div>
        <h1 className="text-3xl font-extrabold text-white tracking-tight">Ask CampusAI</h1>
        <p className="text-xs text-[var(--muted-foreground)] mt-1">
          Section <span className="text-cyan-300 font-mono font-bold">{selectedSection}</span> · Role:{" "}
          <span className="text-white font-semibold">{userRole}</span>
        </p>
      </div>

      <div className="glass flex flex-col h-[560px] overflow-hidden">
        <div className="p-3 border-b border-[var(--border)] flex items-center gap-2 overflow-x-auto bg-[#09101a]/60">
          <span className="text-[11px] text-cyan-400 font-bold flex items-center gap-1 flex-shrink-0 pl-1">
            <Sparkles size={12} /> Try:
          </span>
          {[
            "What is my next class?",
            "Where is my ML lab?",
            "Which classrooms are idle at 2 PM?",
            "Explain the Cloud Computing architecture",
          ].map((chip, idx) => (
            <button
              key={idx}
              onClick={() => sendPrompt(chip)}
              className="text-xs px-3 py-1 rounded-full bg-[#0e1926] hover:bg-[#173344] border border-[#1d3247] text-slate-300 hover:text-cyan-200 whitespace-nowrap transition-all flex items-center gap-1 cursor-pointer"
            >
              <span>{chip}</span>
              <ArrowRight size={11} />
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {messages.map((m) => (
            <div key={m.id} className={`flex flex-col ${m.sender === "user" ? "items-end" : "items-start"}`}>
              <div
                className={`max-w-2xl rounded-2xl p-4 text-xs md:text-sm leading-relaxed ${
                  m.sender === "user"
                    ? "bg-cyan-600 text-white rounded-tr-none"
                    : "bg-[#0c1522] border border-[#1a2a3e] text-slate-200 rounded-tl-none"
                }`}
              >
                <div className="whitespace-pre-wrap">{m.text}</div>

                {m.sources && m.sources.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-800 text-[11px] space-y-1">
                    <div className="text-cyan-400 font-semibold flex items-center gap-1">
                      <FileSpreadsheet size={12} />
                      <span>Cited Records ({m.sources.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {m.sources.slice(0, 4).map((s, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 font-mono text-[10px] text-slate-300">
                          {s.source_sheet
                            ? `${s.source_sheet} (Row ${s.source_row}) · ${s.subject}`
                            : s.service || s.dataset || s.mode || "Verified Record"}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {m.uncertainty && (
                  <div className="mt-2 text-[10px] text-amber-300/80 flex items-center gap-1">
                    <HelpCircle size={11} />
                    <span>{m.uncertainty}</span>
                  </div>
                )}
              </div>

              {m.followups && m.followups.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {m.followups.map((f, fIdx) => (
                    <button
                      key={fIdx}
                      onClick={() => sendPrompt(f)}
                      className="text-[11px] px-2.5 py-0.5 rounded-lg bg-[#0d1624] hover:bg-[#152438] text-cyan-300 border border-[#1d3048] cursor-pointer"
                    >
                      ↳ {f}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-cyan-400 animate-pulse">
              <BotMessageSquare size={15} />
              <span>Querying timetable records...</span>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt();
          }}
          className="p-3.5 border-t border-[var(--border)] bg-[#09101a] flex items-center gap-2"
        >
          <input
            type="text"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            placeholder="Ask about classes, labs, rooms, or Cloud Computing architecture..."
            className="flex-1 bg-[#0c1522] border border-[#1c2e44] rounded-xl px-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={loading || !inputVal.trim()}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <span>Ask</span>
            <Send size={13} />
          </button>
        </form>
      </div>
    </div>
  );
};
