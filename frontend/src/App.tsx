import React, { useState, useEffect, useRef } from "react";
import {
  ShieldCheck,
  GitBranch,
  Terminal,
  FileCode2,
  CheckCircle2,
  XCircle,
  Loader2,
  Copy,
  Check,
  ExternalLink,
  Layers,
  FlaskConical,
  ChevronDown,
  ChevronRight,
  Sun,
  Moon,
  Download,
  FolderGit2,
  Activity,
} from "lucide-react";
import { VoiceCommandInput } from "./components/VoiceCommandInput";
import { PreviewStudio } from "./components/PreviewStudio";
import { VaultShowcase } from "./components/VaultShowcase";

interface SymbolItem {
  name: string;
  kind: "function" | "class";
  file_path: string;
  start_line: number;
  end_line: number;
  signature: string;
}

interface ParsedIntentMeta {
  repo_url: string;
  base_branch: string;
  bug_report: string;
  test_command: string;
  auto_create_pr: boolean;
  model: string;
}

interface ReproTestMeta {
  file_path: string;
  code: string;
  reasoning: string;
  target_files: string[];
}

interface FilePair {
  file_path: string;
  before: string;
  after: string;
}

interface PipelineEvent {
  stage: string;
  message: string;
  log_output?: string;
  diff?: string;
  pr_url?: string;
  timestamp?: string;
  meta?: Record<string, any>;
}

const API_BASE = (import.meta.env.VITE_API_URL as string) || (window.location.port === "5173" ? "http://127.0.0.1:8000" : "");

const PIPELINE_STEPS = [
  { id: "PARSING_VOICE", label: "Intent Parse" },
  { id: "CLONING", label: "Repository" },
  { id: "INDEXING_AST", label: "AST Index" },
  { id: "GENERATING_REPRO_TEST", label: "Repro Test" },
  { id: "VERIFYING_FAIL", label: "Sandbox FAIL" },
  { id: "GENERATING_FIX", label: "Patch Synth" },
  { id: "VERIFYING_PASS", label: "Sandbox PASS" },
];

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [navSectionOpen, setNavSectionOpen] = useState(true);
  const [activeNav, setActiveNav] = useState<"studio" | "verification" | "ast">("studio");
  const [studioMode, setStudioMode] = useState<"bugfix" | "preview">("bugfix");

  const [defaultRepo, setDefaultRepo] = useState("");
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [events, setEvents] = useState<PipelineEvent[]>([]);

  // Telemetry & Artifact States
  const [parsedIntent, setParsedIntent] = useState<ParsedIntentMeta | null>(null);
  const [symbols, setSymbols] = useState<SymbolItem[]>([]);
  const [reproTest, setReproTest] = useState<ReproTestMeta | null>(null);
  const [latestDiff, setLatestDiff] = useState<string | null>(null);
  const [filePairs, setFilePairs] = useState<FilePair[]>([]);
  const [commitMsg, setCommitMsg] = useState<string | null>(null);
  const [sandboxMode, setSandboxMode] = useState<string | null>(null);
  const [failExitCode, setFailExitCode] = useState<number | null>(null);
  const [attemptInfo, setAttemptInfo] = useState<{ current: number; max: number } | null>(null);
  const [prUrl, setPrUrl] = useState<string | null>(null);

  // Underline Tabs
  const [leftTab, setLeftTab] = useState<"logs" | "ast" | "repro">("logs");
  const [rightTab, setRightTab] = useState<"unified" | "split">("unified");
  const [copiedDiff, setCopiedDiff] = useState(false);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [events]);

  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    const interval = setInterval(() => {
      setElapsedSec(Number(((Date.now() - start) / 1000).toFixed(1)));
    }, 100);
    return () => clearInterval(interval);
  }, [running]);

  const handleVoiceBrief = async (rawTranscript: string, autoPr: boolean) => {
    setRunning(true);
    setElapsedSec(0);
    setEvents([]);
    setParsedIntent(null);
    setSymbols([]);
    setReproTest(null);
    setLatestDiff(null);
    setFilePairs([]);
    setCommitMsg(null);
    setSandboxMode(null);
    setFailExitCode(null);
    setAttemptInfo(null);
    setPrUrl(null);
    setLeftTab("logs");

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

            if (parsed.meta?.intent) setParsedIntent(parsed.meta.intent);
            if (parsed.meta?.symbols) setSymbols(parsed.meta.symbols);
            if (parsed.meta?.repro_test) setReproTest(parsed.meta.repro_test);
            if (parsed.meta?.sandbox_mode) setSandboxMode(parsed.meta.sandbox_mode);
            if (parsed.meta?.fail_exit_code !== undefined) {
              setFailExitCode(parsed.meta.fail_exit_code);
            }
            if (parsed.meta?.attempt) {
              setAttemptInfo({
                current: parsed.meta.attempt,
                max: parsed.meta.max_attempts || 3,
              });
            }
            if (parsed.meta?.file_pairs) setFilePairs(parsed.meta.file_pairs);
            if (parsed.meta?.commit_message) setCommitMsg(parsed.meta.commit_message);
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

  const stepIndex = PIPELINE_STEPS.findIndex((s) => s.id === currentStage);
  const progressPercent = isCompleted
    ? 100
    : stepIndex >= 0
    ? Math.round(((stepIndex + 1) / PIPELINE_STEPS.length) * 100)
    : 0;

  const copyDiffToClipboard = () => {
    if (!latestDiff) return;
    navigator.clipboard.writeText(latestDiff);
    setCopiedDiff(true);
    setTimeout(() => setCopiedDiff(false), 2000);
  };

  const downloadPatchFile = () => {
    if (!latestDiff) return;
    const blob = new Blob([latestDiff], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "veripatch-verified.patch";
    a.click();
    URL.revokeObjectURL(url);
  };

  const diffStats = latestDiff
    ? latestDiff.split("\n").reduce(
        (acc, line) => {
          if (line.startsWith("+") && !line.startsWith("+++")) acc.added += 1;
          else if (line.startsWith("-") && !line.startsWith("---")) acc.removed += 1;
          return acc;
        },
        { added: 0, removed: 0 }
      )
    : null;

  return (
    <div className="min-h-screen">
      <VaultShowcase onLaunchMode={(mode) => setStudioMode(mode)} />
      <div id="workspace" className="flex min-h-screen">
      {/* 256px Left Sidebar Navigation */}
      <aside
        className="hidden w-[256px] shrink-0 flex-col justify-between p-4 lg:flex"
        style={{
          backgroundColor: "var(--ember-bg)",
          borderRight: "1px solid var(--ember-border)",
        }}
      >
        <div>
          {/* Workspace Brand Header */}
          <div className="mb-6 flex items-center gap-3 px-2 pt-1">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-[8px]"
              style={{ backgroundColor: "var(--ember-primary)", color: "#FAFAF9" }}
            >
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="font-display text-[20px] leading-tight">VeriPatch</div>
              <div
                className="text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--ember-neutral)" }}
              >
                Verification Studio
              </div>
            </div>
          </div>

          {/* Collapsible Navigation Section */}
          <div>
            <button
              type="button"
              onClick={() => setNavSectionOpen((o) => !o)}
              className="mb-2 flex w-full items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: "var(--ember-neutral)" }}
            >
              <span>Workspace</span>
              {navSectionOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>

            {navSectionOpen && (
              <nav className="space-y-1">
                {[
                  { id: "studio", label: "Patch Studio", icon: Activity },
                  { id: "verification", label: "Sandbox Proof", icon: FlaskConical },
                  { id: "ast", label: "Symbol Index", icon: Layers },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveNav(item.id as typeof activeNav);
                        if (item.id === "verification") setLeftTab("repro");
                        if (item.id === "ast") setLeftTab("ast");
                        if (item.id === "studio") setLeftTab("logs");
                      }}
                      style={{
                        borderLeft: active
                          ? "3px solid var(--ember-primary)"
                          : "3px solid transparent",
                        backgroundColor: active
                          ? "var(--ember-surface-raised)"
                          : "transparent",
                        color: active
                          ? "var(--ember-text-primary)"
                          : "var(--ember-text-secondary)",
                        transition: "all 150ms ease",
                      }}
                      className="flex w-full items-center gap-2.5 rounded-r-[8px] px-3 py-2 text-[14px] font-semibold"
                    >
                      <Icon
                        className="h-4 w-4"
                        style={{
                          color: active
                            ? "var(--ember-primary)"
                            : "var(--ember-neutral)",
                        }}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            )}
          </div>


        </div>

        {/* Bottom Theme Toggle & Status */}
        <div
          className="space-y-3 pt-4"
          style={{ borderTop: "1px solid var(--ember-border)" }}
        >
          <div className="flex items-center justify-between px-2 text-[12px]">
            <span style={{ color: "var(--ember-neutral)" }}>Runtime</span>
            <span className="font-code text-[12px]" style={{ color: "var(--ember-text-secondary)" }}>
              {sandboxMode || "Ready"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="ember-btn-secondary flex h-[32px] w-full items-center justify-center gap-2 px-[12px] text-[14px]"
          >
            {darkMode ? (
              <>
                <Sun className="h-3.5 w-3.5" style={{ color: "var(--ember-accent)" }} />
                <span>Warm Cream Mode</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" style={{ color: "var(--ember-neutral)" }} />
                <span>Warm Espresso Dark</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area (1200px max width, 24px horizontal padding) */}
      <main className="flex-1">
        <div className="mx-auto max-w-[1200px] px-[24px] py-6 md:py-8">
          {/* Page Header */}
          <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-1 flex items-center gap-2">
                <span
                  className="text-[11px] font-semibold uppercase tracking-wide"
                  style={{ color: "var(--ember-neutral)" }}
                >
                  DETERMINISTIC PATCH VERIFICATION ENGINE
                </span>
                {attemptInfo && (
                  <span
                    className="rounded-[4px] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
                    style={{
                      backgroundColor: "rgba(245, 158, 11, 0.16)",
                      color: "var(--ember-warning)",
                    }}
                  >
                    Pass {attemptInfo.current} of {attemptInfo.max}
                  </span>
                )}
              </div>
              <h1 className="text-[28px] leading-tight">
                Autonomous Bug Reproduction &amp; Patch Verification
              </h1>
              <p
                className="mt-1 text-[16px]"
                style={{ color: "var(--ember-text-secondary)" }}
              >
                Describe an issue brief, reproduce it with a failing test suite, and verify the minimal patch before merging.
              </p>
            </div>

            <div className="flex items-center gap-3">
              {(running || elapsedSec > 0) && (
                <span
                  className="font-code rounded-[4px] px-2.5 py-1 text-[12px]"
                  style={{
                    backgroundColor: "var(--ember-surface)",
                    border: "1px solid var(--ember-border)",
                    color: "var(--ember-text-secondary)",
                  }}
                >
                  {elapsedSec.toFixed(1)}s
                </span>
              )}
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="ember-btn-secondary flex h-[32px] items-center gap-1.5 px-[12px] text-[14px] lg:hidden"
              >
                {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>Theme</span>
              </button>
            </div>
          </header>

          {/* Top Mode Switcher: Bug Reproduce & Patch vs. Live Preview & What-If Studio */}
          <div className="mb-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setStudioMode("bugfix")}
              style={{
                borderRadius: "9999px",
                padding: "7px 16px",
                backgroundColor: studioMode === "bugfix" ? "var(--ember-primary)" : "var(--ember-surface)",
                color: studioMode === "bugfix" ? "#FAFAF9" : "var(--ember-text-secondary)",
                border: "1px solid var(--ember-border)",
              }}
              className="text-[13px] font-semibold transition"
            >
              Bug Reproduce &amp; Patch (FAIL → PASS)
            </button>
            <button
              type="button"
              onClick={() => setStudioMode("preview")}
              style={{
                borderRadius: "9999px",
                padding: "7px 16px",
                backgroundColor: studioMode === "preview" ? "var(--ember-primary)" : "var(--ember-surface)",
                color: studioMode === "preview" ? "#FAFAF9" : "var(--ember-text-secondary)",
                border: "1px solid var(--ember-border)",
              }}
              className="text-[13px] font-semibold transition"
            >
              Live Repo Preview &amp; What If Studios
            </button>
          </div>

          {studioMode === "preview" ? (
            <PreviewStudio
              apiBase={API_BASE}
              repoUrl={defaultRepo}
              onRepoUrlChange={setDefaultRepo}
            />
          ) : (
            <>
          {/* Voice Brief Studio */}
          <VoiceCommandInput
            repoUrl={defaultRepo}
            onRepoUrlChange={setDefaultRepo}
            onSubmitVoiceBrief={handleVoiceBrief}
            disabled={running}
          />

          {/* Extracted Voice Intent Summary Card */}
          {parsedIntent && (
            <section className="ember-card mt-6 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderGit2 className="h-4 w-4" style={{ color: "var(--ember-neutral)" }} />
                  <h2 className="text-[20px]">Extracted Engineering Brief</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="font-code rounded-[4px] px-2 py-0.5 text-[12px]"
                    style={{
                      backgroundColor: "var(--ember-surface-raised)",
                      color: "var(--ember-text-primary)",
                    }}
                  >
                    {parsedIntent.repo_url.replace("https://github.com/", "")}
                  </span>
                  <span
                    className="font-code rounded-[4px] px-2 py-0.5 text-[12px]"
                    style={{
                      backgroundColor: "var(--ember-surface-raised)",
                      color: "var(--ember-text-secondary)",
                    }}
                  >
                    {parsedIntent.base_branch} · {parsedIntent.test_command}
                  </span>
                </div>
              </div>
              <p className="text-[16px]" style={{ color: "var(--ember-text-secondary)" }}>
                {parsedIntent.bug_report}
              </p>
            </section>
          )}

          {/* Pipeline Progress Bar & Stage Strip */}
          <section className="ember-card mt-6 p-4">
            <div className="mb-2 flex items-center justify-between">
              <span
                className="text-[14px] font-semibold"
                style={{ color: "var(--ember-text-primary)" }}
              >
                Verification Pipeline
              </span>
              <div className="flex items-center gap-3">
                {isCompleted && (
                  <span
                    className="inline-flex items-center gap-1 rounded-[9999px] px-3 py-0.5 text-[12px] font-semibold"
                    style={{
                      backgroundColor: "rgba(22, 163, 74, 0.14)",
                      color: "var(--ember-success)",
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    FAIL → PASS Verified
                  </span>
                )}
                {isFailed && (
                  <span
                    className="inline-flex items-center gap-1 rounded-[9999px] px-3 py-0.5 text-[12px] font-semibold"
                    style={{
                      backgroundColor: "rgba(220, 38, 38, 0.14)",
                      color: "var(--ember-error)",
                    }}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Halted
                  </span>
                )}
                <span
                  className="text-[14px] font-semibold"
                  style={{ color: "var(--ember-text-secondary)" }}
                >
                  {progressPercent}%
                </span>
              </div>
            </div>

            {/* 4px Pill Track Progress Bar (300ms ease transition) */}
            <div
              className="mb-4 h-[4px] w-full overflow-hidden rounded-[9999px]"
              style={{ backgroundColor: "var(--ember-surface-raised)" }}
            >
              <div
                className="h-full rounded-[9999px]"
                style={{
                  width: `${progressPercent}%`,
                  backgroundColor: isCompleted
                    ? "var(--ember-success)"
                    : isFailed
                    ? "var(--ember-error)"
                    : "var(--ember-primary)",
                  transition: "width 300ms ease",
                }}
              />
            </div>

            {/* 7-Stage Pill Grid */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {PIPELINE_STEPS.map((step, idx) => {
                const seen = completedStages.has(step.id);
                const active = currentStage === step.id && running;
                const passed = isCompleted || (seen && !active);

                return (
                  <div
                    key={step.id}
                    style={{
                      border: `1px solid ${
                        active
                          ? "var(--ember-primary)"
                          : passed
                          ? "var(--ember-success)"
                          : "var(--ember-border)"
                      }`,
                      backgroundColor: active
                        ? "var(--ember-surface-raised)"
                        : "var(--ember-bg)",
                      borderRadius: "8px",
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 text-[12px]"
                  >
                    {active ? (
                      <Loader2
                        className="h-3.5 w-3.5 shrink-0 animate-spin"
                        style={{ color: "var(--ember-primary)" }}
                      />
                    ) : passed ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: "var(--ember-success)" }}
                      />
                    ) : (
                      <span
                        className="font-code text-[11px]"
                        style={{ color: "var(--ember-neutral)" }}
                      >
                        0{idx + 1}
                      </span>
                    )}
                    <span
                      className="truncate font-semibold"
                      style={{
                        color:
                          active || passed
                            ? "var(--ember-text-primary)"
                            : "var(--ember-neutral)",
                      }}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* FAIL -> PASS Verification Proof Summary */}
          {(failExitCode !== null || isCompleted) && (
            <section className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div
                className="ember-card p-4"
                style={{ borderLeftWidth: "4px", borderLeftColor: "var(--ember-error)" }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-semibold">
                    Pre-Patch Sandbox Run
                  </span>
                  <span
                    className="font-code rounded-[4px] px-2 py-0.5 text-[12px] font-semibold"
                    style={{
                      backgroundColor: "rgba(220, 38, 38, 0.14)",
                      color: "var(--ember-error)",
                    }}
                  >
                    EXIT {failExitCode ?? 1} · FAIL
                  </span>
                </div>
                <p
                  className="mt-1 text-[14px]"
                  style={{ color: "var(--ember-text-secondary)" }}
                >
                  Reproduction test confirmed the defect on unmodified repository HEAD.
                </p>
              </div>

              <div
                className="ember-card p-4"
                style={{
                  borderLeftWidth: "4px",
                  borderLeftColor: isCompleted
                    ? "var(--ember-success)"
                    : "var(--ember-warning)",
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-semibold">
                    Post-Patch Sandbox Run
                  </span>
                  <span
                    className="font-code rounded-[4px] px-2 py-0.5 text-[12px] font-semibold"
                    style={{
                      backgroundColor: isCompleted
                        ? "rgba(22, 163, 74, 0.14)"
                        : "rgba(217, 119, 6, 0.14)",
                      color: isCompleted
                        ? "var(--ember-success)"
                        : "var(--ember-warning)",
                    }}
                  >
                    {isCompleted ? "EXIT 0 · PASS" : "RUNNING"}
                  </span>
                </div>
                <p
                  className="mt-1 text-[14px]"
                  style={{ color: "var(--ember-text-secondary)" }}
                >
                  {isCompleted
                    ? `All tests passed after applying the synthesized fix (${elapsedSec.toFixed(1)}s).`
                    : "Validating patched source files against pytest suite..."}
                </p>
              </div>
            </section>
          )}

          {/* PR Banner */}
          {prUrl && (
            <section
              className="ember-card mt-6 flex flex-wrap items-center justify-between gap-3 p-4"
              style={{ borderLeftWidth: "4px", borderLeftColor: "var(--ember-success)" }}
            >
              <div>
                <div className="text-[14px] font-semibold">
                  Pull Request Opened on GitHub
                </div>
                <div
                  className="font-code text-[12px]"
                  style={{ color: "var(--ember-text-secondary)" }}
                >
                  {prUrl}
                </div>
              </div>
              <a
                href={prUrl}
                target="_blank"
                rel="noreferrer"
                className="ember-btn-secondary inline-flex h-[32px] items-center gap-1.5 px-[12px] text-[14px]"
              >
                <span>View Pull Request</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </section>
          )}

          {/* Desktop 24px Gap Split Workspace */}
          <section className="mt-6 grid grid-cols-1 gap-[16px] md:gap-[24px] lg:grid-cols-12">
            {/* Left 6 Cols: Underline Tabs (Execution Log | AST Symbols | Repro Test) */}
            <div className="ember-card flex flex-col overflow-hidden lg:col-span-6">
              <div
                className="flex items-center justify-between px-4"
                style={{ borderBottom: "1px solid var(--ember-border)" }}
              >
                <div className="flex gap-4">
                  {[
                    { id: "logs", label: "Execution Log", icon: Terminal },
                    { id: "ast", label: `AST Symbols (${symbols.length})`, icon: Layers },
                    { id: "repro", label: "Repro Test", icon: FlaskConical },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = leftTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setLeftTab(tab.id as typeof leftTab)}
                        style={{
                          borderBottom: active
                            ? "2px solid var(--ember-primary)"
                            : "2px solid transparent",
                          color: active
                            ? "var(--ember-primary)"
                            : "var(--ember-neutral)",
                          transition: "all 150ms ease",
                        }}
                        className="inline-flex items-center gap-1.5 py-3 text-[14px] font-semibold"
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
                <span
                  className="font-code text-[12px]"
                  style={{ color: "var(--ember-neutral)" }}
                >
                  {events.length} events
                </span>
              </div>

              <div className="h-[480px] overflow-y-auto p-4">
                {leftTab === "ast" ? (
                  symbols.length > 0 ? (
                    <div className="space-y-3">
                      {symbols.map((sym, i) => (
                        <div
                          key={i}
                          style={{
                            backgroundColor: "var(--ember-bg)",
                            border: "1px solid var(--ember-border)",
                            borderRadius: "8px",
                          }}
                          className="p-3"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span
                                className="rounded-[4px] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
                                style={{
                                  backgroundColor: "var(--ember-surface-raised)",
                                  color: "var(--ember-text-secondary)",
                                }}
                              >
                                {sym.kind}
                              </span>
                              <span className="font-code text-[14px] font-semibold">
                                {sym.name}
                              </span>
                            </div>
                            <span
                              className="font-code text-[12px]"
                              style={{ color: "var(--ember-neutral)" }}
                            >
                              {sym.file_path}:{sym.start_line}–{sym.end_line}
                            </span>
                          </div>
                          <pre
                            className="font-code mt-2 overflow-x-auto rounded-[4px] p-2 text-[12px]"
                            style={{
                              backgroundColor: "var(--ember-surface)",
                              color: "var(--ember-text-primary)",
                            }}
                          >
                            {sym.signature}
                          </pre>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      className="flex h-full items-center justify-center text-[14px]"
                      style={{ color: "var(--ember-neutral)" }}
                    >
                      Run a verification to inspect tree-sitter AST symbols.
                    </div>
                  )
                ) : leftTab === "repro" ? (
                  reproTest ? (
                    <div className="space-y-3">
                      <div
                        className="rounded-[8px] p-3 text-[14px]"
                        style={{
                          backgroundColor: "var(--ember-bg)",
                          border: "1px solid var(--ember-border)",
                        }}
                      >
                        <div className="font-semibold">
                          Strategy ({reproTest.file_path})
                        </div>
                        <p
                          className="mt-1"
                          style={{ color: "var(--ember-text-secondary)" }}
                        >
                          {reproTest.reasoning}
                        </p>
                      </div>
                      <pre
                        className="font-code overflow-x-auto rounded-[8px] p-3 text-[12px] leading-relaxed"
                        style={{
                          backgroundColor: "var(--ember-bg)",
                          border: "1px solid var(--ember-border)",
                        }}
                      >
                        {reproTest.code}
                      </pre>
                    </div>
                  ) : (
                    <div
                      className="flex h-full items-center justify-center text-[14px]"
                      style={{ color: "var(--ember-neutral)" }}
                    >
                      Synthesized pytest suite will appear here.
                    </div>
                  )
                ) : events.length === 0 ? (
                  <div
                    className="flex h-full flex-col items-center justify-center text-center text-[14px]"
                    style={{ color: "var(--ember-neutral)" }}
                  >
                    <p>Sandbox idle.</p>
                    <p className="mt-1 text-[12px]">
                      Select a preset chip or enter an issue brief to begin verification.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {events.map((ev, idx) => (
                      <div
                        key={idx}
                        style={{
                          backgroundColor: "var(--ember-bg)",
                          border: "1px solid var(--ember-border)",
                          borderRadius: "8px",
                        }}
                        className="p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="rounded-[4px] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
                            style={{
                              backgroundColor:
                                ev.stage === "COMPLETED"
                                  ? "rgba(22, 163, 74, 0.14)"
                                  : ev.stage === "FAILED"
                                  ? "rgba(220, 38, 38, 0.14)"
                                  : "var(--ember-surface-raised)",
                              color:
                                ev.stage === "COMPLETED"
                                  ? "var(--ember-success)"
                                  : ev.stage === "FAILED"
                                  ? "var(--ember-error)"
                                  : "var(--ember-text-secondary)",
                            }}
                          >
                            {ev.stage}
                          </span>
                          <span
                            className="font-code text-[12px]"
                            style={{ color: "var(--ember-neutral)" }}
                          >
                            {ev.timestamp}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[14px]">{ev.message}</p>
                        {ev.log_output && ev.stage !== "INDEXING_AST" && (
                          <pre
                            className="font-code mt-2 max-h-40 overflow-auto rounded-[4px] p-2.5 text-[12px] leading-relaxed"
                            style={{
                              backgroundColor: "var(--ember-surface)",
                              color: "var(--ember-text-secondary)",
                            }}
                          >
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

            {/* Right 6 Cols: Verified Patch Diff (Underline Tabs: Unified | Split) */}
            <div className="ember-card flex flex-col overflow-hidden lg:col-span-6">
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-4"
                style={{ borderBottom: "1px solid var(--ember-border)" }}
              >
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setRightTab("unified")}
                    style={{
                      borderBottom:
                        rightTab === "unified"
                          ? "2px solid var(--ember-primary)"
                          : "2px solid transparent",
                      color:
                        rightTab === "unified"
                          ? "var(--ember-primary)"
                          : "var(--ember-neutral)",
                      transition: "all 150ms ease",
                    }}
                    className="inline-flex items-center gap-1.5 py-3 text-[14px] font-semibold"
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                    <span>Unified Diff</span>
                  </button>

                  {filePairs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRightTab("split")}
                      style={{
                        borderBottom:
                          rightTab === "split"
                            ? "2px solid var(--ember-primary)"
                            : "2px solid transparent",
                        color:
                          rightTab === "split"
                            ? "var(--ember-primary)"
                            : "var(--ember-neutral)",
                        transition: "all 150ms ease",
                      }}
                      className="py-3 text-[14px] font-semibold"
                    >
                      Side-by-Side
                    </button>
                  )}

                  {diffStats && (
                    <div className="font-code flex items-center gap-1.5 text-[12px]">
                      <span style={{ color: "var(--ember-success)" }}>
                        +{diffStats.added}
                      </span>
                      <span style={{ color: "var(--ember-error)" }}>
                        -{diffStats.removed}
                      </span>
                    </div>
                  )}
                </div>

                {latestDiff && (
                  <div className="flex items-center gap-2 py-2">
                    <button
                      type="button"
                      onClick={copyDiffToClipboard}
                      className="ember-btn-secondary inline-flex h-[32px] items-center gap-1.5 px-[12px] text-[12px]"
                    >
                      {copiedDiff ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5"
                            style={{ color: "var(--ember-success)" }}
                          />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={downloadPatchFile}
                      className="ember-btn-secondary inline-flex h-[32px] items-center gap-1.5 px-[12px] text-[12px]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>.patch</span>
                    </button>
                  </div>
                )}
              </div>

              {commitMsg && (
                <div
                  className="font-code px-4 py-2 text-[12px]"
                  style={{
                    backgroundColor: "var(--ember-bg)",
                    borderBottom: "1px solid var(--ember-border)",
                    color: "var(--ember-text-secondary)",
                  }}
                >
                  commit: {commitMsg}
                </div>
              )}

              <div
                className="h-[480px] overflow-auto p-4"
                style={{ backgroundColor: "var(--ember-bg)" }}
              >
                {rightTab === "split" && filePairs.length > 0 ? (
                  <div className="space-y-4">
                    {filePairs.map((pair, idx) => (
                      <div
                        key={idx}
                        style={{
                          border: "1px solid var(--ember-border)",
                          borderRadius: "8px",
                        }}
                        className="overflow-hidden"
                      >
                        <div
                          className="font-code px-3 py-1.5 text-[12px] font-semibold"
                          style={{
                            backgroundColor: "var(--ember-surface)",
                            borderBottom: "1px solid var(--ember-border)",
                          }}
                        >
                          {pair.file_path}
                        </div>
                        <div className="grid grid-cols-1 divide-y md:grid-cols-2 md:divide-x md:divide-y-0" style={{ borderColor: "var(--ember-border)" }}>
                          <div className="p-3" style={{ backgroundColor: "rgba(220, 38, 38, 0.05)" }}>
                            <div
                              className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide"
                              style={{ color: "var(--ember-error)" }}
                            >
                              Before
                            </div>
                            <pre className="font-code overflow-x-auto text-[12px] leading-relaxed">
                              {pair.before}
                            </pre>
                          </div>
                          <div className="p-3" style={{ backgroundColor: "rgba(22, 163, 74, 0.05)" }}>
                            <div
                              className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide"
                              style={{ color: "var(--ember-success)" }}
                            >
                              After
                            </div>
                            <pre className="font-code overflow-x-auto text-[12px] leading-relaxed">
                              {pair.after}
                            </pre>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : latestDiff ? (
                  <div className="font-code space-y-0.5 text-[12px]">
                    {latestDiff.split("\n").map((line, idx) => {
                      let bg = "transparent";
                      let fg = "var(--ember-text-primary)";
                      if (line.startsWith("+") && !line.startsWith("+++")) {
                        bg = "rgba(22, 163, 74, 0.12)";
                        fg = "var(--ember-success)";
                      } else if (line.startsWith("-") && !line.startsWith("---")) {
                        bg = "rgba(220, 38, 38, 0.12)";
                        fg = "var(--ember-error)";
                      } else if (line.startsWith("@@")) {
                        bg = "rgba(245, 158, 11, 0.12)";
                        fg = "var(--ember-warning)";
                      } else if (line.startsWith("---") || line.startsWith("+++")) {
                        fg = "var(--ember-neutral)";
                      }

                      return (
                        <div
                          key={idx}
                          style={{ backgroundColor: bg, color: fg }}
                          className="flex rounded-[4px] px-2 py-0.5 leading-relaxed"
                        >
                          <span
                            className="w-8 shrink-0 select-none pr-3 text-right text-[11px]"
                            style={{ color: "var(--ember-neutral)" }}
                          >
                            {idx + 1}
                          </span>
                          <span className="whitespace-pre">{line || " "}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className="flex h-full flex-col items-center justify-center text-center text-[14px]"
                    style={{ color: "var(--ember-neutral)" }}
                  >
                    <p>No verified patch yet.</p>
                    <p className="mt-1 text-[12px]">
                      Line-numbered additions and removals will render once sandbox verification completes.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>
            </>
          )}
        </div>
      </main>
      </div>
    </div>
  );
}