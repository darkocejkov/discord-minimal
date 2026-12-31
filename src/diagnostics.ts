import type * as React from "react";

type CopyState = "idle" | "copying" | "copied" | "failed" | "unavailable";
export type CopyFailure = "failed" | "unavailable";

interface DiagnosticsProps {
  reportText: string;
  onCopyFailure(reason: CopyFailure): void;
}

const PANEL_STYLE: React.CSSProperties = {
  backgroundColor: "#182735",
  color: "#e2edf2",
  colorScheme: "dark",
  borderRadius: 8,
  padding: 14,
  font: '13px/1.5 "Segoe UI Variable", "Segoe UI", sans-serif',
};

const COPY_MESSAGES: Record<CopyState, string> = {
  idle: "The report excludes names, IDs, credentials, and audio.",
  copying: "Copying report...",
  copied: "Copied to clipboard.",
  failed: "Copy failed. Select the report below, then press Ctrl+A and Ctrl+C.",
  unavailable:
    "Clipboard access is unavailable. Select the report below, then press Ctrl+A and Ctrl+C.",
};

export function createDiagnosticsPanel(react: typeof React) {
  const h = react.createElement;

  return function DiagnosticsPanel({
    reportText,
    onCopyFailure,
  }: DiagnosticsProps) {
    const report = react.useRef<HTMLTextAreaElement>(null);
    const [copyState, setCopyState] = react.useState<CopyState>("idle");

    async function copy(): Promise<void> {
      if (copyState === "copying") return;
      setCopyState("copying");
      try {
        const clipboard =
          report.current?.ownerDocument.defaultView?.navigator.clipboard;
        if (!clipboard || typeof clipboard.writeText !== "function") {
          setCopyState("unavailable");
          onCopyFailure("unavailable");
          return;
        }
        await clipboard.writeText(reportText);
        setCopyState("copied");
      } catch {
        setCopyState("failed");
        onCopyFailure("failed");
      }
    }

    const copyFailed = copyState === "failed" || copyState === "unavailable";
    return h(
      "section",
      { style: PANEL_STYLE, "aria-label": "Voice widget diagnostics" },
      h(
        "button",
        {
          type: "button",
          onClick: copy,
          disabled: copyState === "copying",
          style: {
            backgroundColor: "#28495e",
            color: "#e2edf2",
            border: "1px solid #6b8c9f",
            borderRadius: 6,
            padding: "8px 12px",
            font: "inherit",
            cursor: copyState === "copying" ? "wait" : "pointer",
          },
        },
        "Copy diagnostics",
      ),
      h(
        "p",
        {
          role: copyFailed ? "alert" : "status",
          style: {
            color: copyFailed ? "#f0bf7a" : "#e2edf2",
            margin: "10px 0",
            minHeight: 20,
          },
        },
        COPY_MESSAGES[copyState],
      ),
      h("textarea", {
        ref: report,
        "aria-label": "Diagnostic report",
        readOnly: true,
        spellCheck: false,
        wrap: "off",
        value: reportText,
        rows: 16,
        style: {
          display: "block",
          boxSizing: "border-box",
          width: "100%",
          minHeight: 180,
          maxHeight: "50vh",
          overflow: "auto",
          resize: "vertical",
          backgroundColor: "#182735",
          color: "#e2edf2",
          border: "1px solid #6b8c9f",
          borderRadius: 6,
          padding: 12,
          font: '12px/1.5 Consolas, "Courier New", monospace',
          whiteSpace: "pre",
          userSelect: "text",
        },
      }),
    );
  };
}
