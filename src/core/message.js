// ============================================================
// core/message.js — 跨标签页消息总线
// ============================================================

const Bus = {
  _channel: null,
  _listeners: new Map(),

  _ensure() {
    if (this._channel) return;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this._channel = new BroadcastChannel('xmc-events');
        this._channel.onmessage = (event) => {
          const msg = event.data;
          if (!msg || !msg.type) return;
          this._dispatch(msg.type, msg.payload, false);
        };
      } catch {
        this._channel = null;
      }
    }
  },

  _dispatch(type, payload, local) {
    const list = this._listeners.get(type);
    if (list) {
      for (const fn of Array.from(list)) {
        try { fn(payload, local); } catch (err) { console.warn('[XMC] listener error', err); }
      }
    }
    const wildcard = this._listeners.get('*');
    if (wildcard) {
      for (const fn of Array.from(wildcard)) {
        try { fn({ type, payload }, local); } catch {}
      }
    }
  },

  emit(type, payload = null) {
    this._ensure();
    this._dispatch(type, payload, true);
    if (this._channel) {
      try { this._channel.postMessage({ type, payload }); } catch {}
    }
  },

  on(type, fn) {
    this._ensure();
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
    return () => this._listeners.get(type)?.delete(fn);
  }
};
