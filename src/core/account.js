// ============================================================
// core/account.js — X 账号识别与多账号管理
// ============================================================

const Account = {
  async list() {
    const all = await DB.getAll('accounts');
    return all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  },

  async getCurrent() {
    const id = KV.get('currentAccount', '');
    if (!id) return null;
    return DB.get('accounts', id);
  },

  async setCurrent(userId) {
    KV.set('currentAccount', userId);
  },

  readDomAccount() {
    try {
      const link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
      if (link) {
        const href = link.getAttribute('href') || '';
        const m = href.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
        if (m) {
          const low = m[1].toLowerCase();
          if (!['home', 'explore', 'notifications', 'messages', 'i', 'search', 'settings', 'compose', 'bookmarks', 'lists', 'communities', 'premium'].includes(low)) {
            return { screenName: m[1] };
          }
        }
      }
      const switcher = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
      if (switcher) {
        const text = switcher.textContent || '';
        const m = text.match(/@([A-Za-z0-9_]{1,15})/);
        if (m) return { screenName: m[1] };
      }
      const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
      const initial = win.__INITIAL_DATA__ || win.__INITIAL_STATE__ || null;
      const guessed = initial?.viewer?.screen_name
        || initial?.user?.screen_name
        || initial?.session?.screen_name
        || '';
      if (guessed) return { screenName: guessed };
    } catch {}
    return null;
  },

  async detect(opts = {}) {
    const ct0 = XApi.getCookie('ct0');
    const userId = XApi.getTwidUserId();
    if (!ct0 || !userId) {
      return {
        loggedIn: false,
        reason: '未检测到有效的 X 登录状态，请先在 x.com 登录当前账号'
      };
    }

    const existing = await DB.get('accounts', userId);
    let screenName = existing?.screenName || '';
    let name = existing?.name || '';
    let avatar = existing?.avatar || '';

    const dom = this.readDomAccount();
    if (dom?.screenName) screenName = dom.screenName;

    let apiInfo = null;
    try {
      apiInfo = await XApi.fetchAccountInfo(userId, { signal: opts.signal });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      if (!opts.silent) console.warn('[XMC] 获取账号资料失败:', err.message);
    }
    if (apiInfo?.screenName) screenName = apiInfo.screenName;
    if (apiInfo?.name) name = apiInfo.name;
    if (apiInfo?.avatar) avatar = apiInfo.avatar;

    const account = {
      id: userId,
      userId,
      screenName: screenName || '',
      name: name || screenName || `X 用户 ${userId}`,
      avatar: avatar || '',
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now(),
      lastLoginAt: Date.now()
    };
    await DB.put('accounts', account);
    KV.set('currentAccount', userId);
    return { loggedIn: true, account };
  },

  async ensureCurrent(opts = {}) {
    const ct0 = XApi.getCookie('ct0');
    const userId = XApi.getTwidUserId();
    if (!ct0 || !userId) {
      return {
        loggedIn: false,
        reason: '未检测到有效的 X 登录状态，请先在 x.com 登录当前账号'
      };
    }
    const current = await this.getCurrent();
    if (current && current.id === userId && current.screenName && !opts.force) {
      return { loggedIn: true, account: current };
    }
    return this.detect(opts);
  },

  async switchTo(userId) {
    const acc = await DB.get('accounts', userId);
    if (!acc) return null;
    KV.set('currentAccount', userId);
    Bus.emit('account-switched', { accountId: userId });
    return acc;
  },

  isProbablyLoggedIn() {
    return !!(XApi.getCookie('ct0') && XApi.getTwidUserId());
  }
};
