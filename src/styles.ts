export const CSS = `
html, body { margin: 0 !important; background: var(--dvw-background, #d9d9d9) !important; }
.dvw {
  --surface: var(--dvw-surface, #cdd0d2); --ink: var(--dvw-ink, #151515); --quiet: var(--dvw-quiet, #5d6368);
  --signal: var(--dvw-signal, #16864a); --warning: var(--dvw-warning, #9a6814); --blocked: var(--dvw-blocked, #b73850);
  --portrait-size: clamp(44px, 14vw, 96px);
  position: fixed; inset: 0; z-index: 100; box-sizing: border-box;
  display: grid; grid-template-columns: 24px minmax(0, 1fr) auto auto;
  grid-template-areas: "server header timing controls" "people people people people" "indicators indicators indicators gear" "alert alert alert alert";
  grid-template-rows: auto minmax(0, 1fr) auto auto; gap: 6px 8px;
  padding: 12px 18px 14px; overflow: auto;
  background: var(--dvw-background, #d9d9d9); color: var(--ink); color-scheme: var(--dvw-color-scheme, light);
  font: calc(14px * var(--dvw-font-scale, 1))/1.35 var(--dvw-font, "Segoe UI Variable", "Segoe UI", sans-serif);
}
.dvw *, .dvw *::before, .dvw *::after { box-sizing: border-box; }
.dvw h1, .dvw h2, .dvw p, .dvw ul { margin: 0; padding: 0; }
.dvw button {
  font: inherit; color: inherit; background: transparent; border: 0; cursor: pointer;
  border-radius: 6px; padding: 7px 10px; -webkit-app-region: no-drag;
}
.dvw button:hover { background: var(--dvw-hover, #bfc4c7); }
.dvw button:disabled { opacity: .4; cursor: default; }
.dvw button:focus-visible, .dvw input:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.dvw-icon { display: block; width: 100%; height: 100%; flex-shrink: 0; }
.dvw .dvw-icon-button { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 7px; flex-shrink: 0; }
.dvw button[aria-pressed="true"] { color: var(--signal); }
.dvw-header { grid-area: header; min-width: 0; align-self: center; -webkit-app-region: drag; }
.dvw h1 { font-size: calc(13px * var(--dvw-font-scale, 1)); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.4; }
.dvw-status { color: var(--quiet); font-size: calc(11px * var(--dvw-font-scale, 1)); }
.dvw-window-controls { grid-area: controls; display: flex; justify-content: flex-end; align-items: start; gap: 2px; }
.dvw-indicators { grid-area: indicators; display: flex; align-items: center; min-width: 0; gap: 16px; }
.dvw-indicator { display: flex; align-items: center; min-width: 0; gap: 4px; padding: 4px 0; }
.dvw-indicator > .dvw-icon { width: 40px; height: 40px; }
.dvw-indicator-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.dvw-indicator[data-tone="active"] { color: var(--signal); }
.dvw-indicator[data-tone="blocked"] { color: var(--blocked); }
.dvw-indicator[data-tone="warning"] { color: var(--warning); }
.dvw-timing { grid-area: timing; text-align: right; align-self: center; }
.dvw-clock { font-size: calc(13px * var(--dvw-font-scale, 1)); font-variant-numeric: tabular-nums; white-space: nowrap; }
.dvw-footer { display: contents; }
.dvw-server-slot { grid-area: server; width: 24px; height: 24px; color: var(--quiet); }
.dvw-server-slot > .dvw-icon { padding: 2px; }
.dvw ul.dvw-people { grid-area: people; list-style: none; display: flex; flex-wrap: wrap; align-content: start; align-items: start; gap: 12px; overflow-y: auto; min-width: 0; padding: 20px 4px 5px; scrollbar-width: thin; }
.dvw-people li { position: relative; min-width: 0; text-align: center; }
.dvw-focus-person { flex: 0 0 calc((100% - (var(--focus-count) - 1) * 12px) / var(--focus-count)); }
.dvw-overflow-person { flex: 0 0 52px; }
.dvw-person-image { position: relative; width: min(100%, var(--portrait-size)); aspect-ratio: 1; margin: 0 auto; }
.dvw-overflow-person .dvw-person-image { width: 42px; }
.dvw-portrait { display: inline-flex; align-items: center; justify-content: center; width: 100%; height: 100%; overflow: hidden; background: var(--surface); color: var(--ink); font-size: min(calc(20px * var(--dvw-font-scale, 1)), calc(var(--portrait-size) * .55)); font-weight: 600; }
.dvw-portrait img { display: block; width: 100%; height: 100%; object-fit: cover; }
.dvw-avatar { border-radius: 50%; border: 3px solid transparent; }
.dvw-avatar[data-speaking="true"] { border-color: var(--signal); }
.dvw-server { border-radius: 10px; font-size: min(calc(20px * var(--dvw-font-scale, 1)), 16px); }
.dvw-overflow-person .dvw-avatar { font-size: min(calc(20px * var(--dvw-font-scale, 1)), 24px); }
.dvw-person-name { display: block; font-size: calc(11px * var(--dvw-font-scale, 1)); margin-top: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dvw-media-badges { position: absolute; z-index: 2; top: -19px; right: 0; display: flex; gap: 2px; }
.dvw-media-badge { width: 23px; height: 22px; background: var(--dvw-background, #d9d9d9); color: var(--ink); border-radius: 3px; padding: 2px; }
.dvw-voice-overlay { position: absolute; z-index: 1; inset: 3px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #141414; pointer-events: none; }
.dvw-voice-overlay[data-muted="true"] { background: rgba(255, 209, 59, .58); }
.dvw-voice-overlay[data-deafened="true"] { background: rgba(235, 65, 75, .62); }
.dvw-voice-overlay[data-muted="true"][data-deafened="true"] { background: linear-gradient(90deg, rgba(255, 209, 59, .58) 50%, rgba(235, 65, 75, .62) 50%); }
.dvw-voice-overlay-icon { width: 58%; height: 58%; filter: drop-shadow(0 1px 2px #fff); }
.dvw-voice-overlay[data-muted="true"][data-deafened="true"] .dvw-voice-overlay-icon { width: 42%; height: 42%; }
.dvw-game { position: absolute; z-index: 2; bottom: -1px; left: -1px; width: 25px; height: 25px; border: 2px solid var(--dvw-background, #d9d9d9); border-radius: 5px; overflow: hidden; }
.dvw-activity { border-radius: 3px; font-size: min(calc(9px * var(--dvw-font-scale, 1)), 12px); }
.dvw-volume { display: block; width: min(100%, 96px); height: 16px; margin: 6px auto 0; padding: 0; appearance: none; background: transparent; cursor: pointer; -webkit-app-region: no-drag; }
.dvw-volume::-webkit-slider-runnable-track { height: 8px; border-radius: 8px; background: linear-gradient(to right, var(--signal) var(--volume-fill), var(--surface) var(--volume-fill)); }
.dvw-volume::-webkit-slider-thumb { appearance: none; width: 10px; height: 10px; margin-top: -1px; border-radius: 50%; background: var(--signal); }
.dvw-volume:disabled { opacity: .4; cursor: not-allowed; }
.dvw-volume-self { display: block; min-height: 22px; padding-top: 6px; color: var(--quiet); font-size: calc(10px * var(--dvw-font-scale, 1)); }
.dvw-empty { grid-area: people; color: var(--quiet); font-size: calc(13px * var(--dvw-font-scale, 1)); }
.dvw .dvw-gear { grid-area: gear; align-self: end; }
.dvw-alert { grid-area: alert; color: var(--warning); font-size: calc(11px * var(--dvw-font-scale, 1)); overflow-wrap: anywhere; }
.dvw-settings-panel { position: fixed; z-index: 2; right: 12px; bottom: 60px; width: min(310px, calc(100vw - 24px)); max-height: calc(100vh - 76px); overflow: auto; padding: 14px; background: var(--surface); border: 1px solid var(--dvw-line, #a4aaae); border-radius: 8px; box-shadow: 0 4px 22px #0003; -webkit-app-region: no-drag; }
.dvw-settings-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dvw h2 { font-size: calc(15px * var(--dvw-font-scale, 1)); font-weight: 600; }
.dvw-option { display: flex; gap: 8px; align-items: center; margin-top: 12px; font-size: calc(13px * var(--dvw-font-scale, 1)); }
.dvw-font-setting { flex-wrap: wrap; }
.dvw-font-setting input { min-width: 90px; flex: 1 1 90px; }
.dvw-option input[type="number"] { width: 48px; color: var(--ink); background: var(--dvw-background, #d9d9d9); border: 1px solid var(--quiet); border-radius: 4px; padding: 3px; }
.dvw input { accent-color: var(--signal); }
.dvw-settings-panel p { margin-top: 14px; color: var(--quiet); font-size: calc(12px * var(--dvw-font-scale, 1)); }
.dvw-settings-actions { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 12px; }
.dvw-settings-actions button { background: var(--dvw-background, #d9d9d9); font-size: calc(12px * var(--dvw-font-scale, 1)); }
.dvw-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.dvw-failure { padding: 20px; font: 14px/1.5 "Segoe UI", sans-serif; color: #e2edf2; background: #182735; }
@media (max-width: 420px) {
  .dvw { padding: 8px 10px; gap: 4px; }
  .dvw-window-controls .dvw-icon-button { width: 28px; height: 28px; padding: 5px; }
  .dvw-indicator > .dvw-icon { width: 34px; height: 34px; }
  .dvw-game { width: 19px; height: 19px; }
  .dvw-media-badge { width: 18px; height: 18px; }
}
`;
