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
