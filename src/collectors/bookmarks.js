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
