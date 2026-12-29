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
