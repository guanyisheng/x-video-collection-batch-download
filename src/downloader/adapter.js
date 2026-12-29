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
