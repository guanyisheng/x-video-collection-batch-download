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
