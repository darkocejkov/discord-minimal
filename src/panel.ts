import { call, callable, record, text } from "./api.ts";
import type { Report, UnknownRecord, Webpack } from "./api.ts";
import type { PopoutHost } from "./popout.ts";

export const PANEL_BUTTON_ID = "dvw-user-panel-toggle";
const BUTTON_SELECTOR =
  'button[aria-label], button[title], [role="button"][aria-label]';
const PANEL_CSS = `
#${PANEL_BUTTON_ID} {
  display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto;
  width: 32px; height: 32px; padding: 6px; border: 0; border-radius: 6px;
  cursor: pointer; background: transparent;
  color: var(--interactive-icon-default, var(--interactive-normal, #a4bbc8));
  -webkit-app-region: no-drag;
}
#${PANEL_BUTTON_ID}:hover { background: var(--background-modifier-hover, #304c5d); }
#${PANEL_BUTTON_ID}[aria-pressed="true"] {
  color: var(--text-positive, #16864a);
  background: var(--background-modifier-selected, #16864a22);
}
#${PANEL_BUTTON_ID}:focus-visible { outline: 2px solid var(--text-normal, #e2edf2); outline-offset: 2px; }
#${PANEL_BUTTON_ID} svg { display: block; width: 20px; height: 20px; pointer-events: none; }
`;

interface Labels {
  mute: Set<string>;
  deafen: Set<string>;
  settings: Set<string>;
  area: Set<string>;
}
interface Anchor {
  row: Element;
  deafen: Element;
  branch: Element;
}
const normalize = (value: string) =>
  value
    .trim()
    .replace(/\s*\([^)]*\)\s*$/, "")
    .toLocaleLowerCase();
const labelsOf = (element: Element) =>
  [element.getAttribute("aria-label"), element.getAttribute("title")]
    .filter((value) => value !== null)
    .map(normalize);
const matches = (element: Element, labels: Set<string>) =>
  labelsOf(element).some((label) => labels.has(label));

function messageText(value: unknown): string | null {
  if (typeof value === "string") return text(value);
  const object = record(value);
  return callable(object?.format) ? text(call(object, "format")) : null;
}

export class UserPanelToggle {
  private observer?: MutationObserver;
  private unsubscribe?: () => void;
  private pending?: ReturnType<typeof setTimeout>;
  private timeout?: ReturnType<typeof setTimeout>;
  private style?: HTMLStyleElement;
  private button?: HTMLButtonElement;
  private anchor?: Anchor;
  private phase: "stopped" | "waiting" | "attached" | "unavailable" | "error" =
    "stopped";
  private localized = false;
  private candidateGroups = 0;
  private labels: Labels = {
    mute: new Set(["mute", "unmute"]),
    deafen: new Set(["deafen", "undeafen"]),
    settings: new Set(["user settings"]),
    area: new Set(["user area"]),
  };

  constructor(
    private doc: Document,
    private webpack: Webpack,
    private host: PopoutHost,
    private toggle: () => void,
    private report: Report,
  ) {}

  start(): void {
    this.stop();
    this.phase = "waiting";
    try {
      this.resolveLabels();
      const view = this.doc.defaultView;
      if (!view) throw new Error("Main window unavailable");
      this.observer = new view.MutationObserver((changes) => {
        if (
          !this.anchor ||
          !this.button?.isConnected ||
          this.anchor.branch.nextElementSibling !== this.button ||
          changes.some((change) => this.anchor?.row.contains(change.target))
        ) {
          this.schedule();
        }
      });
      this.observer.observe(this.doc.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["aria-label", "title"],
      });
      this.unsubscribe = this.host.subscribe(this.updateButton);
      this.sync();
    } catch {
      this.fail();
    }
  }

  private resolveLabels(): void {
    this.labels = {
      mute: new Set(["mute", "unmute"]),
      deafen: new Set(["deafen", "undeafen"]),
      settings: new Set(["user settings"]),
      area: new Set(["user area"]),
    };
    this.localized = false;
    try {
      const filter = (value: unknown) => {
        const object = record(value);
        const messages = record(object?.Messages) ?? object;
        return (
          !!messages &&
          ["MUTE", "UNMUTE", "DEAFEN", "UNDEAFEN", "USER_SETTINGS"].every(
            (key) => key in messages,
          )
        );
      };
      const module = record(
        this.webpack.getModule(filter, { searchExports: true }),
      );
      const messages = record(module?.Messages) ?? module;
      const groups: [keyof Labels, string[]][] = [
        ["mute", ["MUTE", "UNMUTE"]],
        ["deafen", ["DEAFEN", "UNDEAFEN"]],
        ["settings", ["USER_SETTINGS"]],
        ["area", ["USER_AREA"]],
      ];
      for (const [kind, keys] of groups) {
        for (const key of keys) {
          const label = messageText(messages?.[key]);
          if (!label) continue;
          this.labels[kind].add(normalize(label));
          this.localized = true;
        }
      }
    } catch {
      this.report(
        "user-panel-labels",
        "Discord's translated control labels could not be read. The widget button can only attach if the English controls are recognized.",
      );
    }
  }

  private findAnchor(): Anchor | null {
    const scopes = [
      ...this.doc.querySelectorAll('[class*="panels_"], section[aria-label]'),
    ].filter(
      (element) =>
        element.getAttribute("class")?.includes("panels_") ||
        this.labels.area.has(
          normalize(element.getAttribute("aria-label") ?? ""),
        ),
    );
    const found = new Map<Element, Anchor>();
    for (const scope of scopes) {
      for (const deafen of scope.querySelectorAll(BUTTON_SELECTOR)) {
        if (!matches(deafen, this.labels.deafen)) continue;
        let branch = deafen;
        for (let depth = 0; depth < 3; depth++) {
          const row = branch.parentElement;
          if (!row || !scope.contains(row)) break;
          const buttons = [...row.querySelectorAll(BUTTON_SELECTOR)].filter(
            (button) => button !== this.button,
          );
          if (
            buttons.length <= 8 &&
            buttons.some((button) => matches(button, this.labels.mute)) &&
            buttons.some((button) => matches(button, this.labels.settings))
          ) {
            found.set(row, { row, deafen, branch });
            break;
          }
          branch = row;
        }
      }
    }
    this.candidateGroups = found.size;
    return found.size === 1 ? [...found.values()][0] : null;
  }

  private schedule(): void {
    if (!this.observer || this.pending !== undefined) return;
    this.pending = setTimeout(() => {
      this.pending = undefined;
      try {
        this.sync();
      } catch {
        this.fail();
      }
    }, 50);
  }

  private sync(): void {
    const anchor = this.findAnchor();
    if (!anchor) {
      const wasAttached = this.phase === "attached";
      this.detach();
      if (wasAttached) this.phase = "waiting";
      if (this.timeout === undefined && this.phase !== "unavailable") {
        this.timeout = setTimeout(() => {
          this.timeout = undefined;
          this.phase = "unavailable";
          this.report(
            "user-panel-unavailable",
            "The user-panel mute/deafen/settings controls could not be uniquely recognized. Open the widget from plugin Settings; Retry connection retries button placement.",
          );
        }, 5000);
      }
      return;
    }
    clearTimeout(this.timeout);
    this.timeout = undefined;
    if (!this.button) this.createButton();
    if (!this.button) throw new Error("Toggle unavailable");
    this.anchor = anchor;
    if (anchor.branch.nextElementSibling !== this.button)
      anchor.row.insertBefore(this.button, anchor.branch.nextSibling);
    this.phase = "attached";
    this.updateButton();
  }

  private createButton(): void {
    if (this.doc.getElementById(PANEL_BUTTON_ID))
      throw new Error("Another toggle already exists");
    this.style = this.doc.createElement("style");
    this.style.dataset.voiceWidgetPanel = "true";
    this.style.textContent = PANEL_CSS;
    this.doc.head.append(this.style);
    this.button = this.doc.createElement("button");
    this.button.id = PANEL_BUTTON_ID;
    this.button.type = "button";
    const svg = this.doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const path = this.doc.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", "M4 4h16v16H4zM4 9h16M9 9v11");
    svg.append(path);
    this.button.append(svg);
    this.button.addEventListener("click", this.onClick);
  }

  private onClick = (event: MouseEvent): void => {
    event.stopPropagation();
    try {
      this.toggle();
    } catch {
      this.report(
        "user-panel-toggle",
        "The widget toggle failed. Open diagnostics from plugin Settings and Retry connection.",
      );
    }
  };

  private updateButton = (): void => {
    if (!this.button) return;
    const phase = this.host.getSnapshot().phase;
    const open = phase === "open" || phase === "opening";
    const label =
      phase === "opening"
        ? "Cancel opening voice widget"
        : open
          ? "Close voice widget"
          : "Open voice widget";
    this.button.setAttribute("aria-pressed", String(open));
    if (this.button.getAttribute("aria-label") !== label) {
      this.button.setAttribute("aria-label", label);
      this.button.title = label;
    }
  };

  private detach(): void {
    this.button?.removeEventListener("click", this.onClick);
    this.button?.remove();
    this.style?.remove();
    this.button = undefined;
    this.style = undefined;
    this.anchor = undefined;
  }

  private fail(): void {
    this.stop();
    this.phase = "error";
    this.report(
      "user-panel-setup",
      "The user-panel widget button could not be installed. Existing widget controls remain available in plugin Settings.",
    );
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    clearTimeout(this.pending);
    clearTimeout(this.timeout);
    this.pending = undefined;
    this.timeout = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.detach();
    this.phase = "stopped";
    this.candidateGroups = 0;
  }

  diagnostics(): UnknownRecord {
    return {
      phase: this.phase,
      candidateGroups: this.candidateGroups,
      localizedLabelsResolved: this.localized,
      placement: "after-deafen",
    };
  }
}
