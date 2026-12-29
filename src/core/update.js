// ============================================================
// core/update.js — 检查远程版本并提示更新
// ============================================================

const Updater = {
  currentVersion() {
    try {
      if (typeof GM_info !== 'undefined' && GM_info?.script?.version) {
        return String(GM_info.script.version);
      }
    } catch {}
    return (typeof XMC_BUILD !== 'undefined' && XMC_BUILD.version) ? XMC_BUILD.version : '0.0.0';
  },

  updateURL() {
    return (typeof XMC_BUILD !== 'undefined' && XMC_BUILD.updateURL) || '';
  },

  downloadURL() {
    return (typeof XMC_BUILD !== 'undefined' && XMC_BUILD.downloadURL) || '';
  },

  parseVersion(text) {
    const m = String(text || '').match(/@version\s+([0-9]+(?:\.[0-9]+)*)/i);
    return m ? m[1] : '';
  },

  compare(a, b) {
    const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  },

  async fetchRemoteVersion() {
    const base = this.updateURL() || this.downloadURL();
    if (!base) throw new Error('未配置更新地址');
    const url = base + (base.includes('?') ? '&' : '?') + 't=' + Date.now();
    const res = await xmcGmRequest({
      method: 'GET',
      url,
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      timeout: 15000
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error('检查更新失败: HTTP ' + res.status);
    }
    const latest = this.parseVersion(res.responseText || res.response || '');
    if (!latest) throw new Error('更新地址没有返回版本号');
    return latest;
  },

  async check() {
    const current = this.currentVersion();
    const latest = await this.fetchRemoteVersion();
    return {
      current,
      latest,
      hasUpdate: this.compare(latest, current) > 0,
      downloadURL: this.downloadURL() || this.updateURL()
    };
  },

  openInstallPage() {
    const url = this.downloadURL() || this.updateURL();
    if (!url) return false;
    try {
      if (typeof GM_openInTab === 'function') {
        GM_openInTab(url, { active: true, insert: true });
        return true;
      }
    } catch {}
    try { window.open(url, '_blank', 'noopener'); return true; } catch {}
    return false;
  }
};
