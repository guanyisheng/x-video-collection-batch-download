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
      throw new Error('不是有效的 X Media Collector 备份文件');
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
