// ============================================================
// core/database.js — IndexedDB 封装与表结构
// ============================================================

const DB_NAME = 'x-media-collector';
const DB_VERSION = 1;

const STORE_SCHEMA = {
  accounts: {
    keyPath: 'id',
    indexes: [['screenName', 'screenName', { unique: false }]]
  },
  tweets: {
    keyPath: 'key',
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['tweetId', 'tweetId', { unique: false }],
      ['createdAt', 'createdAt', { unique: false }],
      ['authorScreenName', 'authorScreenName', { unique: false }]
    ]
  },
  media: {
    keyPath: 'key',
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['tweetKey', 'tweetKey', { unique: false }],
      ['tweetId', 'tweetId', { unique: false }],
      ['type', 'type', { unique: false }],
      ['downloadStatus', 'downloadStatus', { unique: false }]
    ]
  },
  tags: {
    keyPath: 'id',
    indexes: [['name', 'name', { unique: true }]]
  },
  tweet_tags: {
    keyPath: 'key',
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['tweetId', 'tweetId', { unique: false }],
      ['tagId', 'tagId', { unique: false }]
    ]
  },
  media_tags: {
    keyPath: 'key',
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['mediaKey', 'mediaKey', { unique: false }],
      ['tweetId', 'tweetId', { unique: false }],
      ['tagId', 'tagId', { unique: false }]
    ]
  },
  downloads: {
    keyPath: 'id',
    autoIncrement: true,
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['mediaKey', 'mediaKey', { unique: false }],
      ['startedAt', 'startedAt', { unique: false }]
    ]
  },
  sync_state: {
    keyPath: 'key',
    indexes: [
      ['accountId', 'accountId', { unique: false }],
      ['source', 'source', { unique: false }]
    ]
  }
};

const DB = {
  _db: null,
  _openPromise: null,

  open() {
    if (this._db) return Promise.resolve(this._db);
    if (this._openPromise) return this._openPromise;
    this._openPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('当前环境不支持 IndexedDB'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = req.result;
        for (const [name, schema] of Object.entries(STORE_SCHEMA)) {
          let store;
          if (!db.objectStoreNames.contains(name)) {
            store = db.createObjectStore(name, {
              keyPath: schema.keyPath,
              autoIncrement: !!schema.autoIncrement
            });
          } else {
            store = req.transaction.objectStore(name);
          }
          for (const [idxName, idxKey, opts] of schema.indexes) {
            if (!store.indexNames.contains(idxName)) {
              store.createIndex(idxName, idxKey, opts);
            }
          }
        }
      };
      req.onsuccess = () => {
        this._db = req.result;
        this._db.onversionchange = () => {
          try { this._db.close(); } catch {}
          this._db = null;
          this._openPromise = null;
        };
        resolve(this._db);
      };
      req.onerror = () => {
        this._openPromise = null;
        reject(req.error || new Error('IndexedDB 打开失败'));
      };
      req.onblocked = () => {
        reject(new Error('IndexedDB 被其他标签页占用，请关闭旧的收藏管理器标签页后重试'));
      };
    });
    return this._openPromise;
  },

  async _store(storeName, mode = 'readonly') {
    const db = await this.open();
    const tx = db.transaction(storeName, mode);
    return { tx, store: tx.objectStore(storeName) };
  },

  _req(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },

  async get(storeName, key) {
    const { store } = await this._store(storeName);
    return this._req(store.get(key));
  },

  async put(storeName, value) {
    const { tx, store } = await this._store(storeName, 'readwrite');
    const result = await this._req(store.put(value));
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
    return result;
  },

  async bulkPut(storeName, values) {
    if (!values || !values.length) return 0;
    const { tx, store } = await this._store(storeName, 'readwrite');
    for (const v of values) store.put(v);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
    return values.length;
  },

  async del(storeName, key) {
    const { tx, store } = await this._store(storeName, 'readwrite');
    store.delete(key);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
  },

  async bulkDel(storeName, keys) {
    if (!keys || !keys.length) return 0;
    const { tx, store } = await this._store(storeName, 'readwrite');
    for (const k of keys) store.delete(k);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
    return keys.length;
  },

  async clear(storeName) {
    const { tx, store } = await this._store(storeName, 'readwrite');
    store.clear();
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
  },

  async getAll(storeName) {
    const { store } = await this._store(storeName);
    return this._req(store.getAll());
  },

  async getAllByIndex(storeName, indexName, query) {
    const { store } = await this._store(storeName);
    const index = store.index(indexName);
    return this._req(index.getAll(query));
  },

  async countByIndex(storeName, indexName, query) {
    const { store } = await this._store(storeName);
    const index = store.index(indexName);
    return this._req(index.count(query));
  },

  async deleteByIndex(storeName, indexName, query) {
    const { tx, store } = await this._store(storeName, 'readwrite');
    const index = store.index(indexName);
    const req = index.openCursor(query);
    await new Promise((resolve, reject) => {
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务中止'));
    });
  }
};

// 轻量 KV：优先脚本管理器存储，其次页面 localStorage。
// 用户脚本沙箱里的 localStorage 在部分环境下刷新后会丢，设置必须落到 GM 存储。
const KV = {
  prefix: 'xmc:',
  _parse(raw, fallback = null) {
    if (raw == null || raw === '') return fallback;
    if (typeof raw !== 'string') return raw;
    try { return JSON.parse(raw); } catch { return fallback; }
  },
  _gmGet(fullKey) {
    try {
      if (typeof GM_getValue !== 'function') return undefined;
      const val = GM_getValue(fullKey, undefined);
      return val === undefined ? undefined : val;
    } catch {
      return undefined;
    }
  },
  _gmSet(fullKey, raw) {
    try {
      if (typeof GM_setValue !== 'function') return false;
      GM_setValue(fullKey, raw);
      return true;
    } catch {
      return false;
    }
  },
  _gmDel(fullKey) {
    try {
      if (typeof GM_deleteValue === 'function') GM_deleteValue(fullKey);
      else if (typeof GM_setValue === 'function') GM_setValue(fullKey, undefined);
    } catch {}
  },
  get(key, fallback = null) {
    const fullKey = this.prefix + key;
    const gmRaw = this._gmGet(fullKey);
    if (gmRaw !== undefined) return this._parse(gmRaw, fallback);
    try {
      const raw = localStorage.getItem(fullKey);
      if (raw == null) return fallback;
      const parsed = this._parse(raw, fallback);
      this._gmSet(fullKey, raw);
      return parsed;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    const fullKey = this.prefix + key;
    let raw;
    try { raw = JSON.stringify(value); } catch { return false; }
    const gmOk = this._gmSet(fullKey, raw);
    let lsOk = false;
    try {
      localStorage.setItem(fullKey, raw);
      lsOk = true;
    } catch {}
    return gmOk || lsOk;
  },
  remove(key) {
    const fullKey = this.prefix + key;
    this._gmDel(fullKey);
    try { localStorage.removeItem(fullKey); } catch {}
  }
};
