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
      return { ok: false, error: '尚未识别账号，请先打开一次 X 媒体收藏管理器' };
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
