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
