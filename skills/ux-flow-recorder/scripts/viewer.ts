import type { FlowDocument } from "./types.js";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function generateHtmlViewer(flow: FlowDocument): string {
  const safeJson = JSON.stringify(flow).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  const title = escapeHtml(flow.name || "UX Flow Recording");

  return `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — UX Flow Recorder</title>
  <style>
    :root {
      --bg-canvas: #f5f6f8;
      --bg-dot: #d6dae2;
      --bg-surface: #ffffff;
      --bg-subtle: #f0f2f5;
      --bg-elevated: #ffffff;
      --border: #e2e6ee;
      --border-strong: #cbd2df;
      --text-primary: #111827;
      --text-secondary: #4b5563;
      --text-muted: #6b7280;
      --accent: #2563eb;
      --accent-soft: #eff6ff;
      --edge-stroke: #94a3b8;
      --edge-pill-bg: #ffffff;
      --edge-pill-border: #d5dce8;
      --shadow-card: 0 6px 24px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(15, 23, 42, 0.05);
      --shadow-hover: 0 14px 36px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.06);
      --ok-bg: #ecfdf5; --ok-fg: #047857; --ok-bd: #a7f3d0;
      --warn-bg: #fffbeb; --warn-fg: #b45309; --warn-bd: #fde68a;
      --err-bg: #fef2f2; --err-fg: #b91c1c; --err-bd: #fecaca;
      --info-bg: #eff6ff; --info-fg: #1d4ed8; --info-bd: #bfdbfe;
    }

    [data-theme="dark"] {
      --bg-canvas: #0b0f17;
      --bg-dot: #1f2937;
      --bg-surface: #111827;
      --bg-subtle: #1a2233;
      --bg-elevated: #161e2e;
      --border: #243045;
      --border-strong: #334155;
      --text-primary: #f3f4f6;
      --text-secondary: #cbd5e1;
      --text-muted: #94a3b8;
      --accent: #60a5fa;
      --accent-soft: rgba(59, 130, 246, 0.16);
      --edge-stroke: #475569;
      --edge-pill-bg: #161e2e;
      --edge-pill-border: #334155;
      --shadow-card: 0 8px 28px rgba(0, 0, 0, 0.35);
      --shadow-hover: 0 16px 40px rgba(0, 0, 0, 0.5);
      --ok-bg: rgba(16, 185, 129, 0.14); --ok-fg: #34d399; --ok-bd: rgba(16, 185, 129, 0.35);
      --warn-bg: rgba(245, 158, 11, 0.14); --warn-fg: #fbbf24; --warn-bd: rgba(245, 158, 11, 0.35);
      --err-bg: rgba(239, 68, 68, 0.14); --err-fg: #f87171; --err-bd: rgba(239, 68, 68, 0.35);
      --info-bg: rgba(59, 130, 246, 0.14); --info-fg: #93c5fd; --info-bd: rgba(59, 130, 246, 0.35);
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      height: 100%;
      width: 100%;
      overflow: hidden;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg-canvas);
      color: var(--text-primary);
      -webkit-font-smoothing: antialiased;
    }

    .app {
      display: grid;
      grid-template-rows: 58px 1fr;
      grid-template-columns: 320px 1fr;
      height: 100vh;
      width: 100vw;
    }

    .app.sidebar-collapsed {
      grid-template-columns: 0px 1fr;
    }

    /* Header */
    .topbar {
      grid-column: 1 / -1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 0 18px;
      background: var(--bg-surface);
      border-bottom: 1px solid var(--border);
      z-index: 20;
    }

    .topbar-left, .topbar-right {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .brand-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 0 4px var(--accent-soft);
      flex-shrink: 0;
    }

    .flow-title {
      font-size: 15px;
      font-weight: 650;
      letter-spacing: -0.015em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 340px;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      font-weight: 600;
      padding: 3px 9px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      color: var(--text-secondary);
      white-space: nowrap;
    }
    .badge.ok { background: var(--ok-bg); color: var(--ok-fg); border-color: var(--ok-bd); }
    .badge.warn { background: var(--warn-bg); color: var(--warn-fg); border-color: var(--warn-bd); }
    .badge.err { background: var(--err-bg); color: var(--err-fg); border-color: var(--err-bd); }
    .badge.info { background: var(--info-bg); color: var(--info-fg); border-color: var(--info-bd); }

    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 32px;
      padding: 0 11px;
      font-size: 12.5px;
      font-weight: 550;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg-surface);
      color: var(--text-primary);
      cursor: pointer;
      transition: background 0.14s ease, border-color 0.14s ease;
    }
    .btn:hover { background: var(--bg-subtle); border-color: var(--border-strong); }
    .btn.icon { width: 32px; padding: 0; }
    .btn.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }

    .zoom-group {
      display: inline-flex;
      align-items: center;
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
      background: var(--bg-surface);
    }
    .zoom-group .btn {
      border: none;
      border-radius: 0;
      height: 30px;
    }
    .zoom-label {
      font-size: 12px;
      font-weight: 600;
      min-width: 48px;
      text-align: center;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    /* Sidebar */
    .sidebar {
      background: var(--bg-surface);
      border-right: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      z-index: 10;
    }
    .app.sidebar-collapsed .sidebar { display: none; }

    .tabs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      border-bottom: 1px solid var(--border);
      padding: 6px;
      gap: 4px;
      background: var(--bg-subtle);
    }
    .tab-btn {
      border: none;
      background: transparent;
      color: var(--text-secondary);
      font-size: 12px;
      font-weight: 600;
      padding: 7px 6px;
      border-radius: 6px;
      cursor: pointer;
    }
    .tab-btn.active {
      background: var(--bg-surface);
      color: var(--text-primary);
      box-shadow: 0 1px 2px rgba(0,0,0,0.06);
    }

    .sidebar-body {
      flex: 1;
      overflow-y: auto;
      padding: 12px;
    }

    .screen-list-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px;
      border-radius: 10px;
      border: 1px solid transparent;
      cursor: pointer;
      margin-bottom: 6px;
      transition: background 0.12s ease, border-color 0.12s ease;
    }
    .screen-list-item:hover { background: var(--bg-subtle); }
    .screen-list-item.active {
      background: var(--accent-soft);
      border-color: var(--accent);
    }
    .screen-list-thumb {
      width: 38px;
      height: 54px;
      object-fit: cover;
      object-position: top;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      flex-shrink: 0;
    }
    .screen-list-meta { min-width: 0; flex: 1; }
    .screen-list-name {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .screen-list-sub {
      font-size: 11px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 2px;
    }

    .log-item {
      padding: 9px 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      margin-bottom: 8px;
      font-size: 12px;
      background: var(--bg-elevated);
    }
    .log-item-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      margin-bottom: 4px;
      font-weight: 600;
    }
    .log-item-desc { color: var(--text-secondary); line-height: 1.4; }
    .log-item-meta { color: var(--text-muted); font-size: 11px; margin-top: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }

    .summary-block {
      margin-bottom: 14px;
      padding: 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg-elevated);
    }
    .summary-block h4 {
      font-size: 11.5px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
      margin-bottom: 6px;
    }
    .summary-block p {
      font-size: 12.5px;
      line-height: 1.5;
      color: var(--text-secondary);
    }
    .stat-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-top: 8px;
    }
    .stat-card {
      background: var(--bg-subtle);
      padding: 8px 10px;
      border-radius: 8px;
    }
    .stat-val { font-size: 16px; font-weight: 700; }
    .stat-lbl { font-size: 11px; color: var(--text-muted); }

    /* Canvas */
    .canvas-viewport {
      position: relative;
      overflow: hidden;
      background-color: var(--bg-canvas);
      background-image: radial-gradient(var(--bg-dot) 1.25px, transparent 1.25px);
      background-size: 24px 24px;
      cursor: grab;
      user-select: none;
    }
    .canvas-viewport.dragging { cursor: grabbing; }

    .canvas-stage {
      position: absolute;
      top: 0;
      left: 0;
      transform-origin: 0 0;
      will-change: transform;
    }

    .edges-layer {
      position: absolute;
      top: 0;
      left: 0;
      overflow: visible;
      pointer-events: none;
    }

    .edge-label-pill {
      position: absolute;
      transform: translate(-50%, -50%);
      background: var(--edge-pill-bg);
      border: 1px solid var(--edge-pill-border);
      color: var(--text-secondary);
      font-size: 11.5px;
      font-weight: 550;
      padding: 5px 10px;
      border-radius: 999px;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
      max-width: 190px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      pointer-events: auto;
      cursor: default;
    }

    .screen-card {
      position: absolute;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: var(--shadow-card);
      overflow: hidden;
      transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
      cursor: pointer;
    }
    .screen-card:hover {
      transform: translateY(-3px);
      box-shadow: var(--shadow-hover);
      border-color: var(--border-strong);
    }
    .screen-card.selected {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft), var(--shadow-hover);
    }
    .screen-card.paused-gate {
      border-color: #f59e0b;
      box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.18), var(--shadow-card);
    }

    .screen-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 11px 13px;
      border-bottom: 1px solid var(--border);
      background: var(--bg-surface);
    }
    .screen-step-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 24px;
      height: 24px;
      padding: 0 6px;
      border-radius: 7px;
      background: var(--text-primary);
      color: var(--bg-surface);
      font-size: 11.5px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .screen-card-title {
      font-size: 13px;
      font-weight: 650;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1;
    }
    .screen-card-img-wrap {
      background: var(--bg-subtle);
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: flex-start;
      justify-content: center;
    }
    .screen-card-img-wrap img {
      width: 100%;
      height: auto;
      display: block;
      pointer-events: none;
    }
    .screen-card-footer {
      padding: 10px 13px;
      border-top: 1px solid var(--border);
      background: var(--bg-surface);
    }
    .screen-url {
      font-size: 11px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .screen-desc {
      font-size: 12px;
      color: var(--text-secondary);
      margin-top: 4px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      line-height: 1.4;
    }

    /* Floating bottom nav bar */
    .floating-nav {
      position: absolute;
      bottom: 18px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 999px;
      box-shadow: var(--shadow-hover);
      z-index: 15;
    }
    .floating-nav-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-secondary);
      padding: 0 6px;
      font-variant-numeric: tabular-nums;
    }

    /* Lightbox Modal */
    .lightbox {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.78);
      backdrop-filter: blur(6px);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 100;
      padding: 24px;
    }
    .lightbox.open { display: flex; }

    .lightbox-panel {
      width: min(1240px, 96vw);
      height: min(860px, 92vh);
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 18px;
      display: grid;
      grid-template-columns: 1fr 340px;
      overflow: hidden;
      box-shadow: 0 24px 70px rgba(0, 0, 0, 0.45);
    }

    .lightbox-media {
      background: var(--bg-canvas);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: auto;
      padding: 24px;
      position: relative;
    }
    .lightbox-media img {
      max-width: 100%;
      max-height: 100%;
      border-radius: 12px;
      box-shadow: var(--shadow-hover);
      border: 1px solid var(--border);
      cursor: zoom-in;
      transition: transform 0.2s ease;
    }
    .lightbox-media img.zoomed {
      max-width: none;
      max-height: none;
      cursor: zoom-out;
    }

    .lightbox-info {
      border-left: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      background: var(--bg-surface);
      overflow: hidden;
    }
    .lightbox-info-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 16px;
      border-bottom: 1px solid var(--border);
    }
    .lightbox-info-body {
      flex: 1;
      overflow-y: auto;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .meta-field label {
      display: block;
      font-size: 11px;
      font-weight: 650;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
      margin-bottom: 4px;
    }
    .meta-field .val {
      font-size: 13px;
      color: var(--text-primary);
      line-height: 1.45;
      word-break: break-word;
    }
    .meta-field code {
      font-size: 11.5px;
      background: var(--bg-subtle);
      padding: 3px 6px;
      border-radius: 5px;
      display: inline-block;
      max-width: 100%;
      overflow-wrap: anywhere;
    }
    .lightbox-info-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      border-top: 1px solid var(--border);
      background: var(--bg-subtle);
    }
  </style>
</head>
<body>
  <div class="app" id="app">
    <header class="topbar">
      <div class="topbar-left">
        <button class="btn icon" id="toggleSidebarBtn" title="Toggle sidebar">☰</button>
        <span class="brand-dot"></span>
        <div class="flow-title" id="flowTitle"></div>
        <span class="badge" id="statusBadge"></span>
        <span class="badge" id="viewportBadge"></span>
        <span class="badge" id="countBadge"></span>
      </div>
      <div class="topbar-right">
        <div class="zoom-group">
          <button class="btn icon" id="zoomOutBtn" title="Zoom out (-)">−</button>
          <span class="zoom-label" id="zoomLabel">100%</span>
          <button class="btn icon" id="zoomInBtn" title="Zoom in (+)">+</button>
        </div>
        <button class="btn" id="fitBtn" title="Fit entire flow (F)">Fit</button>
        <button class="btn" id="themeBtn" title="Toggle Light/Dark theme">Theme</button>
      </div>
    </header>

    <aside class="sidebar">
      <div class="tabs">
        <button class="tab-btn active" data-tab="screens">Screens</button>
        <button class="tab-btn" data-tab="actions">Actions</button>
        <button class="tab-btn" data-tab="summary">Summary</button>
      </div>
      <div class="sidebar-body" id="sidebarBody"></div>
    </aside>

    <main class="canvas-viewport" id="canvasViewport">
      <div class="canvas-stage" id="canvasStage">
        <svg class="edges-layer" id="edgesSvg"></svg>
        <div id="edgeLabelsLayer"></div>
        <div id="nodesLayer"></div>
      </div>

      <div class="floating-nav">
        <button class="btn" id="prevScreenBtn">← Prev</button>
        <span class="floating-nav-label" id="navCounter">1 / 1</span>
        <button class="btn" id="nextScreenBtn">Next →</button>
        <button class="btn" id="openPreviewBtn">Inspect</button>
      </div>
    </main>
  </div>

  <div class="lightbox" id="lightbox">
    <div class="lightbox-panel">
      <div class="lightbox-media" id="lightboxMedia">
        <img id="lightboxImg" alt="Screen preview" />
      </div>
      <div class="lightbox-info">
        <div class="lightbox-info-head">
          <strong id="lightboxTitle">Screen</strong>
          <button class="btn icon" id="closeLightboxBtn" title="Close (Esc)">✕</button>
        </div>
        <div class="lightbox-info-body" id="lightboxMeta"></div>
        <div class="lightbox-info-foot">
          <button class="btn" id="lbPrevBtn">← Previous</button>
          <span class="floating-nav-label" id="lbCounter">1 / 1</span>
          <button class="btn" id="lbNextBtn">Next →</button>
        </div>
      </div>
    </div>
  </div>

  <script id="flow-data" type="application/json">${safeJson}</script>
  <script>
    const flow = JSON.parse(document.getElementById("flow-data").textContent);

    const state = {
      scale: 0.85,
      tx: 60,
      ty: 60,
      dragging: false,
      dragStartX: 0,
      dragStartY: 0,
      selectedIndex: 0,
      activeTab: "screens",
      lightboxOpen: false
    };

    const isMobile = flow.viewport && flow.viewport.isMobile;
    const CARD_W = isMobile ? 280 : 420;
    const IMG_H = isMobile
      ? Math.round((CARD_W * flow.viewport.height) / flow.viewport.width)
      : Math.round((CARD_W * flow.viewport.height) / flow.viewport.width);
    const CARD_HEADER_H = 48;
    const CARD_FOOTER_H = 74;
    const CARD_H = CARD_HEADER_H + Math.min(IMG_H, 580) + CARD_FOOTER_H;
    const GAP_X = 180;
    const PAD_X = 80;
    const PAD_Y = 80;

    const positions = flow.screens.map((_, idx) => ({
      x: PAD_X + idx * (CARD_W + GAP_X),
      y: PAD_Y,
      w: CARD_W,
      h: CARD_H
    }));

    function esc(s) {
      return String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function statusBadgeClass(status) {
      if (status === "completed") return "ok";
      if (status === "paused_for_human") return "warn";
      if (status === "partial") return "warn";
      return "err";
    }

    function initHeader() {
      document.getElementById("flowTitle").textContent = flow.name;
      const sb = document.getElementById("statusBadge");
      sb.textContent = flow.summary.status.replace(/_/g, " ").toUpperCase();
      sb.className = "badge " + statusBadgeClass(flow.summary.status);
      document.getElementById("viewportBadge").textContent =
        flow.viewport.width + "×" + flow.viewport.height + (isMobile ? " Mobile" : " Desktop");
      document.getElementById("countBadge").textContent =
        flow.screens.length + " screens" +
        (flow.summary.deduplicatedCaptures > 0 ? " (" + flow.summary.deduplicatedCaptures + " deduped)" : "");
    }

    function renderCanvas() {
      const nodesLayer = document.getElementById("nodesLayer");
      const edgeLabelsLayer = document.getElementById("edgeLabelsLayer");
      const svg = document.getElementById("edgesSvg");

      const totalW = Math.max(1200, PAD_X * 2 + flow.screens.length * (CARD_W + GAP_X));
      const totalH = Math.max(800, PAD_Y * 2 + CARD_H + 120);
      svg.setAttribute("width", totalW);
      svg.setAttribute("height", totalH);

      nodesLayer.innerHTML = "";
      edgeLabelsLayer.innerHTML = "";

      let svgContent = \`
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--edge-stroke)" />
          </marker>
        </defs>
      \`;

      const posById = new Map();
      flow.screens.forEach((screen, idx) => {
        const pos = positions[idx];
        posById.set(screen.id, pos);

        const card = document.createElement("div");
        card.className = "screen-card" +
          (idx === state.selectedIndex ? " selected" : "") +
          (screen.kind === "paused_gate" ? " paused-gate" : "");
        card.style.left = pos.x + "px";
        card.style.top = pos.y + "px";
        card.style.width = pos.w + "px";
        card.dataset.index = String(idx);

        const kindClass = screen.kind === "paused_gate" ? "warn" : screen.kind === "modal" ? "info" : "";
        card.innerHTML = \`
          <div class="screen-card-header">
            <span class="screen-step-num">\${String(screen.index).padStart(2, "0")}</span>
            <div class="screen-card-title" title="\${esc(screen.name)}">\${esc(screen.name)}</div>
            <span class="badge \${kindClass}">\${esc(screen.kind.replace(/_/g, " "))}</span>
          </div>
          <div class="screen-card-img-wrap" style="max-height:\${Math.min(IMG_H, 580)}px">
            <img src="screenshots/\${esc(screen.screenshotFile)}" alt="\${esc(screen.name)}" loading="lazy" />
          </div>
          <div class="screen-card-footer">
            <div class="screen-url" title="\${esc(screen.url)}">\${esc(screen.pathname)}</div>
            <div class="screen-desc">\${esc(screen.description)}</div>
          </div>
        \`;

        card.addEventListener("click", (e) => {
          e.stopPropagation();
          selectScreen(idx, false);
          openLightbox(idx);
        });
        nodesLayer.appendChild(card);
      });

      flow.edges.forEach((edge) => {
        const from = posById.get(edge.fromScreenId);
        const to = posById.get(edge.toScreenId);
        if (!from || !to) return;

        const x1 = from.x + from.w;
        const y1 = from.y + from.h / 2;
        const x2 = to.x;
        const y2 = to.y + to.h / 2;
        const dx = Math.max(40, (x2 - x1) * 0.45);
        const pathD = \`M \${x1} \${y1} C \${x1 + dx} \${y1}, \${x2 - dx} \${y2}, \${x2 - 4} \${y2}\`;

        svgContent += \`<path d="\${pathD}" fill="none" stroke="var(--edge-stroke)" stroke-width="2" marker-end="url(#arrow)" />\`;

        const pill = document.createElement("div");
        pill.className = "edge-label-pill";
        pill.style.left = ((x1 + x2) / 2) + "px";
        pill.style.top = ((y1 + y2) / 2 - 18) + "px";
        pill.textContent = edge.label;
        pill.title = edge.description + (edge.maskedValue ? " (" + edge.maskedValue + ")" : "");
        edgeLabelsLayer.appendChild(pill);
      });

      svg.innerHTML = svgContent;
      updateTransform();
      updateNavCounter();
    }

    function renderSidebar() {
      const body = document.getElementById("sidebarBody");
      if (state.activeTab === "screens") {
        body.innerHTML = flow.screens.map((s, idx) => \`
          <div class="screen-list-item \${idx === state.selectedIndex ? "active" : ""}" data-idx="\${idx}">
            <img class="screen-list-thumb" src="screenshots/\${esc(s.screenshotFile)}" alt="\${esc(s.name)}" />
            <div class="screen-list-meta">
              <div class="screen-list-name">\${String(s.index).padStart(2, "0")}. \${esc(s.name)}</div>
              <div class="screen-list-sub">\${esc(s.pathname)} · \${esc(s.kind.replace(/_/g, " "))}</div>
            </div>
          </div>
        \`).join("");

        body.querySelectorAll(".screen-list-item").forEach((el) => {
          el.addEventListener("click", () => {
            const idx = Number(el.dataset.idx);
            selectScreen(idx, true);
          });
        });
      } else if (state.activeTab === "actions") {
        body.innerHTML = flow.actionLog.map((a) => {
          const badgeCls = a.status === "success" ? "ok" : a.status === "paused" ? "warn" : a.status === "failed" ? "err" : "";
          return \`
            <div class="log-item">
              <div class="log-item-head">
                <span>#\${a.stepIndex + 1} \${esc(a.action.toUpperCase())}</span>
                <span class="badge \${badgeCls}">\${esc(a.status)}\${a.deduplicated ? " · deduped" : ""}</span>
              </div>
              <div class="log-item-desc">\${esc(a.description)}</div>
              <div class="log-item-meta">
                \${a.targetSummary ? "target: " + esc(a.targetSummary) + "<br/>" : ""}
                \${a.maskedValue ? "value: " + esc(a.maskedValue) + "<br/>" : ""}
                duration: \${a.durationMs}ms · attempts: \${a.attempts}
                \${a.dedupeReason ? "<br/>dedupe: " + esc(a.dedupeReason) : ""}
                \${a.error ? "<br/>error: " + esc(a.error) : ""}
              </div>
            </div>
          \`;
        }).join("");
      } else {
        const s = flow.summary;
        body.innerHTML = \`
          <div class="summary-block">
            <h4>Status</h4>
            <p><span class="badge \${statusBadgeClass(s.status)}">\${esc(s.status.replace(/_/g, " ").toUpperCase())}</span></p>
            <p style="margin-top:8px">\${esc(s.statusReason)}</p>
          </div>
          <div class="summary-block">
            <h4>Instruction</h4>
            <p>\${esc(flow.instruction)}</p>
          </div>
          <div class="summary-block">
            <h4>Metrics</h4>
            <div class="stat-grid">
              <div class="stat-card"><div class="stat-val">\${s.capturedScreens}</div><div class="stat-lbl">Screens</div></div>
              <div class="stat-card"><div class="stat-val">\${s.deduplicatedCaptures}</div><div class="stat-lbl">Deduped</div></div>
              <div class="stat-card"><div class="stat-val">\${s.executedSteps}/\${s.plannedSteps}</div><div class="stat-lbl">Steps</div></div>
              <div class="stat-card"><div class="stat-val">\${(s.totalDurationMs / 1000).toFixed(1)}s</div><div class="stat-lbl">Duration</div></div>
            </div>
          </div>
          <div class="summary-block">
            <h4>Honesty & Integrity</h4>
            <p>\${esc(s.honestyNote)}</p>
          </div>
        \`;
      }
    }

    function updateTransform() {
      const stage = document.getElementById("canvasStage");
      stage.style.transform = \`translate(\${state.tx}px, \${state.ty}px) scale(\${state.scale})\`;
      document.getElementById("zoomLabel").textContent = Math.round(state.scale * 100) + "%";
    }

    function updateNavCounter() {
      const total = flow.screens.length;
      document.getElementById("navCounter").textContent = total > 0 ? \`\${state.selectedIndex + 1} / \${total}\` : "0 / 0";
      document.querySelectorAll(".screen-card").forEach((c) => {
        c.classList.toggle("selected", Number(c.dataset.index) === state.selectedIndex);
      });
      if (state.activeTab === "screens") renderSidebar();
    }

    function fitToView() {
      if (flow.screens.length === 0) return;
      const vp = document.getElementById("canvasViewport").getBoundingClientRect();
      const contentW = PAD_X * 2 + flow.screens.length * CARD_W + Math.max(0, flow.screens.length - 1) * GAP_X;
      const contentH = PAD_Y * 2 + CARD_H;
      const scale = Math.min(1, Math.max(0.2, Math.min((vp.width - 40) / contentW, (vp.height - 90) / contentH)));
      state.scale = scale;
      state.tx = (vp.width - contentW * scale) / 2;
      state.ty = Math.max(24, (vp.height - contentH * scale) / 2 - 16);
      updateTransform();
    }

    function centerOnScreen(idx) {
      const pos = positions[idx];
      if (!pos) return;
      const vp = document.getElementById("canvasViewport").getBoundingClientRect();
      const targetScale = Math.max(state.scale, 0.72);
      state.scale = Math.min(1.1, targetScale);
      state.tx = vp.width / 2 - (pos.x + pos.w / 2) * state.scale;
      state.ty = vp.height / 2 - (pos.y + pos.h / 2) * state.scale;
      updateTransform();
    }

    function selectScreen(idx, shouldCenter = true) {
      if (flow.screens.length === 0) return;
      state.selectedIndex = Math.max(0, Math.min(flow.screens.length - 1, idx));
      updateNavCounter();
      if (shouldCenter) centerOnScreen(state.selectedIndex);
    }

    function openLightbox(idx) {
      if (flow.screens.length === 0) return;
      state.selectedIndex = Math.max(0, Math.min(flow.screens.length - 1, idx));
      state.lightboxOpen = true;
      const s = flow.screens[state.selectedIndex];
      const incoming = flow.edges.find((e) => e.toScreenId === s.id);
      const outgoing = flow.edges.find((e) => e.fromScreenId === s.id);

      const img = document.getElementById("lightboxImg");
      img.classList.remove("zoomed");
      img.src = "screenshots/" + s.screenshotFile;
      document.getElementById("lightboxTitle").textContent = \`\${String(s.index).padStart(2, "0")}. \${s.name}\`;
      document.getElementById("lbCounter").textContent = \`\${state.selectedIndex + 1} / \${flow.screens.length}\`;

      const diffHtml = s.diffFromPrevious
        ? \`\${(s.diffFromPrevious.changedPixelRatio * 100).toFixed(2)}% pixels changed · dHash dist \${s.diffFromPrevious.perceptualDistance} (\${esc(s.diffFromPrevious.reason)})\`
        : "Initial screen";

      document.getElementById("lightboxMeta").innerHTML = \`
        <div class="meta-field"><label>Description</label><div class="val">\${esc(s.description)}</div></div>
        <div class="meta-field"><label>State Type</label><div class="val"><span class="badge">\${esc(s.kind.replace(/_/g, " "))}</span></div></div>
        <div class="meta-field"><label>URL</label><div class="val"><code>\${esc(s.url)}</code></div></div>
        <div class="meta-field"><label>Incoming Action</label><div class="val">\${incoming ? esc(incoming.label) : "Start of flow"}</div></div>
        <div class="meta-field"><label>Next Action</label><div class="val">\${outgoing ? esc(outgoing.label) : "End of recorded flow"}</div></div>
        <div class="meta-field"><label>State Delta vs Previous</label><div class="val">\${diffHtml}</div></div>
        <div class="meta-field"><label>Stabilization</label><div class="val">\${s.stabilizationMs}ms · \${s.viewport.width}×\${s.viewport.height}</div></div>
        \${s.safetyAlerts && s.safetyAlerts.length ? \`<div class="meta-field"><label>Safety Alerts</label><div class="val">\${s.safetyAlerts.map((a) => \`<span class="badge warn">\${esc(a.reason)}</span> \${esc(a.evidence)}\`).join("<br/>")}</div></div>\` : ""}
      \`;

      document.getElementById("lightbox").classList.add("open");
      updateNavCounter();
    }

    function closeLightbox() {
      state.lightboxOpen = false;
      document.getElementById("lightbox").classList.remove("open");
    }

    // Pan & Zoom events
    const viewportEl = document.getElementById("canvasViewport");
    viewportEl.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      state.dragging = true;
      state.dragStartX = e.clientX - state.tx;
      state.dragStartY = e.clientY - state.ty;
      viewportEl.classList.add("dragging");
    });
    window.addEventListener("mousemove", (e) => {
      if (!state.dragging) return;
      state.tx = e.clientX - state.dragStartX;
      state.ty = e.clientY - state.dragStartY;
      updateTransform();
    });
    window.addEventListener("mouseup", () => {
      state.dragging = false;
      viewportEl.classList.remove("dragging");
    });
    viewportEl.addEventListener("wheel", (e) => {
      e.preventDefault();
      const rect = viewportEl.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const nextScale = Math.min(2.5, Math.max(0.18, state.scale * factor));
      state.tx = mx - ((mx - state.tx) / state.scale) * nextScale;
      state.ty = my - ((my - state.ty) / state.scale) * nextScale;
      state.scale = nextScale;
      updateTransform();
    }, { passive: false });

    // Controls
    document.getElementById("zoomInBtn").onclick = () => { state.scale = Math.min(2.5, state.scale * 1.18); updateTransform(); };
    document.getElementById("zoomOutBtn").onclick = () => { state.scale = Math.max(0.18, state.scale / 1.18); updateTransform(); };
    document.getElementById("fitBtn").onclick = fitToView;
    document.getElementById("toggleSidebarBtn").onclick = () => {
      document.getElementById("app").classList.toggle("sidebar-collapsed");
    };
    document.getElementById("themeBtn").onclick = () => {
      const root = document.documentElement;
      root.setAttribute("data-theme", root.getAttribute("data-theme") === "dark" ? "light" : "dark");
    };
    document.getElementById("prevScreenBtn").onclick = () => selectScreen(state.selectedIndex - 1, true);
    document.getElementById("nextScreenBtn").onclick = () => selectScreen(state.selectedIndex + 1, true);
    document.getElementById("openPreviewBtn").onclick = () => openLightbox(state.selectedIndex);
    document.getElementById("closeLightboxBtn").onclick = closeLightbox;
    document.getElementById("lbPrevBtn").onclick = () => openLightbox(state.selectedIndex - 1);
    document.getElementById("lbNextBtn").onclick = () => openLightbox(state.selectedIndex + 1);
    document.getElementById("lightboxImg").onclick = (e) => e.target.classList.toggle("zoomed");
    document.getElementById("lightbox").addEventListener("click", (e) => {
      if (e.target.id === "lightbox") closeLightbox();
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.activeTab = btn.dataset.tab;
        renderSidebar();
      });
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && state.lightboxOpen) closeLightbox();
      else if (e.key === "ArrowRight") state.lightboxOpen ? openLightbox(state.selectedIndex + 1) : selectScreen(state.selectedIndex + 1, true);
      else if (e.key === "ArrowLeft") state.lightboxOpen ? openLightbox(state.selectedIndex - 1) : selectScreen(state.selectedIndex - 1, true);
      else if (!state.lightboxOpen && (e.key === "f" || e.key === "F")) fitToView();
      else if (!state.lightboxOpen && (e.key === "+" || e.key === "=")) { state.scale = Math.min(2.5, state.scale * 1.15); updateTransform(); }
      else if (!state.lightboxOpen && e.key === "-") { state.scale = Math.max(0.18, state.scale / 1.15); updateTransform(); }
    });

    initHeader();
    renderCanvas();
    renderSidebar();
    fitToView();
  </script>
</body>
</html>
`;
}
