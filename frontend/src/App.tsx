import React, { useState, useEffect, useRef } from "react";
import {
  ShieldCheck,
  GitBranch,
  Cpu,
  Terminal as TerminalIcon,
  FileCode2,
  CheckCircle2,
  XCircle,
  Loader2,
  Copy,
  Check,
  ExternalLink,
  Layers,
} from "lucide-react";
import { VoiceCommandInput } from "./components/VoiceCommandInput";

interface PipelineEvent {
  stage: string;
  message: string;
  log_output?: string;
  diff?: string;
  pr_url?: string;
  timestamp?: string;
}

const API_BASE = "http://127.0.0.1:8000";

const PIPELINE_STEPS = [
  { id: "PARSING_VOICE", label: "Intent" },
  { id: "CLONING", label: "Clone" },
  { id: "INDEXING_AST", label: "AST Parse" },
  { id: "GENERATING_REPRO_TEST", label: "Repro Test" },
  { id: "VERIFYING_FAIL", label: "Sandbox FAIL" },
  { id: "GENERATING_FIX", label: "Synthesize Fix" },
  { id: "VERIFYING_PASS", label: "Sandbox PASS" },
];

export default function App() {
  const [defaultRepo, setDefaultRepo] = useState("");
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<PipelineEvent[]>([]);
  const [latestDiff, setLatestDiff] = useState<string | null>(null);
  const [astLog, setAstLog] = useState<string | null>(null);
  const [prUrl, setPrUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"logs" | "ast">("logs");
  const [copiedDiff, setCopiedDiff] = useState(false);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [events]);

  const handleVoiceBrief = async (rawTranscript: string, autoPr: boolean) => {
    setRunning(true);
    setEvents([]);
    setLatestDiff(null);
    setAstLog(null);
    setPrUrl(null);
    setActiveTab("logs");

    const enrichedTranscript = autoPr
      ? `${rawTranscript} Also open a GitHub pull request once verified.`
      : rawTranscript;

    try {
      const res = await fetch(`${API_BASE}/api/voice/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          raw_transcript: enrichedTranscript,
          default_repo_url: defaultRepo,
        }),
      });

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) return;

      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const chunk of lines) {
          if (chunk.startsWith("data: ")) {
            const parsed: PipelineEvent = JSON.parse(chunk.slice(6));
            parsed.timestamp = new Date().toLocaleTimeString([], {
              hour12: false,
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            });
            setEvents((prev) => [...prev, parsed]);
            if (parsed.stage === "INDEXING_AST" && parsed.log_output) {
              setAstLog(parsed.log_output);
            }
            if (parsed.diff) setLatestDiff(parsed.diff);
            if (parsed.pr_url) setPrUrl(parsed.pr_url);
          }
        }
      }
    } catch (err) {
      setEvents((prev) => [
        ...prev,
        {
          stage: "FAILED",
          message: `Backend unreachable at ${API_BASE}: ${err}`,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
    } finally {
      setRunning(false);
    }
  };

  const completedStages = new Set(events.map((e) => e.stage));
  const currentStage = events.length > 0 ? events[events.length - 1].stage : null;
  const isCompleted = currentStage === "COMPLETED";
  const isFailed = currentStage === "FAILED";

  const copyDiffToClipboard = () => {
    if (!latestDiff) return;
    navigator.clipboard.writeText(latestDiff);
    setCopiedDiff(true);
    setTimeout(() => setCopiedDiff(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 selection:bg-indigo-500/30">
      {/* Subtle Ambient Background Grid */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-950/25 via-slate-950/0 to-transparent" />

      <div className="relative mx-auto max-w-7xl px-6 py-6">
        {/* Top Navbar */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/20">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">
                  VeriPatch
                </h1>
                <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                  Sandbox Engine v1.0
                </span>
              </div>
              <p className="text-xs text-slate-400">
                AST Static Analysis · Docker FAIL→PASS Verification · Wispr Voice Control
              </p>
            </div>
          </div>

          <div className="flex w-full max-w-md items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 focus-within:border-indigo-500/60">
            <GitBranch className="h-4 w-4 shrink-0 text-slate-500" />
            <input
              type="text"
              value={defaultRepo}
              onChange={(e) => setDefaultRepo(e.target.value)}
              placeholder="Default target repo (https://github.com/owner/repo)"
              className="w-full bg-transparent font-mono text-xs text-slate-200 placeholder-slate-500 focus:outline-none"
            />
          </div>
        </header>

        {/* Voice Command Center */}
        <VoiceCommandInput
          onSubmitVoiceBrief={handleVoiceBrief}
          disabled={running}
        />

        {/* Visual 7-Stage Pipeline Stepper */}
        <div className="mt-6 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4 backdrop-blur">
          <div className="mb-3 flex items-center justify-between">
            <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Cpu className="h-3.5 w-3.5 text-indigo-400" />
              Verification Pipeline State Machine
            </span>
            {isCompleted && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-400 ring-1 ring-emerald-500/30">
                <CheckCircle2 className="h-3.5 w-3.5" />
                FAIL → PASS Verified
              </span>
            )}
            {isFailed && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-400 ring-1 ring-rose-500/30">
                <XCircle className="h-3.5 w-3.5" />
                Verification Halted
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {PIPELINE_STEPS.map((step, idx) => {
              const seen = completedStages.has(step.id);
              const active = currentStage === step.id && running;
              const passed = isCompleted || (seen && !active);

              return (
                <div
                  key={step.id}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition-all ${
                    active
                      ? "border-indigo-500 bg-indigo-500/15 text-indigo-200 shadow-sm shadow-indigo-500/20"
                      : passed
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-slate-800/80 bg-slate-950/60 text-slate-500"
                  }`}
                >
                  {active ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-indigo-400" />
                  ) : passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-800 font-mono text-[10px] text-slate-400">
                      {idx + 1}
                    </span>
                  )}
                  <span className="truncate font-medium">{step.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* PR Success Banner */}
        {prUrl && (
          <div className="mt-5 flex items-center justify-between rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-950/60 to-slate-900 p-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <div>
                <p className="text-xs font-semibold text-emerald-200">
                  Autonomous Pull Request Created
                </p>
                <p className="font-mono text-xs text-emerald-400/90">{prUrl}</p>
              </div>
            </div>
            <a
              href={prUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Open PR <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}

        {/* Main Split Workspace */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left 6 Cols: Sandbox Terminal & AST Inspector */}
          <div className="flex flex-col rounded-2xl border border-slate-800/90 bg-slate-900/60 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
              <div className="flex items-center gap-2">
                <div className="flex gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
                </div>
                <div className="ml-2 flex rounded-lg bg-slate-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab("logs")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      activeTab === "logs"
                        ? "bg-slate-800 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <TerminalIcon className="h-3 w-3" />
                    Execution Console
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("ast")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      activeTab === "ast"
                        ? "bg-slate-800 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Layers className="h-3 w-3" />
                    AST Symbols
                  </button>
                </div>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                {events.length} events
              </span>
            </div>

            <div className="h-[480px] overflow-y-auto p-4 font-mono text-xs">
              {activeTab === "ast" ? (
                astLog ? (
                  <div className="space-y-1.5">
                    {astLog.split("\n").map((line, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-slate-800/70 bg-slate-950/90 px-3 py-2 text-[11px] text-indigo-200"
                      >
                        {line}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-600">
                    Run a verification to inspect tree-sitter AST symbols.
                  </div>
                )
              ) : events.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-slate-600">
                  <TerminalIcon className="mb-2 h-8 w-8 text-slate-700" />
                  <p>Docker sandbox idle.</p>
                  <p className="mt-1 text-[11px]">
                    Click a preset above or dictate via Wispr Flow (⌘K) to start.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {events.map((ev, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-800/80 bg-slate-950/90 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
                            ev.stage === "COMPLETED"
                              ? "bg-emerald-500/15 text-emerald-400"
                              : ev.stage === "FAILED"
                              ? "bg-rose-500/15 text-rose-400"
                              : ev.stage === "VERIFYING_FAIL"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-indigo-500/15 text-indigo-300"
                          }`}
                        >
                          {ev.stage}
                        </span>
                        <span className="text-[10px] text-slate-600">
                          {ev.timestamp}
                        </span>
                      </div>
                      <p className="mt-1.5 text-slate-200">{ev.message}</p>
                      {ev.log_output && ev.stage !== "INDEXING_AST" && (
                        <pre className="mt-2 max-h-44 overflow-auto rounded-lg border border-slate-900 bg-black/80 p-2.5 text-[11px] leading-relaxed text-slate-400">
                          {ev.log_output}
                        </pre>
                      )}
                    </div>
                  ))}
                  <div ref={terminalEndRef} />
                </div>
              )}
            </div>
          </div>

          {/* Right 6 Cols: GitHub-Style Syntax Diff Viewer */}
          <div className="flex flex-col rounded-2xl border border-slate-800/90 bg-slate-900/60 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
              <div className="flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-semibold text-slate-200">
                  Verified Patch Diff
                </span>
              </div>
              {latestDiff && (
                <button
                  type="button"
                  onClick={copyDiffToClipboard}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                >
                  {copiedDiff ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy Diff
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="h-[480px] overflow-auto bg-[#090D16] p-3 font-mono text-xs">
              {latestDiff ? (
                <div className="space-y-0.5">
                  {latestDiff.split("\n").map((line, idx) => {
                    let lineStyle = "text-slate-300";
                    if (line.startsWith("+") && !line.startsWith("+++")) {
                      lineStyle = "bg-emerald-500/15 text-emerald-300";
                    } else if (line.startsWith("-") && !line.startsWith("---")) {
                      lineStyle = "bg-rose-500/15 text-rose-300";
                    } else if (line.startsWith("@@")) {
                      lineStyle = "bg-indigo-500/10 text-indigo-300";
                    } else if (
                      line.startsWith("---") ||
                      line.startsWith("+++")
                    ) {
                      lineStyle = "text-slate-500 font-semibold";
                    }

                    return (
                      <div
                        key={idx}
                        className={`flex rounded px-2 py-0.5 leading-relaxed ${lineStyle}`}
                      >
                        <span className="w-8 shrink-0 select-none text-right pr-3 text-[10px] text-slate-600">
                          {idx + 1}
                        </span>
                        <span className="whitespace-pre">{line || " "}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-center text-slate-600">
                  <FileCode2 className="mb-2 h-8 w-8 text-slate-700" />
                  <p>No patch generated yet.</p>
                  <p className="mt-1 text-[11px]">
                    Line-by-line additions &amp; removals appear after sandbox reproduction.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
