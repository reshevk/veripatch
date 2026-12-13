import React, { useState } from "react";
import {
  FolderGit2,
  Eye,
  Sparkles,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  GitPullRequest,
  UploadCloud,
  Loader2,
  ExternalLink,
  KeyRound,
  FileCode2,
} from "lucide-react";

interface Props {
  apiBase: string;
  repoUrl: string;
  onRepoUrlChange: (url: string) => void;
}

interface LoadResult {
  session_id: string;
  repo_url: string;
  base_branch: string;
  preview_url: string;
  site_kind: string;
  symbol_count: number;
}

interface SimResult {
  session_id: string;
  before_url: string;
  after_url: string;
  verdict: "SAFE" | "WARNING" | "BREAKING";
  summary: string;
  risk_notes: string[];
  check_logs: string;
  changed_files: string[];
  diff: string;
  commit_message: string;
}

const WHAT_IF_PRESETS = [
  {
    label: "Theme ko Blue kar do (Hinglish)",
    prompt: "Bhai, theme ko blue kar do aur contrast accessible rakho.",
  },
  {
    label: "Top pe Search Bar (Hinglish)",
    prompt: "Bhai, top pe search bar laga do",
  },
  {
    label: "Rename → SamiMart",
    prompt: "Bhai, UniMart ka naam change karke SamiMart kar do.",
  },
  {
    label: "Add Status Banner",
    prompt: "Add a subtle status banner at the top showing Verified Build without breaking existing layout.",
  },
];

export function PreviewStudio({ apiBase, repoUrl, onRepoUrlChange }: Props) {
  const cleanApiBase = (
    apiBase ||
    (typeof window !== "undefined" && !["localhost", "127.0.0.1"].includes(window.location.hostname)
      ? "https://veripatch.onrender.com"
      : "http://127.0.0.1:8000")
  ).replace(/\/+$/, "");
  const [branch, setBranch] = useState("main");
  const [loadingRepo, setLoadingRepo] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [pushing, setPushing] = useState(false);

  const [loaded, setLoaded] = useState<LoadResult | null>(null);
  const [instruction, setInstruction] = useState("");
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [pushMode, setPushMode] = useState<"branch_pr" | "main">("branch_pr");
  const [githubToken, setGithubToken] = useState("");
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [pushSuccess, setPushSuccess] = useState<{ url: string; message: string } | null>(null);
  const [compareView, setCompareView] = useState<"split" | "curtain">("split");
  const [sliderPos, setSliderPos] = useState<number>(50);
  const [viewportWidth, setViewportWidth] = useState<"100%" | "390px">("100%");
  const [simVersion, setSimVersion] = useState<number>(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLoadRepo = async () => {
    if (!repoUrl.trim()) return;
    setLoadingRepo(true);
    setErrorMsg(null);
    setSimResult(null);
    setPushSuccess(null);

    try {
      const res = await fetch(`${cleanApiBase}/api/preview/load`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo_url: repoUrl.trim(), base_branch: branch || "main" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to load repository preview.");
      setLoaded(data);
    } catch (err: any) {
      setErrorMsg(err.message || String(err));
    } finally {
      setLoadingRepo(false);
    }
  };

  const handleSimulate = async () => {
    if (!loaded || !instruction.trim()) return;
    setSimulating(true);
    setErrorMsg(null);
    setPushSuccess(null);

    try {
      const res = await fetch(`${cleanApiBase}/api/preview/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: loaded.session_id,
          instruction: instruction.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "What If Studios simulation failed.");
      setSimResult(data);
      setSimVersion((v) => v + 1);
    } catch (err: any) {
      setErrorMsg(err.message || String(err));
    } finally {
      setSimulating(false);
    }
  };

  const handleAcceptAndPush = async () => {
    if (!simResult) return;
    setPushing(true);
    setErrorMsg(null);

    try {
      const res = await fetch(`${cleanApiBase}/api/preview/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: simResult.session_id,
          push_mode: pushMode,
          github_token: githubToken.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "GitHub push failed.");
      setPushSuccess({ url: data.url, message: data.message });
    } catch (err: any) {
      setErrorMsg(err.message || String(err));
    } finally {
      setPushing(false);
    }
  };

  const resolvePreviewSrc = (relUrl: string) => {
    const base = relUrl.startsWith("http") ? relUrl : `${cleanApiBase}${relUrl}`;
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}v=${simVersion}`;
  };

  return (
    <div className="space-y-6">
      {/* Step 1: Repository Loader Card */}
      <section
        className="ember-card p-4"
        style={{ borderLeftWidth: "4px", borderLeftColor: "var(--ember-primary)" }}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4" style={{ color: "var(--ember-primary)" }} />
            <span className="text-[14px] font-semibold">
              1. Load Repository for Live Visual Preview
            </span>
          </div>
          <button
            type="button"
            onClick={() => onRepoUrlChange("https://github.com/reshevk/veripatch")}
            className="text-[12px] font-semibold underline-offset-2 hover:underline"
            style={{ color: "var(--ember-primary)" }}
          >
            Fill VeriPatch repo
          </button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <input
              type="text"
              disabled={loadingRepo || simulating}
              value={repoUrl}
              onChange={(e) => onRepoUrlChange(e.target.value)}
              className="ember-input w-full px-[12px] py-[9px] text-[14px]"
              style={{ backgroundColor: "var(--ember-bg)" }}
            />
          </div>
          <input
            type="text"
            disabled={loadingRepo || simulating}
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className="ember-input w-full px-[12px] py-[9px] text-[14px] sm:w-32"
            style={{ backgroundColor: "var(--ember-bg)" }}
          />
          <button
            type="button"
            disabled={loadingRepo || !repoUrl.trim()}
            onClick={handleLoadRepo}
            className="ember-btn-primary inline-flex h-[40px] items-center justify-center gap-2 px-[16px] text-[14px] disabled:opacity-40"
          >
            {loadingRepo ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Building Preview...</span>
              </>
            ) : (
              <>
                <FolderGit2 className="h-4 w-4" />
                <span>Load Preview</span>
              </>
            )}
          </button>
        </div>
      </section>

      {errorMsg && (
        <div
          className="ember-card p-4 text-[14px]"
          style={{
            borderLeftWidth: "4px",
            borderLeftColor: "var(--ember-error)",
            color: "var(--ember-error)",
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Step 2: What-If Prompt Bar (shown once repo is loaded) */}
      {loaded && (
        <section className="ember-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" style={{ color: "var(--ember-primary)" }} />
              <span className="text-[14px] font-semibold">
                2. Simulate a Visual or Code Change ("What If...")
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {WHAT_IF_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={simulating}
                  onClick={() => setInstruction(p.prompt)}
                  style={{
                    borderRadius: "9999px",
                    padding: "5px 12px",
                    backgroundColor: "var(--ember-surface-raised)",
                    color: "var(--ember-text-secondary)",
                  }}
                  className="text-[12px] font-semibold hover:opacity-80 disabled:opacity-40"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            disabled={simulating}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            className="ember-input w-full resize-none p-[12px] text-[15px]"
            style={{ backgroundColor: "var(--ember-bg)" }}
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="font-code text-[12px]" style={{ color: "var(--ember-neutral)" }}>
              Indexed {loaded.symbol_count} AST symbols · Mode: {loaded.site_kind}
            </span>
            <button
              type="button"
              disabled={simulating || !instruction.trim()}
              onClick={handleSimulate}
              className="ember-btn-primary inline-flex h-[40px] items-center gap-2 px-[16px] text-[14px] disabled:opacity-40"
            >
              {simulating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Simulating & Checking Breakage...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Preview & Check Breakage</span>
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Step 3: Impact & Breakage Verdict + Accept & Push Bar */}
      {simResult && (
        <section
          className="ember-card p-4"
          style={{
            borderLeftWidth: "4px",
            borderLeftColor:
              simResult.verdict === "SAFE"
                ? "var(--ember-success)"
                : simResult.verdict === "WARNING"
                ? "var(--ember-warning)"
                : "var(--ember-error)",
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldAlert className="h-4 w-4" style={{ color: "var(--ember-primary)" }} />
                <span className="text-[16px] font-semibold">
                  Impact & Breakage Analysis
                </span>
                <span
                  className="inline-flex items-center gap-1 rounded-[9999px] px-3 py-0.5 text-[12px] font-semibold"
                  style={{
                    backgroundColor:
                      simResult.verdict === "SAFE"
                        ? "rgba(22, 163, 74, 0.15)"
                        : simResult.verdict === "WARNING"
                        ? "rgba(245, 158, 11, 0.16)"
                        : "rgba(220, 38, 38, 0.15)",
                    color:
                      simResult.verdict === "SAFE"
                        ? "var(--ember-success)"
                        : simResult.verdict === "WARNING"
                        ? "var(--ember-warning)"
                        : "var(--ember-error)",
                  }}
                >
                  {simResult.verdict === "SAFE" ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : simResult.verdict === "WARNING" ? (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  {simResult.verdict === "SAFE"
                    ? "SAFE · Will Not Break"
                    : simResult.verdict === "WARNING"
                    ? "WARNING · Review Notes"
                    : "BREAKING CHANGE DETECTED"}
                </span>
              </div>

              <p className="text-[14px]" style={{ color: "var(--ember-text-secondary)" }}>
                {simResult.summary}
              </p>

              {simResult.risk_notes.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px]" style={{ color: "var(--ember-text-secondary)" }}>
                  {simResult.risk_notes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              )}

              <pre
                className="font-code mt-2 rounded-[6px] p-2 text-[12px]"
                style={{
                  backgroundColor: "var(--ember-bg)",
                  color: "var(--ember-text-secondary)",
                }}
              >
                {simResult.check_logs}
              </pre>
            </div>

            {/* Accept & Push Controls */}
            <div
              className="flex flex-col gap-2 rounded-[10px] p-3"
              style={{
                backgroundColor: "var(--ember-bg)",
                border: "1px solid var(--ember-border)",
              }}
            >
              <div className="text-[12px] font-semibold uppercase tracking-wide" style={{ color: "var(--ember-neutral)" }}>
                Approve & Ship to GitHub
              </div>

              <select
                value={pushMode}
                onChange={(e) => setPushMode(e.target.value as "branch_pr" | "main")}
                className="ember-input px-2.5 py-1.5 text-[13px]"
                style={{ backgroundColor: "var(--ember-surface)" }}
              >
                <option value="branch_pr">Create Branch & Open PR</option>
                <option value="main">Push Directly to {branch}</option>
              </select>

              <button
                type="button"
                onClick={() => setShowTokenInput((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px]"
                style={{ color: "var(--ember-neutral)" }}
              >
                <KeyRound className="h-3 w-3" />
                <span>{showTokenInput ? "Hide GitHub Token" : "Use custom GitHub token"}</span>
              </button>

              {showTokenInput && (
                <input
                  type="password"
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  className="ember-input px-2.5 py-1.5 text-[12px]"
                  style={{ backgroundColor: "var(--ember-surface)" }}
                />
              )}

              <button
                type="button"
                disabled={pushing}
                onClick={handleAcceptAndPush}
                className="ember-btn-primary inline-flex h-[38px] items-center justify-center gap-2 px-4 text-[13px] disabled:opacity-40"
              >
                {pushing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Pushing to GitHub...</span>
                  </>
                ) : pushMode === "branch_pr" ? (
                  <>
                    <GitPullRequest className="h-3.5 w-3.5" />
                    <span>Accept & Open PR</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-3.5 w-3.5" />
                    <span>Accept & Push to {branch}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {pushSuccess && (
            <div
              className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[8px] p-3"
              style={{
                backgroundColor: "rgba(22, 163, 74, 0.14)",
                color: "var(--ember-success)",
              }}
            >
              <span className="text-[14px] font-semibold">{pushSuccess.message}</span>
              <a
                href={pushSuccess.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[13px] font-semibold underline"
              >
                <span>Open on GitHub</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}
        </section>
      )}

      {/* Step 4: Live Before / After Preview Stage (Side-by-Side or Interactive Curtain Slider) */}
      {loaded && (
        <section className="space-y-3">
          <div className="ember-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="font-code text-[11px] uppercase tracking-wider" style={{ color: "var(--ember-neutral)" }}>
                Stage · {loaded.site_kind}
              </span>
              {simResult && (
                <div className="ml-2 inline-flex overflow-hidden border" style={{ borderColor: "var(--ember-border)" }}>
                  <button
                    type="button"
                    onClick={() => setCompareView("split")}
                    className="px-2.5 py-1 text-[12px] font-semibold"
                    style={{
                      backgroundColor: compareView === "split" ? "var(--ember-primary)" : "transparent",
                      color: compareView === "split" ? "#fff" : "var(--ember-text-secondary)",
                    }}
                  >
                    Side-by-Side
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareView("curtain")}
                    className="px-2.5 py-1 text-[12px] font-semibold"
                    style={{
                      backgroundColor: compareView === "curtain" ? "var(--ember-primary)" : "transparent",
                      color: compareView === "curtain" ? "#fff" : "var(--ember-text-secondary)",
                    }}
                  >
                    Curtain Slider ({sliderPos}%)
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {(["100%", "390px"] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setViewportWidth(w)}
                  className="border px-2.5 py-1 text-[11px] font-semibold"
                  style={{
                    borderColor: "var(--ember-border)",
                    backgroundColor: viewportWidth === w ? "var(--ember-surface-raised)" : "transparent",
                    color: "var(--ember-text-primary)",
                  }}
                >
                  {w === "100%" ? "Desktop" : "Mobile 390px"}
                </button>
              ))}
            </div>
          </div>

          {simResult && compareView === "curtain" ? (
            <div className="ember-card overflow-hidden p-4">
              <div className="mb-3 flex items-center justify-between gap-4">
                <span className="text-[12px] font-semibold">Before (Left)</span>
                <input
                  type="range"
                  min={5}
                  max={95}
                  value={sliderPos}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                  aria-label="Before and After comparison slider"
                  className="flex-1 accent-[#0b0b0c]"
                />
                <span className="text-[12px] font-semibold" style={{ color: "var(--ember-primary)" }}>
                  After What If Studios (Right)
                </span>
              </div>
              <div className="relative mx-auto h-[500px] overflow-hidden border bg-white" style={{ width: viewportWidth, maxWidth: "100%", borderColor: "var(--ember-border)" }}>
                <iframe
                  title="After Preview Layer"
                  src={resolvePreviewSrc(simResult.after_url)}
                  className="absolute inset-0 h-full w-full bg-white"
                />
                <div
                  className="absolute inset-y-0 left-0 overflow-hidden border-r-2 border-black bg-white"
                  style={{ width: `${sliderPos}%` }}
                >
                  <iframe
                    title="Before Preview Layer"
                    src={resolvePreviewSrc(simResult.before_url)}
                    className="h-full w-full bg-white"
                    style={{ width: "100vw", maxWidth: "1150px" }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className={`grid grid-cols-1 gap-6 ${simResult ? "lg:grid-cols-2" : ""}`}>
              <div className="ember-card overflow-hidden">
                <div
                  className="flex items-center justify-between px-4 py-2.5"
                  style={{ borderBottom: "1px solid var(--ember-border)" }}
                >
                  <span className="text-[13px] font-semibold">
                    {simResult ? "Fig. 01 — Before (Current Repo)" : "Live Repository Preview"}
                  </span>
                  <a
                    href={resolvePreviewSrc(simResult ? simResult.before_url : loaded.preview_url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[12px]"
                    style={{ color: "var(--ember-neutral)" }}
                  >
                    <span>Open tab</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="flex justify-center bg-neutral-100/60">
                  <iframe
                    title="Before Preview"
                    src={resolvePreviewSrc(simResult ? simResult.before_url : loaded.preview_url)}
                    className="h-[480px] bg-white transition-all duration-200"
                    style={{ width: viewportWidth, maxWidth: "100%" }}
                  />
                </div>
              </div>

              {simResult && (
                <div
                  className="ember-card overflow-hidden"
                  style={{ boxShadow: "8px 8px 0 0 rgba(11,11,12,0.12)" }}
                >
                  <div
                    className="flex items-center justify-between px-4 py-2.5"
                    style={{ borderBottom: "1px solid var(--ember-border)" }}
                  >
                    <span className="text-[13px] font-semibold" style={{ color: "var(--ember-primary)" }}>
                      Fig. 02 — After What If Studios Change (Simulated)
                    </span>
                    <a
                      href={resolvePreviewSrc(simResult.after_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[12px]"
                      style={{ color: "var(--ember-primary)" }}
                    >
                      <span>Open tab</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="flex justify-center bg-neutral-100/60">
                    <iframe
                      title="After Preview"
                      src={resolvePreviewSrc(simResult.after_url)}
                      className="h-[480px] bg-white transition-all duration-200"
                      style={{ width: viewportWidth, maxWidth: "100%" }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Step 5: Unified Patch Diff */}
      {simResult && simResult.diff && (
        <section className="ember-card overflow-hidden">
          <div
            className="flex items-center gap-2 px-4 py-2.5"
            style={{ borderBottom: "1px solid var(--ember-border)" }}
          >
            <FileCode2 className="h-4 w-4" style={{ color: "var(--ember-primary)" }} />
            <span className="text-[13px] font-semibold">
              Verified Patch Diff ({simResult.changed_files.join(", ")})
            </span>
          </div>
          <div
            className="font-code max-h-80 overflow-auto p-3 text-[12px] leading-relaxed"
            style={{ backgroundColor: "var(--ember-bg)" }}
          >
            {simResult.diff.split("\n").map((line, idx) => {
              const isAdd = line.startsWith("+") && !line.startsWith("+++");
              const isDel = line.startsWith("-") && !line.startsWith("---");
              const isHunk = line.startsWith("@@");
              return (
                <div
                  key={idx}
                  className="whitespace-pre px-2 py-0.5"
                  style={{
                    backgroundColor: isAdd
                      ? "rgba(22, 163, 74, 0.14)"
                      : isDel
                        ? "rgba(220, 38, 38, 0.14)"
                        : isHunk
                          ? "rgba(59, 130, 246, 0.1)"
                          : "transparent",
                    color: isAdd
                      ? "#15803d"
                      : isDel
                        ? "#b91c1c"
                        : isHunk
                          ? "#1d4ed8"
                          : "inherit",
                  }}
                >
                  {line || " "}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
