import React, { useRef, useState, useEffect } from "react";
import { Mic, Play, Sparkles, GitPullRequest, X, Terminal } from "lucide-react";

interface Props {
  onSubmitVoiceBrief: (rawTranscript: string, autoPr: boolean) => void;
  disabled?: boolean;
}

const PRESETS = [
  {
    label: "ZeroDivision Bug",
    text: "In repo github.com/reshevk/veripatch-demo-bug, calculate_discount throws ZeroDivisionError when price is zero and computes the discount ratio backward. Write a pytest test and verify the fix.",
  },
  {
    label: "Auth Edge Case",
    text: "In repo github.com/reshevk/auth-utils, verify_jwt_expiry crashes with TypeError when exp claim is passed as an ISO string instead of an int timestamp. Reproduce and patch it.",
  },
];

export function VoiceCommandInput({ onSubmitVoiceBrief, disabled }: Props) {
  const [text, setText] = useState("");
  const [autoPr, setAutoPr] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      setCountdown(null);
      onSubmitVoiceBrief(text, autoPr);
      return;
    }
    const timer = setTimeout(
      () => setCountdown((c) => (c !== null ? c - 1 : null)),
      1000
    );
    return () => clearTimeout(timer);
  }, [countdown, text, autoPr, onSubmitVoiceBrief]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextVal = e.target.value;
    const isBulkVoiceInjection = nextVal.length - text.length > 20;
    setText(nextVal);

    if (/\b(run it|execute patch|start verification)\.?$/i.test(nextVal.trim())) {
      setCountdown(null);
      onSubmitVoiceBrief(nextVal, autoPr);
    } else if (isBulkVoiceInjection && nextVal.trim().length > 25) {
      setCountdown(2);
    }
  };

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border transition-all duration-300 ${
        isFocused
          ? "border-indigo-500/70 bg-slate-900/95 shadow-[0_0_40px_-10px_rgba(99,102,241,0.35)]"
          : "border-slate-800/90 bg-slate-900/70 shadow-xl"
      } backdrop-blur-xl`}
    >
      {/* Top Glow Line */}
      <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-indigo-500/60 to-transparent" />

      <div className="p-5">
        {/* Header Bar */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
              <Mic className="h-3.5 w-3.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-100">
                  Wispr Flow Voice Command Bar
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400 ring-1 ring-emerald-500/20">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  Armed
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Focus input &amp; hold <kbd className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[10px] text-slate-200">Fn</kbd> to dictate repo, bug trace, and test instructions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setCountdown(null);
                  setText(preset.text);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-slate-700 hover:bg-slate-800 disabled:opacity-40"
              >
                <Sparkles className="h-3 w-3 text-indigo-400" />
                {preset.label}
              </button>
            ))}
            <span className="hidden rounded-md border border-slate-800 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-400 sm:inline-block">
              ⌘K
            </span>
          </div>
        </div>

        {/* Input Area */}
        <textarea
          ref={inputRef}
          rows={3}
          disabled={disabled}
          value={text}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onChange={handleChange}
          placeholder='Hold Fn and speak: "In repo github.com/owner/repo, fix the ZeroDivisionError in calculate_discount when price is zero and verify with pytest..."'
          className="w-full resize-none rounded-xl border border-slate-800/80 bg-slate-950/90 p-3.5 font-mono text-xs leading-relaxed text-slate-100 placeholder-slate-600 transition focus:border-indigo-500/60 focus:outline-none"
        />

        {/* Footer Controls */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300 select-none">
              <input
                type="checkbox"
                checked={autoPr}
                onChange={(e) => setAutoPr(e.target.checked)}
                disabled={disabled}
                className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 text-indigo-500 focus:ring-indigo-500"
              />
              <GitPullRequest className="h-3.5 w-3.5 text-slate-400" />
              <span>Auto-open GitHub PR on PASS</span>
            </label>

            {countdown !== null && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-300">
                <Terminal className="h-3.5 w-3.5 animate-spin" />
                <span>Launching sandbox in {countdown}s...</span>
                <button
                  type="button"
                  onClick={() => setCountdown(null)}
                  className="ml-1 rounded p-0.5 hover:bg-amber-500/20"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={disabled || !text.trim()}
            onClick={() => {
              setCountdown(null);
              onSubmitVoiceBrief(text, autoPr);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {disabled ? "Verifying in Sandbox..." : "Execute Verification"}
          </button>
        </div>
      </div>
    </div>
  );
}
