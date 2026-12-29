// ============================================================
// downloader/queue.js — 下载任务队列（并发、暂停、继续、取消、重试）
// ============================================================

class DownloadQueue {
  constructor(options = {}) {
    this.items = (options.items || []).map((it) => ({
      media: it.media,
      tweet: it.tweet || null
    }));
    this.concurrency = Math.max(1, Math.min(4, Number(options.concurrency) || 2));
    this.skipDownloaded = options.skipDownloaded !== false;
    this.refreshVideoUrls = options.refreshVideoUrls !== false;
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : null;

    this.tasks = this.items.map((item, index) => ({
      id: index,
      item,
      status: 'pending',
      loaded: 0,
      total: 0,
      progress: null,
      speed: 0,
      _speedAt: 0,
      _speedLoaded: 0,
      error: null,
      result: null,
      startedAt: 0,
      finishedAt: 0
    }));

    this.paused = false;
    this.cancelled = false;
    this.finished = false;
    this.active = 0;
    this.aborters = new Map();
    this.startedAt = 0;
    this._resolve = null;
    this._promise = null;
  }

  stats() {
    const counts = { total: this.tasks.length, pending: 0, running: 0, done: 0, failed: 0, skipped: 0, cancelled: 0 };
    for (const t of this.tasks) {
      if (t.status === 'pending') counts.pending++;
      else if (t.status === 'running') counts.running++;
      else if (t.status === 'done') counts.done++;
      else if (t.status === 'failed') counts.failed++;
      else if (t.status === 'skipped') counts.skipped++;
      else if (t.status === 'cancelled') counts.cancelled++;
    }
    counts.finished = this.finished;
    counts.paused = this.paused;
    counts.cancelledQueue = this.cancelled;
    counts.concurrency = this.concurrency;
    counts.durationMs = this.startedAt ? (this.finished ? (this.finishedAt || Date.now()) - this.startedAt : Date.now() - this.startedAt) : 0;
    return counts;
  }

  emit(event) {
    if (this.onEvent) {
      try { this.onEvent(event, this); } catch (err) { console.warn('[XMC] queue listener error', err); }
    }
  }

  start() {
    if (this._promise) return this._promise;
    this.startedAt = Date.now();
    this._promise = new Promise((resolve) => { this._resolve = resolve; });
    this.emit({ type: 'start', stats: this.stats() });
    this._markQueued().finally(() => this._pump());
    return this._promise;
  }

  async _markQueued() {
    const updates = [];
    for (const task of this.tasks) {
      const media = task.item.media;
      if (!media) continue;
      if (this.skipDownloaded && media.downloadStatus === 'done') continue;
      media.downloadStatus = 'queued';
      media.error = null;
      updates.push({ ...media });
    }
    if (!updates.length) return;
    try { await DB.bulkPut('media', updates); } catch (err) { console.warn('[XMC] 更新排队状态失败:', err); }
  }

  _pump() {
    if (this.finished) return;
    while (!this.paused && !this.cancelled && this.active < this.concurrency) {
      const task = this.tasks.find((t) => t.status === 'pending');
      if (!task) break;
      this._run(task);
    }
    this._checkDone();
  }

  async _run(task) {
    const { media, tweet } = task.item;
    task.status = 'running';
    task.startedAt = Date.now();
    this.active++;
    const ac = new AbortController();
    this.aborters.set(task, ac);
    this.emit({ type: 'task-start', task, stats: this.stats() });

    if (media && !(this.skipDownloaded && media.downloadStatus === 'done')) {
      media.downloadStatus = 'downloading';
      media.error = null;
      try { await DB.put('media', { ...media }); } catch {}
    }

    let lastProgressEmit = 0;
    try {
      const result = await MediaDownloader.download(media, {
        tweet,
        signal: ac.signal,
        skipDownloaded: this.skipDownloaded,
        refreshVideoUrls: this.refreshVideoUrls,
        onProgress: (loaded, total) => {
          const now = Date.now();
          if (loaded < (task._speedLoaded || 0)) {
            task._speedAt = now;
            task._speedLoaded = loaded;
            task.speed = 0;
          } else if (!task._speedAt) {
            task._speedAt = task.startedAt || now;
            task._speedLoaded = 0;
          }
          const dt = (now - task._speedAt) / 1000;
          if (dt >= 0.35) {
            task.speed = Math.max(0, (loaded - (task._speedLoaded || 0)) / dt);
            task._speedAt = now;
            task._speedLoaded = loaded;
          } else if (!task.speed && dt > 0 && loaded > 0) {
            task.speed = loaded / Math.max(dt, 0.2);
          }
          task.loaded = loaded;
          task.total = total;
          task.progress = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null;
          if (now - lastProgressEmit > 120) {
            lastProgressEmit = now;
            this.emit({ type: 'task-progress', task, stats: this.stats() });
          }
        }
      });

      task.result = result;
      task.finishedAt = Date.now();

      if (result.status === 'skipped') {
        task.status = 'skipped';
        task.progress = 100;
        task.speed = 0;
        await this._recordDownload(task, 'skipped', null, result);
      } else {
        task.status = 'done';
        task.progress = 100;
        task.speed = 0;
        if (result.size) {
          task.loaded = result.size;
          task.total = result.size;
        }
        if (media) {
          media.downloadStatus = 'done';
          media.downloadedAt = Date.now();
          media.error = null;
          media.size = result.size ?? media.size ?? null;
          media.filename = result.filename || media.filename;
          try { await DB.put('media', { ...media }); } catch {}
        }
        await this._recordDownload(task, 'done', null, result);
      }
      this.emit({ type: 'task-done', task, stats: this.stats() });
    } catch (err) {
      task.finishedAt = Date.now();
      if (this.cancelled || err?.name === 'AbortError') {
        task.status = 'cancelled';
        if (media) {
          media.downloadStatus = media.downloadedAt ? 'done' : 'idle';
          try { await DB.put('media', { ...media }); } catch {}
        }
        this.emit({ type: 'task-cancelled', task, stats: this.stats() });
      } else {
        const message = err?.message || String(err);
        task.status = 'failed';
        task.error = message;
        if (media) {
          media.downloadStatus = 'failed';
          media.error = message;
          try { await DB.put('media', { ...media }); } catch {}
        }
        await this._recordDownload(task, 'failed', message, null);
        this.emit({ type: 'task-failed', task, error: message, stats: this.stats() });
      }
    } finally {
      this.active--;
      this.aborters.delete(task);
      this.emit({ type: 'state', stats: this.stats() });
      this._pump();
    }
  }

  async _recordDownload(task, status, error, result) {
    const media = task.item.media;
    if (!media) return;
    try {
      await DB.put('downloads', {
        accountId: media.accountId,
        mediaKey: media.key,
        tweetId: media.tweetId,
        filename: (result && result.filename) || media.filename || '',
        type: media.type,
        status,
        error: error || null,
        size: (result && result.size) ?? media.size ?? null,
        url: (result && result.url) || media.url || '',
        startedAt: task.startedAt || Date.now(),
        finishedAt: task.finishedAt || Date.now(),
        durationMs: (task.finishedAt || Date.now()) - (task.startedAt || Date.now())
      });
    } catch (err) {
      console.warn('[XMC] 写入下载记录失败:', err);
    }
  }

  pause() {
    if (this.finished || this.paused) return;
    this.paused = true;
    this.emit({ type: 'paused', stats: this.stats() });
  }

  resume() {
    if (this.finished || !this.paused) return;
    this.paused = false;
    this.emit({ type: 'resumed', stats: this.stats() });
    this._pump();
  }

  cancel() {
    if (this.finished) return;
    this.cancelled = true;
    this.paused = false;
    const resetMedia = [];
    for (const task of this.tasks) {
      if (task.status === 'pending') {
        task.status = 'cancelled';
        const media = task.item.media;
        if (media && media.downloadStatus === 'queued') {
          media.downloadStatus = media.downloadedAt ? 'done' : 'idle';
          resetMedia.push({ ...media });
        }
      }
    }
    if (resetMedia.length) {
      DB.bulkPut('media', resetMedia).catch(() => {});
    }
    for (const ac of this.aborters.values()) {
      try { ac.abort(); } catch {}
    }
    this.emit({ type: 'cancelled', stats: this.stats() });
    this._checkDone();
  }

  retryFailed() {
    const retryable = this.tasks.filter((t) => t.status === 'failed' || t.status === 'cancelled');
    if (!retryable.length) return null;
    for (const t of retryable) {
      t.status = 'pending';
      t.error = null;
      t.loaded = 0;
      t.total = 0;
      t.progress = null;
      t.speed = 0;
      t._speedAt = 0;
      t._speedLoaded = 0;
      t.result = null;
      t.startedAt = 0;
      t.finishedAt = 0;
    }
    this.cancelled = false;
    this.paused = false;
    this.finished = false;
    this.finishedAt = 0;
    this._promise = new Promise((resolve) => { this._resolve = resolve; });
    this.emit({ type: 'start', stats: this.stats() });
    this._markQueued().finally(() => this._pump());
    return this._promise;
  }

  _checkDone() {
    if (this.finished) return;
    const hasPending = this.tasks.some((t) => t.status === 'pending');
    const hasRunning = this.tasks.some((t) => t.status === 'running');
    if (!hasPending && !hasRunning) {
      this.finished = true;
      this.finishedAt = Date.now();
      const summary = this.stats();
      this.emit({ type: 'finish', stats: summary });
      if (this._resolve) {
        const resolve = this._resolve;
        this._resolve = null;
        resolve(summary);
      }
    }
  }
}

const QueueManager = {
  current: null,

  create(items, options = {}) {
    if (this.current && !this.current.finished) {
      throw new Error('已有下载任务进行中，请先等待完成或取消');
    }
    const queue = new DownloadQueue({ items, ...options });
    this.current = queue;
    return queue;
  },

  pause() {
    this.current?.pause();
  },

  resume() {
    this.current?.resume();
  },

  cancel() {
    this.current?.cancel();
  },

  retryFailed() {
    return this.current?.retryFailed?.() || null;
  },

  isActive() {
    return !!(this.current && !this.current.finished);
  },

  stats() {
    return this.current ? this.current.stats() : null;
  }
};
