// ============================================================
// ui/dashboard.js — 独立管理页面（收藏 / 标签 / 下载 / 设置）
// ============================================================

function xmcEsc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function xmcEscAttr(str) {
  return xmcEsc(str).replace(/`/g, '&#96;');
}
function xmcHexToRgba(hex, alpha) {
  let h = String(hex || '').trim();
  if (/^#[0-9a-fA-F]{3}$/.test(h)) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  const m = h.match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return `rgba(29, 155, 240, ${alpha})`;
  const num = parseInt(m[1], 16);
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}
function xmcFormatDuration(sec) {
  const total = Math.max(0, Math.round(Number(sec) || 0));
  const s = total % 60;
  const m = Math.floor(total / 60);
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}
function xmcFormatBytes(n) {
  const num = Number(n) || 0;
  if (!num) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(num) / Math.log(1024)));
  return (num / Math.pow(1024, i)).toFixed(i ? 1 : 0) + ' ' + units[i];
}
function xmcFormatDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}
function xmcFormatDateTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function xmcFormatRelative(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
  if (diff < 7 * 86400000) return Math.floor(diff / 86400000) + ' 天前';
  return xmcFormatDate(ts);
}

const Dashboard = {
  root: null,
  state: null,
  els: {},
  _gridObserver: null,
  _searchTimer: null,
  _panelScheduled: false,
  _currentItems: [],
  _unsubs: [],
  _themeMedia: null,
  _keyHandler: null,

  $(sel) {
    return this.root ? this.root.querySelector(sel) : null;
  },

  createState() {
    const settings = Settings.get();
    return {
      loading: true,
      login: { ok: true, reason: '' },
      account: null,
      accounts: [],
      view: 'all',
      search: '',
      filters: { tagId: null, author: '', dateFrom: '', dateTo: '', download: 'all' },
      sort: 'newest',
      showFilters: false,
      tweets: [],
      tweetByKey: new Map(),
      media: [],
      mediaByKey: new Map(),
      tags: [],
      tagById: new Map(),
      tweetTags: new Map(),
      mediaTags: new Map(),
      downloads: [],
      selected: new Set(),
      sync: { active: false, abort: null, message: '', lastMessage: '' },
      syncStates: new Map(),
      renderLimit: 60,
      detail: null,
      lightbox: null,
      queue: { panelVisible: false, finished: true, paused: false, stats: null, tasks: [], queue: null },
      settings,
      tagManager: { editingId: null, search: '', newColor: Tags.colors[0] },
      accountMenuOpen: false,
      syncMenuOpen: false,
      capabilities: null,
      update: { checking: false, current: '', latest: '', hasUpdate: false, error: '', checkedAt: 0 }
    };
  },

  async init(root) {
    this.root = root;
    this.state = this.createState();
    try { document.title = '路南X助手'; } catch {}
    root.innerHTML = this.shellHTML();
    this.cacheEls();
    this.applyTheme();
    this.bindEvents();
    try {
      await DB.open();
    } catch (err) {
      this.state.loading = false;
      this.els.content.innerHTML = `<div class="xmc-empty"><div class="xmc-empty-icon">${xmcIcon('alert', 30)}</div><div class="xmc-empty-title">本地数据库不可用</div><div class="xmc-empty-text">${xmcEsc(err?.message || err)}</div></div>`;
      return;
    }
    this.state.settings = Settings.get(true);
    this.applyTheme();
    await this.loadAccount();
    if (this.state.account) await this.reloadData();
    try {
      this.state.capabilities = await MediaDownloader.getCapabilities();
    } catch (err) {
      console.warn('[XMC] 读取下载能力失败', err);
    }
    this.state.loading = false;
    this.renderAll();
    this.subscribeBus();
    this.checkForUpdates({ silent: true }).catch(() => {});
  },

  shellHTML() {
    return `<div class="xmc-shell">
      <aside class="xmc-sidebar">
        <div class="xmc-brand">
          <div class="xmc-brand-logo">${xmcLogoHTML(36)}</div>
          <div class="xmc-brand-text">
            <div class="xmc-brand-title">路南X助手</div>
            <div class="xmc-brand-sub">视频收藏</div>
          </div>
        </div>
        <nav class="xmc-nav" id="xmc-nav"></nav>
        <div class="xmc-sidebar-spacer"></div>
        <div class="xmc-account-card" id="xmc-account-card" data-action="toggle-account-menu" title="切换账号"></div>
        <div class="xmc-account-menu" id="xmc-account-menu" hidden></div>
      </aside>
      <main class="xmc-main">
        <header class="xmc-topbar">
          <div class="xmc-top-account" id="xmc-top-account"></div>
          <div class="xmc-search">
            <span class="xmc-search-icon">${xmcIcon('search', 16)}</span>
            <input id="xmc-search-input" type="search" placeholder="搜索推文正文、作者、用户名或标签…" autocomplete="off" spellcheck="false">
          </div>
          <div class="xmc-sync-wrap">
            <div class="xmc-sync-status" id="xmc-sync-status"></div>
            <button class="xmc-btn xmc-btn-primary" data-action="sync" title="增量同步点赞与书签">${xmcIcon('refresh', 16)}<span class="xmc-btn-text">同步</span></button>
            <button class="xmc-icon-btn xmc-caret" data-action="toggle-sync-menu" title="更多同步选项">${xmcIcon('chevronDown', 15)}</button>
            <div class="xmc-dropdown" id="xmc-sync-menu" hidden></div>
          </div>
          <button class="xmc-queue-pill" id="xmc-queue-pill" data-action="queue-toggle" hidden></button>
          <button class="xmc-btn xmc-btn-accent" data-action="batch-download" title="下载已选媒体">${xmcIcon('download', 16)}<span id="xmc-batch-label">批量下载</span></button>
          <button class="xmc-icon-btn" id="xmc-theme-btn" data-action="toggle-theme" title="切换深浅色">${xmcIcon('moon', 18)}</button>
        </header>
        <div class="xmc-toolbar" id="xmc-toolbar"></div>
        <div class="xmc-content" id="xmc-content">
          <div class="xmc-splash"><span class="xmc-spinner"></span><span>正在识别 X 账号并加载收藏…</span></div>
        </div>
        <div id="xmc-selection-slot"></div>
        <div id="xmc-download-panel"></div>
        <div id="xmc-modal-slot"></div>
        <div id="xmc-toast-slot" class="xmc-toasts"></div>
      </main>
    </div>`;
  },

  cacheEls() {
    this.els = {
      nav: this.$('#xmc-nav'),
      content: this.$('#xmc-content'),
      toolbar: this.$('#xmc-toolbar'),
      selection: this.$('#xmc-selection-slot'),
      panel: this.$('#xmc-download-panel'),
      modal: this.$('#xmc-modal-slot'),
      toasts: this.$('#xmc-toast-slot'),
      search: this.$('#xmc-search-input'),
      syncStatus: this.$('#xmc-sync-status'),
      syncMenu: this.$('#xmc-sync-menu'),
      accountCard: this.$('#xmc-account-card'),
      accountMenu: this.$('#xmc-account-menu'),
      topAccount: this.$('#xmc-top-account'),
      batchLabel: this.$('#xmc-batch-label'),
      themeBtn: this.$('#xmc-theme-btn'),
      queuePill: this.$('#xmc-queue-pill')
    };
  },

  bindEvents() {
    this.root.addEventListener('click', (e) => this.onRootClick(e));
    this.root.addEventListener('change', (e) => this.onRootChange(e));
    this.root.addEventListener('input', (e) => this.onRootInput(e));
    this.root.addEventListener('keydown', (e) => this.onRootKeydown(e));
    this.root.addEventListener('error', (e) => {
      const t = e.target;
      if (t && t.tagName === 'IMG' && t.closest('.xmc-card-media')) t.classList.add('xmc-img-error');
    }, true);
    this._keyHandler = (e) => this.onDocKeydown(e);
    document.addEventListener('keydown', this._keyHandler);
    if (window.matchMedia) {
      this._themeMedia = window.matchMedia('(prefers-color-scheme: light)');
      if (this._themeMedia.addEventListener) {
        this._themeMedia.addEventListener('change', () => {
          if (Settings.get().theme === 'system') this.applyTheme();
        });
      }
    }
  },

  subscribeBus() {
    const onPassive = async (payload) => {
      if (!this.state.account) return;
      try {
        await this.reloadData();
        this.renderAll();
        this.toast(`被动采集到 ${payload?.count || 0} 条${payload?.source === 'like' ? '点赞' : '书签'}数据`, 'info');
      } catch {}
    };
    this._unsubs.push(Bus.on('passive-collected', onPassive));
    this._unsubs.push(Bus.on('tags-changed', async (payload, local) => {
      if (local || !this.state.account) return;
      await this.reloadData();
      this.renderAll();
    }));
    this._unsubs.push(Bus.on('settings-changed', (payload, local) => {
      this.state.settings = Settings.get(!local);
      this.applyTheme();
    }));
  },

  // ---------- 账号与数据加载 ----------
  async loadAccount() {
    try {
      const res = await Account.ensureCurrent({ force: false, silent: true });
      this.state.accounts = await Account.list();
      if (res.loggedIn && res.account) {
        this.state.account = res.account;
        this.state.login = { ok: true, reason: '' };
        this.restoreSelection();
      } else {
        this.state.account = null;
        this.state.login = { ok: false, reason: res.reason || '未检测到有效的 X 登录状态' };
      }
    } catch (err) {
      console.warn('[XMC] 账号识别失败:', err);
      this.state.accounts = await Account.list().catch(() => []);
      const cur = await Account.getCurrent().catch(() => null);
      this.state.account = cur || null;
      this.state.login = { ok: !!cur, reason: err?.message || '账号识别失败' };
    }
  },

  restoreSelection() {
    if (!this.state.account) return;
    try {
      const raw = sessionStorage.getItem('xmc:sel:' + this.state.account.id);
      const arr = raw ? JSON.parse(raw) : [];
      this.state.selected = new Set(Array.isArray(arr) ? arr : []);
    } catch {
      this.state.selected = new Set();
    }
  },

  saveSelection() {
    if (!this.state.account) return;
    try {
      sessionStorage.setItem('xmc:sel:' + this.state.account.id, JSON.stringify(Array.from(this.state.selected)));
    } catch {}
  },

  async reloadData() {
    const st = this.state;
    if (!st.account) return;
    const accountId = st.account.id;
    try { await Deduplicator.collapseAccountDuplicates(accountId); } catch (err) {
      console.warn('[XMC] 清理重复媒体失败:', err);
    }
    const [tweets, media, tags, tweetRels, mediaRels, downloads, syncStates, accounts] = await Promise.all([
      DB.getAllByIndex('tweets', 'accountId', accountId),
      DB.getAllByIndex('media', 'accountId', accountId),
      Tags.list(),
      DB.getAllByIndex('tweet_tags', 'accountId', accountId),
      DB.getAllByIndex('media_tags', 'accountId', accountId),
      DB.getAllByIndex('downloads', 'accountId', accountId),
      DB.getAllByIndex('sync_state', 'accountId', accountId),
      Account.list()
    ]);

    st.accounts = accounts;
    st.tweets = tweets;
    st.tweetByKey = new Map(tweets.map((t) => [t.key, t]));
    st.media = media;
    st.mediaByKey = new Map(media.map((m) => [m.key, m]));
    st.tags = tags;
    st.tagById = new Map(tags.map((t) => [t.id, t]));
    st.tweetTags = new Map();
    for (const r of tweetRels) {
      if (!st.tweetTags.has(r.tweetId)) st.tweetTags.set(r.tweetId, new Set());
      st.tweetTags.get(r.tweetId).add(r.tagId);
    }
    st.mediaTags = new Map();
    for (const r of mediaRels) {
      if (!st.mediaTags.has(r.mediaKey)) st.mediaTags.set(r.mediaKey, new Set());
      st.mediaTags.get(r.mediaKey).add(r.tagId);
    }
    st.downloads = downloads.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
    st.syncStates = new Map(syncStates.map((s) => [s.source, s]));

    for (const key of Array.from(st.selected)) {
      if (!st.mediaByKey.has(key)) st.selected.delete(key);
    }
    this.saveSelection();
  },

  async refreshAfterDataChange() {
    const top = this.els.content ? this.els.content.scrollTop : 0;
    await this.reloadData();
    this.renderAll();
    if (this.els.content) this.els.content.scrollTop = top;
  },

  // ---------- 主题 ----------
  resolvedTheme() {
    const s = Settings.get();
    let theme = s.theme;
    if (theme === 'system') {
      theme = (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    }
    return theme === 'light' ? 'light' : 'dark';
  },

  applyTheme() {
    if (!this.root) return;
    const resolved = this.resolvedTheme();
    this.root.dataset.theme = resolved;
    if (this.els.themeBtn) {
      this.els.themeBtn.innerHTML = xmcIcon(resolved === 'dark' ? 'moon' : 'sun', 18);
    }
  },

  // ---------- 工具方法 ----------
  avatarHTML(obj, size = 26) {
    const a = obj || {};
    const url = a.avatar || '';
    const name = a.name || a.screenName || '?';
    const cls = size >= 44 ? 'xmc-avatar xmc-avatar-xl' : size >= 36 ? 'xmc-avatar xmc-avatar-lg' : 'xmc-avatar';
    if (url) {
      return `<img class="${cls}" src="${xmcEscAttr(url)}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
    }
    return `<span class="${cls}">${xmcEsc(name.trim().charAt(0).toUpperCase() || '?')}</span>`;
  },

  safeColor(color) {
    return /^#[0-9a-fA-F]{6}$/.test(String(color || '')) ? String(color) : '#1d9bf0';
  },

  tagStyle(tag) {
    const color = this.safeColor(tag?.color);
    return `--tag-color:${color};--tag-bg:${xmcHexToRgba(color, 0.15)};--tag-border:${xmcHexToRgba(color, 0.38)}`;
  },

  getMediaTagIds(media, tweet) {
    const out = new Set();
    const tt = this.state.tweetTags.get(tweet.tweetId);
    if (tt) for (const id of tt) out.add(id);
    const mt = this.state.mediaTags.get(media.key);
    if (mt) for (const id of mt) out.add(id);
    return out;
  },

  getAllTagsForMedia(media, tweet) {
    const ids = this.getMediaTagIds(media, tweet);
    return Array.from(ids).map((id) => this.state.tagById.get(id)).filter(Boolean);
  },

  isGridView() {
    return !['tags', 'downloads', 'downloading', 'settings'].includes(this.state.view);
  },

  toast(message, type = 'info') {
    const slot = this.els.toasts;
    if (!slot) return;
    while (slot.children.length >= 4) slot.firstElementChild?.remove();
    const el = document.createElement('div');
    el.className = 'xmc-toast ' + type;
    const iconName = type === 'success' ? 'check' : (type === 'error' || type === 'warning') ? 'alert' : 'info';
    el.innerHTML = `${xmcIcon(iconName, 16)}<span>${xmcEsc(message)}</span>`;
    slot.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      el.style.transition = 'all .25s';
      setTimeout(() => el.remove(), 280);
    }, 4200);
  },

  openUrl(url) {
    if (!url) return;
    try {
      if (typeof GM_openInTab === 'function') {
        GM_openInTab(url, { active: true, insert: true });
        return;
      }
    } catch {}
    window.open(url, '_blank', 'noopener');
  },

  openLoginPage() {
    this.openUrl('https://x.com/home');
  },

  async copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      this.toast('已复制到剪贴板', 'success');
    } catch {
      this.toast('复制失败，请手动复制', 'error');
    }
  },

  // ---------- 导航与顶栏 ----------
  navCounts() {
    const st = this.state;
    const counts = {
      all: st.media.length, likes: 0, bookmarks: 0, images: 0, videos: 0, gifs: 0,
      tags: st.tags.length, downloaded: 0, downloads: st.downloads.length, downloading: 0
    };
    const queue = st.queue?.queue;
    if (queue && !queue.finished) {
      const stats = queue.stats();
      counts.downloading = (stats.pending || 0) + (stats.running || 0);
    } else {
      counts.downloading = this.interruptedDownloadMedia().length;
    }
    const seenMedia = new Set();
    let unique = 0;
    for (const m of st.media) {
      const t = st.tweetByKey.get(m.tweetKey);
      if (!t) continue;
      const ident = xmcMediaIdentity(m);
      if (ident && seenMedia.has(ident)) continue;
      if (ident) seenMedia.add(ident);
      unique++;
      if (t.sources?.includes('like')) counts.likes++;
      if (t.sources?.includes('bookmark')) counts.bookmarks++;
      if (m.type === 'image') counts.images++;
      else if (m.type === 'video') counts.videos++;
      else if (m.type === 'gif') counts.gifs++;
      if (m.downloadStatus === 'done') counts.downloaded++;
    }
    counts.all = unique;
    return counts;
  },

  renderNav() {
    if (!this.els.nav) return;
    const st = this.state;
    const counts = this.navCounts();
    const items = [
      ['all', '全部收藏', 'all'],
      ['likes', '我的点赞', 'heart'],
      ['bookmarks', '我的书签', 'bookmark'],
      ['images', '图片', 'image'],
      ['videos', '视频', 'video'],
      ['gifs', 'GIF', 'gif'],
      ['tags', '我的标签', 'tag'],
      ['downloaded', '已下载', 'download'],
      ['downloading', '正在下载', 'clock'],
      ['downloads', '下载记录', 'history'],
      ['settings', '设置', 'settings']
    ];
    this.els.nav.innerHTML = items.map(([id, label, icon]) => {
      const active = st.view === id || (id === 'tags' && st.view === 'tag');
      const count = counts[id];
      return `<button class="xmc-nav-item ${active ? 'active' : ''}" data-action="nav" data-view="${id}">
        ${xmcIcon(icon, 17)}<span class="xmc-nav-label">${label}</span>
        ${typeof count === 'number' ? `<span class="xmc-nav-count">${count}</span>` : ''}
      </button>`;
    }).join('');
  },

  syncStatusHTML() {
    const st = this.state;
    if (st.sync.active) {
      return `<span class="xmc-spinner"></span><span class="xmc-sync-text">${xmcEsc(st.sync.message || '同步中…')}</span>`;
    }
    if (st.sync.lastMessage) {
      return `<span class="xmc-sync-text">${xmcEsc(st.sync.lastMessage)}</span>`;
    }
    const like = st.syncStates.get('like');
    const bm = st.syncStates.get('bookmark');
    const last = Math.max(like?.lastSyncAt || 0, bm?.lastSyncAt || 0);
    const runs = [like?.lastRun, bm?.lastRun].filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0));
    const parts = [];
    if (last) parts.push(`上次同步 ${xmcFormatRelative(last)}`);
    if (runs[0]) parts.push(`成功 ${runs[0].success || 0} · 失败 ${runs[0].failed || 0}`);
    if ([like, bm].some((s) => s?.status === 'paused')) parts.push('可断点续采');
    return parts.length
      ? `<span class="xmc-sync-text">${xmcEsc(parts.join(' · '))}</span>`
      : `<span class="xmc-sync-text xmc-muted">尚未同步</span>`;
  },

  renderTopbar() {
    const st = this.state;
    if (this.els.topAccount) {
      if (st.account) {
        this.els.topAccount.innerHTML = `${this.avatarHTML(st.account, 32)}<div class="xmc-top-account-info"><div class="xmc-top-account-name">${xmcEsc(st.account.name || st.account.screenName || 'X 用户')}</div><div class="xmc-top-account-sub">@${xmcEsc(st.account.screenName || '—')}</div></div>`;
      } else {
        this.els.topAccount.innerHTML = `<span class="xmc-muted">未登录 X</span>`;
      }
    }
    if (this.els.syncStatus) this.els.syncStatus.innerHTML = this.syncStatusHTML();
    if (this.els.batchLabel) this.els.batchLabel.textContent = st.selected.size > 0 ? `批量下载 (${st.selected.size})` : '批量下载';
    if (this.els.themeBtn) this.els.themeBtn.innerHTML = xmcIcon(this.resolvedTheme() === 'dark' ? 'moon' : 'sun', 18);
    if (this.els.accountCard) {
      this.els.accountCard.innerHTML = st.account
        ? `${this.avatarHTML(st.account, 32)}<div class="xmc-account-meta"><div class="xmc-account-name">${xmcEsc(st.account.name || st.account.screenName || 'X 用户')}</div><div class="xmc-account-sub">@${xmcEsc(st.account.screenName || '—')}</div></div>${xmcIcon('chevronDown', 14)}`
        : `<span class="xmc-muted">未登录</span>`;
    }
    this.updateQueuePill();
  },

  renderSyncMenu() {
    const menu = this.els.syncMenu;
    if (!menu) return;
    const st = this.state;
    menu.hidden = !st.syncMenuOpen;
    if (!st.syncMenuOpen) return;
    const likePages = Number(st.settings.likeMaxPages) || 0;
    const bookmarkPages = Number(st.settings.bookmarkMaxPages) || 0;
    const pageSize = Number(st.settings.pageSize) || 20;
    menu.innerHTML = `
      <div class="xmc-sync-pages">
        <label>点赞页数<input class="xmc-input" type="number" min="0" max="1000" data-role="sync-like-pages" value="${likePages}"></label>
        <label>书签页数<input class="xmc-input" type="number" min="0" max="1000" data-role="sync-bookmark-pages" value="${bookmarkPages}"></label>
        <div class="xmc-sync-pages-hint">0 = 不限制。每页约 ${pageSize} 条，达到页数后会暂停并保留断点。</div>
      </div>
      <button class="xmc-dropdown-item" data-action="sync">${xmcIcon('refresh', 15)} 增量同步（点赞 + 书签）</button>
      <button class="xmc-dropdown-item" data-action="sync-likes">${xmcIcon('heart', 15)} 只同步点赞</button>
      <button class="xmc-dropdown-item" data-action="sync-bookmarks">${xmcIcon('bookmark', 15)} 只同步书签</button>
      <div class="xmc-dropdown-sep"></div>
      <button class="xmc-dropdown-item" data-action="sync-full" data-source="like">${xmcIcon('heart', 15)} 全量重新同步点赞</button>
      <button class="xmc-dropdown-item" data-action="sync-full" data-source="bookmark">${xmcIcon('bookmark', 15)} 全量重新同步书签</button>
      ${st.sync.active ? `<div class="xmc-dropdown-sep"></div><button class="xmc-dropdown-item danger" data-action="sync-stop">${xmcIcon('x', 15)} 停止当前同步（保留断点）</button>` : ''}
    `;
  },

  renderAccountMenu() {
    const menu = this.els.accountMenu;
    if (!menu) return;
    const st = this.state;
    menu.hidden = !st.accountMenuOpen;
    if (!st.accountMenuOpen) return;
    const accounts = st.accounts.map((acc) => `
      <button class="xmc-account-menu-item ${st.account?.id === acc.id ? 'active' : ''}" data-action="account-switch" data-account-id="${xmcEscAttr(acc.id)}">
        ${this.avatarHTML(acc, 26)}
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${xmcEsc(acc.name || acc.screenName || acc.id)}</span>
        ${st.account?.id === acc.id ? xmcIcon('check', 14) : ''}
      </button>`).join('');
    menu.innerHTML = `${accounts || '<div class="xmc-muted" style="padding:8px 10px">暂无其他账号</div>'}
      <div class="xmc-account-menu-sep"></div>
      <button class="xmc-account-menu-item" data-action="open-login">${xmcIcon('external', 15)} 打开 X 登录页</button>
      <button class="xmc-account-menu-item" data-action="retry-detect">${xmcIcon('refresh', 15)} 重新检测登录状态</button>`;
  },

  // ---------- 工具栏 ----------
  renderToolbar() {
    const el = this.els.toolbar;
    if (!el) return;
    const st = this.state;
    if (!st.account || !this.isGridView() || st.view === 'tag' && !st.filters.tagId) {
      el.innerHTML = '';
      return;
    }
    const tags = st.tags;
    const activeTag = st.filters.tagId;
    const hasFilters = !!(st.filters.tagId || st.filters.author || st.filters.dateFrom || st.filters.dateTo || st.filters.download !== 'all' || st.search);
    const authors = Array.from(new Set(st.tweets.map((t) => t.author.screenName).filter(Boolean))).sort((a, b) => a.localeCompare(b));
    const total = this.getFilteredMedia().length;
    const tagChips = tags.map((tag) => `<button class="xmc-chip ${activeTag === tag.id ? 'active' : ''}" data-action="toggle-tag-filter" data-tag-id="${xmcEscAttr(tag.id)}"><span class="xmc-dot" style="background:${this.safeColor(tag.color)}"></span>${xmcEsc(tag.name)}</button>`).join('');

    let html = `<div class="xmc-filter-row">
      <button class="xmc-chip ${st.showFilters ? 'active' : ''}" data-action="toggle-filters">${xmcIcon('filter', 14)} 筛选</button>
      <button class="xmc-chip" data-action="select-all-current">${xmcIcon('check', 14)} 选择当前结果</button>
      ${hasFilters ? `<button class="xmc-chip" data-action="clear-filters">${xmcIcon('x', 13)} 清除筛选</button>` : ''}
      <div class="xmc-toolbar-right"><span class="xmc-muted">共 ${total} 个媒体</span></div>
    </div>`;

    if (tags.length) {
      html += `<div class="xmc-tag-filter-row">${tagChips}</div>`;
    }

    if (st.showFilters) {
      html += `<div class="xmc-filter-panel">
        <div class="xmc-filter-field">
          <label>作者</label>
          <select class="xmc-select" data-role="filter-author">
            <option value="">全部作者</option>
            ${authors.map((a) => `<option value="${xmcEscAttr(a)}" ${st.filters.author === a ? 'selected' : ''}>@${xmcEsc(a)}</option>`).join('')}
          </select>
        </div>
        <div class="xmc-filter-field">
          <label>下载状态</label>
          <select class="xmc-select" data-role="filter-download">
            <option value="all" ${st.filters.download === 'all' ? 'selected' : ''}>全部</option>
            <option value="downloaded" ${st.filters.download === 'downloaded' ? 'selected' : ''}>已下载</option>
            <option value="undownloaded" ${st.filters.download === 'undownloaded' ? 'selected' : ''}>未下载</option>
          </select>
        </div>
        <div class="xmc-filter-field">
          <label>开始日期</label>
          <input type="date" class="xmc-input" data-role="filter-date-from" value="${xmcEscAttr(st.filters.dateFrom)}">
        </div>
        <div class="xmc-filter-field">
          <label>结束日期</label>
          <input type="date" class="xmc-input" data-role="filter-date-to" value="${xmcEscAttr(st.filters.dateTo)}">
        </div>
        <div class="xmc-filter-field">
          <label>排序</label>
          <select class="xmc-select" data-role="sort">
            <option value="newest" ${st.sort === 'newest' ? 'selected' : ''}>最新收藏在前</option>
            <option value="oldest" ${st.sort === 'oldest' ? 'selected' : ''}>最早收藏在前</option>
            <option value="author" ${st.sort === 'author' ? 'selected' : ''}>按作者排序</option>
          </select>
        </div>
      </div>`;
    }
    el.innerHTML = html;
  },

  // ---------- 过滤与渲染 ----------
  getFilteredMedia() {
    const st = this.state;
    const q = st.search.trim().toLowerCase();
    const f = st.filters;
    const view = st.view;
    const fromTs = f.dateFrom ? new Date(f.dateFrom + 'T00:00:00').getTime() : 0;
    const toTs = f.dateTo ? new Date(f.dateTo + 'T23:59:59.999').getTime() : 0;
    const out = [];

    const seenMedia = new Set();
    for (const m of st.media) {
      const t = st.tweetByKey.get(m.tweetKey);
      if (!t) continue;

      if (view === 'likes' && !(t.sources || []).includes('like')) continue;
      if (view === 'bookmarks' && !(t.sources || []).includes('bookmark')) continue;
      if (view === 'images' && m.type !== 'image') continue;
      if (view === 'videos' && m.type !== 'video') continue;
      if (view === 'gifs' && m.type !== 'gif') continue;
      if (view === 'downloaded' && m.downloadStatus !== 'done') continue;
      if (view === 'tag' && !f.tagId) continue;

      const tagIds = this.getMediaTagIds(m, t);
      if (f.tagId && !tagIds.has(f.tagId)) continue;
      if (f.author && t.author.screenName !== f.author) continue;
      if (fromTs && Number.isFinite(fromTs) && t.createdAt < fromTs) continue;
      if (toTs && Number.isFinite(toTs) && t.createdAt > toTs) continue;
      if (f.download === 'downloaded' && m.downloadStatus !== 'done') continue;
      if (f.download === 'undownloaded' && m.downloadStatus === 'done') continue;

      if (q) {
        let matched = [t.text, t.author?.name, t.author?.screenName].filter(Boolean).join(' ').toLowerCase().includes(q);
        if (!matched) {
          for (const id of tagIds) {
            const tag = st.tagById.get(id);
            if (tag && tag.name.toLowerCase().includes(q)) { matched = true; break; }
          }
        }
        if (!matched) continue;
      }
      const ident = xmcMediaIdentity(m);
      if (ident && seenMedia.has(ident)) continue;
      if (ident) seenMedia.add(ident);
      out.push({ media: m, tweet: t });
    }

    if (st.sort === 'oldest') out.sort((a, b) => a.tweet.createdAt - b.tweet.createdAt);
    else if (st.sort === 'author') {
      out.sort((a, b) => (a.tweet.authorName || '').localeCompare(b.tweet.authorName || '') || (b.tweet.createdAt - a.tweet.createdAt));
    } else {
      out.sort((a, b) => b.tweet.createdAt - a.tweet.createdAt);
    }
    return out;
  },

  viewTitle() {
    const st = this.state;
    switch (st.view) {
      case 'likes': return '我的点赞';
      case 'bookmarks': return '我的书签';
      case 'images': return '图片';
      case 'videos': return '视频';
      case 'gifs': return 'GIF';
      case 'downloaded': return '已下载';
      case 'tag': return '标签：' + (st.tagById.get(st.filters.tagId)?.name || '');
      default: return '全部收藏';
    }
  },

  viewSubtitle(count) {
    const st = this.state;
    const parts = [`共 ${count} 个媒体`];
    if (st.filters.tagId) parts.push(`标签筛选：${st.tagById.get(st.filters.tagId)?.name || ''}`);
    if (st.search.trim()) parts.push(`搜索：“${st.search.trim()}”`);
    if ([...st.selected].length) parts.push(`已选 ${st.selected.size}`);
    return parts.join(' · ');
  },

  dlBadgeHTML(media) {
    switch (media?.downloadStatus) {
      case 'done': return `<span class="xmc-dl-badge done">${xmcIcon('check', 12)} 已下载</span>`;
      case 'failed': return `<span class="xmc-dl-badge failed">${xmcIcon('alert', 12)} 失败</span>`;
      case 'downloading': return `<span class="xmc-dl-badge downloading">${xmcIcon('download', 12)} 下载中</span>`;
      case 'queued': return `<span class="xmc-dl-badge queued">${xmcIcon('clock', 12)} 排队中</span>`;
      default: return '';
    }
  },

  cardHTML(item) {
    const { media: m, tweet: t } = item;
    const st = this.state;
    const selected = st.selected.has(m.key);
    const tags = this.getAllTagsForMedia(m, t);
    const typeLabel = m.type === 'image' ? '图片' : m.type === 'gif' ? 'GIF' : '视频';
    const duration = m.type !== 'image' && m.duration ? ' · ' + xmcFormatDuration(m.duration) : '';
    const srcBadges = (t.sources || []).map((s) => `<span class="xmc-source ${s}">${s === 'like' ? '点赞' : '书签'}</span>`).join('');
    const tagHTML = tags.map((tag) => `<span class="xmc-tag" style="${this.tagStyle(tag)}">${xmcEsc(tag.name)}</span>`).join('');
    return `<article class="xmc-card ${selected ? 'is-selected' : ''}" data-key="${xmcEscAttr(m.key)}">
      <div class="xmc-card-media" data-action="open-detail" data-key="${xmcEscAttr(m.key)}">
        <img src="${xmcEscAttr(m.thumbUrl || m.url)}" alt="" loading="lazy" decoding="async">
        ${m.type !== 'image' ? `<div class="xmc-play">${xmcIcon('play', 26)}</div>` : ''}
        <span class="xmc-type-badge">${typeLabel}${duration}</span>
        ${this.dlBadgeHTML(m)}
        <label class="xmc-check" data-action="stop" title="选择此媒体">
          <input type="checkbox" data-role="select-media" data-key="${xmcEscAttr(m.key)}" ${selected ? 'checked' : ''}>
          ${xmcIcon('check', 14)}
        </label>
      </div>
      <div class="xmc-card-body" data-action="open-detail" data-key="${xmcEscAttr(m.key)}">
        <div class="xmc-author">
          ${this.avatarHTML(t.author, 26)}
          <div class="xmc-author-text">
            <div class="xmc-author-name">${xmcEsc(t.author?.name || t.author?.screenName || '未知作者')}</div>
            <div class="xmc-author-sub">@${xmcEsc(t.author?.screenName || 'unknown')} · ${xmcFormatDate(t.createdAt)}</div>
          </div>
        </div>
        <p class="xmc-text">${xmcEsc(t.text || ' ')}</p>
        <div class="xmc-card-tags">${srcBadges}${tagHTML}</div>
      </div>
    </article>`;
  },

  emptyHTML({ icon = 'sparkles', title = '', text = '', action = '', actionLabel = '' }) {
    return `<div class="xmc-empty">
      <div class="xmc-empty-icon">${xmcIcon(icon, 32)}</div>
      <div class="xmc-empty-title">${xmcEsc(title)}</div>
      <div class="xmc-empty-text">${xmcEsc(text)}</div>
      ${action ? `<button class="xmc-btn xmc-btn-primary" data-action="${action}">${xmcIcon(action === 'sync' ? 'refresh' : 'sparkles', 15)} ${xmcEsc(actionLabel)}</button>` : ''}
    </div>`;
  },

  loginHTML() {
    return `<div class="xmc-login-wrap">
      <div class="xmc-login-card">
        <div class="xmc-login-logo">${xmcLogoHTML(60)}</div>
        <div class="xmc-login-title">路南X助手</div>
        <div class="xmc-login-text">${xmcEsc(this.state.login.reason || '请先在浏览器中登录 x.com，脚本会自动识别当前账号。')}<br>脚本只复用浏览器登录态，不会索要密码，也不会把数据上传到任何服务器。</div>
        <div class="xmc-login-actions">
          <button class="xmc-btn xmc-btn-primary" data-action="open-login">${xmcIcon('external', 15)} 打开 X 登录</button>
          <button class="xmc-btn xmc-btn-ghost" data-action="retry-detect">${xmcIcon('refresh', 15)} 重新检测</button>
        </div>
      </div>
    </div>`;
  },

  renderContent() {
    const st = this.state;
    const content = this.els.content;
    if (!content) return;
    const prevTop = content.scrollTop;
    if (this._gridObserver) {
      this._gridObserver.disconnect();
      this._gridObserver = null;
    }
    if (st.loading) {
      content.innerHTML = `<div class="xmc-splash"><span class="xmc-spinner"></span><span>正在加载收藏数据…</span></div>`;
      return;
    }
    if (!st.account) {
      content.innerHTML = this.loginHTML();
      return;
    }
    if (st.view === 'tags') {
      content.innerHTML = this.tagsViewHTML();
      content.scrollTop = prevTop;
      return;
    }
    if (st.view === 'tag' && !st.filters.tagId) {
      st.view = 'tags';
      content.innerHTML = this.tagsViewHTML();
      return;
    }
    if (st.view === 'downloading') {
      content.innerHTML = this.downloadingViewHTML();
      content.scrollTop = prevTop;
      return;
    }
    if (st.view === 'downloads') {
      content.innerHTML = this.downloadsViewHTML();
      content.scrollTop = prevTop;
      return;
    }
    if (st.view === 'settings') {
      content.innerHTML = this.settingsViewHTML();
      content.scrollTop = prevTop;
      return;
    }

    const items = this.getFilteredMedia();
    this._currentItems = items;
    const slice = items.slice(0, st.renderLimit);
    let body;
    if (items.length === 0) {
      if (st.media.length === 0) {
        body = this.emptyHTML({
          icon: 'sparkles',
          title: '还没有收藏数据',
          text: '点击右上角「同步」读取你的 X 点赞与书签。采集完成后，可以在这里搜索、打标签、筛选并批量下载图片和视频。',
          action: 'sync',
          actionLabel: '立即同步'
        });
      } else {
        body = this.emptyHTML({
          icon: 'search',
          title: '没有符合条件的内容',
          text: '试试调整搜索关键词或筛选条件。',
          action: 'clear-filters',
          actionLabel: '清除筛选'
        });
      }
    } else {
      body = `<div class="xmc-grid">${slice.map((it) => this.cardHTML(it)).join('')}</div>` +
        (items.length > slice.length ? `<button class="xmc-load-more" data-action="load-more">加载更多（已显示 ${slice.length} / ${items.length}）</button>` : '');
    }

    const header = `<div class="xmc-view-header">
      <div>
        <div class="xmc-view-title">${xmcEsc(this.viewTitle())}</div>
        <div class="xmc-view-sub">${xmcEsc(this.viewSubtitle(items.length))}</div>
      </div>
      <div class="xmc-view-actions">
        ${st.login.ok === false ? `<span class="xmc-banner">${xmcIcon('alert', 15)} ${xmcEsc(st.login.reason || '登录状态异常')}</span>` : ''}
      </div>
    </div>`;
    content.innerHTML = header + body;
    content.scrollTop = prevTop;
    if (items.length > slice.length) this.setupInfiniteScroll();
  },

  setupInfiniteScroll() {
    const btn = this.root.querySelector('.xmc-load-more');
    if (!btn || typeof IntersectionObserver === 'undefined') return;
    this._gridObserver = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        this.state.renderLimit += 60;
        this.renderContent();
      }
    }, { root: this.els.content, rootMargin: '500px' });
    this._gridObserver.observe(btn);
  },

  // ---------- 标签管理视图 ----------
  computeTagCounts() {
    const st = this.state;
    const map = new Map();
    for (const tag of st.tags) map.set(tag.id, { tweets: 0, media: 0 });
    const seen = new Set();
    for (const [tweetId, ids] of st.tweetTags.entries()) {
      for (const id of ids) {
        const entry = map.get(id);
        if (!entry) continue;
        const k = tweetId + ':' + id;
        if (!seen.has(k)) { seen.add(k); entry.tweets++; }
      }
    }
    for (const ids of st.mediaTags.values()) {
      for (const id of ids) {
        const entry = map.get(id);
        if (entry) entry.media++;
      }
    }
    return map;
  },

  tagsViewHTML() {
    const st = this.state;
    const counts = this.computeTagCounts();
    const q = st.tagManager.search.trim().toLowerCase();
    const tags = st.tags.filter((t) => !q || t.name.toLowerCase().includes(q));
    const swatches = Tags.colors.map((c) => `<button class="xmc-swatch ${st.tagManager.newColor === c ? 'active' : ''}" style="background:${c}" data-action="pick-tag-color" data-color="${c}" title="${c}"></button>`).join('');

    const rows = tags.map((tag) => {
      const c = counts.get(tag.id) || { tweets: 0, media: 0 };
      if (st.tagManager.editingId === tag.id) {
        return `<div class="xmc-tag-row" data-tag-row="${xmcEscAttr(tag.id)}">
          <input type="color" class="xmc-color-input" data-role="tag-edit-color" value="${this.safeColor(tag.color)}" title="标签颜色">
          <div class="xmc-tag-row-main">
            <input class="xmc-input xmc-input-sm" data-role="tag-edit-name" value="${xmcEscAttr(tag.name)}" maxlength="30" style="max-width:260px">
          </div>
          <div class="xmc-tag-row-actions">
            <button class="xmc-btn xmc-btn-primary xmc-btn-sm" data-action="tag-save" data-tag-id="${xmcEscAttr(tag.id)}">保存</button>
            <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="tag-cancel-edit">取消</button>
          </div>
        </div>`;
      }
      return `<div class="xmc-tag-row">
        <span class="xmc-tag-dot" style="background:${this.safeColor(tag.color)};--tag-color:${this.safeColor(tag.color)}"></span>
        <div class="xmc-tag-row-main">
          <span class="xmc-tag-row-name">${xmcEsc(tag.name)}</span>
          <span class="xmc-tag-row-count">${c.tweets} 条推文 · ${c.media} 个媒体</span>
        </div>
        <div class="xmc-tag-row-actions">
          <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="tag-view" data-tag-id="${xmcEscAttr(tag.id)}">${xmcIcon('eye', 13)} 查看</button>
          <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="tag-edit" data-tag-id="${xmcEscAttr(tag.id)}">${xmcIcon('edit', 13)} 编辑</button>
          <button class="xmc-btn xmc-btn-danger xmc-btn-sm" data-action="tag-delete" data-tag-id="${xmcEscAttr(tag.id)}">${xmcIcon('trash', 13)} 删除</button>
        </div>
      </div>`;
    }).join('');

    return `<div class="xmc-page">
      <div class="xmc-view-header">
        <div>
          <div class="xmc-view-title">我的标签</div>
          <div class="xmc-view-sub">自定义本地标签，可绑定推文或单个媒体，不依赖文件路径</div>
        </div>
      </div>
      <div class="xmc-panel">
        <div class="xmc-panel-title">${xmcIcon('plus', 16)} 新建标签</div>
        <div class="xmc-form-row">
          <input class="xmc-input" id="xmc-tag-create-name" placeholder="标签名称，例如：壁纸 / 摄影 / 动漫 / 待整理" maxlength="30" style="max-width:320px">
          <div class="xmc-color-swatches">${swatches}</div>
          <button class="xmc-btn xmc-btn-primary" data-action="tag-create">${xmcIcon('plus', 15)} 创建标签</button>
        </div>
      </div>
      <div class="xmc-panel">
        <div class="xmc-form-row" style="justify-content:space-between">
          <div class="xmc-panel-title">${xmcIcon('tag', 16)} 全部标签 <span class="xmc-muted">(${st.tags.length})</span></div>
          <div class="xmc-search" style="max-width:240px;min-width:180px">
            <span class="xmc-search-icon">${xmcIcon('search', 15)}</span>
            <input data-role="tag-search" placeholder="搜索标签…" value="${xmcEscAttr(st.tagManager.search)}">
          </div>
        </div>
        <div class="xmc-tag-rows">
          ${rows || `<div class="xmc-empty" style="padding:34px 10px;min-height:0"><div class="xmc-empty-text">${st.tags.length ? '没有匹配的标签' : '还没有标签，先在上方创建一个吧'}</div></div>`}
        </div>
      </div>
    </div>`;
  },

  interruptedDownloadMedia() {
    const st = this.state;
    const queue = st.queue?.queue;
    if (queue && !queue.finished) return [];
    const seen = new Set();
    const out = [];
    for (const m of st.media || []) {
      if (m.downloadStatus !== 'downloading' && m.downloadStatus !== 'queued') continue;
      const ident = xmcMediaIdentity(m);
      if (ident && seen.has(ident)) continue;
      if (ident) seen.add(ident);
      out.push(m);
    }
    return out;
  },

  interruptedDownloadRowHTML(media) {
    const tweet = this.state.tweetByKey.get(media.tweetKey);
    const name = media.filename || '媒体';
    const typeLabel = media.type === 'image' ? '图片' : media.type === 'gif' ? 'GIF' : '视频';
    const statusText = media.downloadStatus === 'downloading' ? '刷新后中断' : '刷新后仍在排队';
    return `<div class="xmc-download-row xmc-active-dl" data-media-key="${xmcEscAttr(media.key)}">
      ${media.thumbUrl ? `<img class="xmc-active-dl-thumb" src="${xmcEscAttr(media.thumbUrl)}" alt="">` : `<div class="xmc-active-dl-thumb"></div>`}
      <div class="xmc-download-row-main">
        <div class="xmc-download-row-name" title="${xmcEscAttr(name)}">${xmcEsc(name)}</div>
        <div class="xmc-download-row-meta">
          <span data-role="dl-status">${statusText}</span>
          <span>${typeLabel}</span>
          ${tweet?.author?.screenName ? `<span>@${xmcEsc(tweet.author.screenName)}</span>` : ''}
        </div>
        <div class="xmc-task-bar" style="margin-top:6px"><div style="width:0%"></div></div>
      </div>
      <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="open-detail" data-key="${xmcEscAttr(media.key)}">查看</button>
    </div>`;
  },

  // ---------- 正在下载视图 ----------
  downloadingViewHTML() {
    const st = this.state;
    const queue = st.queue?.queue;
    const stats = queue ? queue.stats() : null;
    const tasks = queue?.tasks || [];
    const active = !!(queue && !queue.finished);
    const interrupted = active ? [] : this.interruptedDownloadMedia();
    const statusMap = { pending: '等待中', running: '下载中', done: '已完成', failed: '失败', skipped: '已跳过', cancelled: '已取消' };
    const overall = tasks.length ? this.computeOverall(tasks) : 0;
    const liveRows = tasks.map((task) => {
      const media = task.item?.media;
      const tweet = task.item?.tweet;
      const name = media?.filename || '媒体';
      const prog = (task.status === 'done' || task.status === 'skipped') ? 100 : (task.status === 'running' ? (task.progress ?? 0) : 0);
      const typeLabel = media?.type === 'image' ? '图片' : media?.type === 'gif' ? 'GIF' : '视频';
      return `<div class="xmc-download-row xmc-active-dl" data-task-id="${task.id}">
        ${media?.thumbUrl ? `<img class="xmc-active-dl-thumb" src="${xmcEscAttr(media.thumbUrl)}" alt="">` : `<div class="xmc-active-dl-thumb"></div>`}
        <div class="xmc-download-row-main">
          <div class="xmc-download-row-name" title="${xmcEscAttr(name)}">${xmcEsc(name)}</div>
          <div class="xmc-download-row-meta">
            <span data-role="dl-status">${xmcEsc(this.taskStatusText(task, statusMap))}</span>
            <span>${typeLabel}</span>
            ${tweet?.author?.screenName ? `<span>@${xmcEsc(tweet.author.screenName)}</span>` : ''}
            ${task.error ? `<span style="color:#fda4af">${xmcEsc(task.error)}</span>` : ''}
          </div>
          <div class="xmc-task-bar" style="margin-top:6px"><div style="width:${prog}%"></div></div>
        </div>
        ${media?.key ? `<button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="open-detail" data-key="${xmcEscAttr(media.key)}">查看</button>` : ''}
      </div>`;
    }).join('');
    const interruptedRows = interrupted.map((m) => this.interruptedDownloadRowHTML(m)).join('');
    const rows = active || tasks.length ? liveRows : interruptedRows;

    const sub = active
      ? `${stats.paused ? '已暂停' : '下载中'} · 进行中 ${stats.running} · 排队 ${stats.pending} · 完成 ${stats.done + stats.skipped}/${stats.total}${stats.failed ? ' · 失败 ' + stats.failed : ''}`
      : interrupted.length
        ? `刷新后中断 · 未完成 ${interrupted.length} 个，可继续下载`
        : (tasks.length ? `本次任务已结束 · 成功 ${stats?.done || 0} · 跳过 ${stats?.skipped || 0} · 失败 ${stats?.failed || 0}` : '当前没有正在下载的任务');

    const signature = queue ? this.downloadPanelSignature(st.queue, stats, tasks) : `interrupted:${interrupted.map((m) => m.key).join('|')}`;
    return `<div class="xmc-page" data-signature="${xmcEscAttr(signature)}">
      <div class="xmc-view-header">
        <div>
          <div class="xmc-view-title">正在下载</div>
          <div class="xmc-view-sub">${xmcEsc(sub)}</div>
        </div>
        <div class="xmc-view-actions">
          ${interrupted.length ? `<button class="xmc-btn xmc-btn-primary" data-action="downloads-resume-interrupted">${xmcIcon('play', 15)} 继续下载</button>` : ''}
          ${active ? (st.queue.paused ? `<button class="xmc-btn xmc-btn-primary" data-action="queue-resume">${xmcIcon('play', 15)} 继续</button>` : `<button class="xmc-btn xmc-btn-ghost" data-action="queue-pause">${xmcIcon('pause', 15)} 暂停</button>`) : ''}
          ${active ? `<button class="xmc-btn xmc-btn-danger" data-action="queue-cancel">${xmcIcon('x', 15)} 取消</button>` : ''}
          ${stats?.failed > 0 ? `<button class="xmc-btn xmc-btn-ghost" data-action="queue-retry">${xmcIcon('retry', 15)} 重试失败 (${stats.failed})</button>` : ''}
          <button class="xmc-btn xmc-btn-ghost" data-action="nav" data-view="downloads">${xmcIcon('history', 15)} 下载记录</button>
        </div>
      </div>
      ${rows ? `<div class="xmc-panel">
        ${active || tasks.length ? `<div class="xmc-overall-progress"><div style="width:${overall}%"></div></div>` : ''}
        <div class="xmc-download-rows">${rows}</div>
      </div>` : `<div class="xmc-panel">
        <div class="xmc-empty" style="padding:38px 10px;min-height:0">
          <div class="xmc-empty-icon">${xmcIcon('download', 30)}</div>
          <div class="xmc-empty-title">当前没有下载任务</div>
          <div class="xmc-empty-text">在收藏里勾选媒体后点击「批量下载」，进度会显示在这里。</div>
        </div>
      </div>`}
    </div>`;
  },

  // ---------- 下载记录视图 ----------
  downloadsViewHTML() {
    const st = this.state;
    const statusMap = { done: '已完成', failed: '失败', skipped: '已跳过', downloading: '下载中', cancelled: '已取消' };
    const rows = st.downloads.map((rec) => {
      const media = st.mediaByKey.get(rec.mediaKey);
      const typeLabel = rec.type === 'image' ? '图片' : rec.type === 'gif' ? 'GIF' : '视频';
      return `<div class="xmc-download-row">
        <span class="xmc-status-badge ${xmcEscAttr(rec.status)}">${xmcEsc(statusMap[rec.status] || rec.status)}</span>
        <div class="xmc-download-row-main">
          <div class="xmc-download-row-name" title="${xmcEscAttr(rec.filename || '')}">${xmcEsc(rec.filename || '(未命名)')}</div>
          <div class="xmc-download-row-meta">
            <span>${typeLabel}</span>
            <span>${xmcFormatDateTime(rec.startedAt)}</span>
            ${rec.size ? `<span>${xmcFormatBytes(rec.size)}</span>` : ''}
            ${rec.error ? `<span style="color:#fda4af">${xmcEsc(rec.error)}</span>` : ''}
          </div>
        </div>
        <div class="xmc-tag-row-actions">
          ${media ? `<button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="downloads-open" data-id="${xmcEscAttr(String(rec.id))}">查看</button>` : ''}
          ${(rec.status === 'failed' || rec.status === 'cancelled') && media ? `<button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="downloads-retry" data-id="${xmcEscAttr(String(rec.id))}">${xmcIcon('retry', 13)} 重试</button>` : ''}
        </div>
      </div>`;
    }).join('');

    return `<div class="xmc-page">
      <div class="xmc-view-header">
        <div>
          <div class="xmc-view-title">下载记录</div>
          <div class="xmc-view-sub">共 ${st.downloads.length} 条记录 · 文件保存在浏览器默认下载目录</div>
        </div>
        <div class="xmc-view-actions">
          ${st.downloads.length ? `<button class="xmc-btn xmc-btn-ghost" data-action="downloads-clear">${xmcIcon('trash', 15)} 清空记录</button>` : ''}
        </div>
      </div>
      <div class="xmc-panel">
        <div class="xmc-download-rows">
          ${rows || `<div class="xmc-empty" style="padding:38px 10px;min-height:0">
            <div class="xmc-empty-icon">${xmcIcon('history', 30)}</div>
            <div class="xmc-empty-title">还没有下载记录</div>
            <div class="xmc-empty-text">在收藏中勾选媒体后点击「批量下载」，任务进度与结果会显示在这里。</div>
          </div>`}
        </div>
      </div>
    </div>`;
  },

  // ---------- 设置视图 ----------
  capRow(key, val) {
    return `<div class="xmc-cap-row"><div class="xmc-cap-key">${xmcEsc(key)}</div><div class="xmc-cap-val">${xmcEsc(val)}</div></div>`;
  },

  settingsViewHTML() {
    const st = this.state;
    const s = Settings.get();
    const caps = st.capabilities;
    const qid = s.queryIds || {};
    const qidVal = (op) => {
      const v = qid[op];
      return typeof v === 'string' ? v : (v?.id || '');
    };

    const accountSection = `<div class="xmc-panel">
      <div class="xmc-panel-title">${xmcIcon('user', 16)} 当前 X 账号</div>
      ${st.account ? `<div class="xmc-form-row">
        ${this.avatarHTML(st.account, 46)}
        <div style="flex:1;min-width:160px">
          <div style="font-weight:700">${xmcEsc(st.account.name || st.account.screenName || 'X 用户')}</div>
          <div class="xmc-muted">@${xmcEsc(st.account.screenName || '—')} · ID ${xmcEsc(st.account.id)}</div>
        </div>
        <button class="xmc-btn xmc-btn-ghost" data-action="settings-detect">${xmcIcon('refresh', 15)} 重新检测登录</button>
        <button class="xmc-btn xmc-btn-ghost" data-action="open-login">${xmcIcon('external', 15)} 打开 X</button>
      </div>` : `<div class="xmc-banner">${xmcIcon('alert', 16)} ${xmcEsc(st.login.reason || '未检测到登录状态')}</div>
      <div class="xmc-form-row">
        <button class="xmc-btn xmc-btn-primary" data-action="open-login">${xmcIcon('external', 15)} 打开 X 登录</button>
        <button class="xmc-btn xmc-btn-ghost" data-action="settings-detect">${xmcIcon('refresh', 15)} 重新检测</button>
      </div>`}
      <div class="xmc-panel-sub">脚本直接复用浏览器中的 X 登录 Cookie（ct0 / twid），不保存密码；不同账号的数据在本地 IndexedDB 中按账号 ID 隔离存储。</div>
    </div>`;

    const themeSection = `<div class="xmc-panel">
      <div class="xmc-panel-title">${xmcIcon('sun', 16)} 外观</div>
      <div class="xmc-theme-options">
        ${[['dark', '深色', 'moon'], ['light', '浅色', 'sun'], ['system', '跟随系统', 'settings']].map(([v, label, ic]) => `<button class="xmc-theme-option ${s.theme === v ? 'active' : ''}" data-action="set-theme" data-theme="${v}">${xmcIcon(ic, 15)} ${label}</button>`).join('')}
      </div>
    </div>`;

    const syncSection = `<div class="xmc-panel">
      <div class="xmc-panel-title">${xmcIcon('refresh', 16)} 同步与采集</div>
      <div class="xmc-form-grid">
        <div class="xmc-field"><label>每页采集数量（5-100）</label><input type="number" class="xmc-input" data-role="setting-page-size" min="5" max="100" value="${Number(s.pageSize) || 20}"></div>
        <div class="xmc-field"><label>点赞同步页数（0 = 不限制）</label><input type="number" class="xmc-input" data-role="setting-like-pages" min="0" max="1000" value="${Number(s.likeMaxPages) || 0}"></div>
        <div class="xmc-field"><label>书签同步页数（0 = 不限制）</label><input type="number" class="xmc-input" data-role="setting-bookmark-pages" min="0" max="1000" value="${Number(s.bookmarkMaxPages) || 0}"></div>
      </div>
      <label class="xmc-check-row"><input type="checkbox" data-role="setting-passive" ${s.passiveCapture ? 'checked' : ''}> 浏览 X 点赞 / 书签页面时被动捕获时间线数据</label>
      <div class="xmc-panel-sub">同步支持增量采集与断点续采：中断或失败的进度会保存在本地，下次同步自动从上次游标继续。queryId 会自动从 X 的 x-web 前端脚本和页面请求中学习；如接口失效，可点击“从 X 页面学习接口”（会短暂打开喜欢/书签页并自动关闭），或手动填写覆盖值。</div>
      <div class="xmc-form-grid">
        <div class="xmc-field"><label>Likes queryId</label><input class="xmc-input" data-role="qid-input" data-op="Likes" value="${xmcEscAttr(qidVal('Likes'))}" placeholder="留空自动发现"></div>
        <div class="xmc-field"><label>Bookmarks queryId</label><input class="xmc-input" data-role="qid-input" data-op="Bookmarks" value="${xmcEscAttr(qidVal('Bookmarks'))}" placeholder="留空自动发现"></div>
        <div class="xmc-field"><label>UserByRestId queryId</label><input class="xmc-input" data-role="qid-input" data-op="UserByRestId" value="${xmcEscAttr(qidVal('UserByRestId'))}" placeholder="留空自动发现"></div>
        <div class="xmc-field"><label>TweetResultByRestId queryId</label><input class="xmc-input" data-role="qid-input" data-op="TweetResultByRestId" value="${xmcEscAttr(qidVal('TweetResultByRestId'))}" placeholder="留空使用内置候选"></div>
      </div>
      <div class="xmc-form-row">
        <button class="xmc-btn xmc-btn-primary" data-action="settings-save-qids">${xmcIcon('check', 15)} 保存 queryId</button>
        <button class="xmc-btn xmc-btn-ghost" data-action="settings-rediscover">${xmcIcon('search', 15)} 重新发现 queryId</button>
        <button class="xmc-btn xmc-btn-ghost" data-action="settings-learn-api">${xmcIcon('sparkles', 15)} 从 X 页面学习接口</button>
      </div>
    </div>`;

    const downloadSection = `<div class="xmc-panel">
      <div class="xmc-panel-title">${xmcIcon('download', 16)} 下载</div>
      <div class="xmc-form-grid">
        <div class="xmc-field"><label>并发下载数（1-4）</label>
          <select class="xmc-select" data-role="setting-concurrency">
            ${[1, 2, 3, 4].map((n) => `<option value="${n}" ${Number(s.concurrency) === n ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </div>
      </div>
      <label class="xmc-check-row"><input type="checkbox" data-role="setting-skip-downloaded" ${s.skipDownloaded ? 'checked' : ''}> 批量下载时跳过已下载文件</label>
      <label class="xmc-check-row"><input type="checkbox" data-role="setting-refresh-video" ${s.refreshVideoUrls ? 'checked' : ''}> 下载视频前刷新直链（避免签名过期）</label>
      <div class="xmc-panel-sub">下载引擎由你提供的「视频下载助手 - 多平台 v0.2.10」X 模块移植适配：最高码率 MP4、图片原图、页面上下文流式进度、GM_xmlhttpRequest 回退，最终通过浏览器默认下载保存。</div>
    </div>`;

    const capsSection = `<div class="xmc-panel">
      <div class="xmc-panel-title">${xmcIcon('shield', 16)} 下载引擎能力</div>
      ${caps ? `<div class="xmc-cap-list">
        ${this.capRow('集成方式', caps.integration === 'source-port' ? '源码移植适配器（原插件未暴露运行时 API）' : caps.integration)}
        ${this.capRow('原插件', `${caps.plugin.name} v${caps.plugin.version} · ${caps.plugin.author} · ${caps.plugin.license}`)}
        ${this.capRow('页面检测到原插件', caps.pluginDetectedOnPage ? '是' : '否（不影响适配器工作）')}
        ${this.capRow('支持媒体类型', caps.supportedTypes.join(' / '))}
        ${this.capRow('图片画质', caps.imageQuality)}
        ${this.capRow('视频画质', caps.videoQuality)}
        ${this.capRow('GIF 处理', caps.gifHandling)}
        ${this.capRow('解析方式', caps.resolution)}
        ${this.capRow('下载方式', caps.downloadMethod)}
        ${this.capRow('保存位置', caps.saveTarget)}
        ${this.capRow('并发', `默认 ${caps.concurrency.default}，最大 ${caps.concurrency.max}（${caps.concurrency.pluginAlgorithm}）`)}
        ${this.capRow('队列能力', '暂停 / 继续 / 取消 / 失败重试 / 跳过已下载 / 实时进度')}
      </div>
      <ul class="xmc-limitation">${(caps.limitations || []).map((l) => `<li>${xmcEsc(l)}</li>`).join('')}</ul>` : '<div class="xmc-muted">正在读取能力信息…</div>'}
    </div>`;

    const dataSection = `<div class="xmc-panel">
      <div class="xmc-panel-title">${xmcIcon('database', 16)} 数据管理</div>
      <div class="xmc-panel-sub">所有收藏、标签与下载记录默认保存在本地 IndexedDB（数据库名 x-media-collector），不依赖任何服务器。可导出 JSON 备份或迁移到其他浏览器。</div>
      <div class="xmc-form-row">
        <button class="xmc-btn xmc-btn-ghost" data-action="export-account">${xmcIcon('download', 15)} 导出当前账号 JSON</button>
        <button class="xmc-btn xmc-btn-ghost" data-action="export-all">${xmcIcon('database', 15)} 导出全部数据</button>
        <button class="xmc-btn xmc-btn-ghost" data-action="import-data">${xmcIcon('upload', 15)} 导入 JSON</button>
        <input type="file" data-role="import-file" accept="application/json,.json" hidden>
        <button class="xmc-btn xmc-btn-ghost" data-action="clean-invalid">${xmcIcon('sparkles', 15)} 清理失效记录</button>
        <button class="xmc-btn xmc-btn-danger" data-action="clear-account">${xmcIcon('trash', 15)} 清空当前账号数据</button>
      </div>
    </div>`;

    return `<div class="xmc-page">
      <div class="xmc-view-header">
        <div>
          <div class="xmc-view-title">设置</div>
          <div class="xmc-view-sub">修改后请点击保存；刷新页面后仍会保留</div>
        </div>
        <div class="xmc-view-actions">
          <button class="xmc-btn xmc-btn-primary" data-action="settings-save">${xmcIcon('check', 15)} 保存设置</button>
        </div>
      </div>
      ${this.updateSectionHTML()}
      ${accountSection}
      ${themeSection}
      ${syncSection}
      ${downloadSection}
      <div class="xmc-form-row" style="margin: 4px 0 14px">
        <button class="xmc-btn xmc-btn-primary" data-action="settings-save">${xmcIcon('check', 15)} 保存设置</button>
      </div>
      ${capsSection}
      ${dataSection}
    </div>`;
  },

  updateSectionHTML() {
    const info = this.state.update || {};
    const current = info.current || (typeof Updater !== 'undefined' ? Updater.currentVersion() : '');
    const downloadURL = typeof Updater !== 'undefined' ? (Updater.downloadURL() || Updater.updateURL()) : '';
    let status = `当前版本 ${current || '未知'}`;
    if (info.checking) status += ' · 正在检查更新…';
    else if (info.error) status += ` · ${info.error}`;
    else if (info.hasUpdate) status += ` · 发现新版本 ${info.latest}`;
    else if (info.checkedAt) status += ' · 已是最新版本';
    return `<div class="xmc-panel">
      <div class="xmc-panel-title">${xmcIcon('refresh', 16)} 插件更新</div>
      <div class="xmc-panel-sub">${xmcEsc(status)}</div>
      ${downloadURL ? `<div class="xmc-panel-sub">更新地址：${xmcEsc(downloadURL)}</div>` : ''}
      <div class="xmc-form-row">
        <button class="xmc-btn xmc-btn-ghost" data-action="settings-check-update">${xmcIcon('refresh', 15)} 检查更新</button>
        ${info.hasUpdate ? `<button class="xmc-btn xmc-btn-primary" data-action="settings-install-update">${xmcIcon('download', 15)} 安装新版本 ${xmcEsc(info.latest || '')}</button>` : ''}
      </div>
      <div class="xmc-panel-sub">脚本管理器会按更新地址自动检查。发现新版本后会提示安装；也可在这里手动检查。</div>
    </div>`;
  },

  // ---------- 选择栏 ----------
  renderSelectionBar() {
    const slot = this.els.selection;
    if (!slot) return;
    const st = this.state;
    if (!st.account || st.selected.size === 0 || !this.isGridView()) {
      slot.innerHTML = '';
      return;
    }
    let images = 0, videos = 0, gifs = 0;
    for (const key of st.selected) {
      const m = st.mediaByKey.get(key);
      if (!m) continue;
      if (m.type === 'image') images++;
      else if (m.type === 'video') videos++;
      else if (m.type === 'gif') gifs++;
    }
    const tagAllBtn = st.filters.tagId ? `<button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="select-tag-all">选择该标签全部</button>` : '';
    slot.innerHTML = `<div class="xmc-selection-bar">
      <div class="xmc-selection-counts">${xmcIcon('check', 15)} 已选 ${st.selected.size}
        <span class="xmc-count-pill">图片 ${images}</span>
        <span class="xmc-count-pill">视频 ${videos}</span>
        <span class="xmc-count-pill">GIF ${gifs}</span>
      </div>
      <div class="xmc-selection-actions">
        <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="select-all-current">全选当前</button>
        <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="select-images">只选图片</button>
        <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="select-videos">只选视频</button>
        ${tagAllBtn}
        <select class="xmc-select xmc-select-sm" data-role="batch-add-tag" style="max-width:132px" title="为已选媒体批量添加标签">
          <option value="">批量加标签…</option>
          ${st.tags.map((tag) => `<option value="${xmcEscAttr(tag.id)}">${xmcEsc(tag.name)}</option>`).join('')}
        </select>
        <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="clear-selection">清空</button>
        <button class="xmc-btn xmc-btn-primary xmc-btn-sm" data-action="batch-download">${xmcIcon('download', 14)} 批量下载</button>
      </div>
    </div>`;
  },

  toggleSelection(key, checked) {
    if (!key) return;
    if (checked) this.state.selected.add(key);
    else this.state.selected.delete(key);
    this.saveSelection();
    this.syncSelectionUI();
  },

  syncSelectionUI() {
    const st = this.state;
    for (const card of this.root.querySelectorAll('.xmc-card')) {
      const key = card.dataset.key;
      const sel = st.selected.has(key);
      card.classList.toggle('is-selected', sel);
      const cb = card.querySelector('input[data-role="select-media"]');
      if (cb) cb.checked = sel;
    }
    this.renderSelectionBar();
    if (this.els.batchLabel) this.els.batchLabel.textContent = st.selected.size > 0 ? `批量下载 (${st.selected.size})` : '批量下载';
  },

  // ---------- 下载队列 ----------
  computeOverall(tasks) {
    if (!tasks || !tasks.length) return 0;
    let sum = 0;
    for (const task of tasks) {
      if (task.status === 'done' || task.status === 'skipped' || task.status === 'cancelled') sum += 100;
      else if (task.status === 'running') sum += (task.progress ?? 0);
    }
    return Math.round(sum / tasks.length);
  },

  updateQueuePill() {
    const pill = this.els.queuePill;
    if (!pill) return;
    const q = this.state.queue;
    if (!q.queue || q.queue.finished) {
      pill.hidden = true;
      return;
    }
    const stats = q.queue.stats();
    pill.hidden = false;
    pill.innerHTML = `${xmcIcon('download', 13)} ${stats.paused ? '已暂停' : '下载中'} ${stats.done + stats.skipped + stats.failed}/${stats.total}`;
  },

  taskProgress(task) {
    if (!task) return 0;
    if (task.status === 'done' || task.status === 'skipped') return 100;
    if (task.status === 'running') return task.progress ?? 0;
    return 0;
  },

  taskStatusText(task, statusMap) {
    const label = statusMap[task.status] || task.status;
    if (!task) return label;
    if (task.status === 'done' || task.status === 'skipped') {
      const size = task.result?.size || task.loaded || task.total;
      return size ? `${label} · ${xmcFormatBytes(size)}` : label;
    }
    if (task.status !== 'running') return label;
    const parts = [label];
    if (task.total) parts.push(this.taskProgress(task) + '%');
    if (task.loaded) {
      parts.push(task.total ? `${xmcFormatBytes(task.loaded)} / ${xmcFormatBytes(task.total)}` : xmcFormatBytes(task.loaded));
    } else if (task.item?.media?.type === 'video' || task.item?.media?.type === 'gif') {
      parts.push('0 MB');
    }
    if (task.speed > 0) parts.push(xmcFormatBytes(task.speed) + '/s');
    return parts.join(' · ');
  },

  downloadPanelSignature(q, stats, tasks) {
    return [
      Math.min(tasks.length, 120),
      stats.finished ? 1 : 0,
      q.paused ? 1 : 0,
      stats.failed || 0,
      tasks.slice(0, 120).map((t) => `${t.id}:${t.status}:${t.error || ''}`).join('|')
    ].join(';');
  },

  patchDownloadPanel(panel, q, stats, tasks, overall, statusMap) {
    const head = panel.querySelector('.xmc-panel-head-stats');
    if (head) head.textContent = `${stats.done + stats.skipped}/${stats.total}${stats.failed ? ' · 失败 ' + stats.failed : ''}`;
    const overallBar = panel.querySelector('.xmc-overall-progress > div');
    if (overallBar) overallBar.style.width = overall + '%';
    for (const task of tasks.slice(0, 120)) {
      const row = panel.querySelector(`.xmc-task-item[data-task-id="${task.id}"]`);
      if (!row) return false;
      const prog = this.taskProgress(task);
      const statusEl = row.querySelector('.xmc-task-status');
      if (statusEl) {
        statusEl.className = 'xmc-task-status ' + task.status;
        statusEl.textContent = this.taskStatusText(task, statusMap);
      }
      const bar = row.querySelector('.xmc-task-bar > div');
      if (bar) bar.style.width = prog + '%';
    }
    this.updateQueuePill();
    return true;
  },

  renderDownloadPanel() {
    const slot = this.els.panel;
    if (!slot) return;
    const q = this.state.queue;
    if (!q.panelVisible || !q.queue) {
      slot.innerHTML = '';
      this.updateQueuePill();
      return;
    }
    const queue = q.queue;
    const stats = queue.stats();
    const tasks = q.tasks || [];
    const overall = this.computeOverall(tasks);
    const statusMap = { pending: '等待中', running: '下载中', done: '已完成', failed: '失败', skipped: '已跳过', cancelled: '已取消' };
    const signature = this.downloadPanelSignature(q, stats, tasks);
    const existing = slot.querySelector('.xmc-download-panel');
    if (existing && existing.dataset.signature === signature && this.patchDownloadPanel(existing, q, stats, tasks, overall, statusMap)) {
      return;
    }

    const prevScroll = slot.querySelector('.xmc-panel-body')?.scrollTop || 0;
    const rows = tasks.slice(0, 120).map((task) => {
      const media = task.item.media;
      const name = media?.filename || '媒体';
      const prog = this.taskProgress(task);
      return `<div class="xmc-task-item" data-task-id="${task.id}">
        <div class="xmc-task-top">
          <span class="xmc-task-name" title="${xmcEscAttr(name)}">${xmcEsc(name)}</span>
          <span class="xmc-task-status ${xmcEscAttr(task.status)}">${xmcEsc(this.taskStatusText(task, statusMap))}</span>
        </div>
        <div class="xmc-task-bar"><div style="width:${prog}%"></div></div>
        ${task.error ? `<div class="xmc-task-error">${xmcEsc(task.error)}</div>` : ''}
      </div>`;
    }).join('');

    slot.innerHTML = `<div class="xmc-download-panel" data-signature="${xmcEscAttr(signature)}">
      <div class="xmc-panel-head">
        <div class="xmc-panel-head-title">${xmcIcon('download', 16)} 下载队列</div>
        <div class="xmc-panel-head-stats">${stats.done + stats.skipped}/${stats.total}${stats.failed ? ' · 失败 ' + stats.failed : ''}</div>
      </div>
      <div class="xmc-panel-body">
        <div class="xmc-overall-progress"><div style="width:${overall}%"></div></div>
        <div class="xmc-task-list">${rows || '<div class="xmc-muted">暂无任务</div>'}</div>
      </div>
      <div class="xmc-panel-actions">
        ${!stats.finished ? (q.paused ? `<button class="xmc-btn xmc-btn-primary xmc-btn-sm" data-action="queue-resume">${xmcIcon('play', 13)} 继续</button>` : `<button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="queue-pause">${xmcIcon('pause', 13)} 暂停</button>`) : ''}
        ${!stats.finished ? `<button class="xmc-btn xmc-btn-danger xmc-btn-sm" data-action="queue-cancel">${xmcIcon('x', 13)} 取消</button>` : ''}
        ${stats.failed > 0 ? `<button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="queue-retry">${xmcIcon('retry', 13)} 重试失败 (${stats.failed})</button>` : ''}
        <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="queue-close" style="margin-left:auto">${stats.finished ? '关闭' : '收起'}</button>
      </div>
    </div>`;
    const body = slot.querySelector('.xmc-panel-body');
    if (body) body.scrollTop = prevScroll;
    this.updateQueuePill();
  },

  patchDownloadingView() {
    const content = this.els.content;
    if (!content || this.state.view !== 'downloading') return false;
    const page = content.querySelector('.xmc-page');
    const queue = this.state.queue?.queue;
    if (!page || !queue) return false;
    const stats = queue.stats();
    const tasks = queue.tasks || [];
    const signature = this.downloadPanelSignature(this.state.queue, stats, tasks);
    if (page.dataset.signature !== signature) return false;
    const statusMap = { pending: '等待中', running: '下载中', done: '已完成', failed: '失败', skipped: '已跳过', cancelled: '已取消' };
    const overall = tasks.length ? this.computeOverall(tasks) : 0;
    const sub = page.querySelector('.xmc-view-sub');
    if (sub) {
      sub.textContent = !queue.finished
        ? `${stats.paused ? '已暂停' : '下载中'} · 进行中 ${stats.running} · 排队 ${stats.pending} · 完成 ${stats.done + stats.skipped}/${stats.total}${stats.failed ? ' · 失败 ' + stats.failed : ''}`
        : `本次任务已结束 · 成功 ${stats.done || 0} · 跳过 ${stats.skipped || 0} · 失败 ${stats.failed || 0}`;
    }
    const overallBar = page.querySelector('.xmc-overall-progress > div');
    if (overallBar) overallBar.style.width = overall + '%';
    for (const task of tasks) {
      const row = page.querySelector(`.xmc-active-dl[data-task-id="${task.id}"]`);
      if (!row) return false;
      const prog = this.taskProgress(task);
      const statusEl = row.querySelector('[data-role="dl-status"]');
      if (statusEl) statusEl.textContent = this.taskStatusText(task, statusMap);
      const bar = row.querySelector('.xmc-task-bar > div');
      if (bar) bar.style.width = prog + '%';
    }
    return true;
  },

  scheduleDownloadPanelRender(options = {}) {
    this._panelRefreshNav = this._panelRefreshNav || !!options.nav;
    this._panelRefreshView = this._panelRefreshView || !!options.view;
    if (this._panelScheduled) return;
    this._panelScheduled = true;
    const run = () => {
      this._panelScheduled = false;
      const refreshNav = this._panelRefreshNav;
      const refreshView = this._panelRefreshView;
      this._panelRefreshNav = false;
      this._panelRefreshView = false;
      this.renderDownloadPanel();
      if (refreshNav) this.renderNav();
      if (refreshView && this.state.view === 'downloading' && !this.patchDownloadingView()) {
        this.renderContent();
      }
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 60);
  },

  onQueueEvent(ev, queue) {
    const q = this.state.queue;
    q.queue = queue;
    q.tasks = queue.tasks;
    q.paused = queue.paused;
    q.finished = queue.finished;
    q.stats = queue.stats();
    if (ev.type === 'start') q.panelVisible = true;
    if (ev.type === 'task-done' || ev.type === 'task-failed' || ev.type === 'task-cancelled') {
      this.updateCardDownloadBadge(ev.task?.item?.media);
    }
    if (ev.type === 'finish') {
      Bus.emit('downloads-changed', { accountId: this.state.account?.id });
    }
    const structural = ev.type !== 'task-progress';
    this.scheduleDownloadPanelRender({ nav: structural, view: true });
  },

  updateCardDownloadBadge(media) {
    if (!media) return;
    for (const card of this.root.querySelectorAll('.xmc-card')) {
      if (card.dataset.key !== media.key) continue;
      const mediaEl = card.querySelector('.xmc-card-media');
      if (!mediaEl) continue;
      const old = mediaEl.querySelector('.xmc-dl-badge');
      if (old) old.remove();
      const html = this.dlBadgeHTML(media);
      if (html) {
        const wrap = document.createElement('div');
        wrap.innerHTML = html;
        if (wrap.firstElementChild) mediaEl.appendChild(wrap.firstElementChild);
      }
    }
    if (this.state.detail?.key === media.key) this.renderModal();
  },

  async startBatchFromSelection() {
    const st = this.state;
    const entries = [];
    for (const key of st.selected) {
      const m = st.mediaByKey.get(key);
      if (!m) continue;
      const t = st.tweetByKey.get(m.tweetKey);
      if (t) entries.push({ media: m, tweet: t });
    }
    if (!entries.length) {
      this.toast('请先选择要下载的媒体', 'warning');
      return;
    }
    await this.startBatchDownload(entries);
  },

  async startBatchDownload(entries, opts = {}) {
    if (QueueManager.isActive()) {
      this.toast('已有下载任务进行中，请等待完成或取消', 'warning');
      this.state.queue.panelVisible = true;
      this.state.view = 'downloading';
      this.renderAll();
      return;
    }
    const st = this.state;
    st.view = 'downloading';
    st.queue.panelVisible = true;
    st.queue.tasks = [];
    st.queue.stats = null;
    st.queue.paused = false;
    st.queue.finished = false;
    st.queue.queue = null;
    this.renderAll();
    try {
      const promise = MediaDownloader.downloadBatch(entries, {
        concurrency: st.settings.concurrency,
        skipDownloaded: opts.skipDownloaded !== undefined ? opts.skipDownloaded : st.settings.skipDownloaded,
        refreshVideoUrls: st.settings.refreshVideoUrls,
        onEvent: (ev, queue) => this.onQueueEvent(ev, queue)
      });
      const summary = await promise;
      this.toast(`下载完成：成功 ${summary.done} · 跳过 ${summary.skipped} · 失败 ${summary.failed}`, summary.failed ? 'warning' : 'success');
      st.queue.panelVisible = true;
      await this.reloadData();
      this.renderAll();
    } catch (err) {
      console.error('[XMC] 批量下载失败:', err);
      this.toast('下载失败：' + (err?.message || err), 'error');
      this.renderDownloadPanel();
    }
  },

  async downloadSingle(key) {
    const m = this.state.mediaByKey.get(key);
    if (!m) return;
    const t = this.state.tweetByKey.get(m.tweetKey);
    await this.startBatchDownload([{ media: m, tweet: t }], { skipDownloaded: false });
  },

  // ---------- 详情 / 大图 ----------
  openDetail(key) {
    this.state.lightbox = null;
    this.state.detail = { key };
    this.renderModal();
  },

  closeModal() {
    this.state.detail = null;
    this.state.lightbox = null;
    this.renderModal();
  },

  openLightbox(key) {
    this.state.lightbox = { key };
    this.renderModal();
  },

  closeLightbox() {
    this.state.lightbox = null;
    this.renderModal();
  },

  navigateLightbox(dir) {
    const st = this.state;
    if (!st.lightbox) return;
    const items = (this._currentItems || []).filter((it) => it.media.type === 'image');
    if (!items.length) return;
    const idx = items.findIndex((it) => it.media.key === st.lightbox.key);
    const next = items[(idx + dir + items.length) % items.length];
    if (next) {
      st.lightbox = { key: next.media.key };
      this.renderModal();
    }
  },

  tagSectionHTML(title, scope, assignedIds) {
    const st = this.state;
    const assigned = Array.from(assignedIds).map((id) => st.tagById.get(id)).filter(Boolean);
    const unassigned = st.tags.filter((tag) => !assignedIds.has(tag.id));
    const removeAction = scope === 'tweet' ? 'remove-tweet-tag' : 'remove-media-tag';
    const selectRole = scope === 'tweet' ? 'add-tweet-tag' : 'add-media-tag';
    const chips = assigned.map((tag) => `<span class="xmc-tag" style="${this.tagStyle(tag)}">${xmcEsc(tag.name)}<button data-action="${removeAction}" data-tag-id="${xmcEscAttr(tag.id)}" title="移除标签">${xmcIcon('x', 11)}</button></span>`).join('');
    return `<div class="xmc-detail-section">
      <div class="xmc-section-title">${title}</div>
      <div class="xmc-tag-list">${chips || '<span class="xmc-muted">暂无标签</span>'}</div>
      <div class="xmc-tag-add-row">
        <select class="xmc-select xmc-select-sm" data-role="${selectRole}" style="max-width:200px">
          <option value="">选择标签添加到${scope === 'tweet' ? '推文' : '媒体'}…</option>
          ${unassigned.map((tag) => `<option value="${xmcEscAttr(tag.id)}">${xmcEsc(tag.name)}</option>`).join('')}
        </select>
        <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="toggle-quick-tag" data-scope="${scope}">${xmcIcon('plus', 13)} 新建</button>
      </div>
      <div class="xmc-quick-form" data-quick-scope="${scope}" hidden>
        <input class="xmc-input xmc-input-sm" data-role="quick-tag-name" placeholder="新标签名称" maxlength="30" style="max-width:170px">
        <input type="color" class="xmc-color-input" data-role="quick-tag-color" value="${Tags.colors[0]}" title="标签颜色">
        <button class="xmc-btn xmc-btn-primary xmc-btn-sm" data-action="quick-tag-create" data-scope="${scope}">创建并添加</button>
      </div>
    </div>`;
  },

  renderModal() {
    const slot = this.els.modal;
    if (!slot) return;
    const st = this.state;

    if (st.lightbox) {
      const key = st.lightbox.key;
      const m = st.mediaByKey.get(key);
      if (!m) {
        st.lightbox = null;
        slot.innerHTML = '';
        return;
      }
      const items = (this._currentItems || []).filter((it) => it.media.type === 'image');
      const idx = items.findIndex((it) => it.media.key === key);
      slot.innerHTML = `<div class="xmc-lightbox" data-action="lightbox-backdrop">
        <div class="xmc-lightbox-top">
          <div class="xmc-lightbox-info">${xmcEsc(m.filename || '')}${idx >= 0 ? ` · ${idx + 1}/${items.length}` : ''}</div>
          <div class="xmc-lightbox-actions">
            <button class="xmc-btn xmc-btn-primary xmc-btn-sm" data-action="lightbox-download" data-key="${xmcEscAttr(key)}">${xmcIcon('download', 14)} 下载原图</button>
            <button class="xmc-btn xmc-btn-ghost xmc-btn-sm" data-action="lightbox-close">${xmcIcon('x', 14)} 关闭</button>
          </div>
        </div>
        ${items.length > 1 ? `<button class="xmc-lightbox-nav prev" data-action="lightbox-prev" title="上一张">${xmcIcon('chevronLeft', 22)}</button>` : ''}
        <img class="xmc-lightbox-img" src="${xmcEscAttr(m.url)}" alt="">
        ${items.length > 1 ? `<button class="xmc-lightbox-nav next" data-action="lightbox-next" title="下一张">${xmcIcon('chevronRight', 22)}</button>` : ''}
      </div>`;
      return;
    }

    if (!st.detail) {
      slot.innerHTML = '';
      return;
    }
    const m = st.mediaByKey.get(st.detail.key);
    if (!m) {
      st.detail = null;
      slot.innerHTML = '';
      return;
    }
    const t = st.tweetByKey.get(m.tweetKey);
    if (!t) {
      st.detail = null;
      slot.innerHTML = '';
      return;
    }

    const siblings = st.media.filter((x) => x.tweetKey === t.key).sort((a, b) => (a.index || 0) - (b.index || 0));
    const tweetTagIds = new Set(st.tweetTags.get(t.tweetId) || []);
    const mediaTagIds = new Set(st.mediaTags.get(m.key) || []);
    const typeLabel = m.type === 'image' ? '图片' : m.type === 'gif' ? 'GIF' : '视频';
    let viewer;
    if (m.type === 'image') {
      viewer = `<img class="xmc-detail-img" src="${xmcEscAttr(m.url)}" alt="" data-action="open-lightbox" data-key="${xmcEscAttr(m.key)}">`;
    } else {
      viewer = `<video class="xmc-detail-video" controls preload="metadata" poster="${xmcEscAttr(m.thumbUrl)}" src="${xmcEscAttr(m.url)}" ${m.type === 'gif' ? 'loop' : ''}></video>`;
    }
    const thumbs = siblings.length > 1 ? `<div class="xmc-detail-thumbs">${siblings.map((s) => `<button class="xmc-detail-thumb ${s.key === m.key ? 'active' : ''}" data-action="detail-switch" data-key="${xmcEscAttr(s.key)}" title="${s.type === 'image' ? '图片' : s.type === 'gif' ? 'GIF' : '视频'}"><img src="${xmcEscAttr(s.thumbUrl)}" alt="" loading="lazy"></button>`).join('')}</div>` : '';
    const sources = (t.sources || []).map((s) => `<span class="xmc-source ${s}">${s === 'like' ? '点赞' : '书签'}</span>`).join('');
    const dims = m.width && m.height ? `<span class="xmc-meta-pill">${Number(m.width)}×${Number(m.height)}</span>` : '';
    const dur = m.duration ? `<span class="xmc-meta-pill">${xmcIcon('clock', 12)} ${xmcFormatDuration(m.duration)}</span>` : '';
    const dlStatus = m.downloadStatus === 'done'
      ? `<span class="xmc-meta-pill" style="color:#86efac">${xmcIcon('check', 12)} 已下载</span>`
      : m.downloadStatus === 'failed'
        ? `<span class="xmc-meta-pill" style="color:#fda4af">${xmcIcon('alert', 12)} 下载失败</span>`
        : '';

    slot.innerHTML = `<div class="xmc-modal-backdrop" data-action="modal-backdrop">
      <div class="xmc-modal" role="dialog" aria-modal="true">
        <div class="xmc-detail-grid">
          <div class="xmc-detail-media">
            <div class="xmc-detail-viewer">${viewer}</div>
            ${thumbs}
          </div>
          <div class="xmc-detail-info">
            <div class="xmc-detail-top">
              <div class="xmc-detail-author">
                ${this.avatarHTML(t.author, 40)}
                <div class="xmc-author-text">
                  <div class="xmc-author-name" style="font-size:14px">${xmcEsc(t.author?.name || t.author?.screenName || '未知作者')}</div>
                  <div class="xmc-author-sub">@${xmcEsc(t.author?.screenName || 'unknown')} · ${xmcFormatDateTime(t.createdAt)}</div>
                </div>
              </div>
              <button class="xmc-close-btn" data-action="modal-close" title="关闭">${xmcIcon('x', 16)}</button>
            </div>
            <div class="xmc-detail-meta">
              ${sources}
              <span class="xmc-meta-pill">${typeLabel}</span>
              ${dims}${dur}${dlStatus}
              <span class="xmc-meta-pill" title="${xmcEscAttr(m.filename || '')}">${xmcEsc(m.filename || '')}</span>
            </div>
            ${t.text ? `<div class="xmc-detail-text">${xmcEsc(t.text)}</div>` : ''}
            <div class="xmc-detail-actions">
              <button class="xmc-btn xmc-btn-primary" data-action="download-media" data-key="${xmcEscAttr(m.key)}">${xmcIcon('download', 15)} ${m.downloadStatus === 'done' ? '重新下载' : '下载此媒体'}</button>
              <button class="xmc-btn xmc-btn-ghost" data-action="select-tweet-media" data-tweet-key="${xmcEscAttr(t.key)}">${xmcIcon('check', 15)} 选择此推文全部媒体${siblings.length > 1 ? ` (${siblings.length})` : ''}</button>
              <button class="xmc-btn xmc-btn-ghost" data-action="open-plugin" data-url="${xmcEscAttr(t.url)}">${xmcIcon('external', 15)} 在视频下载助手中打开</button>
              <button class="xmc-btn xmc-btn-ghost" data-action="copy-link" data-url="${xmcEscAttr(t.url)}">${xmcIcon('copy', 15)} 复制链接</button>
            </div>
            <div class="xmc-detail-divider"></div>
            ${this.tagSectionHTML('推文标签', 'tweet', tweetTagIds)}
            ${this.tagSectionHTML('媒体标签', 'media', mediaTagIds)}
          </div>
        </div>
      </div>
    </div>`;
  },

  // ---------- 事件处理 ----------
  onRootClick(e) {
    const st = this.state;
    if (st.syncMenuOpen && !e.target.closest('.xmc-sync-wrap')) {
      st.syncMenuOpen = false;
      this.renderSyncMenu();
    }
    if (st.accountMenuOpen && !e.target.closest('.xmc-account-card, .xmc-account-menu')) {
      st.accountMenuOpen = false;
      this.renderAccountMenu();
    }
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'stop') return;
    if (action === 'modal-backdrop') {
      if (e.target === actionEl) this.closeModal();
      return;
    }
    if (action === 'lightbox-backdrop') {
      if (e.target === actionEl) this.closeLightbox();
      return;
    }
    this.handleAction(action, actionEl, e);
  },

  async onRootChange(e) {
    const t = e.target;
    const st = this.state;
    if (!t || !t.matches) return;

    if (t.matches('[data-role="select-media"]')) {
      this.toggleSelection(t.dataset.key, t.checked);
      return;
    }
    if (t.matches('[data-role="filter-author"]')) { st.filters.author = t.value; st.renderLimit = 60; this.renderToolbar(); this.renderContent(); return; }
    if (t.matches('[data-role="filter-download"]')) { st.filters.download = t.value; st.renderLimit = 60; this.renderToolbar(); this.renderContent(); return; }
    if (t.matches('[data-role="filter-date-from"]')) { st.filters.dateFrom = t.value; st.renderLimit = 60; this.renderContent(); return; }
    if (t.matches('[data-role="filter-date-to"]')) { st.filters.dateTo = t.value; st.renderLimit = 60; this.renderContent(); return; }
    if (t.matches('[data-role="sort"]')) { st.sort = t.value; this.renderContent(); return; }

    if (t.matches('[data-role="batch-add-tag"]')) {
      const tagId = t.value;
      if (!tagId || !st.account) return;
      const mediaList = Array.from(st.selected).map((k) => st.mediaByKey.get(k)).filter(Boolean);
      if (!mediaList.length) return;
      await Tags.addMediaTagsBatch(st.account.id, mediaList, tagId);
      t.value = '';
      await this.refreshAfterDataChange();
      const tag = st.tagById.get(tagId);
      this.toast(`已为 ${mediaList.length} 个媒体添加标签「${tag?.name || ''}」`, 'success');
      return;
    }

    if (t.matches('[data-role="add-tweet-tag"]')) {
      const tagId = t.value;
      if (!tagId || !st.account || !st.detail) return;
      const m = st.mediaByKey.get(st.detail.key);
      if (!m) return;
      await Tags.addTweetTag(st.account.id, m.tweetId, tagId);
      await this.refreshAfterDataChange();
      return;
    }
    if (t.matches('[data-role="add-media-tag"]')) {
      const tagId = t.value;
      if (!tagId || !st.account || !st.detail) return;
      const m = st.mediaByKey.get(st.detail.key);
      if (!m) return;
      await Tags.addMediaTag(st.account.id, m.key, m.tweetId, tagId);
      await this.refreshAfterDataChange();
      return;
    }

    if (t.matches('[data-role="setting-page-size"]')) {
      const v = Math.max(5, Math.min(100, Math.round(Number(t.value) || 20)));
      st.settings = Settings.set({ pageSize: v });
      t.value = v;
      return;
    }
    if (t.matches('[data-role="setting-max-pages"], [data-role="setting-like-pages"], [data-role="sync-like-pages"]')) {
      const v = Math.max(0, Math.min(1000, Math.round(Number(t.value) || 0)));
      st.settings = Settings.set({ likeMaxPages: v });
      t.value = v;
      return;
    }
    if (t.matches('[data-role="setting-bookmark-pages"], [data-role="sync-bookmark-pages"]')) {
      const v = Math.max(0, Math.min(1000, Math.round(Number(t.value) || 0)));
      st.settings = Settings.set({ bookmarkMaxPages: v });
      t.value = v;
      return;
    }
    if (t.matches('[data-role="setting-concurrency"]')) {
      const v = Math.max(1, Math.min(4, Number(t.value) || 2));
      st.settings = Settings.set({ concurrency: v });
      return;
    }
    if (t.matches('[data-role="setting-skip-downloaded"]')) {
      st.settings = Settings.set({ skipDownloaded: t.checked });
      return;
    }
    if (t.matches('[data-role="setting-refresh-video"]')) {
      st.settings = Settings.set({ refreshVideoUrls: t.checked });
      return;
    }
    if (t.matches('[data-role="setting-passive"]')) {
      st.settings = Settings.set({ passiveCapture: t.checked });
      return;
    }
    if (t.matches('[data-role="qid-input"]')) {
      this.persistQueryIdInputs();
      return;
    }
    if (t.matches('[data-role="import-file"]')) {
      const file = t.files && t.files[0];
      t.value = '';
      if (file) await this.handleImportFile(file);
      return;
    }
  },

  onRootInput(e) {
    const t = e.target;
    if (!t || !t.matches) return;
    const st = this.state;
    if (t.id === 'xmc-search-input') {
      if (this._searchTimer) clearTimeout(this._searchTimer);
      this._searchTimer = setTimeout(() => {
        st.search = t.value || '';
        st.renderLimit = 60;
        this.renderToolbar();
        this.renderContent();
      }, 160);
      return;
    }
    if (t.matches('[data-role="tag-search"]')) {
      const q = (t.value || '').trim().toLowerCase();
      st.tagManager.search = t.value || '';
      for (const row of this.root.querySelectorAll('.xmc-tag-rows .xmc-tag-row')) {
        const nameEl = row.querySelector('.xmc-tag-row-name');
        const name = nameEl ? nameEl.textContent.toLowerCase() : '';
        row.style.display = (!q || name.includes(q)) ? '' : 'none';
      }
      return;
    }
    if (t.matches('[data-role="setting-page-size"], [data-role="setting-like-pages"], [data-role="setting-bookmark-pages"], [data-role="qid-input"]')) {
      this.queueSettingsAutosave();
    }
  },

  queueSettingsAutosave() {
    if (this._settingsSaveTimer) clearTimeout(this._settingsSaveTimer);
    this._settingsSaveTimer = setTimeout(() => {
      this._settingsSaveTimer = null;
      this.saveAllSettings({ silent: true, keepFocus: true });
    }, 280);
  },

  onRootKeydown(e) {
    const t = e.target;
    if (!t || !t.matches) return;
    if (e.key === 'Enter') {
      if (t.matches('[data-role="quick-tag-name"]')) {
        const form = t.closest('.xmc-quick-form');
        const btn = form?.querySelector('[data-action="quick-tag-create"]');
        if (btn) {
          e.preventDefault();
          this.handleAction('quick-tag-create', btn, e);
        }
      } else if (t.id === 'xmc-tag-create-name') {
        e.preventDefault();
        this.handleAction('tag-create', t, e);
      } else if (t.matches('[data-role="tag-edit-name"]')) {
        const row = t.closest('.xmc-tag-row');
        const btn = row?.querySelector('[data-action="tag-save"]');
        if (btn) {
          e.preventDefault();
          this.handleAction('tag-save', btn, e);
        }
      }
    }
  },

  onDocKeydown(e) {
    const st = this.state;
    if (!st) return;
    if (e.key === 'Escape') {
      if (st.lightbox) { this.closeLightbox(); return; }
      if (st.detail) { this.closeModal(); return; }
      if (st.syncMenuOpen) { st.syncMenuOpen = false; this.renderSyncMenu(); }
      if (st.accountMenuOpen) { st.accountMenuOpen = false; this.renderAccountMenu(); }
      return;
    }
    if (st.lightbox) {
      if (e.key === 'ArrowLeft') this.navigateLightbox(-1);
      else if (e.key === 'ArrowRight') this.navigateLightbox(1);
    }
  },

  async handleAction(action, el, event) {
    const st = this.state;
    switch (action) {
      case 'nav': {
        const view = el.dataset.view;
        if (st.view === 'settings') this.saveAllSettings({ silent: true });
        if (view === 'tags') st.filters.tagId = null;
        st.view = view;
        st.renderLimit = 60;
        st.showFilters = false;
        st.tagManager.editingId = null;
        this.renderAll();
        if (this.els.content) this.els.content.scrollTop = 0;
        break;
      }
      case 'toggle-filters':
        st.showFilters = !st.showFilters;
        this.renderToolbar();
        break;
      case 'clear-filters': {
        st.filters = { tagId: null, author: '', dateFrom: '', dateTo: '', download: 'all' };
        st.search = '';
        if (this.els.search) this.els.search.value = '';
        st.renderLimit = 60;
        if (st.view === 'tag') st.view = 'tags';
        this.renderAll();
        break;
      }
      case 'toggle-tag-filter': {
        const id = el.dataset.tagId;
        st.filters.tagId = st.filters.tagId === id ? null : id;
        st.renderLimit = 60;
        if (st.view === 'tag' && !st.filters.tagId) st.view = 'tags';
        this.renderAll();
        break;
      }
      case 'tag-view':
        st.view = 'tag';
        st.filters.tagId = el.dataset.tagId;
        st.renderLimit = 60;
        st.showFilters = false;
        this.renderAll();
        if (this.els.content) this.els.content.scrollTop = 0;
        break;
      case 'sync':
        st.syncMenuOpen = false;
        this.renderSyncMenu();
        this.runSync({ mode: 'incremental' });
        break;
      case 'sync-likes':
        st.syncMenuOpen = false;
        this.renderSyncMenu();
        this.runSync({ mode: 'incremental', sources: ['like'] });
        break;
      case 'sync-bookmarks':
        st.syncMenuOpen = false;
        this.renderSyncMenu();
        this.runSync({ mode: 'incremental', sources: ['bookmark'] });
        break;
      case 'sync-full':
        st.syncMenuOpen = false;
        this.renderSyncMenu();
        this.runSync({ mode: 'full', sources: [el.dataset.source || 'like'] });
        break;
      case 'sync-stop':
        st.syncMenuOpen = false;
        this.renderSyncMenu();
        st.sync.abort?.abort();
        break;
      case 'toggle-sync-menu':
        st.syncMenuOpen = !st.syncMenuOpen;
        st.accountMenuOpen = false;
        this.renderSyncMenu();
        this.renderAccountMenu();
        break;
      case 'toggle-account-menu':
        st.accountMenuOpen = !st.accountMenuOpen;
        st.syncMenuOpen = false;
        this.renderAccountMenu();
        this.renderSyncMenu();
        break;
      case 'account-switch':
        await this.switchAccount(el.dataset.accountId);
        break;
      case 'open-login':
        st.accountMenuOpen = false;
        this.renderAccountMenu();
        this.openLoginPage();
        break;
      case 'retry-detect':
      case 'settings-detect':
        st.accountMenuOpen = false;
        this.renderAccountMenu();
        await this.redetectAccount();
        break;
      case 'toggle-theme': {
        const next = this.resolvedTheme() === 'dark' ? 'light' : 'dark';
        st.settings = Settings.set({ theme: next });
        this.applyTheme();
        this.renderTopbar();
        if (st.view === 'settings') this.renderContent();
        break;
      }
      case 'set-theme':
        st.settings = Settings.set({ theme: el.dataset.theme });
        this.applyTheme();
        this.renderTopbar();
        this.renderContent();
        break;
      case 'pick-tag-color': {
        const color = el.dataset.color;
        st.tagManager.newColor = color;
        for (const sw of this.root.querySelectorAll('.xmc-swatch')) {
          sw.classList.toggle('active', sw.dataset.color === color);
        }
        break;
      }
      case 'select-all-current': {
        const items = this._currentItems.length ? this._currentItems : this.getFilteredMedia();
        for (const it of items) st.selected.add(it.media.key);
        this.saveSelection();
        this.syncSelectionUI();
        break;
      }
      case 'clear-selection':
        st.selected.clear();
        this.saveSelection();
        this.syncSelectionUI();
        break;
      case 'select-images': {
        const items = this._currentItems.length ? this._currentItems : this.getFilteredMedia();
        st.selected.clear();
        for (const it of items) if (it.media.type === 'image') st.selected.add(it.media.key);
        this.saveSelection();
        this.syncSelectionUI();
        break;
      }
      case 'select-videos': {
        const items = this._currentItems.length ? this._currentItems : this.getFilteredMedia();
        st.selected.clear();
        for (const it of items) if (it.media.type === 'video') st.selected.add(it.media.key);
        this.saveSelection();
        this.syncSelectionUI();
        break;
      }
      case 'select-tag-all': {
        const tagId = st.filters.tagId;
        if (!tagId) break;
        for (const it of this.getFilteredMedia()) {
          if (this.getMediaTagIds(it.media, it.tweet).has(tagId)) st.selected.add(it.media.key);
        }
        this.saveSelection();
        this.syncSelectionUI();
        break;
      }
      case 'batch-download':
        await this.startBatchFromSelection();
        break;
      case 'downloads-resume-interrupted': {
        const items = this.interruptedDownloadMedia();
        const entries = items.map((media) => ({ media, tweet: st.tweetByKey.get(media.tweetKey) })).filter((it) => it.tweet);
        if (!entries.length) {
          this.toast('没有可继续的下载任务', 'warning');
          break;
        }
        await this.startBatchDownload(entries, { skipDownloaded: false });
        break;
      }
      case 'load-more':
        st.renderLimit += 60;
        this.renderContent();
        break;
      case 'open-detail':
        this.openDetail(el.dataset.key);
        break;
      case 'detail-switch':
        if (st.detail) {
          st.detail = { key: el.dataset.key };
          this.renderModal();
        }
        break;
      case 'open-lightbox':
        this.openLightbox(el.dataset.key);
        break;
      case 'lightbox-close':
        this.closeLightbox();
        break;
      case 'lightbox-prev':
        this.navigateLightbox(-1);
        break;
      case 'lightbox-next':
        this.navigateLightbox(1);
        break;
      case 'lightbox-download': {
        const key = el.dataset.key || st.lightbox?.key;
        this.closeLightbox();
        if (key) await this.downloadSingle(key);
        break;
      }
      case 'modal-close':
        this.closeModal();
        break;
      case 'download-media':
        await this.downloadSingle(el.dataset.key);
        break;
      case 'select-tweet-media': {
        const tkey = el.dataset.tweetKey;
        const sibs = st.media.filter((m) => m.tweetKey === tkey);
        for (const m of sibs) st.selected.add(m.key);
        this.saveSelection();
        this.syncSelectionUI();
        this.toast(`已选择该推文 ${sibs.length} 个媒体`, 'success');
        break;
      }
      case 'open-plugin':
        this.openUrl(el.dataset.url);
        this.toast('已在新标签页打开推文；若已安装「视频下载助手」，可在页面右下角使用其面板', 'info');
        break;
      case 'open-tweet':
        this.openUrl(el.dataset.url);
        break;
      case 'copy-link':
        await this.copyText(el.dataset.url);
        break;
      case 'remove-tweet-tag': {
        if (!st.account || !st.detail) break;
        const m = st.mediaByKey.get(st.detail.key);
        if (!m) break;
        await Tags.removeTweetTag(st.account.id, m.tweetId, el.dataset.tagId);
        await this.refreshAfterDataChange();
        break;
      }
      case 'remove-media-tag': {
        if (!st.account || !st.detail) break;
        const m = st.mediaByKey.get(st.detail.key);
        if (!m) break;
        await Tags.removeMediaTag(st.account.id, m.key, el.dataset.tagId);
        await this.refreshAfterDataChange();
        break;
      }
      case 'toggle-quick-tag': {
        const scope = el.dataset.scope;
        const form = el.parentElement?.querySelector('.xmc-quick-form') || this.root.querySelector(`.xmc-quick-form[data-quick-scope="${scope}"]`);
        if (form) form.hidden = !form.hidden;
        break;
      }
      case 'quick-tag-create':
        await this.quickCreateTag(el.dataset.scope, el);
        break;
      case 'tag-create':
        await this.createTagFromForm();
        break;
      case 'tag-edit':
        st.tagManager.editingId = el.dataset.tagId;
        this.renderContent();
        break;
      case 'tag-cancel-edit':
        st.tagManager.editingId = null;
        this.renderContent();
        break;
      case 'tag-save':
        await this.saveTagEdit(el.dataset.tagId);
        break;
      case 'tag-delete':
        await this.deleteTag(el.dataset.tagId);
        break;
      case 'downloads-retry': {
        const rec = st.downloads.find((d) => String(d.id) === String(el.dataset.id));
        if (!rec) break;
        const m = st.mediaByKey.get(rec.mediaKey);
        if (!m) { this.toast('原媒体已不存在，无法重试', 'error'); break; }
        await this.startBatchDownload([{ media: m, tweet: st.tweetByKey.get(m.tweetKey) }], { skipDownloaded: false });
        break;
      }
      case 'downloads-open': {
        const rec = st.downloads.find((d) => String(d.id) === String(el.dataset.id));
        if (rec && st.mediaByKey.has(rec.mediaKey)) this.openDetail(rec.mediaKey);
        break;
      }
      case 'downloads-clear':
        if (st.account && window.confirm('确定清空当前账号的下载记录吗？（不会删除已下载的文件）')) {
          await DB.deleteByIndex('downloads', 'accountId', st.account.id);
          await this.reloadData();
          this.renderAll();
          this.toast('已清空下载记录', 'success');
        }
        break;
      case 'queue-pause':
        QueueManager.pause();
        break;
      case 'queue-resume':
        QueueManager.resume();
        break;
      case 'queue-cancel':
        QueueManager.cancel();
        break;
      case 'queue-retry': {
        const retryPromise = QueueManager.retryFailed();
        if (retryPromise) {
          retryPromise.then(async (summary) => {
            this.toast(`重试结束：累计成功 ${summary.done} · 跳过 ${summary.skipped} · 失败 ${summary.failed}`, summary.failed ? 'warning' : 'success');
            await this.reloadData();
            this.renderAll();
          }).catch((err) => {
            this.toast('重试失败：' + (err?.message || err), 'error');
          });
        }
        break;
      }
      case 'queue-toggle':
        st.view = 'downloading';
        st.queue.panelVisible = true;
        this.renderAll();
        break;
      case 'queue-close':
        st.queue.panelVisible = false;
        this.renderDownloadPanel();
        break;
      case 'settings-rediscover':
        await this.rediscoverQueryIds();
        break;
      case 'settings-learn-api':
        await this.learnApiFromPage();
        break;
      case 'settings-save-qids':
        await this.saveQueryIdOverrides();
        break;
      case 'settings-save':
        this.saveAllSettings();
        break;
      case 'settings-check-update':
        await this.checkForUpdates({ silent: false });
        break;
      case 'settings-install-update':
        this.installUpdate();
        break;
      case 'export-account':
        await this.exportData('account');
        break;
      case 'export-all':
        await this.exportData('all');
        break;
      case 'import-data':
        this.triggerImport();
        break;
      case 'clean-invalid':
        await this.cleanInvalid();
        break;
      case 'clear-account':
        await this.clearAccountData();
        break;
      default:
        console.debug('[XMC] 未处理的操作:', action);
    }
  },

  // ---------- 同步 ----------
  async runSync(opts = {}) {
    const st = this.state;
    if (st.sync.active) {
      this.toast('正在同步中，请稍候', 'warning');
      return;
    }
    if (!st.account) {
      this.toast('请先登录 X', 'error');
      return;
    }
    const currentUid = XApi.getTwidUserId();
    if (currentUid && st.account.id !== currentUid) {
      this.toast('当前浏览器登录的 X 账号与正在查看的账号不一致，无法同步。请先登录对应账号。', 'warning');
      return;
    }
    const sources = opts.sources || ['like', 'bookmark'];
    const mode = opts.mode || 'incremental';
    st.sync.active = true;
    st.sync.message = '准备同步…';
    st.sync.lastMessage = '';
    st.sync.abort = new AbortController();
    const ac = st.sync.abort;
    this.renderTopbar();
    this.renderSyncMenu();

    let totalSuccess = 0;
    let totalFailed = 0;
    let hitPageLimit = false;
    try {
      for (const source of sources) {
        if (ac.signal.aborted) break;
        const label = source === 'like' ? '点赞' : '书签';
        const maxPages = source === 'like'
          ? (Number(st.settings.likeMaxPages) || 0)
          : (Number(st.settings.bookmarkMaxPages) || 0);
        st.sync.message = maxPages > 0 ? `正在同步${label}（最多 ${maxPages} 页）…` : `正在同步${label}…`;
        this.renderTopbar();
        const collector = source === 'like' ? LikesCollector : BookmarksCollector;
        const res = await collector.sync(st.account, {
          mode,
          maxPages,
          signal: ac.signal,
          onDiscoveryProgress: (msg) => {
            st.sync.message = msg;
            this.renderTopbar();
          },
          onProgress: (p) => {
            const pageText = maxPages > 0 ? `${p.page}/${maxPages}` : String(p.page);
            st.sync.message = `${label} 第 ${pageText} 页 · 成功 ${p.success} · 失败 ${p.failed}`;
            this.renderTopbar();
          }
        });
        totalSuccess += res.success || 0;
        totalFailed += res.failed || 0;
        if (res?.partial && res.reason === 'maxPages') hitPageLimit = true;
        if (!st.account.screenName) {
          try {
            const info = await XApi.fetchAccountInfo(st.account.id, { signal: ac.signal });
            if (info.screenName) {
              st.account = { ...st.account, ...info, name: info.name || info.screenName, updatedAt: Date.now() };
              await DB.put('accounts', st.account);
            }
          } catch {}
        }
      }
      if (ac.signal.aborted) {
        st.sync.lastMessage = '同步已暂停，下次将断点续采';
        this.toast('同步已暂停，下次将断点续采', 'info');
      } else {
        st.sync.lastMessage = hitPageLimit
          ? `已按页数上限暂停 · 成功 ${totalSuccess} · 失败 ${totalFailed}，可再次同步继续`
          : `同步完成 · 成功 ${totalSuccess} · 失败 ${totalFailed}`;
        this.toast(st.sync.lastMessage, totalFailed || hitPageLimit ? 'warning' : 'success');
      }
    } catch (err) {
      console.error('[XMC] 同步失败:', err);
      if (err?.code === 'ABORTED' || err?.name === 'AbortError') {
        st.sync.lastMessage = '同步已暂停，下次将断点续采';
        this.toast('同步已暂停，下次将断点续采', 'info');
      } else if (err?.code === 'LOGIN_REQUIRED' || err?.status === 401 || err?.status === 403) {
        st.sync.lastMessage = 'X 登录已失效，请重新登录';
        st.login = { ok: false, reason: 'X 登录状态已失效，请重新登录 x.com 后再同步' };
        this.toast('X 登录已失效，请重新登录 x.com', 'error');
      } else if (err?.code === 'SYNC_BUSY') {
        st.sync.lastMessage = err.message;
        this.toast(err.message, 'warning');
      } else {
        st.sync.lastMessage = '同步失败：' + (err?.message || err);
        this.toast(st.sync.lastMessage, 'error');
      }
    } finally {
      st.sync.active = false;
      st.sync.abort = null;
      try {
        await this.reloadData();
        this.renderAll();
      } catch (err) {
        console.warn('[XMC] 同步后刷新失败', err);
      }
    }
  },

  async redetectAccount() {
    this.toast('正在检测 X 登录状态…', 'info');
    try {
      const res = await Account.detect({ force: true });
      this.state.accounts = await Account.list();
      if (res.loggedIn && res.account) {
        this.state.account = res.account;
        this.state.login = { ok: true, reason: '' };
        this.restoreSelection();
        await this.reloadData();
        this.renderAll();
        this.toast(`已识别账号 @${res.account.screenName || res.account.id}`, 'success');
      } else {
        this.state.account = null;
        this.state.login = { ok: false, reason: res.reason || '未登录 X' };
        this.renderAll();
        this.toast('未检测到 X 登录状态，请先在 x.com 登录', 'warning');
      }
    } catch (err) {
      this.toast('检测失败：' + (err?.message || err), 'error');
    }
  },

  async switchAccount(accountId) {
    const st = this.state;
    if (!accountId || st.account?.id === accountId) {
      st.accountMenuOpen = false;
      this.renderAccountMenu();
      return;
    }
    const acc = await Account.switchTo(accountId);
    if (!acc) {
      this.toast('账号不存在', 'error');
      return;
    }
    st.account = acc;
    st.accountMenuOpen = false;
    st.selected = new Set();
    st.detail = null;
    st.lightbox = null;
    st.filters = { tagId: null, author: '', dateFrom: '', dateTo: '', download: 'all' };
    st.search = '';
    if (this.els.search) this.els.search.value = '';
    st.view = 'all';
    st.sync.lastMessage = '';
    this.restoreSelection();
    await this.reloadData();
    this.renderAll();
    this.toast(`已切换到 @${acc.screenName || acc.id}`, 'success');
  },

  // ---------- 标签操作 ----------
  async createTagFromForm() {
    const input = this.$('#xmc-tag-create-name');
    const name = (input?.value || '').trim();
    if (!name) {
      this.toast('请输入标签名称', 'warning');
      return;
    }
    try {
      const tag = await Tags.create({ name, color: this.state.tagManager.newColor });
      await this.reloadData();
      this.renderAll();
      this.toast(`已创建标签「${tag.name}」`, 'success');
    } catch (err) {
      this.toast(err?.message || '创建失败', 'error');
    }
  },

  async saveTagEdit(tagId) {
    const row = this.root.querySelector(`[data-tag-row="${tagId}"]`);
    if (!row) return;
    const nameInput = row.querySelector('[data-role="tag-edit-name"]');
    const colorInput = row.querySelector('[data-role="tag-edit-color"]');
    try {
      await Tags.update(tagId, { name: nameInput?.value || '', color: colorInput?.value || undefined });
      this.state.tagManager.editingId = null;
      await this.reloadData();
      this.renderAll();
      this.toast('标签已更新', 'success');
    } catch (err) {
      this.toast(err?.message || '更新失败', 'error');
    }
  },

  async deleteTag(tagId) {
    const tag = this.state.tagById.get(tagId);
    if (!tag) return;
    if (!window.confirm(`确定删除标签「${tag.name}」吗？\n关联的推文和媒体不会被删除，只会移除这个标签。`)) return;
    try {
      await Tags.remove(tagId);
      if (this.state.filters.tagId === tagId) {
        this.state.filters.tagId = null;
        if (this.state.view === 'tag') this.state.view = 'tags';
      }
      await this.reloadData();
      this.renderAll();
      this.toast(`已删除标签「${tag.name}」`, 'success');
    } catch (err) {
      this.toast(err?.message || '删除失败', 'error');
    }
  },

  async quickCreateTag(scope, button) {
    const form = button.closest('.xmc-quick-form');
    const nameInput = form?.querySelector('[data-role="quick-tag-name"]');
    const colorInput = form?.querySelector('[data-role="quick-tag-color"]');
    const name = (nameInput?.value || '').trim();
    if (!name) {
      this.toast('请输入标签名称', 'warning');
      return;
    }
    if (!this.state.account || !this.state.detail) return;
    const m = this.state.mediaByKey.get(this.state.detail.key);
    if (!m) return;
    try {
      let tag = this.state.tags.find((t) => t.name.toLowerCase() === name.toLowerCase());
      if (!tag) tag = await Tags.create({ name, color: colorInput?.value || Tags.colors[0] });
      if (scope === 'tweet') await Tags.addTweetTag(this.state.account.id, m.tweetId, tag.id);
      else await Tags.addMediaTag(this.state.account.id, m.key, m.tweetId, tag.id);
      await this.refreshAfterDataChange();
      this.toast(`已添加标签「${tag.name}」`, 'success');
    } catch (err) {
      this.toast(err?.message || '添加失败', 'error');
    }
  },

  // ---------- 设置操作 ----------
  async rediscoverQueryIds() {
    this.toast('正在重新发现 X 接口参数…', 'info');
    try {
      KV.remove('queryIds');
      const found = await XApi.discoverQueryIds({
        onProgress: (msg) => {
          this.state.sync.message = msg;
          this.renderTopbar();
        }
      });
      const names = Object.keys(found || {});
      this.toast(
        names.length ? `已发现接口：${names.join(', ')}` : '未从 X 前端脚本中发现接口，将使用页面请求学习与内置候选',
        names.length ? 'success' : 'warning'
      );
      if (this.state.view === 'settings') this.renderContent();
    } catch (err) {
      this.toast('发现失败：' + (err?.message || err), 'error');
    }
  },

  async learnApiFromPage() {
    if (!this.state.account) {
      this.toast('请先登录 X', 'error');
      return;
    }
    this.toast('正在打开 X 页面学习最新接口（会短暂打开后台标签页）…', 'info');
    const results = {};
    for (const op of ['Likes', 'Bookmarks']) {
      try {
        this.state.sync.message = `正在学习 ${op} 接口…`;
        this.renderTopbar();
        results[op] = await XApi.learnQueryIdFromPage(op, {
          account: this.state.account,
          onProgress: (msg) => {
            this.state.sync.message = msg;
            this.renderTopbar();
          }
        });
      } catch (err) {
        results[op] = false;
        console.warn('[XMC] 学习接口失败:', op, err?.message || err);
      }
    }
    const okOps = Object.keys(results).filter((k) => results[k]);
    if (okOps.length) {
      this.toast(`接口学习完成：${okOps.join('、')} 已更新，请重新同步`, 'success');
    } else {
      const diag = XApi._lastLearnDiag;
      const dbg = diag?.debug || {};
      this.toast(
        `未能自动学习接口：${diag?.opened ? '学习页已打开' : '学习页未能打开'}${dbg.requests ? `，页面共 ${dbg.requests} 个 GraphQL 请求` : '，未捕获到 GraphQL 请求'}。请手动打开一次喜欢/书签页面后重试`,
        'warning'
      );
    }
    if (this.state.view === 'settings') this.renderContent();
  },

  collectSettingsFromForm() {
    const root = this.root;
    if (!root) return null;
    const pageSizeEl = root.querySelector('[data-role="setting-page-size"]');
    if (!pageSizeEl) return null;
    const num = (sel, fallback, min, max) => {
      const el = root.querySelector(sel);
      const raw = el ? Number(el.value) : fallback;
      const n = Number.isFinite(raw) ? Math.round(raw) : fallback;
      return Math.max(min, Math.min(max, n));
    };
    const checked = (sel, fallback) => {
      const el = root.querySelector(sel);
      return el ? !!el.checked : fallback;
    };
    const queryIds = {};
    for (const input of root.querySelectorAll('[data-role="qid-input"]')) {
      const op = input.dataset.op;
      const val = (input.value || '').trim();
      if (op && val) queryIds[op] = val;
    }
    const concurrencyEl = root.querySelector('[data-role="setting-concurrency"]');
    return {
      pageSize: num('[data-role="setting-page-size"]', 20, 5, 100),
      likeMaxPages: num('[data-role="setting-like-pages"]', 0, 0, 1000),
      bookmarkMaxPages: num('[data-role="setting-bookmark-pages"]', 0, 0, 1000),
      concurrency: Math.max(1, Math.min(4, Number(concurrencyEl?.value) || 2)),
      skipDownloaded: checked('[data-role="setting-skip-downloaded"]', true),
      refreshVideoUrls: checked('[data-role="setting-refresh-video"]', true),
      passiveCapture: checked('[data-role="setting-passive"]', true),
      queryIds
    };
  },

  persistQueryIdInputs() {
    const patch = this.collectSettingsFromForm();
    if (!patch) return;
    this.state.settings = Settings.set({ queryIds: patch.queryIds });
  },

  saveAllSettings(options = {}) {
    const patch = this.collectSettingsFromForm();
    if (!patch) {
      if (!options.silent) this.toast('当前不在设置页，无法保存', 'warning');
      return false;
    }
    const next = Settings.set(patch);
    this.state.settings = next;
    const stored = KV.get('settings', null);
    const ok = !!(next && next._saved !== false && stored && typeof stored === 'object');
    if (!options.keepFocus) {
      const pageSizeEl = this.root.querySelector('[data-role="setting-page-size"]');
      const likeEl = this.root.querySelector('[data-role="setting-like-pages"]');
      const bookmarkEl = this.root.querySelector('[data-role="setting-bookmark-pages"]');
      if (pageSizeEl) pageSizeEl.value = String(next.pageSize);
      if (likeEl) likeEl.value = String(next.likeMaxPages);
      if (bookmarkEl) bookmarkEl.value = String(next.bookmarkMaxPages);
    }
    if (!options.silent) {
      this.toast(ok ? '设置已保存' : '设置保存失败，请检查脚本存储权限', ok ? 'success' : 'error');
    }
    return ok;
  },

  async saveQueryIdOverrides() {
    this.persistQueryIdInputs();
    this.toast('已保存 queryId 覆盖值', 'success');
  },

  async checkForUpdates(options = {}) {
    const silent = !!options.silent;
    if (typeof Updater === 'undefined') {
      if (!silent) this.toast('当前环境不支持检查更新', 'warning');
      return null;
    }
    if (silent) {
      const last = Number(KV.get('lastUpdateCheck', 0)) || 0;
      if (Date.now() - last < 6 * 60 * 60 * 1000) return this.state.update;
    }
    this.state.update = {
      ...(this.state.update || {}),
      checking: true,
      error: '',
      current: Updater.currentVersion()
    };
    if (!silent && this.state.view === 'settings') this.renderContent();
    try {
      const result = await Updater.check();
      this.state.update = {
        checking: false,
        current: result.current,
        latest: result.latest,
        hasUpdate: result.hasUpdate,
        error: '',
        checkedAt: Date.now()
      };
      KV.set('lastUpdateCheck', Date.now());
      if (result.hasUpdate) {
        this.toast(`发现新版本 ${result.latest}，可在设置中安装更新`, 'info');
        try {
          if (typeof GM_notification === 'function') {
            GM_notification({
              title: '路南X助手 有新版本',
              text: `当前 ${result.current}，最新 ${result.latest}。打开管理器设置即可更新。`,
              timeout: 8000
            });
          }
        } catch {}
      } else if (!silent) {
        this.toast(`已是最新版本 ${result.current}`, 'success');
      }
    } catch (err) {
      this.state.update = {
        ...(this.state.update || {}),
        checking: false,
        error: err?.message || '检查更新失败',
        checkedAt: Date.now()
      };
      if (!silent) this.toast('检查更新失败：' + (err?.message || err), 'error');
    }
    if (this.state.view === 'settings') this.renderContent();
    return this.state.update;
  },

  installUpdate() {
    if (typeof Updater === 'undefined' || !Updater.openInstallPage()) {
      this.toast('无法打开更新地址', 'error');
      return;
    }
    this.toast('已打开更新地址，请在脚本管理器中确认安装', 'info');
  },

  async exportData(scope) {
    try {
      const data = await Storage.exportData(scope === 'all' ? 'all' : 'account', this.state.account?.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const name = scope === 'all' ? 'all' : (this.state.account?.screenName || this.state.account?.id || 'account');
      const filename = `x-media-collector-${name}-${new Date().toISOString().slice(0, 10)}.json`;
      PluginBridge.saveBlob(blob, filename);
      this.toast('已导出 JSON 备份', 'success');
    } catch (err) {
      this.toast('导出失败：' + (err?.message || err), 'error');
    }
  },

  triggerImport() {
    const input = this.root.querySelector('[data-role="import-file"]');
    if (input) input.click();
  },

  async handleImportFile(file) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || data.format !== 'xmc-backup') {
        this.toast('不是有效的 路南X助手 备份文件', 'error');
        return;
      }
      if (!window.confirm(`确定导入备份「${file.name}」吗？\n将按主键合并到本地数据，不会删除现有收藏。`)) return;
      const report = await Storage.importData(data, { merge: true });
      this.toast(`导入完成：推文 ${report.tweets || 0}，媒体 ${report.media || 0}，标签 ${report.tags || 0}`, 'success');
      this.state.accounts = await Account.list();
      const cur = await Account.getCurrent();
      if (cur) this.state.account = cur;
      await this.reloadData();
      this.renderAll();
    } catch (err) {
      this.toast('导入失败：' + (err?.message || err), 'error');
    }
  },

  async cleanInvalid() {
    if (!this.state.account) return;
    try {
      const res = await Storage.cleanInvalid(this.state.account.id);
      await this.reloadData();
      this.renderAll();
      this.toast(`清理完成：失效媒体 ${res.media}，失效关系 ${res.tweetTags + res.mediaTags}，重置状态 ${res.staleStatus}`, 'success');
    } catch (err) {
      this.toast('清理失败：' + (err?.message || err), 'error');
    }
  },

  async clearAccountData() {
    if (!this.state.account) return;
    const label = this.state.account.screenName || this.state.account.id;
    if (!window.confirm(`确定清空账号 @${label} 的本地收藏数据吗？\n将删除该账号的推文、媒体、标签关系、下载记录与同步进度（标签本身保留）。此操作不可恢复。`)) return;
    try {
      await Storage.clearAccount(this.state.account.id);
      this.state.selected.clear();
      this.state.detail = null;
      this.state.lightbox = null;
      this.saveSelection();
      await this.reloadData();
      this.renderAll();
      this.toast('已清空当前账号的本地数据', 'success');
    } catch (err) {
      this.toast('清空失败：' + (err?.message || err), 'error');
    }
  },

  renderAll() {
    this.renderNav();
    this.renderTopbar();
    this.renderAccountMenu();
    this.renderSyncMenu();
    this.renderToolbar();
    this.renderContent();
    this.renderSelectionBar();
    this.renderDownloadPanel();
    this.renderModal();
  }
};
