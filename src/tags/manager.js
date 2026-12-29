// ============================================================
// tags/manager.js — 自定义标签系统（本地标签，不绑定文件路径）
// ============================================================

const TAG_COLORS = [
  '#1d9bf0', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316',
  '#eab308', '#22c55e', '#14b8a6', '#06b6d4', '#64748b'
];

const Tags = {
  colors: TAG_COLORS,

  async list() {
    const tags = await DB.getAll('tags');
    return tags.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  },

  sanitizeColor(color, fallback = TAG_COLORS[0]) {
    return /^#[0-9a-fA-F]{6}$/.test(String(color || '')) ? String(color) : fallback;
  },

  async create({ name, color }) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('标签名称不能为空');
    if (clean.length > 30) throw new Error('标签名称不能超过 30 个字符');
    const existing = await DB.getAll('tags');
    if (existing.some((t) => t.name.toLowerCase() === clean.toLowerCase())) {
      throw new Error('已存在同名标签');
    }
    const tag = {
      id: 'tag_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8),
      name: clean,
      color: this.sanitizeColor(color, TAG_COLORS[existing.length % TAG_COLORS.length]),
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await DB.put('tags', tag);
    Bus.emit('tags-changed', { tagId: tag.id });
    return tag;
  },

  async update(id, patch) {
    const tag = await DB.get('tags', id);
    if (!tag) throw new Error('标签不存在');
    if (patch.name !== undefined) {
      const clean = String(patch.name || '').trim();
      if (!clean) throw new Error('标签名称不能为空');
      const all = await DB.getAll('tags');
      if (all.some((t) => t.id !== id && t.name.toLowerCase() === clean.toLowerCase())) {
        throw new Error('已存在同名标签');
      }
      tag.name = clean;
    }
    if (patch.color) tag.color = this.sanitizeColor(patch.color, tag.color);
    tag.updatedAt = Date.now();
    await DB.put('tags', tag);
    Bus.emit('tags-changed', { tagId: id });
    return tag;
  },

  async remove(id) {
    await DB.del('tags', id);
    const tweetRels = await DB.getAllByIndex('tweet_tags', 'tagId', id);
    if (tweetRels.length) await DB.bulkDel('tweet_tags', tweetRels.map((r) => r.key));
    const mediaRels = await DB.getAllByIndex('media_tags', 'tagId', id);
    if (mediaRels.length) await DB.bulkDel('media_tags', mediaRels.map((r) => r.key));
    Bus.emit('tags-changed', { tagId: id, removed: true });
  },

  async getRelations(accountId) {
    const [tweetRels, mediaRels] = await Promise.all([
      DB.getAllByIndex('tweet_tags', 'accountId', accountId),
      DB.getAllByIndex('media_tags', 'accountId', accountId)
    ]);
    const tweetTags = new Map();
    for (const r of tweetRels) {
      if (!tweetTags.has(r.tweetId)) tweetTags.set(r.tweetId, new Set());
      tweetTags.get(r.tweetId).add(r.tagId);
    }
    const mediaTags = new Map();
    for (const r of mediaRels) {
      if (!mediaTags.has(r.mediaKey)) mediaTags.set(r.mediaKey, new Set());
      mediaTags.get(r.mediaKey).add(r.tagId);
    }
    return { tweetTags, mediaTags, tweetRels, mediaRels };
  },

  async addTweetTag(accountId, tweetId, tagId) {
    const key = `${accountId}:${tweetId}:${tagId}`;
    await DB.put('tweet_tags', { key, accountId, tweetId, tagId, createdAt: Date.now() });
    Bus.emit('tags-changed', { tweetId, tagId });
  },

  async removeTweetTag(accountId, tweetId, tagId) {
    await DB.del('tweet_tags', `${accountId}:${tweetId}:${tagId}`);
    Bus.emit('tags-changed', { tweetId, tagId });
  },

  async addMediaTag(accountId, mediaKey, tweetId, tagId) {
    const key = `${accountId}:${mediaKey}:${tagId}`;
    await DB.put('media_tags', { key, accountId, mediaKey, tweetId, tagId, createdAt: Date.now() });
    Bus.emit('tags-changed', { mediaKey, tagId });
  },

  async removeMediaTag(accountId, mediaKey, tagId) {
    await DB.del('media_tags', `${accountId}:${mediaKey}:${tagId}`);
    Bus.emit('tags-changed', { mediaKey, tagId });
  },

  async addTweetTagsBatch(accountId, tweetIds, tagId) {
    const now = Date.now();
    const rows = Array.from(new Set(tweetIds)).map((tweetId) => ({
      key: `${accountId}:${tweetId}:${tagId}`,
      accountId,
      tweetId,
      tagId,
      createdAt: now
    }));
    await DB.bulkPut('tweet_tags', rows);
    Bus.emit('tags-changed', { tagId });
    return rows.length;
  },

  async addMediaTagsBatch(accountId, mediaList, tagId) {
    const now = Date.now();
    const rows = mediaList.map((m) => ({
      key: `${accountId}:${m.key}:${tagId}`,
      accountId,
      mediaKey: m.key,
      tweetId: m.tweetId,
      tagId,
      createdAt: now
    }));
    await DB.bulkPut('media_tags', rows);
    Bus.emit('tags-changed', { tagId });
    return rows.length;
  },

  async counts(accountId) {
    const tags = await this.list();
    const { tweetRels, mediaRels } = await this.getRelations(accountId);
    const map = new Map();
    for (const t of tags) map.set(t.id, { tweets: 0, media: 0 });
    const tweetSeen = new Set();
    for (const r of tweetRels) {
      const entry = map.get(r.tagId);
      if (!entry) continue;
      const k = r.tweetId;
      if (!tweetSeen.has(k + ':' + r.tagId)) {
        tweetSeen.add(k + ':' + r.tagId);
        entry.tweets++;
      }
    }
    for (const r of mediaRels) {
      const entry = map.get(r.tagId);
      if (entry) entry.media++;
    }
    return map;
  }
};
