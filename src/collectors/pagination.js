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
