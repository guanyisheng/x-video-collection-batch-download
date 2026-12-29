// ============================================================
// ui/styles.js — 管理页面样式（深色 / 浅色，macOS 风格）
// ============================================================

const UI_CSS = `
#xmc-root {
  --bg: #090b10;
  --bg-elev: rgba(17, 20, 29, 0.86);
  --panel: #10131c;
  --panel-2: #141825;
  --card: #131722;
  --card-hover: #181d2c;
  --border: rgba(255, 255, 255, 0.075);
  --border-strong: rgba(255, 255, 255, 0.15);
  --text: #eef1f8;
  --text-2: #b3bbcc;
  --muted: #7c8599;
  --accent: #1d9bf0;
  --accent-2: #7c5cff;
  --accent-soft: rgba(29, 155, 240, 0.14);
  --success: #22c55e;
  --danger: #f43f5e;
  --warn: #f59e0b;
  --glass: rgba(13, 16, 24, 0.74);
  --shadow: 0 22px 60px rgba(0, 0, 0, 0.5);
  --shadow-sm: 0 8px 24px rgba(0, 0, 0, 0.25);
  --radius: 16px;
  --radius-sm: 10px;
  --input-bg: rgba(127, 140, 170, 0.09);
  --hover-bg: rgba(127, 140, 170, 0.12);
  --scroll-thumb: rgba(255, 255, 255, 0.14);
  --media-bg: #0a0d14;
}
#xmc-root[data-theme="light"] {
  --bg: #f2f4fa;
  --bg-elev: rgba(255, 255, 255, 0.86);
  --panel: #ffffff;
  --panel-2: #f6f8fc;
  --card: #ffffff;
  --card-hover: #f7f9fe;
  --border: rgba(15, 23, 42, 0.08);
  --border-strong: rgba(15, 23, 42, 0.16);
  --text: #0f172a;
  --text-2: #475569;
  --muted: #64748b;
  --accent: #1d9bf0;
  --accent-2: #6d4dff;
  --accent-soft: rgba(29, 155, 240, 0.12);
  --success: #16a34a;
  --danger: #e11d48;
  --warn: #d97706;
  --glass: rgba(255, 255, 255, 0.76);
  --shadow: 0 22px 60px rgba(15, 23, 42, 0.16);
  --shadow-sm: 0 8px 24px rgba(15, 23, 42, 0.08);
  --input-bg: rgba(15, 23, 42, 0.045);
  --hover-bg: rgba(15, 23, 42, 0.06);
  --scroll-thumb: rgba(15, 23, 42, 0.18);
  --media-bg: #0c1018;
}
#xmc-root {
  position: fixed;
  inset: 0;
  z-index: 2147483646;
  display: flex;
  overflow: hidden;
  background:
    radial-gradient(1100px 560px at 12% -8%, rgba(29, 155, 240, 0.13), transparent 62%),
    radial-gradient(950px 520px at 100% 0%, rgba(124, 92, 255, 0.11), transparent 58%),
    var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "PingFang SC", "Helvetica Neue", "Segoe UI", sans-serif;
  font-size: 14px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
#xmc-root *, #xmc-root *::before, #xmc-root *::after { box-sizing: border-box; }
#xmc-root button, #xmc-root input, #xmc-root select, #xmc-root textarea { font: inherit; color: inherit; }
#xmc-root button { cursor: pointer; border: none; background: none; padding: 0; }
#xmc-root a { color: var(--accent); text-decoration: none; }
#xmc-root a:hover { text-decoration: underline; }
#xmc-root img { max-width: none; }
#xmc-root ::-webkit-scrollbar { width: 9px; height: 9px; }
#xmc-root ::-webkit-scrollbar-thumb { background: var(--scroll-thumb); border-radius: 999px; border: 2px solid transparent; background-clip: content-box; }
#xmc-root ::-webkit-scrollbar-track { background: transparent; }
#xmc-root .xmc-icon { flex-shrink: 0; display: inline-block; vertical-align: middle; }
#xmc-root .xmc-muted { color: var(--muted); font-size: 12px; }

/* ---------- 布局 ---------- */
#xmc-root .xmc-shell { display: flex; width: 100%; height: 100%; min-width: 0; }
#xmc-root .xmc-sidebar {
  width: 238px; flex-shrink: 0; display: flex; flex-direction: column;
  padding: 18px 12px 12px; gap: 6px;
  background: var(--glass); backdrop-filter: blur(26px) saturate(140%);
  border-right: 1px solid var(--border); position: relative; z-index: 30;
}
#xmc-root .xmc-brand { display: flex; align-items: center; gap: 11px; padding: 4px 8px 16px; }
#xmc-root .xmc-brand-logo {
  width: 36px; height: 36px; border-radius: 11px; display: flex; align-items: center; justify-content: center;
  background: transparent; overflow: hidden; flex-shrink: 0;
  box-shadow: 0 8px 22px rgba(29, 155, 240, 0.28);
}
#xmc-root .xmc-logo-img { width: 100%; height: 100%; object-fit: cover; display: block; border-radius: inherit; }
#xmc-root .xmc-brand-title { font-size: 15px; font-weight: 750; letter-spacing: 0.01em; line-height: 1.15; }
#xmc-root .xmc-brand-sub { font-size: 10.5px; color: var(--muted); letter-spacing: 0.14em; text-transform: uppercase; margin-top: 2px; }
#xmc-root .xmc-nav { display: flex; flex-direction: column; gap: 3px; overflow-y: auto; flex: 1; padding: 2px 0; }
#xmc-root .xmc-nav-item {
  display: flex; align-items: center; gap: 10px; padding: 9px 11px; border-radius: 10px;
  color: var(--text-2); font-size: 13px; font-weight: 550; transition: background .18s, color .18s, box-shadow .18s;
  position: relative; text-align: left; width: 100%;
}
#xmc-root .xmc-nav-item:hover { background: var(--hover-bg); color: var(--text); }
#xmc-root .xmc-nav-item.active {
  background: linear-gradient(135deg, rgba(29, 155, 240, 0.2), rgba(124, 92, 255, 0.14));
  color: var(--text); box-shadow: inset 0 0 0 1px rgba(29, 155, 240, 0.28);
}
#xmc-root .xmc-nav-item.active .xmc-icon { color: var(--accent); }
#xmc-root .xmc-nav-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#xmc-root .xmc-nav-count {
  font-size: 10.5px; color: var(--muted); background: var(--hover-bg); padding: 1px 7px; border-radius: 999px;
  min-width: 22px; text-align: center; font-variant-numeric: tabular-nums;
}
#xmc-root .xmc-sidebar-spacer { flex: 0 0 8px; }
#xmc-root .xmc-account-card {
  display: flex; align-items: center; gap: 9px; padding: 9px; border-radius: 12px;
  background: var(--input-bg); border: 1px solid var(--border); cursor: pointer; transition: .18s; min-width: 0;
}
#xmc-root .xmc-account-card:hover { background: var(--hover-bg); border-color: var(--border-strong); }
#xmc-root .xmc-account-meta { min-width: 0; flex: 1; }
#xmc-root .xmc-account-name { font-size: 12.5px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#xmc-root .xmc-account-sub { font-size: 11px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#xmc-root .xmc-account-menu {
  position: absolute; left: 12px; right: 12px; bottom: 76px; background: var(--panel);
  border: 1px solid var(--border-strong); border-radius: 14px; box-shadow: var(--shadow);
  padding: 6px; z-index: 40; max-height: 320px; overflow-y: auto;
}
#xmc-root .xmc-account-menu[hidden] { display: none; }
#xmc-root .xmc-account-menu-item {
  display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 9px; border-radius: 9px;
  font-size: 12.5px; color: var(--text-2); text-align: left; transition: .15s;
}
#xmc-root .xmc-account-menu-item:hover { background: var(--hover-bg); color: var(--text); }
#xmc-root .xmc-account-menu-item.active { background: var(--accent-soft); color: var(--text); }
#xmc-root .xmc-account-menu-sep { height: 1px; background: var(--border); margin: 5px 4px; }

#xmc-root .xmc-main { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column; position: relative; }

/* ---------- 顶栏 ---------- */
#xmc-root .xmc-topbar {
  height: 70px; flex-shrink: 0; display: flex; align-items: center; gap: 10px;
  padding: 0 22px; background: var(--glass); backdrop-filter: blur(26px) saturate(140%);
  border-bottom: 1px solid var(--border); position: relative; z-index: 25;
}
#xmc-root .xmc-top-account { display: flex; align-items: center; gap: 8px; min-width: 0; max-width: 190px; }
#xmc-root .xmc-top-account-info { min-width: 0; }
#xmc-root .xmc-top-account-name { font-size: 12.5px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#xmc-root .xmc-top-account-sub { font-size: 11px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#xmc-root .xmc-search { position: relative; flex: 1; max-width: 430px; min-width: 120px; }
#xmc-root .xmc-search-icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--muted); pointer-events: none; }
#xmc-root .xmc-search input {
  width: 100%; height: 38px; padding: 0 14px 0 38px; border-radius: 12px;
  background: var(--input-bg); border: 1px solid var(--border); color: var(--text);
  outline: none; font-size: 13px; transition: border-color .2s, box-shadow .2s, background .2s;
}
#xmc-root .xmc-search input::placeholder { color: var(--muted); }
#xmc-root .xmc-search input:focus {
  border-color: rgba(29, 155, 240, 0.55); background: rgba(29, 155, 240, 0.06);
  box-shadow: 0 0 0 4px rgba(29, 155, 240, 0.1);
}
#xmc-root .xmc-sync-wrap { display: flex; align-items: center; gap: 6px; margin-left: auto; position: relative; }
#xmc-root .xmc-sync-status {
  display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-2);
  max-width: 250px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 4px;
}
#xmc-root .xmc-sync-status .xmc-sync-text { overflow: hidden; text-overflow: ellipsis; }
#xmc-root .xmc-spinner {
  width: 13px; height: 13px; border-radius: 50%; border: 2px solid rgba(29, 155, 240, 0.25);
  border-top-color: var(--accent); animation: xmcSpin .75s linear infinite; display: inline-block; flex-shrink: 0;
}
@keyframes xmcSpin { to { transform: rotate(360deg); } }
@keyframes xmcFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes xmcPop { from { opacity: 0; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: none; } }
@keyframes xmcSlideUp { from { opacity: 0; transform: translate(-50%, 14px); } to { opacity: 1; transform: translate(-50%, 0); } }
@keyframes xmcShimmer { 0% { background-position: -300px 0; } 100% { background-position: 300px 0; } }

#xmc-root .xmc-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px;
  padding: 0 14px; border-radius: 10px; font-size: 13px; font-weight: 620; white-space: nowrap;
  border: 1px solid transparent; transition: transform .16s, filter .16s, background .16s, box-shadow .16s, opacity .16s;
}
#xmc-root .xmc-btn:active { transform: translateY(1px); }
#xmc-root .xmc-btn[disabled] { opacity: 0.5; cursor: not-allowed; }
#xmc-root .xmc-btn-primary {
  background: linear-gradient(135deg, #1d9bf0, #4b8dff 55%, #7c5cff);
  color: #fff; box-shadow: 0 8px 24px rgba(29, 155, 240, 0.28);
}
#xmc-root .xmc-btn-primary:hover { filter: brightness(1.08); transform: translateY(-1px); }
#xmc-root .xmc-btn-accent {
  background: linear-gradient(135deg, rgba(124, 92, 255, 0.92), rgba(29, 155, 240, 0.92));
  color: #fff; box-shadow: 0 8px 24px rgba(124, 92, 255, 0.22);
}
#xmc-root .xmc-btn-accent:hover { filter: brightness(1.08); transform: translateY(-1px); }
#xmc-root .xmc-btn-ghost { background: var(--input-bg); border-color: var(--border); color: var(--text-2); }
#xmc-root .xmc-btn-ghost:hover { background: var(--hover-bg); color: var(--text); border-color: var(--border-strong); }
#xmc-root .xmc-btn-danger { background: rgba(244, 63, 94, 0.13); border-color: rgba(244, 63, 94, 0.35); color: #fb7185; }
#xmc-root .xmc-btn-danger:hover { background: rgba(244, 63, 94, 0.22); color: #fda4af; }
#xmc-root .xmc-btn-sm { height: 30px; padding: 0 10px; font-size: 12px; border-radius: 8px; }
#xmc-root .xmc-icon-btn {
  width: 36px; height: 36px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center;
  color: var(--text-2); background: var(--input-bg); border: 1px solid var(--border); transition: .18s; flex-shrink: 0;
}
#xmc-root .xmc-icon-btn:hover { color: var(--text); background: var(--hover-bg); border-color: var(--border-strong); }
#xmc-root .xmc-caret { width: 28px; height: 36px; border-radius: 9px; }
#xmc-root .xmc-dropdown {
  position: absolute; right: 0; top: 44px; min-width: 200px; background: var(--panel);
  border: 1px solid var(--border-strong); border-radius: 13px; box-shadow: var(--shadow);
  padding: 6px; z-index: 45; animation: xmcPop .16s ease;
}
#xmc-root .xmc-sync-wrap .xmc-dropdown { min-width: 268px; }
#xmc-root .xmc-sync-pages {
  display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 8px 8px 6px;
}
#xmc-root .xmc-sync-pages label {
  display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--muted); font-weight: 600;
}
#xmc-root .xmc-sync-pages .xmc-input { height: 32px; }
#xmc-root .xmc-sync-pages-hint {
  grid-column: 1 / -1; font-size: 11px; color: var(--muted); line-height: 1.4;
}
#xmc-root .xmc-dropdown[hidden] { display: none; }
#xmc-root .xmc-dropdown-item {
  display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 10px; border-radius: 9px;
  font-size: 12.5px; color: var(--text-2); text-align: left; transition: .15s;
}
#xmc-root .xmc-dropdown-item:hover { background: var(--hover-bg); color: var(--text); }
#xmc-root .xmc-dropdown-item.danger { color: #fb7185; }
#xmc-root .xmc-dropdown-sep { height: 1px; background: var(--border); margin: 5px 4px; }
#xmc-root .xmc-queue-pill {
  display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: 999px;
  background: var(--accent-soft); border: 1px solid rgba(29, 155, 240, 0.35); color: var(--text);
  font-size: 11.5px; font-weight: 600; white-space: nowrap;
}
#xmc-root .xmc-queue-pill[hidden] { display: none; }

/* ---------- 工具栏 ---------- */
#xmc-root .xmc-toolbar { padding: 14px 22px 0; display: flex; flex-direction: column; gap: 10px; flex-shrink: 0; }
#xmc-root .xmc-toolbar:empty { display: none; }
#xmc-root .xmc-filter-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
#xmc-root .xmc-tag-filter-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
#xmc-root .xmc-chip {
  display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px; border-radius: 999px;
  font-size: 12px; background: var(--input-bg); border: 1px solid var(--border); color: var(--text-2);
  transition: .16s; white-space: nowrap;
}
#xmc-root .xmc-chip:hover { color: var(--text); border-color: var(--border-strong); background: var(--hover-bg); }
#xmc-root .xmc-chip.active { background: var(--accent-soft); border-color: rgba(29, 155, 240, 0.45); color: var(--text); }
#xmc-root .xmc-chip .xmc-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
#xmc-root .xmc-toolbar-right { margin-left: auto; display: flex; align-items: center; gap: 6px; }
#xmc-root .xmc-filter-panel {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px;
  padding: 14px; border-radius: 14px; background: var(--panel-2); border: 1px solid var(--border);
  animation: xmcPop .16s ease;
}
#xmc-root .xmc-filter-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
#xmc-root .xmc-filter-field label { font-size: 11px; color: var(--muted); font-weight: 600; letter-spacing: 0.03em; }
#xmc-root .xmc-input, #xmc-root .xmc-select {
  height: 36px; padding: 0 11px; border-radius: 9px; background: var(--input-bg);
  border: 1px solid var(--border); color: var(--text); outline: none; font-size: 12.5px;
  transition: border-color .18s, box-shadow .18s; min-width: 0; width: 100%;
}
#xmc-root .xmc-select option { background: var(--panel); color: var(--text); }
#xmc-root .xmc-input:focus, #xmc-root .xmc-select:focus {
  border-color: rgba(29, 155, 240, 0.55); box-shadow: 0 0 0 3px rgba(29, 155, 240, 0.1);
}
#xmc-root .xmc-input-sm, #xmc-root .xmc-select-sm { height: 30px; font-size: 12px; border-radius: 8px; padding: 0 9px; }
#xmc-root input[type="date"].xmc-input { color-scheme: dark; }
#xmc-root[data-theme="light"] input[type="date"].xmc-input { color-scheme: light; }

/* ---------- 内容区 ---------- */
#xmc-root .xmc-content { flex: 1; overflow-y: auto; padding: 16px 22px 130px; scroll-behavior: smooth; }
#xmc-root .xmc-view-header { display: flex; align-items: flex-end; justify-content: space-between; gap: 14px; margin-bottom: 16px; flex-wrap: wrap; }
#xmc-root .xmc-view-title { font-size: 22px; font-weight: 760; letter-spacing: -0.01em; }
#xmc-root .xmc-view-sub { font-size: 12.5px; color: var(--muted); margin-top: 3px; }
#xmc-root .xmc-view-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

/* ---------- 网格卡片 ---------- */
#xmc-root .xmc-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
  align-items: stretch;
}
#xmc-root .xmc-card {
  margin: 0; background: var(--card); border: 1px solid var(--border);
  border-radius: var(--radius); overflow: hidden; transition: transform .2s, box-shadow .2s, border-color .2s;
  position: relative; display: flex; flex-direction: column; min-width: 0; height: 100%;
}
#xmc-root .xmc-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-sm); border-color: var(--border-strong); background: var(--card-hover); }
#xmc-root .xmc-card.is-selected {
  border-color: rgba(29, 155, 240, 0.68);
  box-shadow: 0 0 0 1px rgba(29, 155, 240, 0.4), 0 16px 42px rgba(29, 155, 240, 0.16);
}
#xmc-root .xmc-card-media {
  position: relative; background: var(--media-bg); overflow: hidden; cursor: pointer;
  aspect-ratio: 1 / 1; flex-shrink: 0;
}
#xmc-root .xmc-card-media img {
  display: block; width: 100%; height: 100%; object-fit: cover; object-position: center; transition: transform .4s ease;
  background: linear-gradient(135deg, #1b2130, #0d1018); color: transparent;
}
#xmc-root .xmc-card-media img.xmc-img-error { min-height: 100%; }
#xmc-root .xmc-card:hover .xmc-card-media img { transform: scale(1.035); }
#xmc-root .xmc-play {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  color: rgba(255, 255, 255, 0.92); pointer-events: none;
}
#xmc-root .xmc-play .xmc-icon {
  width: 46px; height: 46px; padding: 11px; border-radius: 50%;
  background: rgba(8, 10, 16, 0.55); backdrop-filter: blur(8px); border: 1px solid rgba(255, 255, 255, 0.25);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); transition: transform .2s;
}
#xmc-root .xmc-card:hover .xmc-play .xmc-icon { transform: scale(1.08); }
#xmc-root .xmc-type-badge {
  position: absolute; left: 10px; bottom: 10px; display: inline-flex; align-items: center; gap: 4px;
  height: 23px; padding: 0 8px; border-radius: 7px; background: rgba(6, 9, 14, 0.68);
  backdrop-filter: blur(8px); color: #fff; font-size: 10.5px; font-weight: 650; letter-spacing: 0.02em;
  border: 1px solid rgba(255, 255, 255, 0.12);
}
#xmc-root .xmc-dl-badge {
  position: absolute; right: 10px; top: 10px; display: inline-flex; align-items: center; gap: 3px;
  height: 22px; padding: 0 7px; border-radius: 7px; font-size: 10.5px; font-weight: 650;
  background: rgba(6, 9, 14, 0.68); backdrop-filter: blur(8px); color: #fff; border: 1px solid rgba(255, 255, 255, 0.12);
}
#xmc-root .xmc-dl-badge.done { color: #86efac; border-color: rgba(34, 197, 94, 0.4); }
#xmc-root .xmc-dl-badge.failed { color: #fda4af; border-color: rgba(244, 63, 94, 0.45); }
#xmc-root .xmc-dl-badge.downloading { color: #93c5fd; border-color: rgba(29, 155, 240, 0.45); }
#xmc-root .xmc-dl-badge.queued { color: #c4b5fd; border-color: rgba(124, 92, 255, 0.45); }
#xmc-root .xmc-check {
  position: absolute; top: 10px; left: 10px; width: 24px; height: 24px; border-radius: 8px;
  background: rgba(6, 9, 14, 0.6); backdrop-filter: blur(8px); border: 1.5px solid rgba(255, 255, 255, 0.5);
  display: flex; align-items: center; justify-content: center; cursor: pointer; z-index: 3; transition: .15s;
}
#xmc-root .xmc-check:hover { border-color: #fff; }
#xmc-root .xmc-check input { position: absolute; inset: 0; opacity: 0; cursor: pointer; margin: 0; width: 100%; height: 100%; }
#xmc-root .xmc-check .xmc-icon { opacity: 0; transform: scale(.6); transition: .15s; color: #fff; pointer-events: none; }
#xmc-root .xmc-card.is-selected .xmc-check { background: var(--accent); border-color: var(--accent); }
#xmc-root .xmc-card.is-selected .xmc-check .xmc-icon { opacity: 1; transform: scale(1); }
#xmc-root .xmc-card-body { padding: 11px 12px 12px; display: flex; flex-direction: column; gap: 8px; cursor: pointer; flex: 1; min-height: 0; }
#xmc-root .xmc-author { display: flex; align-items: center; gap: 8px; min-width: 0; }
#xmc-root .xmc-avatar {
  width: 26px; height: 26px; border-radius: 50%; object-fit: cover; flex-shrink: 0;
  background: linear-gradient(135deg, #1d9bf0, #7c5cff); color: #fff; font-size: 11px; font-weight: 700;
  display: inline-flex; align-items: center; justify-content: center; overflow: hidden; border: 1px solid rgba(255,255,255,.12);
}
#xmc-root .xmc-avatar-lg { width: 40px; height: 40px; font-size: 15px; }
#xmc-root .xmc-avatar-xl { width: 46px; height: 46px; font-size: 17px; }
#xmc-root .xmc-author-text { min-width: 0; flex: 1; }
#xmc-root .xmc-author-name { font-size: 12.5px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#xmc-root .xmc-author-sub { font-size: 11px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#xmc-root .xmc-text {
  margin: 0; font-size: 12.5px; color: var(--text-2); line-height: 1.52;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word;
  min-height: calc(1.52em * 2);
}
#xmc-root .xmc-card-tags {
  display: flex; flex-wrap: nowrap; gap: 5px; align-items: center;
  height: 20px; overflow: hidden; margin-top: auto;
}
#xmc-root .xmc-card-tags .xmc-tag,
#xmc-root .xmc-card-tags .xmc-source { flex-shrink: 0; }
#xmc-root .xmc-tag {
  display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 7px; border-radius: 6px;
  font-size: 10.5px; font-weight: 650; background: var(--tag-bg, rgba(29,155,240,.15)); color: var(--tag-color, #7cc4ff);
  border: 1px solid var(--tag-border, rgba(29,155,240,.35)); white-space: nowrap; max-width: 140px; overflow: hidden; text-overflow: ellipsis;
}
#xmc-root .xmc-tag button { display: inline-flex; align-items: center; color: inherit; opacity: .7; }
#xmc-root .xmc-tag button:hover { opacity: 1; }
#xmc-root .xmc-source {
  display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 6px;
  font-size: 10.5px; font-weight: 650; background: var(--hover-bg); color: var(--muted); border: 1px solid var(--border);
}
#xmc-root .xmc-source.like { color: #fb7185; background: rgba(244, 63, 94, 0.1); border-color: rgba(244, 63, 94, 0.25); }
#xmc-root .xmc-source.bookmark { color: #a78bfa; background: rgba(139, 92, 246, 0.12); border-color: rgba(139, 92, 246, 0.28); }
#xmc-root .xmc-load-more {
  display: flex; align-items: center; justify-content: center; margin: 4px auto 0; height: 38px; padding: 0 20px;
  border-radius: 999px; background: var(--input-bg); border: 1px solid var(--border); color: var(--text-2); font-size: 12.5px;
}
#xmc-root .xmc-load-more:hover { background: var(--hover-bg); color: var(--text); }

/* ---------- 空状态 / 加载 ---------- */
#xmc-root .xmc-empty {
  display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;
  padding: 72px 20px; gap: 10px; color: var(--muted); min-height: 320px;
}
#xmc-root .xmc-empty-icon {
  width: 68px; height: 68px; border-radius: 20px; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, rgba(29,155,240,.16), rgba(124,92,255,.14)); color: var(--accent);
  border: 1px solid rgba(29, 155, 240, 0.2); margin-bottom: 6px;
}
#xmc-root .xmc-empty-title { font-size: 16px; font-weight: 700; color: var(--text); }
#xmc-root .xmc-empty-text { font-size: 13px; max-width: 420px; line-height: 1.6; }
#xmc-root .xmc-empty .xmc-btn { margin-top: 10px; }
#xmc-root .xmc-splash { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; color: var(--muted); }

/* ---------- 选择栏 ---------- */
#xmc-root .xmc-selection-bar {
  position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%);
  display: flex; align-items: center; gap: 10px; padding: 9px 12px 9px 16px; border-radius: 16px;
  background: var(--glass); backdrop-filter: blur(26px) saturate(140%); border: 1px solid var(--border-strong);
  box-shadow: var(--shadow); z-index: 22; max-width: calc(100% - 44px); flex-wrap: wrap; animation: xmcSlideUp .2s ease;
}
#xmc-root .xmc-selection-counts { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 600; white-space: nowrap; }
#xmc-root .xmc-selection-counts .xmc-count-pill {
  font-size: 11px; font-weight: 600; color: var(--text-2); background: var(--hover-bg); padding: 2px 8px; border-radius: 999px;
}
#xmc-root .xmc-selection-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

/* ---------- 下载队列面板 ---------- */
#xmc-root .xmc-download-panel {
  position: absolute; right: 22px; bottom: 22px; width: 430px; max-width: calc(100% - 44px);
  max-height: min(62vh, 540px); display: flex; flex-direction: column;
  background: var(--glass); backdrop-filter: blur(26px) saturate(140%); border: 1px solid var(--border-strong);
  border-radius: 18px; box-shadow: var(--shadow); z-index: 35; overflow: hidden;
}
#xmc-root .xmc-download-panel[hidden] { display: none; }
#xmc-root .xmc-panel-head { padding: 13px 14px 10px; display: flex; align-items: center; gap: 8px; border-bottom: 1px solid var(--border); }
#xmc-root .xmc-panel-head-title { font-size: 13px; font-weight: 700; display: flex; align-items: center; gap: 7px; }
#xmc-root .xmc-panel-head-stats { font-size: 11px; color: var(--muted); margin-left: auto; white-space: nowrap; }
#xmc-root .xmc-panel-body { padding: 10px 14px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
#xmc-root .xmc-overall-progress { height: 5px; border-radius: 999px; background: var(--hover-bg); overflow: hidden; }
#xmc-root .xmc-overall-progress > div { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #1d9bf0, #7c5cff); transition: width .25s ease; }
#xmc-root .xmc-panel-actions { display: flex; gap: 6px; flex-wrap: wrap; padding: 0 14px 12px; }
#xmc-root .xmc-task-list { display: flex; flex-direction: column; gap: 6px; }
#xmc-root .xmc-task-item {
  padding: 8px 9px; border-radius: 10px; background: var(--input-bg); border: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 5px;
}
#xmc-root .xmc-task-top { display: flex; align-items: flex-start; gap: 7px; }
#xmc-root .xmc-task-name { font-size: 11.5px; font-weight: 600; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#xmc-root .xmc-task-status { font-size: 10.5px; font-weight: 650; color: var(--muted); white-space: normal; text-align: right; max-width: 62%; line-height: 1.35; }
#xmc-root .xmc-task-status.done { color: #86efac; }
#xmc-root .xmc-task-status.failed { color: #fda4af; }
#xmc-root .xmc-task-status.running { color: #93c5fd; }
#xmc-root .xmc-task-status.skipped { color: #c4b5fd; }
#xmc-root .xmc-task-bar { height: 4px; border-radius: 999px; background: var(--hover-bg); overflow: hidden; }
#xmc-root .xmc-task-bar > div { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #1d9bf0, #7c5cff); transition: width .2s ease; }
#xmc-root .xmc-task-error { font-size: 10.5px; color: #fda4af; word-break: break-word; }

/* ---------- 弹窗 ---------- */
#xmc-root .xmc-modal-backdrop {
  position: fixed; inset: 0; background: rgba(4, 7, 13, 0.68); backdrop-filter: blur(12px);
  z-index: 60; display: flex; align-items: center; justify-content: center; padding: 26px; animation: xmcFade .18s ease;
}
#xmc-root .xmc-modal {
  width: min(1120px, 100%); max-height: min(88vh, 920px); background: var(--panel);
  border: 1px solid var(--border-strong); border-radius: 22px; box-shadow: var(--shadow);
  overflow: hidden; display: flex; flex-direction: column; animation: xmcPop .2s ease;
}
#xmc-root .xmc-detail-grid { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(320px, 1fr); min-height: 0; flex: 1; }
#xmc-root .xmc-detail-media {
  background: var(--media-bg); display: flex; flex-direction: column; min-width: 0; min-height: 0; position: relative;
}
#xmc-root .xmc-detail-viewer {
  flex: 1; min-height: 280px; display: flex; align-items: center; justify-content: center; overflow: hidden; position: relative;
}
#xmc-root .xmc-detail-img { max-width: 100%; max-height: 100%; max-height: 62vh; object-fit: contain; cursor: zoom-in; display: block; }
#xmc-root .xmc-detail-video { max-width: 100%; max-height: 62vh; background: #000; border-radius: 6px; outline: none; }
#xmc-root .xmc-detail-thumbs { display: flex; gap: 8px; padding: 10px 14px; overflow-x: auto; background: rgba(0, 0, 0, 0.25); }
#xmc-root .xmc-detail-thumb {
  width: 58px; height: 58px; border-radius: 10px; overflow: hidden; border: 2px solid transparent; flex-shrink: 0;
  opacity: 0.65; transition: .18s; background: var(--media-bg);
}
#xmc-root .xmc-detail-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
#xmc-root .xmc-detail-thumb:hover { opacity: 1; }
#xmc-root .xmc-detail-thumb.active { border-color: var(--accent); opacity: 1; }
#xmc-root .xmc-detail-info { padding: 20px 22px 22px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; min-height: 0; }
#xmc-root .xmc-detail-top { display: flex; align-items: flex-start; gap: 10px; }
#xmc-root .xmc-detail-author { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; }
#xmc-root .xmc-detail-text { font-size: 13.5px; line-height: 1.65; color: var(--text-2); white-space: pre-wrap; word-break: break-word; }
#xmc-root .xmc-detail-meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
#xmc-root .xmc-meta-pill {
  display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: 7px;
  background: var(--input-bg); border: 1px solid var(--border); font-size: 11px; color: var(--text-2);
}
#xmc-root .xmc-detail-actions { display: flex; flex-wrap: wrap; gap: 7px; }
#xmc-root .xmc-detail-section { display: flex; flex-direction: column; gap: 7px; }
#xmc-root .xmc-section-title { font-size: 11.5px; font-weight: 700; color: var(--muted); letter-spacing: 0.05em; text-transform: uppercase; }
#xmc-root .xmc-tag-list { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-height: 22px; }
#xmc-root .xmc-tag-add-row { display: flex; align-items: center; gap: 6px; }
#xmc-root .xmc-quick-form { display: flex; align-items: center; gap: 6px; }
#xmc-root .xmc-quick-form[hidden] { display: none; }
#xmc-root .xmc-color-input { width: 32px; height: 30px; padding: 2px; border-radius: 8px; background: var(--input-bg); border: 1px solid var(--border); cursor: pointer; }
#xmc-root .xmc-detail-divider { height: 1px; background: var(--border); }
#xmc-root .xmc-close-btn { width: 32px; height: 32px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; color: var(--text-2); background: var(--input-bg); border: 1px solid var(--border); flex-shrink: 0; }
#xmc-root .xmc-close-btn:hover { color: var(--text); background: var(--hover-bg); }

/* ---------- 大图查看 ---------- */
#xmc-root .xmc-lightbox {
  position: fixed; inset: 0; background: rgba(3, 5, 10, 0.93); z-index: 70; display: flex; align-items: center; justify-content: center;
  animation: xmcFade .16s ease;
}
#xmc-root .xmc-lightbox-img { max-width: 92vw; max-height: 84vh; object-fit: contain; border-radius: 8px; box-shadow: 0 24px 80px rgba(0,0,0,.6); }
#xmc-root .xmc-lightbox-top {
  position: absolute; top: 0; left: 0; right: 0; padding: 16px 20px; display: flex; align-items: center; justify-content: space-between;
  gap: 12px; color: #fff; background: linear-gradient(180deg, rgba(0,0,0,.6), transparent); z-index: 2;
}
#xmc-root .xmc-lightbox-info { font-size: 12.5px; color: rgba(255,255,255,.78); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#xmc-root .xmc-lightbox-actions { display: flex; gap: 8px; }
#xmc-root .xmc-lightbox-nav {
  position: absolute; top: 50%; transform: translateY(-50%); width: 44px; height: 44px; border-radius: 50%;
  background: rgba(255, 255, 255, 0.1); color: #fff; display: flex; align-items: center; justify-content: center;
  backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.18); transition: .18s; z-index: 2;
}
#xmc-root .xmc-lightbox-nav:hover { background: rgba(255, 255, 255, 0.2); }
#xmc-root .xmc-lightbox-nav.prev { left: 20px; }
#xmc-root .xmc-lightbox-nav.next { right: 20px; }

/* ---------- 标签管理 / 下载记录 / 设置 ---------- */
#xmc-root .xmc-page { max-width: 1080px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
#xmc-root .xmc-panel { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius); padding: 18px; display: flex; flex-direction: column; gap: 12px; }
#xmc-root .xmc-panel-title { font-size: 14px; font-weight: 700; display: flex; align-items: center; gap: 7px; }
#xmc-root .xmc-panel-sub { font-size: 12px; color: var(--muted); line-height: 1.55; }
#xmc-root .xmc-form-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
#xmc-root .xmc-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
#xmc-root .xmc-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
#xmc-root .xmc-field label { font-size: 11.5px; color: var(--muted); font-weight: 600; }
#xmc-root .xmc-check-row { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--text-2); cursor: pointer; }
#xmc-root .xmc-check-row input { accent-color: var(--accent); width: 15px; height: 15px; }
#xmc-root .xmc-color-swatches { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
#xmc-root .xmc-swatch { width: 22px; height: 22px; border-radius: 7px; border: 2px solid transparent; transition: .15s; }
#xmc-root .xmc-swatch:hover { transform: scale(1.08); }
#xmc-root .xmc-swatch.active { border-color: var(--text); box-shadow: 0 0 0 2px var(--bg); }
#xmc-root .xmc-tag-rows { display: flex; flex-direction: column; gap: 7px; }
#xmc-root .xmc-tag-row {
  display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px;
  background: var(--panel-2); border: 1px solid var(--border); transition: .16s;
}
#xmc-root .xmc-tag-row:hover { border-color: var(--border-strong); }
#xmc-root .xmc-tag-dot { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; box-shadow: 0 0 12px var(--tag-color); }
#xmc-root .xmc-tag-row-main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
#xmc-root .xmc-tag-row-name { font-size: 13px; font-weight: 650; }
#xmc-root .xmc-tag-row-count { font-size: 11px; color: var(--muted); }
#xmc-root .xmc-tag-row-actions { display: flex; align-items: center; gap: 5px; }
#xmc-root .xmc-download-rows { display: flex; flex-direction: column; gap: 6px; }
#xmc-root .xmc-download-row {
  display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px;
  background: var(--panel-2); border: 1px solid var(--border);
}
#xmc-root .xmc-download-row-main { flex: 1; min-width: 0; }
#xmc-root .xmc-download-row-name { font-size: 12.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#xmc-root .xmc-download-row-meta { font-size: 11px; color: var(--muted); margin-top: 2px; display: flex; gap: 8px; flex-wrap: wrap; }
#xmc-root .xmc-active-dl { align-items: stretch; }
#xmc-root .xmc-active-dl-thumb {
  width: 56px; height: 56px; border-radius: 10px; object-fit: cover; flex-shrink: 0;
  background: var(--media-bg); border: 1px solid var(--border);
}
#xmc-root .xmc-status-badge { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 7px; font-size: 10.5px; font-weight: 650; white-space: nowrap; }
#xmc-root .xmc-status-badge.done { color: #86efac; background: rgba(34, 197, 94, 0.13); border: 1px solid rgba(34, 197, 94, 0.3); }
#xmc-root .xmc-status-badge.failed { color: #fda4af; background: rgba(244, 63, 94, 0.13); border: 1px solid rgba(244, 63, 94, 0.3); }
#xmc-root .xmc-status-badge.skipped { color: #c4b5fd; background: rgba(139, 92, 246, 0.13); border: 1px solid rgba(139, 92, 246, 0.3); }
#xmc-root .xmc-status-badge.downloading,
#xmc-root .xmc-status-badge.running,
#xmc-root .xmc-status-badge.pending { color: #93c5fd; background: rgba(29, 155, 240, 0.13); border: 1px solid rgba(29, 155, 240, 0.3); }
#xmc-root .xmc-status-badge.cancelled { color: var(--muted); background: var(--hover-bg); border: 1px solid var(--border); }
#xmc-root .xmc-cap-list { display: flex; flex-direction: column; gap: 6px; }
#xmc-root .xmc-cap-row { display: flex; gap: 10px; font-size: 12px; line-height: 1.55; }
#xmc-root .xmc-cap-key { width: 118px; flex-shrink: 0; color: var(--muted); }
#xmc-root .xmc-cap-val { flex: 1; color: var(--text-2); word-break: break-word; }
#xmc-root .xmc-limitation { font-size: 11.5px; color: var(--muted); line-height: 1.6; padding-left: 16px; margin: 0; }
#xmc-root .xmc-limitation li { margin-bottom: 3px; }
#xmc-root .xmc-theme-options { display: flex; gap: 8px; }
#xmc-root .xmc-theme-option {
  display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 10px;
  border: 1px solid var(--border); background: var(--input-bg); color: var(--text-2); font-size: 12.5px; transition: .16s;
}
#xmc-root .xmc-theme-option:hover { color: var(--text); border-color: var(--border-strong); }
#xmc-root .xmc-theme-option.active { background: var(--accent-soft); border-color: rgba(29, 155, 240, 0.45); color: var(--text); }

/* ---------- 登录 / 提示 ---------- */
#xmc-root .xmc-login-wrap { flex: 1; display: flex; align-items: center; justify-content: center; padding: 30px; }
#xmc-root .xmc-login-card {
  width: min(460px, 100%); background: var(--card); border: 1px solid var(--border-strong); border-radius: 22px;
  padding: 32px 28px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; box-shadow: var(--shadow);
}
#xmc-root .xmc-login-logo {
  width: 60px; height: 60px; border-radius: 18px; display: flex; align-items: center; justify-content: center;
  background: transparent; overflow: hidden; box-shadow: 0 14px 36px rgba(29,155,240,.28);
}
#xmc-root .xmc-login-title { font-size: 19px; font-weight: 760; }
#xmc-root .xmc-login-text { font-size: 13px; color: var(--text-2); line-height: 1.65; }
#xmc-root .xmc-login-actions { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; justify-content: center; }
#xmc-root .xmc-toasts { position: absolute; top: 82px; right: 22px; display: flex; flex-direction: column; gap: 8px; z-index: 80; pointer-events: none; }
#xmc-root .xmc-toast {
  pointer-events: auto; display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: 12px;
  background: var(--panel); border: 1px solid var(--border-strong); box-shadow: var(--shadow-sm);
  font-size: 12.5px; color: var(--text); max-width: 360px; animation: xmcPop .18s ease;
}
#xmc-root .xmc-toast.success { border-color: rgba(34, 197, 94, 0.4); }
#xmc-root .xmc-toast.success .xmc-icon { color: var(--success); }
#xmc-root .xmc-toast.error { border-color: rgba(244, 63, 94, 0.45); }
#xmc-root .xmc-toast.error .xmc-icon { color: var(--danger); }
#xmc-root .xmc-toast.warning { border-color: rgba(245, 158, 11, 0.45); }
#xmc-root .xmc-toast.warning .xmc-icon { color: var(--warn); }
#xmc-root .xmc-toast.info .xmc-icon { color: var(--accent); }
#xmc-root .xmc-banner {
  display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: 12px;
  background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.35); color: var(--warn); font-size: 12.5px;
}

/* ---------- 响应式 ---------- */
@media (max-width: 1250px) {
  #xmc-root .xmc-sync-status { display: none; }
  #xmc-root .xmc-filter-panel { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 980px) {
  #xmc-root .xmc-sidebar { width: 66px; padding: 14px 8px 10px; }
  #xmc-root .xmc-brand { padding: 4px 4px 14px; justify-content: center; }
  #xmc-root .xmc-brand-text, #xmc-root .xmc-nav-label, #xmc-root .xmc-nav-count, #xmc-root .xmc-account-meta { display: none; }
  #xmc-root .xmc-nav-item { justify-content: center; padding: 10px 0; }
  #xmc-root .xmc-account-card { justify-content: center; padding: 7px; }
  #xmc-root .xmc-account-menu { left: 8px; right: 8px; bottom: 70px; }
  #xmc-root .xmc-topbar { padding: 0 14px; gap: 8px; }
  #xmc-root .xmc-top-account { display: none; }
  #xmc-root .xmc-toolbar { padding: 12px 14px 0; }
  #xmc-root .xmc-content { padding: 14px 14px 120px; }
  #xmc-root .xmc-detail-grid { grid-template-columns: 1fr; overflow-y: auto; }
  #xmc-root .xmc-detail-media { min-height: 260px; }
  #xmc-root .xmc-detail-viewer { min-height: 220px; }
  #xmc-root .xmc-detail-info { overflow-y: visible; }
  #xmc-root .xmc-selection-bar { bottom: 12px; padding: 8px 10px 8px 12px; }
  #xmc-root .xmc-download-panel { right: 12px; bottom: 12px; width: min(430px, calc(100% - 24px)); }
}
@media (max-width: 640px) {
  #xmc-root .xmc-form-grid { grid-template-columns: 1fr; }
  #xmc-root .xmc-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  #xmc-root .xmc-btn span.xmc-btn-text { display: none; }
  #xmc-root .xmc-selection-counts .xmc-count-pill { display: none; }
  #xmc-root .xmc-modal-backdrop { padding: 10px; }
  #xmc-root .xmc-modal { max-height: 94vh; border-radius: 16px; }
}
`;
