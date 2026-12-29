// ==UserScript==
// @name         路南X助手
// @namespace    https://github.com/guanyisheng/x-video-collection-batch-download
// @version      1.1.0
// @description  路南X助手：整理 X 点赞与书签中的图片、视频、GIF，支持搜索、标签和批量下载。
// @author       guanyisheng
// @license      MIT
// @icon         https://raw.githubusercontent.com/guanyisheng/x-video-collection-batch-download/main/assets/logo.png
// @homepageURL  https://github.com/guanyisheng/x-video-collection-batch-download
// @supportURL   https://github.com/guanyisheng/x-video-collection-batch-download/issues
// @updateURL    https://raw.githubusercontent.com/guanyisheng/x-video-collection-batch-download/main/dist/x-media-collector.meta.js
// @downloadURL  https://raw.githubusercontent.com/guanyisheng/x-video-collection-batch-download/main/dist/x-media-collector.user.js
// @match        *://x.com/*
// @match        *://*.x.com/*
// @match        *://twitter.com/*
// @match        *://*.twitter.com/*
// @connect      x.com
// @connect      api.x.com
// @connect      twitter.com
// @connect      api.twitter.com
// @connect      abs.twimg.com
// @connect      pbs.twimg.com
// @connect      video.twimg.com
// @connect      twimg.com
// @connect      github.com
// @connect      raw.githubusercontent.com
// @connect      *
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_openInTab
// @grant        GM_notification
// @grant        GM_info
// @grant        unsafeWindow
// @run-at       document-start
// ==/UserScript==

/* ============================================================
 * 路南X助手 v1.1.0
 * 单文件构建产物 — 由 build.mjs 自动生成，请修改 src/ 后重新构建
 * 下载引擎：移植自「视频下载助手 - 多平台 v0.2.10」(MIT, Makoto)
 * 数据存储：浏览器本地 IndexedDB（数据库 x-media-collector）
 * ============================================================ */
(function () {
'use strict';
const XMC_BUILD = {"version":"1.1.0","updateURL":"https://raw.githubusercontent.com/guanyisheng/x-video-collection-batch-download/main/dist/x-media-collector.meta.js","downloadURL":"https://raw.githubusercontent.com/guanyisheng/x-video-collection-batch-download/main/dist/x-media-collector.user.js","homepageURL":"https://github.com/guanyisheng/x-video-collection-batch-download"};

// ==================== core/database.js ====================
// ============================================================
// core/database.js — IndexedDB 封装与表结构
// ============================================================

const DB_NAME = 'x-media-collector';
const DB_VERSION = 1;

const STORE_SCHEMA = {
  accounts: {
    keyPath: 'id',
    indexes: [['screenName', 'screenName', { unique: false }]]
  },
  tweets: {
    keyPath: 'key',
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['tweetId', 'tweetId', { unique: false }],
      ['createdAt', 'createdAt', { unique: false }],
      ['authorScreenName', 'authorScreenName', { unique: false }]
    ]
  },
  media: {
    keyPath: 'key',
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['tweetKey', 'tweetKey', { unique: false }],
      ['tweetId', 'tweetId', { unique: false }],
      ['type', 'type', { unique: false }],
      ['downloadStatus', 'downloadStatus', { unique: false }]
    ]
  },
  tags: {
    keyPath: 'id',
    indexes: [['name', 'name', { unique: true }]]
  },
  tweet_tags: {
    keyPath: 'key',
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['tweetId', 'tweetId', { unique: false }],
      ['tagId', 'tagId', { unique: false }]
    ]
  },
  media_tags: {
    keyPath: 'key',
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['mediaKey', 'mediaKey', { unique: false }],
      ['tweetId', 'tweetId', { unique: false }],
      ['tagId', 'tagId', { unique: false }]
    ]
  },
  downloads: {
    keyPath: 'id',
    autoIncrement: true,
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['mediaKey', 'mediaKey', { unique: false }],
      ['startedAt', 'startedAt', { unique: false }]
    ]
  },
  sync_state: {
    keyPath: 'key',
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['source', 'source', { unique: false }]
    ]
  }
};

const DB = {
  _db: null,
  _openPromise: null,

  open() {
    if (this._db) return Promise.resolve(this._db);
    if (this._openPromise) return this._openPromise;
    this._openPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('当前环境不支持 IndexedDB'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = req.result;
        for (const [name, schema] of Object.entries(STORE_SCHEMA)) {
          let store;
          if (!db.objectStoreNames.contains(name)) {
            store = db.createObjectStore(name, {
              keyPath: schema.keyPath,
              autoIncrement: !!schema.autoIncrement
            });
          } else {
            store = req.transaction.objectStore(name);
          }
          for (const [idxName, idxKey, opts] of schema.indexes) {
            if (!store.indexNames.contains(idxName)) {
              store.createIndex(idxName, idxKey, opts);
            }
          }
        }
      };
      req.onsuccess = () => {
        this._db = req.result;
        this._db.onversionchange = () => {
          try { this._db.close(); } catch {}
          this._db = null;
          this._openPromise = null;
        };
        resolve(this._db);
      };
      req.onerror = () => {
        this._openPromise = null;
        reject(req.error || new Error('IndexedDB 打开失败'));
      };
      req.onblocked = () => {
        reject(new Error('IndexedDB 被其他标签页占用，请关闭旧的收藏管理器标签页后重试'));
      };
    });
    return this._openPromise;
  },

  async _store(storeName, mode = 'readonly') {
    const db = await this.open();
    const tx = db.transaction(storeName, mode);
    return { tx, store: tx.objectStore(storeName) };
  },

  _req(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },

  async get(storeName, key) {
    const { store } = await this._store(storeName);
    return this._req(store.get(key));
  },

  async put(storeName, value) {
    const { tx, store } = await this._store(storeName, 'readwrite');
    const result = await this._req(store.put(value));
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
    return result;
  },

  async bulkPut(storeName, values) {
    if (!values || !values.length) return 0;
    const { tx, store } = await this._store(storeName, 'readwrite');
    for (const v of values) store.put(v);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
    return values.length;
  },

  async del(storeName, key) {
    const { tx, store } = await this._store(storeName, 'readwrite');
    store.delete(key);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
  },

  async bulkDel(storeName, keys) {
    if (!keys || !keys.length) return 0;
    const { tx, store } = await this._store(storeName, 'readwrite');
    for (const k of keys) store.delete(k);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
    return keys.length;
  },

  async clear(storeName) {
    const { tx, store } = await this._store(storeName, 'readwrite');
    store.clear();
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
  },

  async getAll(storeName) {
    const { store } = await this._store(storeName);
    return this._req(store.getAll());
  },

  async getAllByIndex(storeName, indexName, query) {
    const { store } = await this._store(storeName);
    const index = store.index(indexName);
    return this._req(index.getAll(query));
  },

  async countByIndex(storeName, indexName, query) {
    const { store } = await this._store(storeName);
    const index = store.index(indexName);
    return this._req(index.count(query));
  },

  async deleteByIndex(storeName, indexName, query) {
    const { tx, store } = await this._store(storeName, 'readwrite');
    const index = store.index(indexName);
    const req = index.openCursor(query);
    await new Promise((resolve, reject) => {
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
  }
};

// 轻量 KV：优先脚本管理器存储，其次页面 localStorage。
// 用户脚本沙箱里的 localStorage 在部分环境下刷新后会丢，设置必须落到 GM 存储。
const KV = {
  prefix: 'xmc:',
  _parse(raw, fallback = null) {
    if (raw == null || raw === '') return fallback;
    if (typeof raw !== 'string') return raw;
    try { return JSON.parse(raw); } catch { return fallback; }
  },
  _gmGet(fullKey) {
    try {
      if (typeof GM_getValue !== 'function') return undefined;
      const val = GM_getValue(fullKey, undefined);
      return val === undefined ? undefined : val;
    } catch {
      return undefined;
    }
  },
  _gmSet(fullKey, raw) {
    try {
      if (typeof GM_setValue !== 'function') return false;
      GM_setValue(fullKey, raw);
      return true;
    } catch {
      return false;
    }
  },
  _gmDel(fullKey) {
    try {
      if (typeof GM_deleteValue === 'function') GM_deleteValue(fullKey);
      else if (typeof GM_setValue === 'function') GM_setValue(fullKey, undefined);
    } catch {}
  },
  get(key, fallback = null) {
    const fullKey = this.prefix + key;
    const gmRaw = this._gmGet(fullKey);
    if (gmRaw !== undefined) return this._parse(gmRaw, fallback);
    try {
      const raw = localStorage.getItem(fullKey);
      if (raw == null) return fallback;
      const parsed = this._parse(raw, fallback);
      this._gmSet(fullKey, raw);
      return parsed;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    const fullKey = this.prefix + key;
    let raw;
    try { raw = JSON.stringify(value); } catch { return false; }
    const gmOk = this._gmSet(fullKey, raw);
    let lsOk = false;
    try {
      localStorage.setItem(fullKey, raw);
      lsOk = true;
    } catch {}
    return gmOk || lsOk;
  },
  remove(key) {
    const fullKey = this.prefix + key;
    this._gmDel(fullKey);
    try { localStorage.removeItem(fullKey); } catch {}
  }
};


// ==================== core/message.js ====================
// ============================================================
// core/message.js — 跨标签页消息总线
// ============================================================

const Bus = {
  _channel: null,
  _listeners: new Map(),

  _ensure() {
    if (this._channel) return;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this._channel = new BroadcastChannel('xmc-events');
        this._channel.onmessage = (event) => {
          const msg = event.data;
          if (!msg || !msg.type) return;
          this._dispatch(msg.type, msg.payload, false);
        };
      } catch {
        this._channel = null;
      }
    }
  },

  _dispatch(type, payload, local) {
    const list = this._listeners.get(type);
    if (list) {
      for (const fn of Array.from(list)) {
        try { fn(payload, local); } catch (err) { console.warn('[XMC] listener error', err); }
      }
    }
    const wildcard = this._listeners.get('*');
    if (wildcard) {
      for (const fn of Array.from(wildcard)) {
        try { fn({ type, payload }, local); } catch {}
      }
    }
  },

  emit(type, payload = null) {
    this._ensure();
    this._dispatch(type, payload, true);
    if (this._channel) {
      try { this._channel.postMessage({ type, payload }); } catch {}
    }
  },

  on(type, fn) {
    this._ensure();
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
    return () => this._listeners.get(type)?.delete(fn);
  }
};


// ==================== core/storage.js ====================
// ============================================================
// core/storage.js — 设置与数据导入导出 / 备份 / 清理
// ============================================================

const Settings = {
  defaults: {
    theme: 'dark',            // dark | light | system
    pageSize: 20,             // 每次 GraphQL 请求的推文数
    maxPages: 0,              // 兼容旧设置：单次同步最大页数，0 = 不限制
    likeMaxPages: 0,          // 点赞单次同步页数，0 = 不限制
    bookmarkMaxPages: 0,      // 书签单次同步页数，0 = 不限制
    concurrency: 2,           // 下载并发数 1-4
    skipDownloaded: true,     // 跳过已下载
    refreshVideoUrls: true,   // 下载视频前刷新直链
    passiveCapture: true,     // 浏览 X 时被动捕获时间线响应
    queryIds: {}              // 用户手动覆盖的 queryId
  },
  _cache: null,

  get(force = false) {
    if (this._cache && !force) return this._cache;
    const savedRaw = KV.get('settings', {}) || {};
    const saved = savedRaw && typeof savedRaw === 'object' ? savedRaw : {};
    const legacyPages = Math.max(0, Math.min(1000, Math.round(Number(saved.maxPages) || 0)));
    const likeMaxPages = saved.likeMaxPages == null ? legacyPages : Math.max(0, Math.min(1000, Math.round(Number(saved.likeMaxPages) || 0)));
    const bookmarkMaxPages = saved.bookmarkMaxPages == null ? legacyPages : Math.max(0, Math.min(1000, Math.round(Number(saved.bookmarkMaxPages) || 0)));
    this._cache = {
      ...this.defaults,
      ...saved,
      pageSize: Math.max(5, Math.min(100, Math.round(Number(saved.pageSize) || this.defaults.pageSize))),
      likeMaxPages,
      bookmarkMaxPages,
      concurrency: Math.max(1, Math.min(4, Math.round(Number(saved.concurrency) || this.defaults.concurrency))),
      skipDownloaded: saved.skipDownloaded !== false,
      refreshVideoUrls: saved.refreshVideoUrls !== false,
      passiveCapture: saved.passiveCapture !== false,
      queryIds: { ...(saved.queryIds || {}) }
    };
    return this._cache;
  },

  set(patch = {}) {
    const next = { ...this.get(), ...patch };
    if (patch.queryIds) next.queryIds = { ...patch.queryIds };
    delete next._saved;
    this._cache = next;
    const ok = KV.set('settings', next);
    Bus.emit('settings-changed', next);
    return { ...next, _saved: ok };
  },

  reset() {
    this._cache = null;
    KV.remove('settings');
    Bus.emit('settings-changed', this.get(true));
  }
};

const Storage = {
  async _byAccount(storeName, accountId) {
    const all = await DB.getAll(storeName);
    return all.filter((r) => r && r.accountId === accountId);
  },

  async exportData(scope = 'account', accountId = null) {
    const data = {
      format: 'xmc-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      scope,
      accounts: [],
      tweets: [],
      media: [],
      tags: [],
      tweet_tags: [],
      media_tags: [],
      downloads: [],
      sync_state: []
    };
    const stores = ['accounts', 'tweets', 'media', 'tags', 'tweet_tags', 'media_tags', 'downloads', 'sync_state'];
    if (scope === 'all' || !accountId) {
      for (const s of stores) data[s] = await DB.getAll(s);
      return data;
    }
    data.accounts = (await DB.getAll('accounts')).filter((a) => a.id === accountId);
    data.tags = await DB.getAll('tags');
    for (const s of ['tweets', 'media', 'tweet_tags', 'media_tags', 'downloads', 'sync_state']) {
      data[s] = await this._byAccount(s, accountId);
    }
    return data;
  },

  async importData(data, { merge = true } = {}) {
    if (!data || data.format !== 'xmc-backup') {
      throw new Error('不是有效的 路南X助手 备份文件');
    }
    const allowed = ['accounts', 'tweets', 'media', 'tags', 'tweet_tags', 'media_tags', 'downloads', 'sync_state'];
    const report = {};
    for (const storeName of allowed) {
      const rows = Array.isArray(data[storeName]) ? data[storeName] : [];
      if (!rows.length) { report[storeName] = 0; continue; }
      if (!merge) await DB.clear(storeName);
      const toPut = [];
      for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const copy = { ...row };
        if (storeName === 'downloads') {
          // 合并导入时去掉自增 id，避免覆盖本地记录；清空导入时保留原 id
          if (merge) delete copy.id;
          else if (copy.id === undefined) delete copy.id;
        }
        toPut.push(copy);
      }
      if (toPut.length) await DB.bulkPut(storeName, toPut);
      report[storeName] = toPut.length;
    }
    return report;
  },

  async cleanInvalid(accountId) {
    const result = { media: 0, tweetTags: 0, mediaTags: 0, downloads: 0, staleStatus: 0 };
    const tweets = await this._byAccount('tweets', accountId);
    const tweetKeys = new Set(tweets.map((t) => t.key));
    const media = await this._byAccount('media', accountId);
    const mediaKeys = new Set(media.map((m) => m.key));

    const badMedia = media.filter((m) => !tweetKeys.has(m.tweetKey));
    if (badMedia.length) {
      await DB.bulkDel('media', badMedia.map((m) => m.key));
      result.media = badMedia.length;
    }

    const tweetTags = await this._byAccount('tweet_tags', accountId);
    const badTweetTags = tweetTags.filter((r) => !tweetKeys.has(`${accountId}:${r.tweetId}`));
    if (badTweetTags.length) {
      await DB.bulkDel('tweet_tags', badTweetTags.map((r) => r.key));
      result.tweetTags = badTweetTags.length;
    }

    const mediaTags = await this._byAccount('media_tags', accountId);
    const badMediaTags = mediaTags.filter((r) => !mediaKeys.has(r.mediaKey));
    if (badMediaTags.length) {
      await DB.bulkDel('media_tags', badMediaTags.map((r) => r.key));
      result.mediaTags = badMediaTags.length;
    }

    const stale = media.filter((m) => m.downloadStatus === 'downloading' || m.downloadStatus === 'queued');
    for (const m of stale) {
      m.downloadStatus = m.downloadedAt ? 'done' : 'idle';
      m.error = null;
      m.updatedAt = Date.now();
    }
    if (stale.length) {
      await DB.bulkPut('media', stale);
      result.staleStatus = stale.length;
    }
    return result;
  },

  async clearAccount(accountId) {
    for (const storeName of ['tweets', 'media', 'tweet_tags', 'media_tags', 'downloads', 'sync_state']) {
      await DB.deleteByIndex(storeName, 'accountId', accountId);
    }
  }
};


// ==================== media/parser.js ====================
// ============================================================
// media/parser.js — 从 X 推文结果中解析文本、作者与媒体
// ============================================================

function xmcWithName(url, name) {
  if (!url) return '';
  try {
    const u = new URL(url);
    u.searchParams.set('name', name);
    return u.href;
  } catch {
    return url + (url.includes('?') ? '&' : '?') + 'name=' + name;
  }
}

function xmcUpgradeAvatar(url) {
  if (!url) return '';
  return url.replace(/_normal(\.\w+)$/i, '_400x400$1');
}

function xmcCanonicalMediaUrl(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    return (u.origin + u.pathname).replace(/\.(jpg|jpeg|png|webp|mp4)$/i, '');
  } catch {
    return String(url).split('#')[0].split('?')[0].replace(/\.(jpg|jpeg|png|webp|mp4)$/i, '');
  }
}

function xmcMediaIdentity(media) {
  const blob = [
    media?.url || '',
    media?.thumbUrl || '',
    ...(Array.isArray(media?.backupUrls) ? media.backupUrls : [])
  ].join(' ');
  const video = blob.match(/(?:amplify_video|ext_tw_video|tweet_video)(?:_thumb)?\/(\d{6,})/);
  if (video) return 'video:' + video[1];
  const photo = blob.match(/pbs\.twimg\.com\/media\/([A-Za-z0-9_-]+)/i);
  if (photo) return 'photo:' + photo[1];
  const id = String(media?.mediaId || '');
  if (/^\d{8,}$/.test(id)) return 'id:' + id;
  const canon = xmcCanonicalMediaUrl(media?.url || media?.thumbUrl || '');
  if (canon) return 'url:' + canon;
  return 'key:' + String(media?.key || id || '');
}

function xmcDedupeMediaList(list) {
  const out = [];
  const seen = new Set();
  for (const item of list || []) {
    if (!item) continue;
    const ident = xmcMediaIdentity(item);
    if (ident && seen.has(ident)) continue;
    if (ident) seen.add(ident);
    const id = String(item.mediaId || '');
    if (id && seen.has('mediaId:' + id)) continue;
    if (id) seen.add('mediaId:' + id);
    out.push(item);
  }
  return out;
}

function xmcInferExtension(url, fallback = 'jpg') {
  if (!url) return fallback;
  try {
    const u = new URL(url);
    const fmt = u.searchParams.get('format');
    if (fmt) return fmt.toLowerCase();
    const m = u.pathname.match(/\.([a-zA-Z0-9]{2,5})$/);
    if (m) return m[1].toLowerCase();
  } catch {}
  const m2 = String(url).split('#')[0].split('?')[0].match(/\.([a-zA-Z0-9]{2,5})$/);
  return m2 ? m2[1].toLowerCase() : fallback;
}

const MediaParser = {
  unwrapTweetResult(result) {
    let r = result;
    let guard = 0;
    while (r && guard++ < 5) {
      if (r.__typename === 'TweetWithVisibilityResults' && r.tweet) {
        r = r.tweet;
        continue;
      }
      if (r.tweet_results && r.tweet_results.result) {
        r = r.tweet_results.result;
        continue;
      }
      if (r.result && (r.result.rest_id || r.result.legacy || r.result.details || r.result.media_entities2)) {
        r = r.result;
        continue;
      }
      break;
    }
    return r;
  },

  parseMediaItem(m, index, ctx) {
    if (!m) return null;
    const type = m.type;
    const mediaKeyId = String(m.media_key || '').replace(/^\d+_/, '');
    const mediaId = String(m.id_str || m.id || mediaKeyId || `${ctx.tweetId}:${index}`);

    if (type === 'photo') {
      const base = m.media_url_https || m.media_url;
      if (!base) return null;
      const orig = xmcWithName(base, 'orig');
      const thumb = xmcWithName(base, 'small');
      const info = m.original_info || m.sizes?.large || {};
      return {
        mediaId,
        index,
        type: 'image',
        thumbUrl: thumb,
        url: orig,
        backupUrls: [],
        width: Number(info.width) || null,
        height: Number(info.height) || null,
        duration: null,
        animated: false
      };
    }

    if (type === 'video' || type === 'animated_gif') {
      const variants = (m.video_info?.variants || [])
        .filter((v) => v && v.content_type === 'video/mp4' && v.url)
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
      if (!variants.length) return null;
      const best = variants[0].url;
      const animated = type === 'animated_gif' || /\/tweet_video\//.test(best);
      const info = m.original_info || {};
      let width = Number(info.width) || null;
      let height = Number(info.height) || null;
      const ar = m.video_info?.aspect_ratio;
      if ((!width || !height) && Array.isArray(ar) && ar.length === 2 && ar[0] && ar[1]) {
        height = 720;
        width = Math.round((720 * ar[0]) / ar[1]);
      }
      if (!width && m.sizes?.large) {
        width = m.sizes.large.w || null;
        height = m.sizes.large.h || null;
      }
      return {
        mediaId,
        index,
        type: animated ? 'gif' : 'video',
        thumbUrl: m.media_url_https ? xmcWithName(m.media_url_https, 'small') : '',
        url: best,
        backupUrls: variants.slice(1).map((v) => v.url),
        width,
        height,
        duration: m.video_info?.duration_millis ? m.video_info.duration_millis / 1000 : null,
        animated
      };
    }
    return null;
  },

  _tweetLegacy(result) {
    return result?.legacy && typeof result.legacy === 'object' ? result.legacy : {};
  },

  _tweetUser(result) {
    return result?.core?.user_results?.result
      || result?.user_results?.result
      || result?.author_results?.result
      || {};
  },

  retweetResult(result) {
    const r = result || {};
    const legacy = this._tweetLegacy(r);
    return r.retweeted_post_results?.result
      || r.retweeted_tweet_results?.result
      || r.retweeted_status_results?.result
      || r.retweeted_status_result?.result
      || legacy.retweeted_status_result?.result
      || legacy.retweeted_tweet_results?.result
      || null;
  },

  mediaListFromTweet(tweet) {
    const legacy = this._tweetLegacy(tweet);
    const lists = [
      tweet?.media_entities2,
      legacy.media_entities2,
      legacy.extended_entities?.media,
      tweet?.extended_entities?.media,
      legacy.entities?.media,
      tweet?.entities?.media
    ];
    const merged = [];
    for (const list of lists) {
      if (Array.isArray(list) && list.length) merged.push(...list);
    }
    return merged;
  },

  extractMedia(result) {
    const r = this.unwrapTweetResult(result);
    if (!r) return [];
    let contentResult = r;
    const rt = this.retweetResult(r);
    if (rt) {
      const rtu = this.unwrapTweetResult(rt);
      if (rtu) contentResult = rtu;
    }
    const tweetId = String(contentResult.rest_id || contentResult.id_str || r.rest_id || '');
    const ctx = { tweetId };
    const parsed = this.mediaListFromTweet(contentResult)
      .map((m, i) => this.parseMediaItem(m, i, ctx))
      .filter(Boolean);
    return xmcDedupeMediaList(parsed);
  },

  parseTweetResult(input) {
    let r = this.unwrapTweetResult(input);
    if (!r || (!r.legacy && !r.details && !r.rest_id && !r.media_entities2)) return null;

    let contentResult = r;
    const rt = this.retweetResult(r);
    if (rt) {
      const rtu = this.unwrapTweetResult(rt);
      if (rtu) contentResult = rtu;
    }

    const legacy = this._tweetLegacy(contentResult);
    const details = contentResult.details || {};
    const counts = contentResult.counts || {};
    const tweetId = String(contentResult.rest_id || contentResult.id_str || r.rest_id || '');
    if (!tweetId) return null;

    const userRes = this._tweetUser(contentResult) || this._tweetUser(r) || {};
    const ul = userRes.legacy || {};
    const uc = userRes.core || {};
    const author = {
      id: String(userRes.rest_id || ul.id_str || ''),
      name: uc.name || ul.name || '',
      screenName: uc.screen_name || ul.screen_name || '',
      avatar: xmcUpgradeAvatar(userRes.avatar?.image_url || ul.profile_image_url_https || '')
    };

    let text = contentResult.note_tweet?.note_tweet_results?.result?.text
      || details.full_text
      || legacy.full_text
      || '';
    text = text.replace(/https:\/\/t\.co\/\w+\s*$/g, '').trim();

    let createdAt = Date.parse(legacy.created_at || details.created_at || '');
    if (!createdAt || Number.isNaN(createdAt)) {
      const ms = Number(details.created_at_ms || legacy.created_at_ms || contentResult.created_at_ms || 0);
      createdAt = ms || 0;
    }

    const url = author.screenName
      ? `https://x.com/${author.screenName}/status/${tweetId}`
      : `https://x.com/i/status/${tweetId}`;

    const media = this.extractMedia(contentResult);

    return {
      tweetId,
      author,
      text,
      createdAt,
      url,
      media,
      metrics: {
        likes: Number(counts.favorite_count || legacy.favorite_count) || 0,
        retweets: Number(counts.retweet_count || legacy.retweet_count) || 0,
        replies: Number(counts.reply_count || legacy.reply_count) || 0
      }
    };
  },

  // 解析 Likes / Bookmarks 时间线响应
  parseTimeline(json, source) {
    if (!json || typeof json !== 'object') {
      return { rawTweets: [], bottomCursor: '', topCursor: '' };
    }
    if (Array.isArray(json.errors) && json.errors.length) {
      const message = json.errors.map((e) => e?.message || JSON.stringify(e)).join('; ');
      const err = new Error(message);
      err.graphqlErrors = json.errors;
      throw err;
    }
    const data = json.data || {};
    let timeline = null;

    if (source === 'like') {
      timeline =
        data.user?.result?.timeline_v2?.timeline ||
        data.user?.result?.timeline?.timeline ||
        data.user?.result?.timeline_v2 ||
        data.user_result_by_rest_id?.result?.favorites_by_time_timeline_v2?.timeline ||
        data.user_result_by_rest_id?.result?.favorites_by_time_timeline_v2 ||
        data.user?.result?.favorites_by_time_timeline_v2?.timeline ||
        null;
    } else {
      timeline =
        data.bookmark_timeline_v2?.timeline ||
        data.bookmark_timeline?.timeline ||
        data.bookmark_timeline_v2 ||
        data.bookmark_timeline ||
        null;
    }

    if (!timeline) timeline = this._findTimeline(data);

    const instructions = Array.isArray(timeline?.instructions) ? timeline.instructions : [];
    const rawTweets = [];
    const seen = new Set();
    const cursors = { bottom: '', top: '' };

    const addResult = (res) => {
      if (!res) return;
      const r = this.unwrapTweetResult(res);
      if (!r || (!r.legacy && !r.details && !r.rest_id && !r.media_entities2)) return;
      const id = String(r.rest_id || r.id_str || '');
      if (id && seen.has(id)) return;
      if (id) seen.add(id);
      rawTweets.push(res);
    };

    const readCursor = (content, entryId) => {
      if (!content) return;
      const ct = String(content.cursorType || content.cursor_type || '').toLowerCase();
      const value = content.value || content.cursor || '';
      if (!value) return;
      if (ct === 'bottom' || String(entryId || '').startsWith('cursor-bottom')) {
        if (!cursors.bottom) cursors.bottom = value;
      } else if (ct === 'top' || String(entryId || '').startsWith('cursor-top')) {
        if (!cursors.top) cursors.top = value;
      }
    };

    const tweetFromContent = (content) => {
      if (!content) return null;
      return content.itemContent?.tweet_results?.result
        || content.tweet_results?.result
        || content.item?.itemContent?.tweet_results?.result
        || content.content?.tweet_results?.result
        || null;
    };

    const handleEntryLike = (entry, entryId) => {
      if (!entry) return;
      const eid = entryId || entry.entry_id || entry.entryId || '';
      const content = entry.content || entry.item?.itemContent || {};
      const cursorType = content.cursorType || content.cursor_type;
      const entryType = content.entryType || content.__typename;
      if (cursorType || entryType === 'TimelineTimelineCursor' || /cursor/.test(eid)) {
        readCursor(content, eid);
      }
      const direct = tweetFromContent(content);
      if (direct) addResult(direct);
      if (Array.isArray(content.items)) {
        for (const item of content.items) {
          const ic = item?.item?.itemContent || item?.item?.content;
          const nestedTweet = tweetFromContent(ic) || ic?.tweet_results?.result;
          if (nestedTweet) addResult(nestedTweet);
        }
      }
      // TimelineReplaceEntry / 嵌套 entry
      const nested = content.content || content.entry?.content;
      if (nested) {
        const nestedTweet = tweetFromContent(nested);
        if (nestedTweet) addResult(nestedTweet);
        if (nested.cursorType || nested.cursor_type) readCursor(nested, eid);
      }
    };

    for (const ins of instructions) {
      if (!ins) continue;
      if (Array.isArray(ins.entries)) {
        for (const entry of ins.entries) {
          if (!entry) continue;
          handleEntryLike(entry, entry.entry_id || entry.entryId);
          if (Array.isArray(entry.content?.items)) {
            for (const item of entry.content.items) {
              const ic = item?.item?.itemContent || item?.item?.content;
              if (ic?.tweet_results?.result) addResult(ic.tweet_results.result);
            }
          }
        }
      }
      if (Array.isArray(ins.moduleItems)) {
        for (const item of ins.moduleItems) {
          const ic = item?.item?.itemContent || item?.item?.content;
          if (ic?.tweet_results?.result) addResult(ic.tweet_results.result);
        }
      }
      if (ins.entry) {
        handleEntryLike(ins.entry, ins.entry.entry_id || ins.entry.entryId);
      }
      // 某些响应直接在 instruction 上带 cursor
      const insCursor = ins.cursorType || ins.cursor_type;
      if (insCursor && ins.value) {
        readCursor(ins, String(insCursor).toLowerCase() === 'bottom' ? 'cursor-bottom' : 'cursor-top');
      }
    }

    return {
      rawTweets,
      bottomCursor: cursors.bottom || '',
      topCursor: cursors.top || ''
    };
  },

  _findTimeline(node, depth = 0, seen = new WeakSet()) {
    if (!node || typeof node !== 'object' || depth > 6 || seen.has(node)) return null;
    seen.add(node);
    if (Array.isArray(node.instructions)) return node;
    for (const key of Object.keys(node)) {
      if (key === 'instructions') continue;
      const found = this._findTimeline(node[key], depth + 1, seen);
      if (found) return found;
    }
    return null;
  }
};


// ==================== media/normalizer.js ====================
// ============================================================
// media/normalizer.js — 标准化推文与媒体记录
// ============================================================

const Normalizer = {
  sanitizeFilename(name) {
    const cleaned = String(name || '')
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length <= 140) return cleaned;
    let out = '';
    for (const ch of cleaned) {
      if (out.length + ch.length > 140) break;
      out += ch;
    }
    return out;
  },

  truncate(text, max = 48) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    return s.length > max ? s.slice(0, max) + '…' : s;
  },

  buildFilename(rawTweet, mediaItem, mediaCount) {
    const author = rawTweet.author || {};
    const authorLabel = author.name || author.screenName || 'X';
    const snippet = this.truncate(rawTweet.text, 42);
    const baseRaw = `${authorLabel} - ${snippet || rawTweet.tweetId}`;
    const base = this.sanitizeFilename(baseRaw) || `x_${rawTweet.tweetId}`;
    const ext = mediaItem.type === 'image'
      ? xmcInferExtension(mediaItem.url, 'jpg')
      : xmcInferExtension(mediaItem.url, 'mp4');
    const suffix = mediaCount > 1 ? `_${String(mediaItem.index + 1).padStart(2, '0')}` : '';
    return `${base}${suffix}.${ext}`;
  },

  normalizeTweet(raw, accountId, source) {
    const tweetId = String(raw.tweetId);
    const tweetKey = `${accountId}:${tweetId}`;
    const author = {
      id: raw.author?.id || '',
      name: raw.author?.name || raw.author?.screenName || '',
      screenName: raw.author?.screenName || '',
      avatar: raw.author?.avatar || ''
    };
    const mediaRaw = xmcDedupeMediaList(Array.isArray(raw.media) ? raw.media : []);

    const media = mediaRaw.map((m, idx) => {
      const mediaId = String(m.mediaId || `${tweetId}:${idx}`);
      const key = `${accountId}:${tweetId}:${mediaId}`;
      const item = {
        mediaId,
        index: typeof m.index === 'number' ? m.index : idx,
        type: m.type,
        thumbUrl: m.thumbUrl || '',
        url: m.url || '',
        backupUrls: Array.isArray(m.backupUrls) ? m.backupUrls.filter(Boolean) : [],
        width: m.width || null,
        height: m.height || null,
        duration: typeof m.duration === 'number' ? m.duration : null,
        animated: !!m.animated
      };
      item.filename = this.buildFilename({ ...raw, tweetId, author }, item, mediaRaw.length);
      return {
        ...item,
        key,
        accountId,
        tweetId,
        tweetKey,
        downloadStatus: 'idle',
        downloadedAt: null,
        error: null,
        size: null
      };
    });

    const tweet = {
      key: tweetKey,
      accountId,
      tweetId,
      author,
      authorName: author.name || '',
      authorScreenName: author.screenName || '',
      text: raw.text || '',
      createdAt: Number(raw.createdAt) || 0,
      url: raw.url || (author.screenName ? `https://x.com/${author.screenName}/status/${tweetId}` : `https://x.com/i/status/${tweetId}`),
      sources: [source],
      mediaCount: media.length,
      metrics: raw.metrics || {},
      updatedAt: Date.now()
    };

    return { tweet, media };
  }
};


// ==================== media/deduplicator.js ====================
// ============================================================
// media/deduplicator.js — 推文去重合并（点赞 + 书签）
// ============================================================

const Deduplicator = {
  async hasTweetWithSource(accountId, tweetId, source) {
    const existing = await DB.get('tweets', `${accountId}:${tweetId}`);
    return !!(existing && Array.isArray(existing.sources) && existing.sources.includes(source));
  },

  async mergeTweet(accountId, normalized, source) {
    const { tweet, media } = normalized;
    const tweetKey = tweet.key;
    const existing = await DB.get('tweets', tweetKey);

    const sources = Array.from(new Set([...(existing?.sources || []), source]));
    const mergedTweet = {
      ...existing,
      ...tweet,
      key: tweetKey,
      accountId,
      sources,
      firstSyncedAt: existing?.firstSyncedAt || Date.now(),
      updatedAt: Date.now()
    };
    await DB.put('tweets', mergedTweet);

    const existingMedia = await DB.getAllByIndex('media', 'tweetKey', tweetKey);
    const unusedOld = new Map(existingMedia.map((m) => [m.key, m]));

    const findOld = (item) => {
      const ident = xmcMediaIdentity(item);
      for (const old of unusedOld.values()) {
        if (old.mediaId && item.mediaId && String(old.mediaId) === String(item.mediaId)) return old;
        if (ident && xmcMediaIdentity(old) === ident) return old;
      }
      return null;
    };

    const toPut = [];
    const replacedKeys = [];
    for (const m of media) {
      const old = findOld(m);
      if (old) unusedOld.delete(old.key);
      if (old && old.key !== m.key) replacedKeys.push({ from: old.key, to: m.key, tweetId: tweet.tweetId });
      const merged = {
        ...old,
        ...m,
        key: m.key,
        accountId,
        tweetId: tweet.tweetId,
        tweetKey,
        downloadStatus: old?.downloadStatus === 'done' ? 'done' : (m.downloadStatus || old?.downloadStatus || 'idle'),
        downloadedAt: old?.downloadedAt || null,
        error: old?.downloadStatus === 'done' ? null : (old?.error || null),
        size: old?.size ?? null,
        filename: old?.downloadStatus === 'done' && old?.filename ? old.filename : m.filename,
        firstSeenAt: old?.firstSeenAt || Date.now(),
        updatedAt: Date.now()
      };
      toPut.push(merged);
    }
    if (toPut.length) await DB.bulkPut('media', toPut);
    if (replacedKeys.length) await this._rekeyMediaTags(accountId, replacedKeys);

    // 清理不再存在的媒体（保留已下载记录避免状态丢失，但移除关联标签）
    const staleKeys = [];
    for (const old of unusedOld.values()) {
      if (old.downloadStatus === 'done') continue;
      staleKeys.push(old.key);
    }
    if (staleKeys.length) {
      await DB.bulkDel('media', staleKeys);
      const relations = await DB.getAllByIndex('media_tags', 'tweetId', tweet.tweetId);
      const badRel = relations.filter((r) => r.accountId === accountId && staleKeys.includes(r.mediaKey));
      if (badRel.length) await DB.bulkDel('media_tags', badRel.map((r) => r.key));
    }

    return { tweet: mergedTweet, mediaCount: media.length, existed: !!existing };
  },

  async _rekeyMediaTags(accountId, pairs) {
    if (!pairs.length) return;
    const relations = await DB.getAllByIndex('media_tags', 'accountId', accountId);
    const toPut = [];
    const toDel = [];
    for (const pair of pairs) {
      for (const rel of relations) {
        if (rel.mediaKey !== pair.from) continue;
        toDel.push(rel.key);
        toPut.push({
          ...rel,
          key: `${accountId}:${pair.to}:${rel.tagId}`,
          mediaKey: pair.to,
          tweetId: pair.tweetId || rel.tweetId
        });
      }
    }
    if (toPut.length) await DB.bulkPut('media_tags', toPut);
    if (toDel.length) await DB.bulkDel('media_tags', toDel);
  },

  _mediaScore(media) {
    let score = 0;
    if (media?.downloadStatus === 'done') score += 100;
    if (/^\d{8,}$/.test(String(media?.mediaId || ''))) score += 20;
    if (media?.url) score += 5;
    if (media?.width && media?.height) score += 2;
    score += Math.min(10, Math.floor((media?.updatedAt || 0) / 1e12));
    return score;
  },

  async collapseAccountDuplicates(accountId) {
    const media = await DB.getAllByIndex('media', 'accountId', accountId);
    if (!media.length) return 0;
    const groups = new Map();
    for (const item of media) {
      const ident = xmcMediaIdentity(item);
      if (!groups.has(ident)) groups.set(ident, []);
      groups.get(ident).push(item);
    }
    const relations = await DB.getAllByIndex('media_tags', 'accountId', accountId);
    const downloads = await DB.getAllByIndex('downloads', 'accountId', accountId);
    let removed = 0;
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      group.sort((a, b) => this._mediaScore(b) - this._mediaScore(a) || (a.firstSeenAt || 0) - (b.firstSeenAt || 0));
      const keep = { ...group[0] };
      const losers = group.slice(1);
      for (const extra of losers) {
        if (extra.downloadStatus === 'done' && keep.downloadStatus !== 'done') {
          keep.downloadStatus = 'done';
          keep.downloadedAt = extra.downloadedAt || keep.downloadedAt;
          keep.filename = extra.filename || keep.filename;
          keep.size = extra.size ?? keep.size;
        }
        if (!keep.url && extra.url) keep.url = extra.url;
        if (!keep.thumbUrl && extra.thumbUrl) keep.thumbUrl = extra.thumbUrl;
      }
      keep.updatedAt = Date.now();
      await DB.put('media', keep);

      const tagPuts = [];
      const tagDels = [];
      for (const extra of losers) {
        for (const rel of relations) {
          if (rel.mediaKey !== extra.key) continue;
          tagDels.push(rel.key);
          tagPuts.push({
            ...rel,
            key: `${accountId}:${keep.key}:${rel.tagId}`,
            mediaKey: keep.key,
            tweetId: keep.tweetId
          });
        }
      }
      if (tagPuts.length) await DB.bulkPut('media_tags', tagPuts);
      if (tagDels.length) await DB.bulkDel('media_tags', tagDels);

      const dlPuts = [];
      for (const rec of downloads) {
        if (losers.some((m) => m.key === rec.mediaKey)) {
          dlPuts.push({ ...rec, mediaKey: keep.key, tweetId: keep.tweetId });
        }
      }
      if (dlPuts.length) await DB.bulkPut('downloads', dlPuts);

      await DB.bulkDel('media', losers.map((m) => m.key));
      removed += losers.length;
    }
    return removed;
  },

  async mergeNormalizedList(accountId, list, source) {
    let success = 0;
    let failed = 0;
    let known = 0;
    for (const item of list) {
      try {
        const existed = await this.hasTweetWithSource(accountId, item.tweet.tweetId, source);
        await this.mergeTweet(accountId, item, source);
        success++;
        if (existed) known++;
      } catch (err) {
        failed++;
        console.warn('[XMC] merge tweet failed', item?.tweet?.tweetId, err);
      }
    }
    return { success, failed, known };
  }
};


// ==================== collectors/x-adapter.js ====================
// ============================================================
// collectors/x-adapter.js — X 接口适配层
// 独立封装 X GraphQL / 页面数据访问，便于 X 更新后维护
// ============================================================

const X_BEARER = 'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';

const X_TWEET_FEATURES = {
  creator_subscriptions_tweet_preview_api_enabled: true,
  communities_web_enable_tweet_community_results_fetch: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  articles_preview_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  creator_subscriptions_quote_tweet_preview_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  rweb_video_timestamps_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  profile_label_improvements_pcf_label_in_post_enabled: false,
  rweb_tipjar_consumption_enabled: true,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_enhance_cards_enabled: false
};

const X_TWEET_FIELD_TOGGLES = {
  withArticleRichContentState: true,
  withArticlePlainText: false,
  withGrokAnalyze: false,
  withDisallowedReplyControls: false
};

// 通用功能开关集合；实际请求会优先使用从 X 页面请求/前端脚本中学习到的精确开关
const X_COMMON_FEATURES = {
  rweb_tipjar_consumption_enabled: true,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  communities_web_enable_tweet_community_results_fetch: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  articles_preview_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  creator_subscriptions_quote_tweet_preview_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  rweb_video_timestamps_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  responsive_web_enhance_cards_enabled: false,
  rweb_video_screen_enabled: false,
  profile_label_improvements_pcf_label_in_post_enabled: true,
  responsive_web_profile_redirect_enabled: false,
  premium_content_api_read_enabled: false,
  responsive_web_grok_analyze_button_fetch_trends_enabled: false,
  responsive_web_grok_analyze_post_followups_enabled: false,
  responsive_web_jetfuel_frame: false,
  responsive_web_grok_share_attachment_enabled: true,
  responsive_web_grok_annotations_enabled: false,
  responsive_web_grok_show_grok_translated_post: false,
  responsive_web_grok_analysis_button_from_backend: false,
  responsive_web_grok_image_annotation_enabled: false,
  responsive_web_grok_community_note_auto_translation_is_enabled: false,
  responsive_web_communities_social_context: true,
  responsive_web_uc_gql_enabled: false,
  hidden_profile_subscriptions_enabled: true,
  subscriptions_verification_info_is_identity_verified_enabled: true,
  subscriptions_verification_info_verified_since_enabled: true,
  highlights_tweets_tab_ui_enabled: true,
  responsive_web_twitter_article_notes_tab_enabled: true,
  subscriptions_feature_can_gift_premium: true,
  tweetypie_unmention_optimization_enabled: true
};

// 原「视频下载助手」内置的 TweetResultByRestId queryId 候选
const X_TWEET_QUERY_IDS = [
  'zJvfJs3gSbrVhC0MKjt_OQ',
  'OoJd6A50cv8GsifjoOHGfg',
  'nBS-WpgA6ZG0CyNHD517JQ'
];

// 兜底候选（会优先使用学习/发现到的 queryId）
// x-web 现用 likesQuery / BookmarkTimeline；旧 Likes / Bookmarks 仅作兼容回退
const X_FALLBACK_QUERY_IDS = {
  Likes: ['YcgbVRI0AQ061Pp1CR_SmQ', 'lIDpuXbb4QqY0c0m4AqT3w'],
  Bookmarks: ['MfXK6PqYnzWaScnwYGVd5A', 'RV1g3b8n_SyNHj50P0cjDA'],
  Viewer: ['sUuqkmiut_Gy0VhiipdyZw'],
  UserByRestId: [],
  UserByScreenName: ['gFItwaarqCVk6mXBeVywRA']
};

const X_FALLBACK_OP_NAMES = {
  YcgbVRI0AQ061Pp1CR_SmQ: 'likesQuery',
  lIDpuXbb4QqY0c0m4AqT3w: 'Likes',
  MfXK6PqYnzWaScnwYGVd5A: 'BookmarkTimeline',
  RV1g3b8n_SyNHj50P0cjDA: 'Bookmarks',
  sUuqkmiut_Gy0VhiipdyZw: 'viewerQuery',
  gFItwaarqCVk6mXBeVywRA: 'UserByScreenName'
};

const X_OP_ALIASES = {
  Likes: ['Likes', 'likesQuery'],
  Bookmarks: ['Bookmarks', 'BookmarkTimeline', 'bookmarksQuery'],
  Viewer: ['Viewer', 'viewerQuery'],
  UserByRestId: ['UserByRestId'],
  UserByScreenName: ['UserByScreenName'],
  TweetResultByRestId: ['TweetResultByRestId']
};

const X_DEFAULT_OP_NAMES = {
  Likes: 'likesQuery',
  Bookmarks: 'BookmarkTimeline',
  Viewer: 'viewerQuery',
  UserByRestId: 'UserByRestId',
  UserByScreenName: 'UserByScreenName',
  TweetResultByRestId: 'TweetResultByRestId'
};

const X_RELAY_VARIABLES = {
  __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true,
  __relay_internal__pv__xclientsfeaturestweetcomponentssupplementaryframeenabledrelayprovider: true,
  __relay_internal__pv__xclientsfeaturestranslationgroktranslatedpostenabledrelayprovider: false,
  __relay_internal__pv__replydownvoteenabledrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestweetcomponentspostctapostctafetchenabledrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestweetcomponentsgrokanalyzepostrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestranslationnoteautotranslationenabledrelayprovider: false,
  __relay_internal__pv__brandpartnerlabelenabledrelayprovider: false,
  __relay_internal__pv__brandpartnerreviewenabledrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestweetcomponentsmediavideochaptersfetchenabledrelayprovider: false,
  __relay_internal__pv__brandpartnertaggingenabledrelayprovider: false,
  __relay_internal__pv__composerv2enabledrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestweetliveeventpostcontextliveeventpostcontextenabledrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestweetsportspostcontextenabledrelayprovider: false,
  __relay_internal__pv__timelineuserbioautotranslationrelayprovider: false
};

function xmcCanonicalOp(op) {
  const name = String(op || '');
  for (const [canonical, aliases] of Object.entries(X_OP_ALIASES)) {
    if (aliases.includes(name)) return canonical;
  }
  return name;
}

function xmcIsXBundleUrl(url) {
  return /^https:\/\/abs\.twimg\.com\/(?:responsive-web\/client-web|x-web\/x-web)\/[^"'\\\s<>]+\.js(?:$|\?)/.test(String(url || ''));
}

function xmcSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function xmcUnique(list) {
  return Array.from(new Set(list.filter(Boolean)));
}

function xmcGmRequest(opts) {
  return new Promise((resolve, reject) => {
    const gm = typeof GM_xmlhttpRequest === 'function'
      ? GM_xmlhttpRequest
      : (typeof globalThis !== 'undefined' ? globalThis.GM_xmlhttpRequest : null);
    if (typeof gm !== 'function') {
      reject(new Error('脚本管理器未提供 GM_xmlhttpRequest，无法访问 X 接口'));
      return;
    }
    const {
      url, method = 'GET', headers = {}, data, responseType = 'text',
      timeout = 30000, signal, onProgress
    } = opts;

    if (signal && signal.aborted) {
      const err = new Error('已取消');
      err.name = 'AbortError';
      reject(err);
      return;
    }

    let settled = false;
    let handle = null;
    const onAbort = () => {
      try { handle?.abort?.(); } catch {}
      if (!settled) {
        settled = true;
        cleanup();
        const err = new Error('已取消');
        err.name = 'AbortError';
        reject(err);
      }
    };
    const cleanup = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    try {
      handle = gm({
        method,
        url,
        headers,
        data,
        responseType,
        timeout,
        onprogress: onProgress,
        onload: (res) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(res);
        },
        onerror: (err) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('网络错误: ' + (err?.error || err?.statusText || url)));
        },
        ontimeout: () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('请求超时'));
        },
        onabort: () => {
          if (settled) return;
          settled = true;
          cleanup();
          const err = new Error('已取消');
          err.name = 'AbortError';
          reject(err);
        }
      });
    } catch (err) {
      settled = true;
      cleanup();
      reject(err);
    }
  });
}

const XApi = {
  _discoverPromise: null,
  _hooked: false,
  _passiveChain: Promise.resolve(),
  _passiveCount: 0,
  _suppressHook: 0,
  _learnTarget: '',
  _learnWaiters: null,

  getCookie(name) {
    try {
      const parts = document.cookie.split(';');
      for (const part of parts) {
        const idx = part.indexOf('=');
        if (idx < 0) continue;
        const key = part.slice(0, idx).trim();
        if (key === name) return decodeURIComponent(part.slice(idx + 1).trim());
      }
    } catch {}
    return '';
  },

  getCt0() {
    return this.getCookie('ct0');
  },

  getTwidUserId() {
    const raw = this.getCookie('twid');
    if (!raw) return '';
    try {
      const decoded = decodeURIComponent(raw);
      const m = decoded.match(/u=(\d+)/);
      return m ? m[1] : '';
    } catch {
      return '';
    }
  },

  apiHeaders(extra = {}) {
    const ct0 = this.getCt0();
    return {
      authorization: `Bearer ${X_BEARER}`,
      'content-type': 'application/json',
      'x-twitter-active-user': 'yes',
      'x-twitter-client-language': 'en',
      ...(ct0 ? { 'x-csrf-token': ct0, 'x-twitter-auth-type': 'OAuth2Session' } : {}),
      referer: 'https://x.com/',
      origin: 'https://x.com',
      ...extra
    };
  },

  async _fetchTextViaPage(url, opts = {}) {
    const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const f = win && typeof win.fetch === 'function' ? win.fetch.bind(win) : null;
    if (!f) throw new Error('页面 fetch 不可用');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeout || 25000);
    const onAbort = () => ctrl.abort();
    if (opts.signal) opts.signal.addEventListener('abort', onAbort, { once: true });
    try {
      const res = await f(url, { credentials: 'omit', signal: ctrl.signal, headers: { accept: '*/*' } });
      if (!res || !res.ok) {
        const e = new Error(`HTTP ${res ? res.status : 0}`);
        e.status = res ? res.status : 0;
        throw e;
      }
      return await res.text();
    } finally {
      clearTimeout(timer);
      if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
    }
  },

  _canPageFetch() {
    try {
      const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
      return !!(win && typeof win.fetch === 'function' && typeof location !== 'undefined' && /(^|\.)(x|twitter)\.com$/i.test(location.hostname));
    } catch {
      return false;
    }
  },

  _normalizeHeaders(h) {
    const out = {};
    if (!h) return out;
    try {
      if (typeof h.forEach === 'function' && !Array.isArray(h)) {
        h.forEach((v, k) => { out[String(k).toLowerCase()] = String(v); });
        return out;
      }
      if (Array.isArray(h)) {
        for (const pair of h) {
          if (pair && pair.length >= 2) out[String(pair[0]).toLowerCase()] = String(pair[1]);
        }
        return out;
      }
      if (typeof h === 'object') {
        for (const k of Object.keys(h)) out[String(k).toLowerCase()] = String(h[k]);
      }
    } catch {}
    return out;
  },

  _captureRequestHeaders(op, qid, rawHeaders) {
    const all = this._normalizeHeaders(rawHeaders);
    const picked = {};
    for (const k of ['x-client-transaction-id', 'x-client-uuid', 'x-twitter-client', 'x-twitter-auth-type', 'x-twitter-active-user', 'x-twitter-client-language', 'x-csrf-token', 'authorization']) {
      if (all[k]) picked[k] = all[k];
    }
    if (!Object.keys(picked).length) return;
    try {
      const store = KV.get('capturedHeaders', {});
      const safe = store && typeof store === 'object' ? store : {};
      safe[op] = { qid, headers: picked, ts: Date.now() };
      KV.set('capturedHeaders', safe);
      this._capturedHeaders = safe;
    } catch {}
  },

  _graphqlHeaders(op, qid) {
    const headers = this.apiHeaders();
    let captured = this._capturedHeaders;
    if (!captured) {
      try { captured = KV.get('capturedHeaders', {}); } catch { captured = {}; }
    }
    const c = captured && captured[op];
    if (c && c.qid === qid && Date.now() - (c.ts || 0) < 10 * 60 * 1000) {
      for (const k of ['x-client-transaction-id', 'x-client-uuid', 'x-twitter-client', 'x-twitter-auth-type', 'x-twitter-active-user', 'x-twitter-client-language']) {
        if (c.headers?.[k]) headers[k] = c.headers[k];
      }
    }
    return headers;
  },

  async _fetchGraphQLViaPage(url, opts = {}) {
    const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const f = win && typeof win.fetch === 'function' ? win.fetch.bind(win) : null;
    if (!f) throw new Error('页面 fetch 不可用');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeout || 30000);
    const onAbort = () => ctrl.abort();
    if (opts.signal) opts.signal.addEventListener('abort', onAbort, { once: true });
    const src = opts.headers || this.apiHeaders();
    const headers = {};
    for (const [k, v] of Object.entries(src)) {
      if (['referer', 'origin', 'content-type', 'content-length', 'host'].includes(k.toLowerCase())) continue;
      headers[k] = v;
    }
    let promise;
    this._suppressHook = (this._suppressHook || 0) + 1;
    try {
      promise = f(url, {
        method: 'GET',
        headers,
        credentials: 'include',
        signal: ctrl.signal
      });
    } finally {
      this._suppressHook = Math.max(0, this._suppressHook - 1);
    }
    try {
      const res = await promise;
      const text = await res.text();
      return { status: res.status, responseText: text };
    } finally {
      clearTimeout(timer);
      if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
    }
  },

  async _fetchTextSmart(url, opts = {}) {
    const timeout = opts.timeout || 25000;
    let firstErr = null;
    try {
      const res = await xmcGmRequest({
        url,
        headers: opts.headers || {},
        responseType: 'text',
        timeout,
        signal: opts.signal
      });
      if (res.status >= 200 && res.status < 300 && typeof res.responseText === 'string') return res.responseText;
      const e = new Error(`HTTP ${res.status}`);
      e.status = res.status;
      firstErr = e;
      if (res.status === 401 || res.status === 403) throw e;
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      firstErr = firstErr || err;
      if (err?.status === 401 || err?.status === 403) throw err;
    }
    try {
      return await this._fetchTextViaPage(url, { signal: opts.signal, timeout });
    } catch (err) {
      if (opts.signal?.aborted) {
        const e = new Error('已取消');
        e.name = 'AbortError';
        throw e;
      }
      throw firstErr || err;
    }
  },

  // ---------- queryId 缓存 ----------
  _getQidCache() {
    const cache = KV.get('queryIds', {});
    return cache && typeof cache === 'object' ? cache : {};
  },

  _saveQidCache(cache) {
    KV.set('queryIds', cache);
  },

  forgetQueryId(op, qid) {
    if (!op || !qid) return;
    const cache = this._getQidCache();
    const entry = cache[op];
    if (!entry || !Array.isArray(entry.ids)) return;
    const next = entry.ids.filter((x) => x !== qid);
    if (next.length !== entry.ids.length) {
      entry.ids = next;
      cache[op] = entry;
      this._saveQidCache(cache);
    }
  },

  learnQueryId(op, qid, meta = null) {
    if (!op || !qid) return;
    const cache = this._getQidCache();
    const entry = cache[op] || { ids: [], features: [], fieldToggles: [], ts: Date.now() };
    let changed = false;
    if (!entry.ids.includes(qid)) {
      entry.ids.unshift(qid);
      entry.ids = entry.ids.slice(0, 8);
      changed = true;
    }
    if (meta) {
      if (meta.featureMap && typeof meta.featureMap === 'object' && Object.keys(meta.featureMap).length) {
        entry.featureMap = meta.featureMap;
        changed = true;
      }
      if (meta.fieldToggleMap && typeof meta.fieldToggleMap === 'object' && Object.keys(meta.fieldToggleMap).length) {
        entry.fieldToggleMap = meta.fieldToggleMap;
        changed = true;
      }
      if (meta.variableMap && typeof meta.variableMap === 'object' && Object.keys(meta.variableMap).length) {
        entry.variableMap = meta.variableMap;
        changed = true;
      }
      if (meta.opName && typeof meta.opName === 'string') {
        entry.opName = meta.opName;
        entry.opById = entry.opById && typeof entry.opById === 'object' ? entry.opById : {};
        entry.opById[qid] = meta.opName;
        changed = true;
      }
      if (Array.isArray(meta.featureKeys) && meta.featureKeys.length) {
        for (const k of meta.featureKeys) {
          if (!entry.features.includes(k)) { entry.features.push(k); changed = true; }
        }
      }
      if (Array.isArray(meta.fieldToggleKeys) && meta.fieldToggleKeys.length) {
        for (const k of meta.fieldToggleKeys) {
          if (!entry.fieldToggles.includes(k)) { entry.fieldToggles.push(k); changed = true; }
        }
      }
    }
    entry.ts = Date.now();
    cache[op] = entry;
    if (changed) {
      this._saveQidCache(cache);
      Bus.emit('queryid-learned', { op, id: qid });
    }
  },

  getQueryIdCandidates(op) {
    const ids = [];
    const overrides = Settings.get().queryIds || {};
    const ov = overrides[op];
    if (ov) ids.push(typeof ov === 'string' ? ov : ov.id);
    const entry = this._getQidCache()[op];
    if (entry?.ids) ids.push(...entry.ids);
    if (op === 'TweetResultByRestId') ids.push(...X_TWEET_QUERY_IDS);
    ids.push(...(X_FALLBACK_QUERY_IDS[op] || []));
    return xmcUnique(ids);
  },

  getOperationName(op, qid) {
    const entry = this._getQidCache()[op];
    if (qid && entry?.opById && entry.opById[qid]) return entry.opById[qid];
    if (qid && X_FALLBACK_OP_NAMES[qid]) return X_FALLBACK_OP_NAMES[qid];
    if (entry?.opName) return entry.opName;
    return X_DEFAULT_OP_NAMES[op] || op;
  },

  buildFeatures(op) {
    const entry = this._getQidCache()[op];
    if (entry?.featureMap && Object.keys(entry.featureMap).length) return { ...entry.featureMap };
    if (entry?.features?.length) {
      const out = {};
      for (const k of entry.features) out[k] = true;
      return out;
    }
    if (op === 'TweetResultByRestId') return { ...X_TWEET_FEATURES };
    return { ...X_COMMON_FEATURES };
  },

  buildFieldToggles(op) {
    const entry = this._getQidCache()[op];
    if (entry?.fieldToggleMap && Object.keys(entry.fieldToggleMap).length) return { ...entry.fieldToggleMap };
    if (entry?.fieldToggles?.length) {
      const out = {};
      for (const k of entry.fieldToggles) out[k] = false;
      return out;
    }
    if (op === 'TweetResultByRestId') return { ...X_TWEET_FIELD_TOGGLES };
    return {};
  },

  async ensureQueryIds(ops, opts = {}) {
    // 0) 优先从当前页面已发生的真实 GraphQL 请求中学习（最可靠，不受前端打包格式变化影响）
    try {
      if (typeof performance !== 'undefined' && performance.getEntriesByType) {
        for (const entry of performance.getEntriesByType('resource')) {
          if (entry?.name && /\/graphql\/[A-Za-z0-9_-]+\/[A-Za-z0-9_]+/.test(entry.name)) {
            this._learnFromUrl(entry.name);
          }
        }
      }
    } catch {}

    const cache = this._getQidCache();
    const ttl = 12 * 60 * 60 * 1000;
    const stale = ops.some((op) => {
      const e = cache[op];
      return !e || !e.ids || !e.ids.length || (Date.now() - (e.ts || 0) > ttl);
    });
    if (!stale) return;
    const missing = ops.some((op) => {
      const e = cache[op];
      return !e || !e.ids || !e.ids.length;
    });
    if (!missing && cache.__discoveredAt && Date.now() - cache.__discoveredAt < 10 * 60 * 1000) return;
    try {
      await this.discoverQueryIds(opts);
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      console.warn('[XMC] queryId 自动发现失败，将使用已有候选:', err.message);
    }
  },

  async discoverQueryIds(opts = {}) {
    if (this._discoverPromise) return this._discoverPromise;
    this._discoverPromise = (async () => {
      const { signal, onProgress } = opts;
      onProgress?.('正在读取 X 前端资源列表…');
      let html = '';
      try {
        html = await this._fetchTextSmart('https://x.com/home', {
          headers: {
            'user-agent': navigator.userAgent,
            accept: 'text/html,application/xhtml+xml'
          },
          timeout: 20000,
          signal
        });
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        if (err?.status === 401 || err?.status === 403) {
          const e = new Error(`X 返回 HTTP ${err.status}，登录状态可能已失效`);
          e.status = err.status;
          e.code = 'LOGIN_REQUIRED';
          throw e;
        }
        console.warn('[XMC] 读取 x.com 首页失败:', err?.message || err);
      }

      const found = {};
      let urls = [];
      const pushUrl = (raw) => {
        if (!raw) return;
        let u = String(raw).replace(/\\u002F/gi, '/').replace(/&amp;/g, '&');
        if (u.startsWith('//')) u = 'https:' + u;
        else if (u.startsWith('/')) u = 'https://x.com' + u;
        if (xmcIsXBundleUrl(u) || /^https:\/\/abs\.twimg\.com\/(?:responsive-web\/client-web|x-web\/x-web)\/[^"'\\\s<>]+\.js/.test(u)) urls.push(u.split('?')[0]);
      };
      try {
        for (const m of html.matchAll(/(?:https?:)?\/\/abs\.twimg\.com\/(?:responsive-web\/client-web|x-web\/x-web)[^"'\\\s<>]+?\.js/g)) {
          pushUrl(m[0]);
        }
      } catch {}
      try {
        for (const m of html.matchAll(/\/\/abs\.twimg\.com\/x-web\/x-web\/[^"'\\\s<>]+?\.js/g)) {
          pushUrl('https:' + m[0]);
        }
      } catch {}
      try {
        document.querySelectorAll('script[src]').forEach((s) => pushUrl(s.getAttribute('src') || ''));
      } catch {}
      try {
        if (typeof performance !== 'undefined' && performance.getEntriesByType) {
          for (const entry of performance.getEntriesByType('resource')) {
            if (entry?.name && /abs\.twimg\.com\/(?:responsive-web\/client-web|x-web\/x-web).*\.js/.test(entry.name)) pushUrl(entry.name);
          }
        }
      } catch {}
      try {
        document.querySelectorAll('script:not([src])').forEach((s) => {
          const t = s.textContent || '';
          if (t.length > 200 && t.length < 500000) this._parseOpsFromBundle(t, found);
        });
      } catch {}
      urls = xmcUnique(urls);
      urls.sort((a, b) => {
        const score = (u) => (
          (/entry-client/i.test(u) ? 8 : 0) +
          (/startup-dynamic/i.test(u) ? 7 : 0) +
          (/startup-c/i.test(u) ? 6 : 0) +
          (/\/main\./i.test(u) ? 3 : 0) +
          (/\/api\./i.test(u) ? 2 : 0) +
          (/\/loader\./i.test(u) ? 1 : 0)
        );
        return score(b) - score(a);
      });
      urls = urls.slice(0, 64);

      let index = 0;
      let fetchFailed = 0;
      const extraUrls = [];
      const collectExtraUrls = (text, sourceUrl) => {
        if (!text) return;
        const base = /\/x-web\/x-web\//.test(sourceUrl)
          ? sourceUrl.split('/x-web/x-web/')[0] + '/x-web/x-web/'
          : 'https://abs.twimg.com/x-web/x-web/';
        for (const m of text.matchAll(/__vite__mapDeps[\s\S]{0,80}?m\.f\|\|\(m\.f=\[([\s\S]*?)\]\)/g)) {
          for (const item of m[1].matchAll(/["'`]([^"'`]+\.js)["'`]/g)) {
            const rel = item[1].replace(/^\.\//, '');
            extraUrls.push(rel.startsWith('http') ? rel : base + rel.replace(/^assets\//, 'assets/'));
          }
        }
        for (const m of text.matchAll(/import\(`\.\/([^`]+\.js)`\)/g)) {
          extraUrls.push(base + 'assets/' + m[1].replace(/^assets\//, ''));
        }
        const routeNeedles = ['/i/history/likes', '/i/history`', '/i/history/', '/i/bookmarks'];
        for (const needle of routeNeedles) {
          let from = 0;
          while (from < text.length) {
            const i = text.indexOf(needle, from);
            if (i < 0) break;
            const seg = text.slice(Math.max(0, i - 220), i + 220);
            for (const m of seg.matchAll(/\.\/([A-Za-z0-9._-]+\.js)/g)) {
              extraUrls.push(base + 'assets/' + m[1]);
            }
            from = i + needle.length;
          }
        }
      };
      const scanUrls = async (list) => {
        index = 0;
        const worker = async () => {
          while (index < list.length) {
            if (signal?.aborted) {
              const e = new Error('已取消');
              e.name = 'AbortError';
              throw e;
            }
            const url = list[index++];
            try {
              onProgress?.(`正在分析 X 前端脚本 ${index}/${list.length}…`);
              const text = await this._fetchTextSmart(url, {
                headers: { 'user-agent': navigator.userAgent },
                timeout: 30000,
                signal
              });
              if (text) {
                this._parseOpsFromBundle(text, found);
                collectExtraUrls(text, url);
              }
            } catch (err) {
              if (err?.name === 'AbortError') throw err;
              fetchFailed++;
            }
          }
        };
        await Promise.all([worker(), worker(), worker()]);
      };
      await scanUrls(urls);
      const missingTimeline = !found.Likes?.ids?.length || !found.Bookmarks?.ids?.length;
      if (missingTimeline) {
        const more = xmcUnique(extraUrls).filter((u) => xmcIsXBundleUrl(u) && !urls.includes(u)).slice(0, 80);
        if (more.length) {
          onProgress?.(`正在继续扫描 X 懒加载脚本 ${more.length} 个…`);
          await scanUrls(more);
          urls = urls.concat(more);
        }
      }

      const cache = this._getQidCache();
      for (const [op, data] of Object.entries(found)) {
        if (!data.ids || !data.ids.length) continue;
        const prev = cache[op] || { ids: [], features: [], fieldToggles: [] };
        cache[op] = {
          ...prev,
          ids: xmcUnique([...(data.ids || []), ...(prev.ids || [])]).slice(0, 8),
          features: xmcUnique([...(prev.features || []), ...(data.features || [])]),
          fieldToggles: xmcUnique([...(prev.fieldToggles || []), ...(data.fieldToggles || [])]),
          opName: data.opName || prev.opName,
          opById: { ...(prev.opById || {}), ...(data.opById || {}) },
          variableMap: data.variableMap && Object.keys(data.variableMap).length ? data.variableMap : prev.variableMap,
          ts: Date.now()
        };
      }
      cache.__discoveredAt = Date.now();
      this._saveQidCache(cache);
      const names = Object.keys(found).filter((k) => found[k].ids?.length);
      console.info(`[XMC] queryId 发现完成: ${names.join(', ') || '未找到'}（脚本 ${urls.length} 个，失败 ${fetchFailed} 个）`);
      return found;
    })().finally(() => {
      this._discoverPromise = null;
    });
    return this._discoverPromise;
  },

  _parseOpsFromBundle(text, found) {
    if (!text || text.length < 50) return;
    const ops = ['Likes', 'Bookmarks', 'Viewer', 'UserByRestId', 'UserByScreenName', 'TweetResultByRestId'];
    const targets = new Set(ops);
    const ensureEntry = (op) => found[op] || (found[op] = { ids: [], features: [], fieldToggles: [], opById: {} });
    const remember = (rawOp, qid, center) => {
      const op = xmcCanonicalOp(rawOp);
      if (!targets.has(op) || !qid) return;
      const entry = ensureEntry(op);
      if (!entry.ids.includes(qid)) entry.ids.push(qid);
      entry.opById[qid] = rawOp;
      entry.opName = rawOp;
      addMeta(op, center);
      const relay = {};
      const near = text.slice(Math.max(0, center - 200), Math.min(text.length, center + 3500));
      for (const m of near.matchAll(/__relay_internal__pv__[A-Za-z0-9_]+/g)) {
        const key = m[0];
        relay[key] = Object.prototype.hasOwnProperty.call(X_RELAY_VARIABLES, key) ? X_RELAY_VARIABLES[key] : false;
      }
      if (Object.keys(relay).length) entry.variableMap = { ...(entry.variableMap || {}), ...relay };
    };
    const extractListNear = (key, center, radius) => {
      const re = new RegExp(`${key}\\s*:\\s*\\[([^\\]]*)\\]`, 'g');
      let best = null;
      let m;
      while ((m = re.exec(text))) {
        const d = Math.abs(m.index - center);
        if (d <= radius && (!best || d < best.d)) best = { d, val: m[1] };
      }
      return best ? (best.val.match(/[A-Za-z0-9_]+/g) || []) : [];
    };
    const addMeta = (op, center) => {
      const entry = ensureEntry(op);
      for (const k of extractListNear('featureSwitches', center, 2200)) {
        if (!entry.features.includes(k)) entry.features.push(k);
      }
      for (const k of extractListNear('fieldToggles', center, 2200)) {
        if (!entry.fieldToggles.includes(k)) entry.fieldToggles.push(k);
      }
    };

    // 1) 宽松相邻匹配（支持空格/换行、两种属性顺序）
    for (const canonical of ops) {
      for (const op of (X_OP_ALIASES[canonical] || [canonical])) {
        const patterns = [
          new RegExp(`queryId\\s*:\\s*["']([A-Za-z0-9_-]{10,})["'][^{}]{0,400}?operationName\\s*:\\s*["']${op}["']`, 'g'),
          new RegExp(`operationName\\s*:\\s*["']${op}["'][^{}]{0,400}?queryId\\s*:\\s*["']([A-Za-z0-9_-]{10,})["']`, 'g')
        ];
        for (const re of patterns) {
          let m;
          while ((m = re.exec(text))) remember(op, m[1], m.index);
        }
      }
    }

    // 2) 通用扫描：为每个 queryId 找最近的 operationName，兼容任意属性顺序/嵌套
    const qidRe = /queryId\s*:\s*["']([A-Za-z0-9_-]{10,})["']/g;
    let qm;
    while ((qm = qidRe.exec(text))) {
      const qid = qm[1];
      const start = Math.max(0, qm.index - 400);
      const end = Math.min(text.length, qm.index + 1400);
      const seg = text.slice(start, end);
      const pos = qm.index - start;
      let bestOp = null;
      let bestDist = Infinity;
      const opRe = /operationName\s*:\s*["']([A-Za-z0-9_]+)["']/g;
      let om;
      while ((om = opRe.exec(seg))) {
        const d = Math.abs(om.index - pos);
        if (d < bestDist) { bestDist = d; bestOp = om[1]; }
      }
      if (bestOp && targets.has(xmcCanonicalOp(bestOp)) && bestDist <= 700) {
        remember(bestOp, qid, qm.index);
      }
    }

    // 3) x-web Relay 注册表：id:`queryId`,...,name:`likesQuery`,operationKind:`query`
    const relayRe = /id\s*:\s*[`"']([A-Za-z0-9_-]{8,})[`"'][\s\S]{0,240}?name\s*:\s*[`"']([A-Za-z0-9_]+)[`"'][\s\S]{0,80}?operationKind\s*:\s*[`"'](?:query|mutation)[`"']/g;
    let rm;
    while ((rm = relayRe.exec(text))) remember(rm[2], rm[1], rm.index);
    const relayRe2 = /name\s*:\s*[`"']([A-Za-z0-9_]+)[`"'][\s\S]{0,80}?operationKind\s*:\s*[`"'](?:query|mutation)[`"'][\s\S]{0,240}?id\s*:\s*[`"']([A-Za-z0-9_-]{8,})[`"']/g;
    while ((rm = relayRe2.exec(text))) remember(rm[1], rm[2], rm.index);
  },

  _adaptFromError(message, ctx) {
    if (!message) return false;
    let changed = false;

    // 未知字段（features / fieldToggles 中包含旧字段时）
    const unknownRe = /Field "?([A-Za-z0-9_]+)"? is not defined by type/gi;
    let m;
    while ((m = unknownRe.exec(message))) {
      const field = m[1];
      if (Object.prototype.hasOwnProperty.call(ctx.features, field)) { delete ctx.features[field]; changed = true; }
      if (Object.prototype.hasOwnProperty.call(ctx.fieldToggles, field)) { delete ctx.fieldToggles[field]; changed = true; }
    }

    const tokens = xmcUnique(message.match(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g) || []);
    const relayTokens = xmcUnique(message.match(/__relay_internal__pv__[A-Za-z0-9_]+/g) || []);

    if (relayTokens.length && /(null|required|missing|invalid|must be defined)/i.test(message)) {
      ctx.variables = ctx.variables || {};
      for (const k of relayTokens) {
        if (ctx.variables[k] === undefined || ctx.variables[k] === null) {
          ctx.variables[k] = Object.prototype.hasOwnProperty.call(X_RELAY_VARIABLES, k) ? X_RELAY_VARIABLES[k] : true;
          changed = true;
        }
      }
    }

    if (/feature/i.test(message) && /(null|required|missing|invalid)/i.test(message)) {
      for (const k of tokens) {
        if (ctx.features[k] === undefined) { ctx.features[k] = true; changed = true; }
      }
    }
    if (/field\s*toggle|fieldToggle/i.test(message) && /(null|required|missing|invalid)/i.test(message)) {
      for (const k of tokens) {
        if (ctx.fieldToggles[k] === undefined) { ctx.fieldToggles[k] = false; changed = true; }
      }
      for (const k of Object.keys(X_TWEET_FIELD_TOGGLES)) {
        if (ctx.fieldToggles[k] === undefined) { ctx.fieldToggles[k] = false; changed = true; }
      }
    }
    return changed;
  },

  _buildGqlUrl(base, qid, op, variables, features, fieldToggles) {
    const params = new URLSearchParams();
    params.set('variables', JSON.stringify(variables));
    if (features && Object.keys(features).length) params.set('features', JSON.stringify(features));
    if (fieldToggles && Object.keys(fieldToggles).length) params.set('fieldToggles', JSON.stringify(fieldToggles));
    return `${base}/${qid}/${op}?${params.toString()}`;
  },

  async learnQueryIdFromPage(op, opts = {}) {
    if (op !== 'Likes' && op !== 'Bookmarks') return false;
    if (this._learnWaiters && this._learnWaiters[op]) return this._learnWaiters[op];
    this._lastLearnAttempt = this._lastLearnAttempt || {};
    if (Date.now() - (this._lastLearnAttempt[op] || 0) < 15000) return false;
    this._lastLearnAttempt[op] = Date.now();
    this._learnWaiters = this._learnWaiters || {};
    const run = (async () => {
      const { account, signal, onProgress } = opts;
      let screenName = account?.screenName || '';
      if (!screenName) {
        try {
          const cur = typeof Account !== 'undefined' ? await Account.getCurrent() : null;
          screenName = cur?.screenName || '';
        } catch {}
      }
      const url = op === 'Likes'
        ? 'https://x.com/i/history/likes#xmclearn=Likes'
        : 'https://x.com/i/history#xmclearn=Bookmarks';
      const startTs = Date.now();
      try { KV.remove('learnDebug'); } catch {}
      this._lastLearnedQid = '';
      this._lastLearnDiag = { op, opened: false, learned: false, qid: '', debug: null };
      if (!url) {
        console.warn('[XMC] 无法自动学习接口');
        return false;
      }
      onProgress?.('正在后台打开 X 页面学习最新接口…');
      let tab = null;
      let opened = false;
      if (typeof GM_openInTab === 'function') {
        try {
          tab = GM_openInTab(url, { active: false, insert: true });
          opened = true;
        } catch (err) {
          try {
            tab = GM_openInTab(url);
            opened = true;
          } catch (err2) {
            console.warn('[XMC] GM_openInTab 打开学习页失败:', err2?.message || err2);
          }
        }
      }
      if (!opened) {
        try {
          const w = window.open(url, '_blank');
          if (w) { tab = w; opened = true; }
        } catch {}
      }
      if (!opened) {
        try {
          const a = document.createElement('a');
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener';
          document.body.appendChild(a);
          a.click();
          a.remove();
          opened = true;
        } catch {}
      }
      this._lastLearnDiag.opened = opened;
      if (!opened) {
        console.warn('[XMC] 无法打开后台学习页（可能被浏览器拦截）');
        return false;
      }
      if (tab && typeof tab.then === 'function') {
        try {
          tab.then((t) => { tab = t || tab; }).catch(() => { opened = false; });
        } catch {}
      }
      const closeTab = () => { try { tab?.close?.(); } catch {} };
      try {
        const deadline = Date.now() + 30000;
        while (Date.now() < deadline) {
          if (!opened) {
            this._lastLearnDiag.opened = false;
            return false;
          }
          if (signal?.aborted) {
            closeTab();
            const e = new Error('已取消');
            e.name = 'AbortError';
            throw e;
          }
          const sig = KV.get('learnSignal', null);
          const entry = this._getQidCache()[op];
          const sigHit = sig && sig.op === op && sig.ts >= startTs;
          const cacheHit = entry?.ids?.length && (entry.ts || 0) >= startTs;
          if (sigHit || cacheHit) {
            const learnedQid = (sigHit ? sig.qid : '') || entry?.ids?.[0] || '';
            this._lastLearnedQid = learnedQid;
            this._lastLearnDiag.learned = true;
            this._lastLearnDiag.qid = learnedQid;
            this._lastLearnDiag.debug = KV.get('learnDebug', null);
            this._lastLearnAttempt[op] = 0;
            closeTab();
            return true;
          }
          await xmcSleep(350);
        }
      } finally {
        this._lastLearnDiag.debug = this._lastLearnDiag.debug || KV.get('learnDebug', null);
        closeTab();
      }
      return false;
    })();
    this._learnWaiters[op] = run;
    try {
      return await run;
    } finally {
      delete this._learnWaiters[op];
    }
  },

  async requestGraphQL(op, variables, opts = {}) {
    const { signal, onProgress, account } = opts;
    await this.ensureQueryIds([op], { signal, onProgress });
    const bases = ['https://api.x.com/graphql', 'https://x.com/i/api/graphql'];
    let lastError = null;
    const triedAll = [];

    for (let round = 0; round < 2; round++) {
      const candidates = this.getQueryIdCandidates(op);
      const ctx = {
        features: this.buildFeatures(op),
        fieldToggles: this.buildFieldToggles(op),
        variables: { ...variables }
      };
      const entry = this._getQidCache()[op];
      let vars = variables;
      const relayDefaults = (op === 'Likes' || op === 'Bookmarks') ? X_RELAY_VARIABLES : {};
      if (entry?.variableMap && typeof entry.variableMap === 'object') {
        vars = { ...relayDefaults, ...entry.variableMap, ...variables };
        if (!Object.prototype.hasOwnProperty.call(variables, 'cursor')) delete vars.cursor;
      } else if (Object.keys(relayDefaults).length) {
        vars = { ...relayDefaults, ...variables };
      }
      ctx.variables = vars;
      const roundCandidates = [];
      if (round === 1 && this._lastLearnedQid && candidates.includes(this._lastLearnedQid)) {
        roundCandidates.push(this._lastLearnedQid);
      }
      for (const q of candidates.slice(0, 10)) {
        if (!triedAll.includes(q) && !roundCandidates.includes(q)) roundCandidates.push(q);
      }
      let queryNotFoundCount = 0;
      let triedThisRound = 0;

      for (const qid of roundCandidates) {
        if (!triedAll.includes(qid)) triedAll.push(qid);
        triedThisRound++;
        const opName = this.getOperationName(op, qid);
        const reqHeaders = this._graphqlHeaders(op, qid);
        let qidNotFound = false;
        for (const base of bases) {
          for (let attempt = 0; attempt < 4; attempt++) {
            if (signal?.aborted) {
              const e = new Error('已取消');
              e.name = 'AbortError';
              throw e;
            }
            let res;
            try {
              const sendFeatures = opName === 'Likes' || opName === 'Bookmarks' || opName === 'TweetResultByRestId' || opName === 'UserByRestId' || opName === 'UserByScreenName';
              const url = this._buildGqlUrl(base, qid, opName, ctx.variables || vars, sendFeatures ? ctx.features : null, sendFeatures ? ctx.fieldToggles : null);
              const usePage = /(?:x\.com\/i\/api\/graphql|api\.x\.com\/graphql)/.test(base) && this._canPageFetch();
              if (usePage) {
                try {
                  res = await this._fetchGraphQLViaPage(url, { signal, headers: reqHeaders });
                } catch (pageErr) {
                  if (signal?.aborted) {
                    const e = new Error('已取消');
                    e.name = 'AbortError';
                    throw e;
                  }
                  res = await xmcGmRequest({
                    url,
                    headers: reqHeaders,
                    responseType: 'text',
                    timeout: 30000,
                    signal
                  });
                }
              } else {
                res = await xmcGmRequest({
                  url,
                  headers: reqHeaders,
                  responseType: 'text',
                  timeout: 30000,
                  signal
                });
              }
            } catch (err) {
              if (err?.name === 'AbortError') throw err;
              lastError = err;
              break;
            }

            if (res.status === 401 || res.status === 403) {
              const err = new Error(`X 登录状态无效或接口拒绝访问 (HTTP ${res.status})，请重新登录 x.com`);
              err.status = res.status;
              err.code = 'LOGIN_REQUIRED';
              throw err;
            }

            const text = res.responseText || '';
            let json = null;
            try { json = JSON.parse(text); } catch {}

            if (res.status === 400 || res.status === 404 || res.status === 422) {
              const msg = json?.errors?.map((e) => e?.message).filter(Boolean).join('; ') || json?.message || text.slice(0, 300);
              const diagMsg = `${msg} ${JSON.stringify(json?.errors || [])}`;
              if (/query not found|persisted query/i.test(diagMsg) || (/not found/i.test(msg) && !/feature|field|variable/i.test(msg))) {
                qidNotFound = true;
                lastError = new Error(`${op} HTTP ${res.status}: ${msg || 'Query not found'}`);
                lastError.status = res.status;
                lastError.code = 'QUERY_NOT_FOUND';
                this.forgetQueryId(op, qid);
                break;
              }
              if (this._adaptFromError(diagMsg, ctx)) {
                lastError = new Error(`${op} HTTP ${res.status}: ${msg}`);
                continue;
              }
              lastError = new Error(`${op} HTTP ${res.status}: ${msg || '接口不可用'}`);
              lastError.status = res.status;
              break;
            }

            if (res.status < 200 || res.status >= 300) {
              lastError = new Error(`${op} HTTP ${res.status}`);
              lastError.status = res.status;
              break;
            }

            if (!json) {
              lastError = new Error(`${op} 响应不是有效 JSON`);
              break;
            }

            if (Array.isArray(json.errors) && json.errors.length) {
              const msg = json.errors.map((e) => e?.message || '').filter(Boolean).join('; ');
              const diagMsg = `${msg} ${JSON.stringify(json.errors)}`;
              if (/query not found|persisted query/i.test(diagMsg)) {
                qidNotFound = true;
                lastError = new Error(msg);
                lastError.code = 'QUERY_NOT_FOUND';
                this.forgetQueryId(op, qid);
                break;
              }
              if (this._adaptFromError(diagMsg, ctx)) {
                lastError = new Error(msg);
                continue;
              }
              if (/query|persisted|not found|unknown|bad request/i.test(msg)) {
                lastError = new Error(msg);
                break;
              }
              const err = new Error(msg || `${op} 请求失败`);
              err.graphqlErrors = json.errors;
              throw err;
            }

            this.learnQueryId(op, qid, {
              featureMap: ctx.features,
              fieldToggleMap: ctx.fieldToggles,
              variableMap: ctx.variables,
              opName
            });
            return json;
          }
          if (qidNotFound) break;
        }
        if (qidNotFound) queryNotFoundCount++;
      }

      const allQueryNotFound = triedThisRound > 0 && queryNotFoundCount === triedThisRound;
      if (round === 0 && (allQueryNotFound || !triedThisRound) && (op === 'Likes' || op === 'Bookmarks')) {
        onProgress?.(`${op} 接口 queryId 已失效，正在通过 X 页面自动学习最新接口…`);
        const learned = await this.learnQueryIdFromPage(op, { account, signal, onProgress });
        if (learned) continue;
      }
      break;
    }

    if (lastError?.code === 'QUERY_NOT_FOUND') {
      const diag = this._lastLearnDiag;
      let diagText = '';
      if (diag && diag.op === op) {
        const dbg = diag.debug || {};
        diagText = `；学习页：${diag.opened ? '已打开' : '未能打开'}，${diag.learned ? '已捕获接口' : '未捕获到该接口请求'}${dbg.requests ? `（页面共 ${dbg.requests} 个 GraphQL 请求）` : ''}`;
      }
      const e = new Error(`${op} 接口 queryId 已失效（Query not found，已尝试 ${triedAll.length} 个候选${diagText}）。请刷新 x.com 或在浏览器中打开一次${op === 'Likes' ? '“喜欢”' : '“书签”'}页面后重试；也可在“设置 → X 接口”中手动填写 queryId。`);
      e.code = 'QUERY_NOT_FOUND';
      e.status = 404;
      e.diag = { op, tried: triedAll.slice(), learn: diag || null };
      throw e;
    }
    throw lastError || new Error(`未找到 ${op} 接口的 queryId，请先刷新 x.com 页面或登录后重试`);
  },

  // ---------- 时间线 ----------
  async fetchTimelinePage(source, account, cursor, pageSize, opts = {}) {
    const op = source === 'like' ? 'Likes' : 'Bookmarks';
    const variables = {
      count: pageSize
    };
    if (source === 'like') variables.userId = account.id;
    if (cursor) variables.cursor = cursor;
    const json = await this.requestGraphQL(op, variables, {
      signal: opts.signal,
      onProgress: opts.onProgress,
      account
    });
    return MediaParser.parseTimeline(json, source);
  },

  // ---------- 当前账号信息 ----------
  async fetchAccountInfo(userId, opts = {}) {
    const { signal } = opts;
    const info = { screenName: '', name: '', avatar: '' };
    // 1) settings.json（轻量，通常返回 screen_name）
    try {
      const res = await xmcGmRequest({
        url: 'https://api.x.com/1.1/account/settings.json?include_alt_text_compose=true',
        headers: this.apiHeaders(),
        responseType: 'text',
        timeout: 15000,
        signal
      });
      if (res.status >= 200 && res.status < 300) {
        const json = JSON.parse(res.responseText || '{}');
        if (json.screen_name) {
          info.screenName = json.screen_name;
          info.name = json.name || json.screen_name;
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }

    // 1.5) verify_credentials 兜底
    if (!info.screenName) {
      try {
        const res = await xmcGmRequest({
          url: 'https://api.x.com/1.1/account/verify_credentials.json?skip_status=true&include_entities=false',
          headers: this.apiHeaders(),
          responseType: 'text',
          timeout: 15000,
          signal
        });
        if (res.status >= 200 && res.status < 300) {
          const json = JSON.parse(res.responseText || '{}');
          if (json.screen_name) {
            info.screenName = json.screen_name;
            info.name = json.name || json.screen_name;
            info.avatar = xmcUpgradeAvatar(json.profile_image_url_https || '');
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
      }
    }

    // 2) GraphQL UserByRestId（如已有 queryId 缓存则直接使用）
    if (userId && !info.screenName) {
      try {
        const cache = this._getQidCache();
        if (cache.UserByRestId?.ids?.length) {
          const json = await this.requestGraphQL('UserByRestId', { userId, withSafetyModeUserFields: true }, { signal });
          const u = json?.data?.user?.result;
          const ul = u?.legacy || u?.core || {};
          if (ul.screen_name) {
            info.screenName = ul.screen_name;
            info.name = ul.name || ul.screen_name;
            info.avatar = xmcUpgradeAvatar(ul.profile_image_url_https || '');
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
      }
    }

    // 3) 补充头像/昵称（如果只拿到了 screen_name）
    if (userId && info.screenName && !info.avatar) {
      try {
        const cache = this._getQidCache();
        if (cache.UserByRestId?.ids?.length) {
          const json = await this.requestGraphQL('UserByRestId', { userId, withSafetyModeUserFields: true }, { signal });
          const u = json?.data?.user?.result;
          const ul = u?.legacy || u?.core || {};
          if (ul.screen_name) {
            info.screenName = ul.screen_name;
            info.name = ul.name || ul.screen_name;
            info.avatar = xmcUpgradeAvatar(ul.profile_image_url_https || '');
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
      }
    }
    return info;
  },

  // ---------- 单条推文解析（用于下载前刷新直链） ----------
  async activateGuestToken(signal) {
    const cached = KV.get('guestToken', null);
    if (cached && cached.token && Date.now() - cached.ts < 30 * 60 * 1000) return cached.token;
    const ct0 = this.getCt0();
    const headers = {
      authorization: `Bearer ${X_BEARER}`,
      'content-type': 'application/json',
      referer: 'https://x.com/',
      origin: 'https://x.com',
      ...(ct0 ? { 'x-csrf-token': ct0 } : {})
    };
    const res = await xmcGmRequest({
      method: 'POST',
      url: 'https://api.x.com/1.1/guest/activate.json',
      headers,
      data: '',
      responseType: 'text',
      timeout: 15000,
      signal
    });
    if (res.status < 200 || res.status >= 300) throw new Error(`guest_token HTTP ${res.status}`);
    const json = JSON.parse(res.responseText || '{}');
    if (!json.guest_token) throw new Error('未能获取 guest_token');
    KV.set('guestToken', { token: String(json.guest_token), ts: Date.now() });
    return String(json.guest_token);
  },

  getTweetQueryIds() {
    const ids = [];
    const overrides = Settings.get().queryIds || {};
    const ov = overrides.TweetResultByRestId;
    if (ov) ids.push(typeof ov === 'string' ? ov : ov.id);
    const cache = this._getQidCache();
    if (cache.TweetResultByRestId?.ids) ids.push(...cache.TweetResultByRestId.ids);
    ids.push(...X_TWEET_QUERY_IDS);
    try {
      document.querySelectorAll('script').forEach((s) => {
        const text = s.textContent || '';
        if (!/TweetResultByRestId/.test(text)) return;
        const matches = text.match(/queryId:"([A-Za-z0-9_-]{16,})"[^}]{0,120}operationName:"TweetResultByRestId"/g) || [];
        for (const m of matches) {
          const mm = m.match(/queryId:"([A-Za-z0-9_-]+)"/);
          if (mm?.[1]) ids.push(mm[1]);
        }
        const relay = text.match(/id:`([A-Za-z0-9_-]{8,})`[\s\S]{0,240}?name:`TweetResultByRestId`/g) || [];
        for (const m of relay) {
          const mm = m.match(/id:`([A-Za-z0-9_-]+)`/);
          if (mm?.[1]) ids.push(mm[1]);
        }
      });
    } catch {}
    return xmcUnique(ids);
  },

  async fetchTweetResult(tweetId, opts = {}) {
    const { signal } = opts;
    let guestToken = '';
    try {
      guestToken = await this.activateGuestToken(signal);
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      console.warn('[XMC] guest_token 获取失败，尝试无 token 请求:', err.message);
    }
    const ids = this.getTweetQueryIds();
    let lastError = null;

    for (const qid of ids) {
      if (signal?.aborted) {
        const e = new Error('已取消');
        e.name = 'AbortError';
        throw e;
      }
      try {
        const variables = { tweetId, withCommunity: false, includePromotedContent: false, withVoice: false };
        const params = new URLSearchParams({
          variables: JSON.stringify(variables),
          features: JSON.stringify(X_TWEET_FEATURES),
          fieldToggles: JSON.stringify(X_TWEET_FIELD_TOGGLES)
        });
        const url = `https://api.x.com/graphql/${qid}/TweetResultByRestId?${params.toString()}`;
        const headers = this.apiHeaders(guestToken ? { 'x-guest-token': guestToken } : {});
        const res = await xmcGmRequest({ url, headers, responseType: 'text', timeout: 20000, signal });
        if (res.status < 200 || res.status >= 300) {
          lastError = new Error(`TweetResultByRestId HTTP ${res.status}`);
          continue;
        }
        let json;
        try { json = JSON.parse(res.responseText || ''); } catch { lastError = new Error('TweetResult 解析失败'); continue; }
        const result = json?.data?.tweetResult?.result;
        if (!result) {
          lastError = new Error(json?.errors?.[0]?.message || '推文数据为空');
          continue;
        }
        const parsed = MediaParser.parseTweetResult(result);
        if (!parsed) { lastError = new Error('推文数据解析失败'); continue; }
        if (!parsed.media.length) throw new Error('该推文没有可下载的媒体');
        this.learnQueryId('TweetResultByRestId', qid);
        return parsed;
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        lastError = err;
      }
    }

    // 回退：当前页面状态（单条推文详情页）
    const fromState = this._parseTweetFromPageState();
    if (fromState) return fromState;
    throw lastError || new Error('无法获取 X 推文数据');
  },

  _parseTweetFromPageState() {
    try {
      const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
      const state = win.__INITIAL_STATE__ || win.__META_DATA__ || null;
      if (!state) return null;
      const seen = new WeakSet();
      let found = null;
      const walk = (node, depth) => {
        if (found || depth > 8 || !node || typeof node !== 'object' || seen.has(node)) return;
        seen.add(node);
        if (node.legacy?.extended_entities?.media || node.media_entities2) { found = node; return; }
        for (const v of Object.values(node)) {
          walk(v, depth + 1);
          if (found) return;
        }
      };
      walk(state, 0);
      if (!found) return null;
      const parsed = MediaParser.parseTweetResult(found);
      return parsed && parsed.media.length ? parsed : null;
    } catch {
      return null;
    }
  },

  // ---------- 页面请求钩子：学习 queryId / 功能开关 + 被动采集时间线 ----------
  installPageHooks() {
    if (this._hooked) return;
    this._hooked = true;
    try {
      const lm = String(location.hash || '').match(/xmclearn=([A-Za-z0-9_]+)/);
      if (lm) this._learnTarget = lm[1];
    } catch {}
    const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    if (!win) return;

    try {
      const origFetch = win.fetch;
      if (typeof origFetch === 'function') {
        win.fetch = function (input, init) {
          const url = typeof input === 'string' ? input : (input && input.url) || '';
          const promise = origFetch.apply(this, arguments);
          try {
            if (!XApi._suppressHook) {
              const headers = (init && init.headers) || (input && typeof input !== 'string' && input.headers) || null;
              XApi._onGraphQLRequest(url, promise, headers);
            }
          } catch {}
          return promise;
        };
      }
    } catch (err) {
      console.warn('[XMC] fetch hook 安装失败:', err);
    }

    try {
      const XHR = win.XMLHttpRequest;
      if (XHR && XHR.prototype) {
        const origOpen = XHR.prototype.open;
        const origSend = XHR.prototype.send;
        const origSetHeader = XHR.prototype.setRequestHeader;
        const urlMap = new WeakMap();
        const headerMap = new WeakMap();
        XHR.prototype.open = function (method, url) {
          try { urlMap.set(this, String(url)); } catch {}
          return origOpen.apply(this, arguments);
        };
        if (typeof origSetHeader === 'function') {
          XHR.prototype.setRequestHeader = function (k, v) {
            try {
              let h = headerMap.get(this);
              if (!h) { h = {}; headerMap.set(this, h); }
              h[String(k).toLowerCase()] = String(v);
            } catch {}
            return origSetHeader.apply(this, arguments);
          };
        }
        XHR.prototype.send = function () {
          try {
            const url = urlMap.get(this) || '';
            if (!XApi._suppressHook && /\/graphql\//.test(url)) {
              XApi._learnFromUrl(url, headerMap.get(this) || null);
              if (Settings.get().passiveCapture) {
                this.addEventListener('load', () => {
                  try {
                    let text = '';
                    if (this.responseType === 'json') text = JSON.stringify(this.response);
                    else if (!this.responseType || this.responseType === 'text') text = this.responseText;
                    if (text) XApi._onGraphQLResponse(url, text);
                  } catch {}
                }, { once: true });
              }
            }
          } catch {}
          return origSend.apply(this, arguments);
        };
      }
    } catch (err) {
      console.warn('[XMC] XHR hook 安装失败:', err);
    }

    if (this._learnTarget) {
      const scan = () => {
        try {
          if (typeof performance !== 'undefined' && performance.getEntriesByType) {
            for (const entry of performance.getEntriesByType('resource')) {
              if (entry?.name && /\/graphql\/[A-Za-z0-9_-]+\/[A-Za-z0-9_]+/.test(entry.name)) {
                this._learnFromUrl(entry.name);
              }
            }
          }
        } catch {}
      };
      setTimeout(scan, 1500);
      setTimeout(scan, 4000);
    }
  },

  _learnFromUrl(url, headers = null) {
    try {
      const m = String(url).match(/\/graphql\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_]+)/);
      if (!m) return null;
      const [, qid, op] = m;
      const meta = {};
      try {
        const u = new URL(url, location.origin);
        const featuresRaw = u.searchParams.get('features');
        if (featuresRaw) {
          const fm = JSON.parse(featuresRaw);
          if (fm && typeof fm === 'object') {
            meta.featureMap = fm;
            meta.featureKeys = Object.keys(fm);
          }
        }
        const ftRaw = u.searchParams.get('fieldToggles');
        if (ftRaw) {
          const ft = JSON.parse(ftRaw);
          if (ft && typeof ft === 'object') {
            meta.fieldToggleMap = ft;
            meta.fieldToggleKeys = Object.keys(ft);
          }
        }
        const varsRaw = u.searchParams.get('variables');
        if (varsRaw) {
          const vm = JSON.parse(varsRaw);
          if (vm && typeof vm === 'object') meta.variableMap = vm;
        }
      } catch {}
      let targetOp = xmcCanonicalOp(op);
      meta.opName = op;
      if (this._learnTarget && targetOp !== this._learnTarget) {
        const t = this._learnTarget.toLowerCase();
        const o = op.toLowerCase();
        if ((t === 'likes' && o.includes('like')) || (t === 'bookmarks' && o.includes('bookmark'))) {
          targetOp = this._learnTarget;
        }
      }
      if (headers) this._captureRequestHeaders(targetOp, qid, headers);
      if (this._learnTarget) {
        try {
          const nh = this._normalizeHeaders(headers);
          const dbg = KV.get('learnDebug', {}) || {};
          dbg.requests = (dbg.requests || 0) + 1;
          dbg.lastOp = op;
          dbg.lastQid = qid;
          dbg.hasTx = !!nh['x-client-transaction-id'];
          dbg.ts = Date.now();
          KV.set('learnDebug', dbg);
        } catch {}
      }
      this.learnQueryId(targetOp, qid, meta);
      if (this._learnTarget && this._learnTarget === targetOp) {
        try { KV.set('learnSignal', { op: targetOp, qid, ts: Date.now() }); } catch {}
        try { Bus.emit('queryid-learned', { op: targetOp, id: qid, learnedFromPage: true }); } catch {}
        if (!this._learnClosing) {
          this._learnClosing = true;
          setTimeout(() => {
            try {
              const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
              w.close();
            } catch {}
          }, 1500);
        }
      }
      return { qid, op: targetOp, opName: op };
    } catch {
      return null;
    }
  },

  _onGraphQLRequest(url, promise, headers = null) {
    const parsed = this._learnFromUrl(url, headers);
    if (!parsed) return;
    if (!Settings.get().passiveCapture) return;
    if (parsed.op !== 'Likes' && parsed.op !== 'Bookmarks') return;
    try {
      promise.then((resp) => {
        if (!resp || !resp.ok) return;
        try {
          resp.clone().text().then((text) => this._onGraphQLResponse(url, text)).catch(() => {});
        } catch {}
      }).catch(() => {});
    } catch {}
  },

  _onGraphQLResponse(url, text) {
    const parsed = this._learnFromUrl(url);
    if (!parsed) return;
    if (!Settings.get().passiveCapture) return;
    if (parsed.op !== 'Likes' && parsed.op !== 'Bookmarks') return;
    if (!text || text.length > 3 * 1024 * 1024) return;
    const source = parsed.op === 'Likes' ? 'like' : 'bookmark';
    this._passiveChain = this._passiveChain
      .then(() => this._processPassiveTimeline(source, text))
      .catch((err) => console.warn('[XMC] 被动采集失败:', err));
  },

  async _processPassiveTimeline(source, text) {
    const accountId = KV.get('currentAccount', '');
    if (!accountId) return;
    const twid = this.getTwidUserId();
    if (twid && twid !== accountId) return;
    if (!/(^|\.)x\.com$/i.test(location.hostname)) return;
    let json;
    try { json = JSON.parse(text); } catch { return; }
    let parsed;
    try { parsed = MediaParser.parseTimeline(json, source); } catch { return; }
    if (!parsed.rawTweets.length) return;
    let merged = 0;
    for (const rawResult of parsed.rawTweets) {
      try {
        const raw = MediaParser.parseTweetResult(rawResult);
        if (!raw || !raw.tweetId) continue;
        const normalized = Normalizer.normalizeTweet(raw, accountId, source);
        await Deduplicator.mergeTweet(accountId, normalized, source);
        merged++;
      } catch (err) {
        console.warn('[XMC] 被动合并失败:', err);
      }
    }
    if (merged > 0) {
      this._passiveCount += merged;
      Bus.emit('passive-collected', { source, count: merged });
    }
  }
};


// ==================== core/update.js ====================
// ============================================================
// core/update.js — 检查远程版本并提示更新
// ============================================================

const Updater = {
  currentVersion() {
    try {
      if (typeof GM_info !== 'undefined' && GM_info?.script?.version) {
        return String(GM_info.script.version);
      }
    } catch {}
    return (typeof XMC_BUILD !== 'undefined' && XMC_BUILD.version) ? XMC_BUILD.version : '0.0.0';
  },

  updateURL() {
    return (typeof XMC_BUILD !== 'undefined' && XMC_BUILD.updateURL) || '';
  },

  downloadURL() {
    return (typeof XMC_BUILD !== 'undefined' && XMC_BUILD.downloadURL) || '';
  },

  parseVersion(text) {
    const m = String(text || '').match(/@version\s+([0-9]+(?:\.[0-9]+)*)/i);
    return m ? m[1] : '';
  },

  compare(a, b) {
    const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  },

  async fetchRemoteVersion() {
    const base = this.updateURL() || this.downloadURL();
    if (!base) throw new Error('未配置更新地址');
    const url = base + (base.includes('?') ? '&' : '?') + 't=' + Date.now();
    const res = await xmcGmRequest({
      method: 'GET',
      url,
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      timeout: 15000
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error('检查更新失败: HTTP ' + res.status);
    }
    const latest = this.parseVersion(res.responseText || res.response || '');
    if (!latest) throw new Error('更新地址没有返回版本号');
    return latest;
  },

  async check() {
    const current = this.currentVersion();
    const latest = await this.fetchRemoteVersion();
    return {
      current,
      latest,
      hasUpdate: this.compare(latest, current) > 0,
      downloadURL: this.downloadURL() || this.updateURL()
    };
  },

  openInstallPage() {
    const url = this.downloadURL() || this.updateURL();
    if (!url) return false;
    try {
      if (typeof GM_openInTab === 'function') {
        GM_openInTab(url, { active: true, insert: true });
        return true;
      }
    } catch {}
    try { window.open(url, '_blank', 'noopener'); return true; } catch {}
    return false;
  }
};


// ==================== collectors/pagination.js ====================
// ============================================================
// collectors/pagination.js — 通用时间线分页采集
// 支持：增量、全量、断点续采、失败重试、成功/失败计数、游标去重
// ============================================================

const Pagination = {
  stateKey(accountId, source) {
    return `${accountId}:${source}`;
  },

  async getState(accountId, source) {
    const key = this.stateKey(accountId, source);
    let st = await DB.get('sync_state', key);
    if (!st) {
      st = {
        key,
        accountId,
        source,
        cursor: null,
        status: 'idle',
        mode: null,
        updatedAt: 0,
        lastSyncAt: 0,
        lastRun: null
      };
    }
    return st;
  },

  async saveState(st) {
    st.updatedAt = Date.now();
    await DB.put('sync_state', st);
    Bus.emit('sync-state', { key: st.key, accountId: st.accountId, source: st.source, status: st.status });
  },

  async sync(options) {
    const {
      account,
      source,
      mode = 'incremental',
      pageSize = 20,
      maxPages = 0,
      signal,
      onProgress,
      fetchPage
    } = options;

    const key = this.stateKey(account.id, source);
    let st = await this.getState(account.id, source);

    if (st.status === 'syncing' && Date.now() - (st.updatedAt || 0) < 3 * 60 * 1000) {
      const err = new Error('该账号正在同步中，请等待当前同步完成');
      err.code = 'SYNC_BUSY';
      throw err;
    }

    const resume = mode === 'incremental' && st.cursor && ['paused', 'error', 'syncing'].includes(st.status);
    const fullMode = mode === 'full' || st.mode === 'full';
    let cursor = mode === 'full' ? null : (resume ? st.cursor : null);
    const stopOnKnown = mode === 'incremental' && !fullMode && !resume;

    const seenCursors = new Set();
    let success = 0;
    let failed = 0;
    let pages = 0;
    let emptyPages = 0;

    st.status = 'syncing';
    st.mode = fullMode ? 'full' : 'incremental';
    st.error = null;
    st.cursor = cursor;
    st.success = 0;
    st.failed = 0;
    st.startedAt = Date.now();
    await this.saveState(st);

    const abortError = () => {
      const e = new Error('同步已暂停，下次同步将从断点继续');
      e.name = 'AbortError';
      e.code = 'ABORTED';
      return e;
    };

    try {
      while (true) {
        if (signal?.aborted) throw abortError();
        if (maxPages > 0 && pages >= maxPages) {
          st.status = 'paused';
          st.cursor = cursor;
          st.mode = fullMode ? 'full' : 'incremental';
          st.success = success;
          st.failed = failed;
          st.lastRun = { success, failed, pages, mode: st.mode, at: Date.now(), partial: true };
          await this.saveState(st);
          return { success, failed, pages, partial: true, reason: 'maxPages', cursor };
        }

        let page = null;
        let pageError = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          if (signal?.aborted) throw abortError();
          try {
            page = await fetchPage(cursor, pageSize, { signal });
            pageError = null;
            break;
          } catch (err) {
            if (err?.name === 'AbortError') throw err;
            pageError = err;
            if (err?.status === 401 || err?.status === 403 || err?.code === 'LOGIN_REQUIRED' || err?.code === 'QUERY_NOT_FOUND') break;
            if (attempt === 0) await xmcSleep(800);
          }
        }
        if (pageError) {
          failed++;
          st.status = 'error';
          st.error = pageError.message || String(pageError);
          st.cursor = cursor;
          st.success = success;
          st.failed = failed;
          st.lastRun = { success, failed, pages, mode: st.mode, at: Date.now(), error: st.error };
          await this.saveState(st);
          throw pageError;
        }

        pages++;
        const rawTweets = Array.isArray(page?.rawTweets) ? page.rawTweets : [];
        let pageKnown = 0;

        for (const rawResult of rawTweets) {
          if (signal?.aborted) throw abortError();
          try {
            const raw = MediaParser.parseTweetResult(rawResult);
            if (!raw || !raw.tweetId) { failed++; continue; }
            const existed = await Deduplicator.hasTweetWithSource(account.id, raw.tweetId, source);
            const normalized = Normalizer.normalizeTweet(raw, account.id, source);
            await Deduplicator.mergeTweet(account.id, normalized, source);
            success++;
            if (existed) pageKnown++;
          } catch (err) {
            failed++;
            console.warn('[XMC] 处理推文失败:', err);
          }
        }

        const nextCursor = page?.bottomCursor || '';
        st.cursor = nextCursor || cursor;
        st.success = success;
        st.failed = failed;
        st.processed = success + failed;
        st.pages = pages;
        await this.saveState(st);

        onProgress?.({
          source,
          page: pages,
          success,
          failed,
          total: rawTweets.length,
          known: pageKnown,
          cursor: nextCursor
        });

        if (!nextCursor || nextCursor === cursor || seenCursors.has(nextCursor)) {
          cursor = null;
          break;
        }
        seenCursors.add(nextCursor);
        cursor = nextCursor;
        st.cursor = cursor;

        if (stopOnKnown && rawTweets.length > 0 && pageKnown === rawTweets.length) {
          // 整页推文都已采集过，说明已追上历史数据
          cursor = null;
          break;
        }
        if (rawTweets.length === 0) {
          emptyPages++;
          if (emptyPages >= 2) { cursor = null; break; }
        } else {
          emptyPages = 0;
        }
        await xmcSleep(320 + Math.floor(Math.random() * 180));
      }

      st.status = 'completed';
      st.cursor = null;
      st.mode = null;
      st.error = null;
      st.lastSyncAt = Date.now();
      st.lastRun = {
        success,
        failed,
        pages,
        mode: fullMode ? 'full' : 'incremental',
        at: Date.now()
      };
      st.success = success;
      st.failed = failed;
      await this.saveState(st);
      return { success, failed, pages, partial: false };
    } catch (err) {
      if (err?.name === 'AbortError' || err?.code === 'ABORTED') {
        st.status = 'paused';
        st.cursor = cursor;
        st.mode = fullMode ? 'full' : 'incremental';
        st.success = success;
        st.failed = failed;
        st.lastRun = {
          success,
          failed,
          pages,
          mode: st.mode,
          at: Date.now(),
          paused: true
        };
        await this.saveState(st);
        throw abortError();
      }
      throw err;
    }
  }
};


// ==================== collectors/likes.js ====================
// ============================================================
// collectors/likes.js — 当前账号点赞采集
// ============================================================

const LikesCollector = {
  async sync(account, options = {}) {
    const settings = Settings.get();
    return Pagination.sync({
      account,
      source: 'like',
      mode: options.mode || 'incremental',
      pageSize: options.pageSize || settings.pageSize || 20,
      maxPages: options.maxPages ?? settings.likeMaxPages ?? settings.maxPages ?? 0,
      signal: options.signal,
      onProgress: options.onProgress,
      fetchPage: async (cursor, pageSize, opts) => {
        return XApi.fetchTimelinePage('like', account, cursor, pageSize, {
          signal: opts?.signal,
          onProgress: options.onDiscoveryProgress
        });
      }
    });
  }
};


// ==================== collectors/bookmarks.js ====================
// ============================================================
// collectors/bookmarks.js — 当前账号书签采集
// ============================================================

const BookmarksCollector = {
  async sync(account, options = {}) {
    const settings = Settings.get();
    return Pagination.sync({
      account,
      source: 'bookmark',
      mode: options.mode || 'incremental',
      pageSize: options.pageSize || settings.pageSize || 20,
      maxPages: options.maxPages ?? settings.bookmarkMaxPages ?? settings.maxPages ?? 0,
      signal: options.signal,
      onProgress: options.onProgress,
      fetchPage: async (cursor, pageSize, opts) => {
        return XApi.fetchTimelinePage('bookmark', account, cursor, pageSize, {
          signal: opts?.signal,
          onProgress: options.onDiscoveryProgress
        });
      }
    });
  }
};


// ==================== collectors/dom-collector.js ====================
// ============================================================
// collectors/dom-collector.js — DOM 解析备用采集
// 仅在 X 点赞 / 书签页面手动触发，用于接口不可用时的兜底
// ============================================================

const DomCollector = {
  async collectVisibleTweets() {
    const path = location.pathname;
    let source = null;
    if (/\/likes\/?$/i.test(path) || /\/likes\//i.test(path) || /\/i\/history\/likes/i.test(path)) source = 'like';
    else if (/\/i\/bookmarks/i.test(path) || /\/bookmarks/i.test(path) || /\/i\/history\/?$/i.test(path) || /\/i\/history\/bookmarks/i.test(path)) source = 'bookmark';
    if (!source) {
      return { ok: false, error: '请在 X 的「点赞」或「书签」页面使用此功能' };
    }
    const accountId = KV.get('currentAccount', '');
    if (!accountId) {
      return { ok: false, error: '尚未识别账号，请先打开一次 路南X助手' };
    }
    const articles = Array.from(document.querySelectorAll('article[data-testid="tweet"]'));
    let success = 0;
    let failed = 0;
    const seen = new Set();

    for (const article of articles) {
      try {
        const timeEl = article.querySelector('time');
        const linkEl = timeEl?.closest('a[href*="/status/"]');
        if (!linkEl) continue;
        const href = linkEl.getAttribute('href') || '';
        const m = href.match(/^\/([A-Za-z0-9_]+)\/status\/(\d+)/);
        if (!m) continue;
        const screenName = m[1];
        const tweetId = m[2];
        if (seen.has(tweetId)) continue;
        seen.add(tweetId);

        const userNameEl = article.querySelector('[data-testid="User-Name"]');
        const name = userNameEl?.querySelector('span')?.textContent?.trim() || screenName;
        const avatar = article.querySelector('[data-testid="Tweet-User-Avatar"] img')?.src || '';
        const text = article.querySelector('[data-testid="tweetText"]')?.innerText?.trim() || '';
        const createdAt = timeEl?.dateTime ? Date.parse(timeEl.dateTime) : Date.now();

        const media = [];
        let idx = 0;
        for (const img of Array.from(article.querySelectorAll('[data-testid="tweetPhoto"] img'))) {
          const src = img.currentSrc || img.src || '';
          if (!/pbs\.twimg\.com\/media\//.test(src)) continue;
          if (img.closest('[data-testid="videoPlayer"], [data-testid="videoComponent"]')) continue;
          const base = src.replace(/([?&])name=[^&]+/g, '$1').replace(/[?&]$/, '');
          const photoId = (base.match(/\/media\/([A-Za-z0-9_-]+)/) || [])[1];
          media.push({
            mediaId: photoId || `${tweetId}:dom:${idx}`,
            index: idx,
            type: 'image',
            thumbUrl: xmcWithName(base, 'small'),
            url: xmcWithName(base, 'orig'),
            backupUrls: [],
            width: img.naturalWidth || null,
            height: img.naturalHeight || null,
            duration: null,
            animated: false
          });
          idx++;
        }
        for (const v of Array.from(article.querySelectorAll('video'))) {
          const src = v.currentSrc || v.src || '';
          if (!/^https?:/i.test(src)) continue;
          const videoId = ((src + ' ' + (v.poster || '')).match(/(?:amplify_video|ext_tw_video|tweet_video)(?:_thumb)?\/(\d{6,})/) || [])[1];
          media.push({
            mediaId: videoId || `${tweetId}:dom:v${idx}`,
            index: idx,
            type: /tweet_video|animated_gif/i.test(src) ? 'gif' : 'video',
            thumbUrl: v.poster || '',
            url: src,
            backupUrls: [],
            width: v.videoWidth || null,
            height: v.videoHeight || null,
            duration: Number.isFinite(v.duration) ? v.duration : null,
            animated: false
          });
          idx++;
        }
        if (!media.length) continue;

        const raw = {
          tweetId,
          author: { id: '', name, screenName, avatar: xmcUpgradeAvatar(avatar) },
          text,
          createdAt,
          url: `https://x.com/${screenName}/status/${tweetId}`,
          media
        };
        const normalized = Normalizer.normalizeTweet(raw, accountId, source);
        await Deduplicator.mergeTweet(accountId, normalized, source);
        success++;
      } catch (err) {
        failed++;
        console.warn('[XMC] DOM 解析推文失败:', err);
      }
    }

    if (success > 0) {
      Bus.emit('passive-collected', { source, count: success });
    }
    return { ok: true, success, failed, source, total: articles.length };
  }
};


// ==================== core/account.js ====================
// ============================================================
// core/account.js — X 账号识别与多账号管理
// ============================================================

const Account = {
  async list() {
    const all = await DB.getAll('accounts');
    return all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  },

  async getCurrent() {
    const id = KV.get('currentAccount', '');
    if (!id) return null;
    return DB.get('accounts', id);
  },

  async setCurrent(userId) {
    KV.set('currentAccount', userId);
  },

  readDomAccount() {
    try {
      const link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
      if (link) {
        const href = link.getAttribute('href') || '';
        const m = href.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
        if (m) {
          const low = m[1].toLowerCase();
          if (!['home', 'explore', 'notifications', 'messages', 'i', 'search', 'settings', 'compose', 'bookmarks', 'lists', 'communities', 'premium'].includes(low)) {
            return { screenName: m[1] };
          }
        }
      }
      const switcher = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
      if (switcher) {
        const text = switcher.textContent || '';
        const m = text.match(/@([A-Za-z0-9_]{1,15})/);
        if (m) return { screenName: m[1] };
      }
      const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
      const initial = win.__INITIAL_DATA__ || win.__INITIAL_STATE__ || null;
      const guessed = initial?.viewer?.screen_name
        || initial?.user?.screen_name
        || initial?.session?.screen_name
        || '';
      if (guessed) return { screenName: guessed };
    } catch {}
    return null;
  },

  async detect(opts = {}) {
    const ct0 = XApi.getCookie('ct0');
    const userId = XApi.getTwidUserId();
    if (!ct0 || !userId) {
      return {
        loggedIn: false,
        reason: '未检测到有效的 X 登录状态，请先在 x.com 登录当前账号'
      };
    }

    const existing = await DB.get('accounts', userId);
    let screenName = existing?.screenName || '';
    let name = existing?.name || '';
    let avatar = existing?.avatar || '';

    const dom = this.readDomAccount();
    if (dom?.screenName) screenName = dom.screenName;

    let apiInfo = null;
    try {
      apiInfo = await XApi.fetchAccountInfo(userId, { signal: opts.signal });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      if (!opts.silent) console.warn('[XMC] 获取账号资料失败:', err.message);
    }
    if (apiInfo?.screenName) screenName = apiInfo.screenName;
    if (apiInfo?.name) name = apiInfo.name;
    if (apiInfo?.avatar) avatar = apiInfo.avatar;

    const account = {
      id: userId,
      userId,
      screenName: screenName || '',
      name: name || screenName || `X 用户 ${userId}`,
      avatar: avatar || '',
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now(),
      lastLoginAt: Date.now()
    };
    await DB.put('accounts', account);
    KV.set('currentAccount', userId);
    return { loggedIn: true, account };
  },

  async ensureCurrent(opts = {}) {
    const ct0 = XApi.getCookie('ct0');
    const userId = XApi.getTwidUserId();
    if (!ct0 || !userId) {
      return {
        loggedIn: false,
        reason: '未检测到有效的 X 登录状态，请先在 x.com 登录当前账号'
      };
    }
    const current = await this.getCurrent();
    if (current && current.id === userId && current.screenName && !opts.force) {
      return { loggedIn: true, account: current };
    }
    return this.detect(opts);
  },

  async switchTo(userId) {
    const acc = await DB.get('accounts', userId);
    if (!acc) return null;
    KV.set('currentAccount', userId);
    Bus.emit('account-switched', { accountId: userId });
    return acc;
  },

  isProbablyLoggedIn() {
    return !!(XApi.getCookie('ct0') && XApi.getTwidUserId());
  }
};


// ==================== tags/manager.js ====================
// ============================================================
// tags/manager.js — 自定义标签系统（本地标签，不绑定文件路径）
// ============================================================

const TAG_COLORS = [
  '#1d9bf0', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316',
  '#eab308', '#22c55e', '#14b8a6', '#06b6d4', '#64748b'
];

const Tags = {
  colors: TAG_COLORS,

  async list() {
    const tags = await DB.getAll('tags');
    return tags.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  },

  sanitizeColor(color, fallback = TAG_COLORS[0]) {
    return /^#[0-9a-fA-F]{6}$/.test(String(color || '')) ? String(color) : fallback;
  },

  async create({ name, color }) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('标签名称不能为空');
    if (clean.length > 30) throw new Error('标签名称不能超过 30 个字符');
    const existing = await DB.getAll('tags');
    if (existing.some((t) => t.name.toLowerCase() === clean.toLowerCase())) {
      throw new Error('已存在同名标签');
    }
    const tag = {
      id: 'tag_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8),
      name: clean,
      color: this.sanitizeColor(color, TAG_COLORS[existing.length % TAG_COLORS.length]),
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await DB.put('tags', tag);
    Bus.emit('tags-changed', { tagId: tag.id });
    return tag;
  },

  async update(id, patch) {
    const tag = await DB.get('tags', id);
    if (!tag) throw new Error('标签不存在');
    if (patch.name !== undefined) {
      const clean = String(patch.name || '').trim();
      if (!clean) throw new Error('标签名称不能为空');
      const all = await DB.getAll('tags');
      if (all.some((t) => t.id !== id && t.name.toLowerCase() === clean.toLowerCase())) {
        throw new Error('已存在同名标签');
      }
      tag.name = clean;
    }
    if (patch.color) tag.color = this.sanitizeColor(patch.color, tag.color);
    tag.updatedAt = Date.now();
    await DB.put('tags', tag);
    Bus.emit('tags-changed', { tagId: id });
    return tag;
  },

  async remove(id) {
    await DB.del('tags', id);
    const tweetRels = await DB.getAllByIndex('tweet_tags', 'tagId', id);
    if (tweetRels.length) await DB.bulkDel('tweet_tags', tweetRels.map((r) => r.key));
    const mediaRels = await DB.getAllByIndex('media_tags', 'tagId', id);
    if (mediaRels.length) await DB.bulkDel('media_tags', mediaRels.map((r) => r.key));
    Bus.emit('tags-changed', { tagId: id, removed: true });
  },

  async getRelations(accountId) {
    const [tweetRels, mediaRels] = await Promise.all([
      DB.getAllByIndex('tweet_tags', 'accountId', accountId),
      DB.getAllByIndex('media_tags', 'accountId', accountId)
    ]);
    const tweetTags = new Map();
    for (const r of tweetRels) {
      if (!tweetTags.has(r.tweetId)) tweetTags.set(r.tweetId, new Set());
      tweetTags.get(r.tweetId).add(r.tagId);
    }
    const mediaTags = new Map();
    for (const r of mediaRels) {
      if (!mediaTags.has(r.mediaKey)) mediaTags.set(r.mediaKey, new Set());
      mediaTags.get(r.mediaKey).add(r.tagId);
    }
    return { tweetTags, mediaTags, tweetRels, mediaRels };
  },

  async addTweetTag(accountId, tweetId, tagId) {
    const key = `${accountId}:${tweetId}:${tagId}`;
    await DB.put('tweet_tags', { key, accountId, tweetId, tagId, createdAt: Date.now() });
    Bus.emit('tags-changed', { tweetId, tagId });
  },

  async removeTweetTag(accountId, tweetId, tagId) {
    await DB.del('tweet_tags', `${accountId}:${tweetId}:${tagId}`);
    Bus.emit('tags-changed', { tweetId, tagId });
  },

  async addMediaTag(accountId, mediaKey, tweetId, tagId) {
    const key = `${accountId}:${mediaKey}:${tagId}`;
    await DB.put('media_tags', { key, accountId, mediaKey, tweetId, tagId, createdAt: Date.now() });
    Bus.emit('tags-changed', { mediaKey, tagId });
  },

  async removeMediaTag(accountId, mediaKey, tagId) {
    await DB.del('media_tags', `${accountId}:${mediaKey}:${tagId}`);
    Bus.emit('tags-changed', { mediaKey, tagId });
  },

  async addTweetTagsBatch(accountId, tweetIds, tagId) {
    const now = Date.now();
    const rows = Array.from(new Set(tweetIds)).map((tweetId) => ({
      key: `${accountId}:${tweetId}:${tagId}`,
      accountId,
      tweetId,
      tagId,
      createdAt: now
    }));
    await DB.bulkPut('tweet_tags', rows);
    Bus.emit('tags-changed', { tagId });
    return rows.length;
  },

  async addMediaTagsBatch(accountId, mediaList, tagId) {
    const now = Date.now();
    const rows = mediaList.map((m) => ({
      key: `${accountId}:${m.key}:${tagId}`,
      accountId,
      mediaKey: m.key,
      tweetId: m.tweetId,
      tagId,
      createdAt: now
    }));
    await DB.bulkPut('media_tags', rows);
    Bus.emit('tags-changed', { tagId });
    return rows.length;
  },

  async counts(accountId) {
    const tags = await this.list();
    const { tweetRels, mediaRels } = await this.getRelations(accountId);
    const map = new Map();
    for (const t of tags) map.set(t.id, { tweets: 0, media: 0 });
    const tweetSeen = new Set();
    for (const r of tweetRels) {
      const entry = map.get(r.tagId);
      if (!entry) continue;
      const k = r.tweetId;
      if (!tweetSeen.has(k + ':' + r.tagId)) {
        tweetSeen.add(k + ':' + r.tagId);
        entry.tweets++;
      }
    }
    for (const r of mediaRels) {
      const entry = map.get(r.tagId);
      if (entry) entry.media++;
    }
    return map;
  }
};


// ==================== downloader/plugin-bridge.js ====================
// ============================================================
// downloader/plugin-bridge.js — 视频下载助手（v0.2.10）X 模块适配桥
//
// 说明：原插件为 SystemJS 打包单文件，未暴露任何全局 API。
// 本模块依据其 MIT 许可源码，移植并封装了 X 媒体的解析与下载管线：
//   - TweetResultByRestId 解析（guest token / queryId / 页面状态回退）
//   - video.twimg.com 页面上下文流式 fetch + GM_xmlhttpRequest blob 回退
//   - 最高码率 MP4 候选排序、原图 name=orig、<a download> 保存
// 原插件版权：Makoto (MIT) https://github.com/MakotoArai-CN/video-download-helper
// ============================================================

const PluginBridge = {
  PLUGIN_INFO: {
    name: '视频下载助手 - 多平台',
    version: '0.2.10',
    author: 'Makoto',
    license: 'MIT',
    namespace: 'https://github.com/MakotoArai-CN/video-download-helper'
  },

  detectPlugin() {
    try {
      if (document.querySelector('[class*="bdl-"], [id^="bdl-"]')) return true;
      const styles = document.querySelectorAll('style');
      for (const s of styles) {
        if ((s.textContent || '').includes('--bdl-')) return true;
      }
    } catch {}
    return false;
  },

  mediaHeaders() {
    return {
      Referer: 'https://x.com/',
      Origin: 'https://x.com',
      'User-Agent': navigator.userAgent
    };
  },

  extractTweetId(url) {
    try {
      const m = new URL(url, location.href).pathname.match(/\/status(?:es)?\/(\d{5,25})/);
      return m ? m[1] : '';
    } catch {
      const m = String(url || '').match(/\/status(?:es)?\/(\d{5,25})/);
      return m ? m[1] : '';
    }
  },

  // 复用 XApi 中移植自原插件的 TweetResultByRestId 解析逻辑
  async resolveTweetMedia(tweetUrl, options = {}) {
    const tweetId = this.extractTweetId(tweetUrl);
    if (!tweetId) throw new Error('未能识别推文 ID');
    const parsed = await XApi.fetchTweetResult(tweetId, { signal: options.signal });
    if (!parsed || !parsed.media.length) throw new Error('该推文没有可下载的媒体');
    return {
      tweetId: parsed.tweetId,
      author: parsed.author,
      text: parsed.text,
      url: parsed.url,
      media: parsed.media
    };
  },

  _validateBlob(blob) {
    if (!blob || !blob.size) throw new Error('下载失败: 响应体为空');
    if (/^(?:text\/html|application\/json)/i.test(blob.type || '')) {
      throw new Error('原站返回了登录或错误页面，未保存为媒体文件');
    }
    return blob;
  },

  async _fetchBlobInPageContext(url, { onProgress, signal } = {}) {
    const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const fetchFn = win && typeof win.fetch === 'function' ? win.fetch.bind(win) : null;
    if (!fetchFn) throw new Error('页面上下文 fetch 不可用');
    if (signal?.aborted) {
      const e = new Error('已取消');
      e.name = 'AbortError';
      throw e;
    }
    const res = await fetchFn(url, { credentials: 'omit', mode: 'cors' });
    if (!res.ok) throw new Error(`下载失败: HTTP ${res.status}`);
    const total = parseInt(res.headers.get('Content-Length') || '0', 10);
    let blob;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks = [];
      let loaded = 0;
      let lastEmit = 0;
      const onAbort = () => { try { reader.cancel(); } catch {} };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      try {
        for (;;) {
          if (signal?.aborted) {
            try { await reader.cancel(); } catch {}
            const e = new Error('已取消');
            e.name = 'AbortError';
            throw e;
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            loaded += value.length;
            const now = Date.now();
            if (onProgress && (now - lastEmit > 100 || (total && loaded >= total))) {
              lastEmit = now;
              onProgress(loaded, total || 0);
            }
          }
        }
      } finally {
        if (signal) signal.removeEventListener('abort', onAbort);
      }
      blob = new Blob(chunks, { type: res.headers.get('content-type') || 'application/octet-stream' });
    } else {
      blob = await res.blob();
    }
    if (onProgress) onProgress(blob.size, total || blob.size);
    return this._validateBlob(blob);
  },

  async _fetchBlobWithGM(url, { onProgress, signal, headers } = {}) {
    const res = await xmcGmRequest({
      method: 'GET',
      url,
      headers: headers || this.mediaHeaders(),
      responseType: 'blob',
      timeout: 120000,
      signal,
      onProgress: (ev) => {
        if (onProgress && ev && typeof ev.loaded === 'number') {
          onProgress(ev.loaded, ev.total || 0);
        }
      }
    });
    if (res.status < 200 || res.status >= 300) throw new Error(`下载失败: HTTP ${res.status}`);
    let blob = res.response;
    if (!(blob instanceof Blob)) {
      blob = new Blob([blob], { type: 'application/octet-stream' });
    }
    return this._validateBlob(blob);
  },

  // 与原插件 fetchBlobCandidates 一致：候选地址逐个尝试，页面上下文优先
  async fetchBlobCandidates(candidates, options = {}) {
    const list = xmcUnique((candidates || []).filter(Boolean));
    if (!list.length) throw new Error('未找到可下载地址');
    const { onProgress, signal } = options;
    let lastError = null;

    for (let i = 0; i < list.length; i++) {
      const url = list[i];
      if (signal?.aborted) {
        const e = new Error('已取消');
        e.name = 'AbortError';
        throw e;
      }
      const report = (loaded, total) => onProgress?.(loaded, total, i + 1, list.length);
      report(0, 0);

      let pageContextHost = false;
      try {
        pageContextHost = /(^|\.)video\.twimg\.com$/i.test(new URL(url).hostname);
      } catch {}

      if (pageContextHost) {
        try {
          return await this._fetchBlobInPageContext(url, { onProgress: report, signal });
        } catch (err) {
          if (err?.name === 'AbortError') throw err;
          lastError = err;
          try {
            return await this._fetchBlobWithGM(url, { onProgress: report, signal });
          } catch (err2) {
            if (err2?.name === 'AbortError') throw err2;
            lastError = err2;
            continue;
          }
        }
      } else {
        try {
          return await this._fetchBlobWithGM(url, { onProgress: report, signal });
        } catch (err) {
          if (err?.name === 'AbortError') throw err;
          lastError = err;
        }
      }
    }
    throw lastError || new Error('所有下载地址均不可用');
  },

  // 与原插件 saveFile 一致：Blob URL + <a download> 保存到浏览器默认下载目录
  saveBlob(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename || 'x-media';
    a.style.display = 'none';
    (document.body || document.documentElement).appendChild(a);
    a.click();
    const delay = Math.min(60000, Math.max(3000, 1500 * Math.round(blob.size / (4 * 1024 * 1024))));
    setTimeout(() => {
      try { a.remove(); } catch {}
      try { URL.revokeObjectURL(objectUrl); } catch {}
    }, delay);
  }
};


// ==================== downloader/queue.js ====================
// ============================================================
// downloader/queue.js — 下载任务队列（并发、暂停、继续、取消、重试）
// ============================================================

class DownloadQueue {
  constructor(options = {}) {
    this.items = (options.items || []).map((it) => ({
      media: it.media,
      tweet: it.tweet || null
    }));
    this.concurrency = Math.max(1, Math.min(4, Number(options.concurrency) || 2));
    this.skipDownloaded = options.skipDownloaded !== false;
    this.refreshVideoUrls = options.refreshVideoUrls !== false;
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : null;

    this.tasks = this.items.map((item, index) => ({
      id: index,
      item,
      status: 'pending',
      loaded: 0,
      total: 0,
      progress: null,
      speed: 0,
      _speedAt: 0,
      _speedLoaded: 0,
      error: null,
      result: null,
      startedAt: 0,
      finishedAt: 0
    }));

    this.paused = false;
    this.cancelled = false;
    this.finished = false;
    this.active = 0;
    this.aborters = new Map();
    this.startedAt = 0;
    this._resolve = null;
    this._promise = null;
  }

  stats() {
    const counts = { total: this.tasks.length, pending: 0, running: 0, done: 0, failed: 0, skipped: 0, cancelled: 0 };
    for (const t of this.tasks) {
      if (t.status === 'pending') counts.pending++;
      else if (t.status === 'running') counts.running++;
      else if (t.status === 'done') counts.done++;
      else if (t.status === 'failed') counts.failed++;
      else if (t.status === 'skipped') counts.skipped++;
      else if (t.status === 'cancelled') counts.cancelled++;
    }
    counts.finished = this.finished;
    counts.paused = this.paused;
    counts.cancelledQueue = this.cancelled;
    counts.concurrency = this.concurrency;
    counts.durationMs = this.startedAt ? (this.finished ? (this.finishedAt || Date.now()) - this.startedAt : Date.now() - this.startedAt) : 0;
    return counts;
  }

  emit(event) {
    if (this.onEvent) {
      try { this.onEvent(event, this); } catch (err) { console.warn('[XMC] queue listener error', err); }
    }
  }

  start() {
    if (this._promise) return this._promise;
    this.startedAt = Date.now();
    this._promise = new Promise((resolve) => { this._resolve = resolve; });
    this.emit({ type: 'start', stats: this.stats() });
    this._markQueued().finally(() => this._pump());
    return this._promise;
  }

  async _markQueued() {
    const updates = [];
    for (const task of this.tasks) {
      const media = task.item.media;
      if (!media) continue;
      if (this.skipDownloaded && media.downloadStatus === 'done') continue;
      media.downloadStatus = 'queued';
      media.error = null;
      updates.push({ ...media });
    }
    if (!updates.length) return;
    try { await DB.bulkPut('media', updates); } catch (err) { console.warn('[XMC] 更新排队状态失败:', err); }
  }

  _pump() {
    if (this.finished) return;
    while (!this.paused && !this.cancelled && this.active < this.concurrency) {
      const task = this.tasks.find((t) => t.status === 'pending');
      if (!task) break;
      this._run(task);
    }
    this._checkDone();
  }

  async _run(task) {
    const { media, tweet } = task.item;
    task.status = 'running';
    task.startedAt = Date.now();
    this.active++;
    const ac = new AbortController();
    this.aborters.set(task, ac);
    this.emit({ type: 'task-start', task, stats: this.stats() });

    if (media && !(this.skipDownloaded && media.downloadStatus === 'done')) {
      media.downloadStatus = 'downloading';
      media.error = null;
      try { await DB.put('media', { ...media }); } catch {}
    }

    let lastProgressEmit = 0;
    try {
      const result = await MediaDownloader.download(media, {
        tweet,
        signal: ac.signal,
        skipDownloaded: this.skipDownloaded,
        refreshVideoUrls: this.refreshVideoUrls,
        onProgress: (loaded, total) => {
          const now = Date.now();
          if (loaded < (task._speedLoaded || 0)) {
            task._speedAt = now;
            task._speedLoaded = loaded;
            task.speed = 0;
          } else if (!task._speedAt) {
            task._speedAt = task.startedAt || now;
            task._speedLoaded = 0;
          }
          const dt = (now - task._speedAt) / 1000;
          if (dt >= 0.35) {
            task.speed = Math.max(0, (loaded - (task._speedLoaded || 0)) / dt);
            task._speedAt = now;
            task._speedLoaded = loaded;
          } else if (!task.speed && dt > 0 && loaded > 0) {
            task.speed = loaded / Math.max(dt, 0.2);
          }
          task.loaded = loaded;
          task.total = total;
          task.progress = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null;
          if (now - lastProgressEmit > 120) {
            lastProgressEmit = now;
            this.emit({ type: 'task-progress', task, stats: this.stats() });
          }
        }
      });

      task.result = result;
      task.finishedAt = Date.now();

      if (result.status === 'skipped') {
        task.status = 'skipped';
        task.progress = 100;
        task.speed = 0;
        await this._recordDownload(task, 'skipped', null, result);
      } else {
        task.status = 'done';
        task.progress = 100;
        task.speed = 0;
        if (result.size) {
          task.loaded = result.size;
          task.total = result.size;
        }
        if (media) {
          media.downloadStatus = 'done';
          media.downloadedAt = Date.now();
          media.error = null;
          media.size = result.size ?? media.size ?? null;
          media.filename = result.filename || media.filename;
          try { await DB.put('media', { ...media }); } catch {}
        }
        await this._recordDownload(task, 'done', null, result);
      }
      this.emit({ type: 'task-done', task, stats: this.stats() });
    } catch (err) {
      task.finishedAt = Date.now();
      if (this.cancelled || err?.name === 'AbortError') {
        task.status = 'cancelled';
        if (media) {
          media.downloadStatus = media.downloadedAt ? 'done' : 'idle';
          try { await DB.put('media', { ...media }); } catch {}
        }
        this.emit({ type: 'task-cancelled', task, stats: this.stats() });
      } else {
        const message = err?.message || String(err);
        task.status = 'failed';
        task.error = message;
        if (media) {
          media.downloadStatus = 'failed';
          media.error = message;
          try { await DB.put('media', { ...media }); } catch {}
        }
        await this._recordDownload(task, 'failed', message, null);
        this.emit({ type: 'task-failed', task, error: message, stats: this.stats() });
      }
    } finally {
      this.active--;
      this.aborters.delete(task);
      this.emit({ type: 'state', stats: this.stats() });
      this._pump();
    }
  }

  async _recordDownload(task, status, error, result) {
    const media = task.item.media;
    if (!media) return;
    try {
      await DB.put('downloads', {
        accountId: media.accountId,
        mediaKey: media.key,
        tweetId: media.tweetId,
        filename: (result && result.filename) || media.filename || '',
        type: media.type,
        status,
        error: error || null,
        size: (result && result.size) ?? media.size ?? null,
        url: (result && result.url) || media.url || '',
        startedAt: task.startedAt || Date.now(),
        finishedAt: task.finishedAt || Date.now(),
        durationMs: (task.finishedAt || Date.now()) - (task.startedAt || Date.now())
      });
    } catch (err) {
      console.warn('[XMC] 写入下载记录失败:', err);
    }
  }

  pause() {
    if (this.finished || this.paused) return;
    this.paused = true;
    this.emit({ type: 'paused', stats: this.stats() });
  }

  resume() {
    if (this.finished || !this.paused) return;
    this.paused = false;
    this.emit({ type: 'resumed', stats: this.stats() });
    this._pump();
  }

  cancel() {
    if (this.finished) return;
    this.cancelled = true;
    this.paused = false;
    const resetMedia = [];
    for (const task of this.tasks) {
      if (task.status === 'pending') {
        task.status = 'cancelled';
        const media = task.item.media;
        if (media && media.downloadStatus === 'queued') {
          media.downloadStatus = media.downloadedAt ? 'done' : 'idle';
          resetMedia.push({ ...media });
        }
      }
    }
    if (resetMedia.length) {
      DB.bulkPut('media', resetMedia).catch(() => {});
    }
    for (const ac of this.aborters.values()) {
      try { ac.abort(); } catch {}
    }
    this.emit({ type: 'cancelled', stats: this.stats() });
    this._checkDone();
  }

  retryFailed() {
    const retryable = this.tasks.filter((t) => t.status === 'failed' || t.status === 'cancelled');
    if (!retryable.length) return null;
    for (const t of retryable) {
      t.status = 'pending';
      t.error = null;
      t.loaded = 0;
      t.total = 0;
      t.progress = null;
      t.speed = 0;
      t._speedAt = 0;
      t._speedLoaded = 0;
      t.result = null;
      t.startedAt = 0;
      t.finishedAt = 0;
    }
    this.cancelled = false;
    this.paused = false;
    this.finished = false;
    this.finishedAt = 0;
    this._promise = new Promise((resolve) => { this._resolve = resolve; });
    this.emit({ type: 'start', stats: this.stats() });
    this._markQueued().finally(() => this._pump());
    return this._promise;
  }

  _checkDone() {
    if (this.finished) return;
    const hasPending = this.tasks.some((t) => t.status === 'pending');
    const hasRunning = this.tasks.some((t) => t.status === 'running');
    if (!hasPending && !hasRunning) {
      this.finished = true;
      this.finishedAt = Date.now();
      const summary = this.stats();
      this.emit({ type: 'finish', stats: summary });
      if (this._resolve) {
        const resolve = this._resolve;
        this._resolve = null;
        resolve(summary);
      }
    }
  }
}

const QueueManager = {
  current: null,

  create(items, options = {}) {
    if (this.current && !this.current.finished) {
      throw new Error('已有下载任务进行中，请先等待完成或取消');
    }
    const queue = new DownloadQueue({ items, ...options });
    this.current = queue;
    return queue;
  },

  pause() {
    this.current?.pause();
  },

  resume() {
    this.current?.resume();
  },

  cancel() {
    this.current?.cancel();
  },

  retryFailed() {
    return this.current?.retryFailed?.() || null;
  },

  isActive() {
    return !!(this.current && !this.current.finished);
  },

  stats() {
    return this.current ? this.current.stats() : null;
  }
};


// ==================== downloader/adapter.js ====================
// ============================================================
// downloader/adapter.js — 统一媒体下载接口
// ============================================================

const MediaDownloader = {
  async getCapabilities() {
    return {
      integration: 'source-port',
      plugin: PluginBridge.PLUGIN_INFO,
      runtimeApiAvailable: false,
      pluginDetectedOnPage: PluginBridge.detectPlugin(),
      supportedTypes: ['image', 'video', 'gif'],
      imageQuality: '原图（name=orig）',
      videoQuality: '最高码率 MP4（按 bitrate 排序，其余变体作为候选回退）',
      gifHandling: '保留原始 MP4（与原插件默认 gifMethod=video 一致）',
      multipleMediaPerTweet: true,
      externalCall: 'MediaDownloader.download / downloadBatch / getCapabilities',
      resolution: 'api.x.com GraphQL TweetResultByRestId（guest token + queryId 候选 + 页面状态回退）',
      downloadMethod: 'video.twimg.com 页面上下文 fetch 流式进度（失败回退 GM_xmlhttpRequest blob）+ 其他域名 GM_xmlhttpRequest blob + <a download> 保存',
      saveTarget: '浏览器默认下载目录',
      concurrency: {
        default: Settings.get().concurrency || 2,
        max: 4,
        pluginAlgorithm: '原插件：CPU<=4 时 1，否则 2*floor(0.6*cores/2)'
      },
      queue: {
        pause: true,
        resume: true,
        cancel: true,
        retry: true,
        skipDownloaded: true,
        progress: true
      },
      batch: true,
      limitations: [
        '原插件是 SystemJS 打包单文件，未暴露全局函数、事件或可调用存储接口，无法在运行时直接调用其内部模块；本适配器依据其 MIT 源码移植了 X 解析与下载管线。',
        '批量保存通过 <a download> 触发浏览器默认下载；连续多文件时浏览器可能弹出“允许下载多个文件”的提示，需要用户允许。',
        'X 视频直链带时效签名，下载前会调用 TweetResultByRestId 刷新；刷新失败时回退到采集时保存的地址。',
        'X 可能调整 GraphQL 接口或增加校验头；如遇接口失败，可先在 x.com 浏览点赞/书签页面让脚本被动捕获并学习最新 queryId，或在设置中手动填写；也可在 X 页面使用脚本菜单“从当前页面采集已加载推文（备用）”。'
      ]
    };
  },

  async _resolveTweetForMedia(media, options) {
    if (options.tweet) return options.tweet;
    try {
      if (media?.tweetKey) return await DB.get('tweets', media.tweetKey);
    } catch {}
    return null;
  },

  async download(media, options = {}) {
    if (!media) throw new Error('无效的媒体记录');
    const settings = Settings.get();
    const skipDownloaded = options.skipDownloaded !== undefined ? options.skipDownloaded : settings.skipDownloaded;
    const refreshVideoUrls = options.refreshVideoUrls !== undefined ? options.refreshVideoUrls : settings.refreshVideoUrls;

    if (skipDownloaded && media.downloadStatus === 'done') {
      return { status: 'skipped', filename: media.filename || '', size: media.size || 0, url: media.url || '' };
    }

    const tweet = await this._resolveTweetForMedia(media, options);
    const candidates = [];
    let refreshed = null;

    if (refreshVideoUrls && (media.type === 'video' || media.type === 'gif') && tweet?.url) {
      try {
        const resolved = await PluginBridge.resolveTweetMedia(tweet.url, { signal: options.signal });
        const match =
          resolved.media.find((m) => m.mediaId === media.mediaId) ||
          resolved.media.find((m) => m.index === media.index) ||
          resolved.media.find((m) => m.type === media.type);
        if (match) {
          refreshed = match;
          candidates.push(match.url, ...(match.backupUrls || []));
        }
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        options.onWarning?.('刷新视频直链失败，使用已保存地址: ' + (err?.message || err));
      }
    }

    candidates.push(media.url, ...(media.backupUrls || []));
    const uniqueCandidates = xmcUnique(candidates.filter(Boolean));
    if (!uniqueCandidates.length) throw new Error('该媒体没有可用的下载地址');

    const filename = media.filename || `${media.tweetId || 'x'}_${media.index || 0}.${media.type === 'image' ? 'jpg' : 'mp4'}`;

    const blob = await PluginBridge.fetchBlobCandidates(uniqueCandidates, {
      onProgress: options.onProgress,
      signal: options.signal
    });

    PluginBridge.saveBlob(blob, filename);
    // 与原插件多文件保存一致，留出短暂间隔
    await xmcSleep(250);

    return {
      status: 'done',
      filename,
      size: blob.size,
      url: uniqueCandidates[0],
      refreshed: !!refreshed,
      duration: refreshed?.duration ?? media.duration ?? null
    };
  },

  async downloadBatch(mediaList, options = {}) {
    const settings = Settings.get();
    const seen = new Set();
    const items = [];
    for (const entry of mediaList || []) {
      if (!entry) continue;
      const media = entry.media && entry.media.key ? entry.media : entry;
      if (!media || !media.key) continue;
      if (seen.has(media.key)) continue;
      seen.add(media.key);
      items.push({ media, tweet: entry.tweet || null });
    }
    if (!items.length) throw new Error('没有可下载的媒体');

    const queue = QueueManager.create(items, {
      concurrency: options.concurrency ?? settings.concurrency ?? 2,
      skipDownloaded: options.skipDownloaded ?? settings.skipDownloaded ?? true,
      refreshVideoUrls: options.refreshVideoUrls ?? settings.refreshVideoUrls ?? true,
      onEvent: options.onEvent
    });
    return queue.start();
  }
};


// ==================== ui/icons.js ====================
// ============================================================
// ui/icons.js — 统一图标系统（内联 SVG，无外部依赖）
// ============================================================

const ICON_PATHS = {
  logo: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5z"/><path d="M8 9.5h8M8 13h5.5M8 16.5h3.5"/><path d="M16.5 15.5v4l2-1.4 2 1.4v-4" transform="translate(-1.5 -1.5)"/>',
  all: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  heart: '<path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 22l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/>',
  bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-4.5-4.5L7 20"/>',
  video: '<rect x="2.5" y="5" width="13.5" height="14" rx="3"/><path d="M16 10l5.5-3v10L16 14z"/>',
  gif: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M9.5 9.5H7.2a1.7 1.7 0 0 0-1.7 1.7v1.6a1.7 1.7 0 0 0 1.7 1.7h1.6v-2H7.6"/><path d="M13 9.5v5M17 14.5v-5h2.8M17 12h2"/>',
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  download: '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3.5 2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M3 21v-5h5"/><path d="M21 3v5h-5"/>',
  check: '<path d="M4.5 12.5l5 5 10-11"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.2M12 19.8V22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2 12h2.2M19.8 12H22M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>',
  moon: '<path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a7 7 0 0 0 10.7 10.7z"/>',
  play: '<path d="M7 4.8v14.4a1 1 0 0 0 1.5.9l11.5-7.2a1 1 0 0 0 0-1.8L8.5 3.9A1 1 0 0 0 7 4.8z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none"/>',
  trash: '<path d="M3.5 6h17M8.5 6V4a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v2M6 6l1 14a2 2 0 0 0 2 1.8h6a2 2 0 0 0 2-1.8l1-14"/><path d="M10 11v6M14 11v6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  chevronRight: '<path d="M9 6l6 6-6 6"/>',
  chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M10.3 3.9L2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 16.5h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  filter: '<path d="M3 5h18l-7 8v5l-4 2v-7z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 20h16"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h5l2 2.5h7a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  more: '<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  retry: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  grid: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>'
};

function xmcIcon(name, size = 18) {
  const path = ICON_PATHS[name] || ICON_PATHS.info;
  return `<svg class="xmc-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}


// ==================== ui/logo.js ====================
// ============================================================
// ui/logo.js — 路南X助手图标
// ============================================================

const XMC_LOGO_SRC = 'data:image/png;base64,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';

function xmcLogoHTML(size = 36, className = 'xmc-logo-img') {
  const px = Number(size) || 36;
  return `<img class="${className}" src="${XMC_LOGO_SRC}" width="${px}" height="${px}" alt="路南X助手" draggable="false">`;
}


// ==================== ui/styles.js ====================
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


// ==================== ui/dashboard.js ====================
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


// ==================== main.js ====================
// ============================================================
// main.js — ScriptCat 入口：管理页 / X 页面集成 / 菜单
// ============================================================

function xmcInjectStyles(css) {
  try {
    if (typeof GM_addStyle === 'function') {
      const res = GM_addStyle(css);
      if (res) return res;
    }
  } catch {}
  try {
    if (document.adoptedStyleSheets && typeof CSSStyleSheet !== 'undefined') {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      return sheet;
    }
  } catch {}
  try {
    const style = document.createElement('style');
    style.id = 'xmc-style';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
    return style;
  } catch (err) {
    console.warn('[XMC] 样式注入失败:', err);
  }
}

function xmcOpenDashboard() {
  const url = 'https://x.com/home#xmc';
  try {
    if (typeof GM_openInTab === 'function') {
      GM_openInTab(url, { active: true, insert: true, setParent: true });
      return;
    }
  } catch {}
  window.open(url, '_blank', 'noopener');
}

function xmcInjectLauncher() {
  if (document.getElementById('xmc-launcher')) return;
  const btn = document.createElement('button');
  btn.id = 'xmc-launcher';
  btn.type = 'button';
  btn.title = '打开 路南X助手';
  btn.innerHTML = `${xmcLogoHTML(22, 'xmc-launcher-logo')}<span>路南X助手</span>`;
  btn.style.cssText = 'position:fixed;right:18px;bottom:84px;z-index:2147483000;display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 14px 0 8px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:linear-gradient(135deg,#1d9bf0,#7c5cff);color:#fff;font:600 12.5px -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;box-shadow:0 10px 30px rgba(29,155,240,.35);cursor:pointer;';
  const logo = btn.querySelector('img');
  if (logo) logo.style.cssText = 'width:22px;height:22px;border-radius:7px;display:block;object-fit:cover;';
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    xmcOpenDashboard();
  });
  document.body.appendChild(btn);
}

function xmcRegisterMenu() {
  if (typeof GM_registerMenuCommand !== 'function') return;
  try {
    GM_registerMenuCommand('打开 路南X助手', () => xmcOpenDashboard());
    GM_registerMenuCommand('从当前页面采集已加载推文（备用）', async () => {
      try {
        const res = await DomCollector.collectVisibleTweets();
        if (!res.ok) {
          window.alert('路南X助手：' + res.error);
        } else {
          window.alert(`路南X助手：已采集 ${res.success} 条推文（失败 ${res.failed}），来源：${res.source === 'like' ? '点赞' : '书签'}。\n打开管理器即可查看。`);
        }
      } catch (err) {
        window.alert('路南X助手：采集失败 - ' + (err?.message || err));
      }
    });
  } catch (err) {
    console.warn('[XMC] 注册菜单失败:', err);
  }
}

(async function xmcBootstrap() {
  const isDashboard = location.hash === '#xmc' || location.hash.startsWith('#xmc-') || new URLSearchParams(location.search).has('xmc');

  if (isDashboard) {
    try { XApi.installPageHooks(); } catch (err) { console.warn('[XMC] 管理页钩子安装失败:', err); }
    document.documentElement.classList.add('xmc-mode');
    try {
      const hide = document.createElement('style');
      hide.id = 'xmc-hide-style';
      hide.textContent = 'html.xmc-mode #react-root, html.xmc-mode #layers, html.xmc-mode #modal-root, html.xmc-mode body > div:not(#xmc-root) { display: none !important; } html.xmc-mode, html.xmc-mode body { overflow: hidden !important; background: #090b10 !important; margin: 0 !important; }';
      (document.head || document.documentElement).appendChild(hide);
    } catch {}
    xmcInjectStyles(UI_CSS);

    const boot = async () => {
      if (document.getElementById('xmc-root')) return;
      const root = document.createElement('div');
      root.id = 'xmc-root';
      root.dataset.theme = 'dark';
      document.body.appendChild(root);
      try {
        await Dashboard.init(root);
      } catch (err) {
        console.error('[XMC] 管理页面初始化失败:', err);
        root.innerHTML = `<div class="xmc-empty"><div class="xmc-empty-icon">${xmcIcon('alert', 32)}</div><div class="xmc-empty-title">管理页面初始化失败</div><div class="xmc-empty-text">${xmcEsc(err?.message || String(err))}</div></div>`;
      }
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else boot();
    return;
  }

  // 普通 X 页面：立即安装请求钩子（document-start），学习 queryId 并被动捕获时间线
  try {
    XApi.installPageHooks();
  } catch (err) {
    console.warn('[XMC] 页面钩子安装失败:', err);
  }

  const setup = () => {
    try {
      xmcInjectLauncher();
      xmcRegisterMenu();
    } catch (err) {
      console.warn('[XMC] 页面入口初始化失败:', err);
    }
    try {
      const lastCheck = KV.get('lastBgDetect', 0);
      if (Date.now() - lastCheck > 10 * 60 * 1000 && Account.isProbablyLoggedIn()) {
        KV.set('lastBgDetect', Date.now());
        Account.detect({ silent: true }).catch((err) => {
          console.warn('[XMC] 后台账号识别失败:', err?.message || err);
        });
      }
    } catch {}
    try {
      const lastUpdate = Number(KV.get('lastUpdateCheck', 0)) || 0;
      if (Date.now() - lastUpdate > 6 * 60 * 60 * 1000 && typeof Updater !== 'undefined') {
        Updater.check().then((result) => {
          KV.set('lastUpdateCheck', Date.now());
          if (!result?.hasUpdate) return;
          try {
            if (typeof GM_notification === 'function') {
              GM_notification({
                title: '路南X助手 有新版本',
                text: `当前 ${result.current}，最新 ${result.latest}。打开脚本安装页即可更新。`,
                timeout: 8000,
                onclick: () => Updater.openInstallPage()
              });
            }
          } catch {}
        }).catch(() => {});
      }
    } catch {}
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup, { once: true });
  else setup();
})();

})();
