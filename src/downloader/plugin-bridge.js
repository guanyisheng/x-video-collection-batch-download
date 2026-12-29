// ============================================================
// downloader/plugin-bridge.js — 视频下载助手（v0.2.10）X 模块适配桥
//
// 说明：原插件为 SystemJS 打包单文件，未暴露任何全局 API。
// 本模块依据其 MIT 许可源码，移植并封装了 X 媒体的解析与下载管线：
//   - TweetResultByRestId 解析（guest token / queryId / 页面状态回退）
//   - video.twimg.com 页面上下文流式 fetch + GM_xmlhttpRequest blob 回退
//   - 最高码率 MP4 候选排序、原图 name=orig、<a download> 保存
// 原插件版权：Makoto (MIT) https://github.com/MakotoArai-CN/video-download-helper
// ============================================================

const PluginBridge = {
  PLUGIN_INFO: {
    name: '视频下载助手 - 多平台',
    version: '0.2.10',
    author: 'Makoto',
    license: 'MIT',
    namespace: 'https://github.com/MakotoArai-CN/video-download-helper'
  },

  detectPlugin() {
    try {
      if (document.querySelector('[class*="bdl-"], [id^="bdl-"]')) return true;
      const styles = document.querySelectorAll('style');
      for (const s of styles) {
        if ((s.textContent || '').includes('--bdl-')) return true;
      }
    } catch {}
    return false;
  },

  mediaHeaders() {
    return {
      Referer: 'https://x.com/',
      Origin: 'https://x.com',
      'User-Agent': navigator.userAgent
    };
  },

  extractTweetId(url) {
    try {
      const m = new URL(url, location.href).pathname.match(/\/status(?:es)?\/(\d{5,25})/);
      return m ? m[1] : '';
    } catch {
      const m = String(url || '').match(/\/status(?:es)?\/(\d{5,25})/);
      return m ? m[1] : '';
    }
  },

  // 复用 XApi 中移植自原插件的 TweetResultByRestId 解析逻辑
  async resolveTweetMedia(tweetUrl, options = {}) {
    const tweetId = this.extractTweetId(tweetUrl);
    if (!tweetId) throw new Error('未能识别推文 ID');
    const parsed = await XApi.fetchTweetResult(tweetId, { signal: options.signal });
    if (!parsed || !parsed.media.length) throw new Error('该推文没有可下载的媒体');
    return {
      tweetId: parsed.tweetId,
      author: parsed.author,
      text: parsed.text,
      url: parsed.url,
      media: parsed.media
    };
  },

  _validateBlob(blob) {
    if (!blob || !blob.size) throw new Error('下载失败: 响应体为空');
    if (/^(?:text\/html|application\/json)/i.test(blob.type || '')) {
      throw new Error('原站返回了登录或错误页面，未保存为媒体文件');
    }
    return blob;
  },

  async _fetchBlobInPageContext(url, { onProgress, signal } = {}) {
    const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const fetchFn = win && typeof win.fetch === 'function' ? win.fetch.bind(win) : null;
    if (!fetchFn) throw new Error('页面上下文 fetch 不可用');
    if (signal?.aborted) {
      const e = new Error('已取消');
      e.name = 'AbortError';
      throw e;
    }
    const res = await fetchFn(url, { credentials: 'omit', mode: 'cors' });
    if (!res.ok) throw new Error(`下载失败: HTTP ${res.status}`);
    const total = parseInt(res.headers.get('Content-Length') || '0', 10);
    let blob;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks = [];
      let loaded = 0;
      let lastEmit = 0;
      const onAbort = () => { try { reader.cancel(); } catch {} };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      try {
        for (;;) {
          if (signal?.aborted) {
            try { await reader.cancel(); } catch {}
            const e = new Error('已取消');
            e.name = 'AbortError';
            throw e;
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            loaded += value.length;
            const now = Date.now();
            if (onProgress && (now - lastEmit > 100 || (total && loaded >= total))) {
              lastEmit = now;
              onProgress(loaded, total || 0);
            }
          }
        }
      } finally {
        if (signal) signal.removeEventListener('abort', onAbort);
      }
      blob = new Blob(chunks, { type: res.headers.get('content-type') || 'application/octet-stream' });
    } else {
      blob = await res.blob();
    }
    if (onProgress) onProgress(blob.size, total || blob.size);
    return this._validateBlob(blob);
  },

  async _fetchBlobWithGM(url, { onProgress, signal, headers } = {}) {
    const res = await xmcGmRequest({
      method: 'GET',
      url,
      headers: headers || this.mediaHeaders(),
      responseType: 'blob',
      timeout: 120000,
      signal,
      onProgress: (ev) => {
        if (onProgress && ev && typeof ev.loaded === 'number') {
          onProgress(ev.loaded, ev.total || 0);
        }
      }
    });
    if (res.status < 200 || res.status >= 300) throw new Error(`下载失败: HTTP ${res.status}`);
    let blob = res.response;
    if (!(blob instanceof Blob)) {
      blob = new Blob([blob], { type: 'application/octet-stream' });
    }
    return this._validateBlob(blob);
  },

  // 与原插件 fetchBlobCandidates 一致：候选地址逐个尝试，页面上下文优先
  async fetchBlobCandidates(candidates, options = {}) {
    const list = xmcUnique((candidates || []).filter(Boolean));
    if (!list.length) throw new Error('未找到可下载地址');
    const { onProgress, signal } = options;
    let lastError = null;

    for (let i = 0; i < list.length; i++) {
      const url = list[i];
      if (signal?.aborted) {
        const e = new Error('已取消');
        e.name = 'AbortError';
        throw e;
      }
      const report = (loaded, total) => onProgress?.(loaded, total, i + 1, list.length);
      report(0, 0);

      let pageContextHost = false;
      try {
        pageContextHost = /(^|\.)video\.twimg\.com$/i.test(new URL(url).hostname);
      } catch {}

      if (pageContextHost) {
        try {
          return await this._fetchBlobInPageContext(url, { onProgress: report, signal });
        } catch (err) {
          if (err?.name === 'AbortError') throw err;
          lastError = err;
          try {
            return await this._fetchBlobWithGM(url, { onProgress: report, signal });
          } catch (err2) {
            if (err2?.name === 'AbortError') throw err2;
            lastError = err2;
            continue;
          }
        }
      } else {
        try {
          return await this._fetchBlobWithGM(url, { onProgress: report, signal });
        } catch (err) {
          if (err?.name === 'AbortError') throw err;
          lastError = err;
        }
      }
    }
    throw lastError || new Error('所有下载地址均不可用');
  },

  // 与原插件 saveFile 一致：Blob URL + <a download> 保存到浏览器默认下载目录
  saveBlob(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename || 'x-media';
    a.style.display = 'none';
    (document.body || document.documentElement).appendChild(a);
    a.click();
    const delay = Math.min(60000, Math.max(3000, 1500 * Math.round(blob.size / (4 * 1024 * 1024))));
    setTimeout(() => {
      try { a.remove(); } catch {}
      try { URL.revokeObjectURL(objectUrl); } catch {}
    }, delay);
  }
};
