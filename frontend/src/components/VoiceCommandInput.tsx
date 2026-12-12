import React, { useRef, useState, useEffect } from "react";
import { Play, GitPullRequest, FolderGit2, X } from "lucide-react";

interface Props {
  repoUrl: string;
  onRepoUrlChange: (url: string) => void;
  onSubmitVoiceBrief: (rawTranscript: string, autoPr: boolean) => void;
  disabled?: boolean;
}

const PRESETS = [
  {
    id: "discount",
    label: "ZeroDivision & Discount Ratio",
    text: "In repo github.com/reshevk/veripatch-demo-bug, calculate_discount throws ZeroDivisionError when price is zero and computes the discount ratio backward. Write a pytest test and verify the fix.",
  },
  {
    id: "auto-audit",
    label: "Autonomous Bug Hunt",
    text: "Scan repo github.com/reshevk/veripatch-demo-bug, automatically find a bug, write a failing pytest test, and verify the patch.",
  },
  {
    id: "cart-coupon",
    label: "Cart Coupon Bug",
    text: "In repo github.com/reshevk/veripatch-demo-bug, apply_coupon in cart.py adds the percentage discount instead of subtracting it and allows negative totals on FLAT50. Write a pytest test and verify the fix.",
  },
  {
    id: "split-bill",
    label: "Split Bill Zero Crash",
    text: "In repo github.com/reshevk/veripatch-demo-bug, split_bill in orders.py crashes with ZeroDivisionError when people is zero or negative instead of raising ValueError, and does not round to 2 decimals. Write a pytest test and verify the fix.",
  },
  {
    id: "username-null",
    label: "Username Null Crash",
    text: "In repo github.com/reshevk/veripatch-demo-bug, format_username in users.py crashes with AttributeError when first_name or last_name is None and leaves leading or trailing spaces. Write a pytest test and verify the fix.",
  },
  {
    id: "auth",
    label: "JWT Expiry TypeError",
    text: "In repo github.com/reshevk/auth-utils, verify_jwt_expiry crashes with TypeError when exp claim is passed as an ISO string instead of an int timestamp. Reproduce and patch it.",
  },
];

export function VoiceCommandInput({
  repoUrl,
  onRepoUrlChange,
  onSubmitVoiceBrief,
  disabled,
}: Props) {
  const [text, setText] = useState("");
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [autoPr, setAutoPr] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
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
    const isBulkInjection = nextVal.length - text.length > 20;
    setText(nextVal);
    setActivePreset(null);

    if (/\b(run it|execute patch|start verification)\.?$/i.test(nextVal.trim())) {
      setCountdown(null);
      onSubmitVoiceBrief(nextVal, autoPr);
    } else if (isBulkInjection && nextVal.trim().length > 25) {
      setCountdown(2);
    }
  };

  const handleKeyDownTextarea = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && text.trim() && !disabled) {
      e.preventDefault();
      setCountdown(null);
      onSubmitVoiceBrief(text, autoPr);
    }
  };

  return (
    <section
      className="ember-card p-4"
      style={{ borderLeftWidth: "4px", borderLeftColor: "var(--ember-primary)" }}
    >
      {/* Header Row with Preset Chips */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <label
          htmlFor="issue-brief-input"
          className="text-[14px] font-semibold"
          style={{ color: "var(--ember-text-primary)" }}
        >
          Issue Brief
        </label>

        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map((preset) => {
            const isSelected = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setCountdown(null);
                  setActivePreset(preset.id);
                  setText(preset.text);
                }}
                style={{
                  borderRadius: "9999px",
                  padding: "6px 14px",
                  backgroundColor: isSelected
                    ? "var(--ember-primary)"
                    : "var(--ember-surface-raised)",
                  color: isSelected ? "#FAFAF9" : "var(--ember-text-secondary)",
                  transition: "all 150ms ease",
                }}
                className="text-[12px] font-semibold disabled:opacity-40"
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Center Repository Input Box (no placeholder) */}
      <div className="mb-3">
        <label
          htmlFor="center-repo-input"
          className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold"
          style={{ color: "var(--ember-text-secondary)" }}
        >
          <FolderGit2 className="h-3.5 w-3.5" style={{ color: "var(--ember-primary)" }} />
          <span>Target Repository</span>
        </label>
        <input
          id="center-repo-input"
          type="text"
          disabled={disabled}
          value={repoUrl}
          onChange={(e) => onRepoUrlChange(e.target.value)}
          className="ember-input w-full px-[12px] py-[9px] text-[14px]"
          style={{ backgroundColor: "var(--ember-bg)" }}
        />
      </div>

      {/* Command / Issue Brief Textarea (no placeholder) */}
      <textarea
        id="issue-brief-input"
        ref={inputRef}
        rows={3}
        disabled={disabled}
        value={text}
        onChange={handleChange}
        onKeyDown={handleKeyDownTextarea}
        className="ember-input w-full resize-none p-[12px] text-[16px] leading-relaxed"
        style={{ backgroundColor: "var(--ember-bg)" }}
      />

      {/* Footer Controls */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <label
            className="flex cursor-pointer items-center gap-2 text-[14px] select-none"
            style={{ color: "var(--ember-text-secondary)" }}
          >
            <input
              type="checkbox"
              checked={autoPr}
              onChange={(e) => setAutoPr(e.target.checked)}
              disabled={disabled}
              style={{ accentColor: "var(--ember-primary)" }}
              className="h-4 w-4 rounded-[4px]"
            />
            <GitPullRequest className="h-4 w-4" style={{ color: "var(--ember-neutral)" }} />
            <span>Open GitHub pull request upon verification</span>
          </label>

          {countdown !== null && (
            <div
              className="flex items-center gap-2 rounded-[8px] px-3 py-1 text-[12px] font-semibold"
              style={{
                backgroundColor: "rgba(245, 158, 11, 0.16)",
                color: "var(--ember-warning)",
              }}
            >
              <span>Input captured — starting in {countdown}s</span>
              <button
                type="button"
                onClick={() => setCountdown(null)}
                className="rounded-[4px] p-0.5 hover:opacity-75"
              >
                <X className="h-3.5 w-3.5" />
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
          className="ember-btn-primary inline-flex h-[40px] items-center gap-2 px-[16px] text-[14px] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          {disabled ? "Verifying in Sandbox..." : "Verify & Patch"}
        </button>
      </div>
    </section>
  );
}
