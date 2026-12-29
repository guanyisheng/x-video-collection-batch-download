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
