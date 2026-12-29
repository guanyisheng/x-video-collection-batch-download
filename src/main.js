// ============================================================
// main.js — ScriptCat 入口：管理页 / X 页面集成 / 菜单
// ============================================================

function xmcInjectStyles(css) {
  try {
    if (typeof GM_addStyle === 'function') {
      const res = GM_addStyle(css);
      if (res) return res;
    }
  } catch {}
  try {
    if (document.adoptedStyleSheets && typeof CSSStyleSheet !== 'undefined') {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      return sheet;
    }
  } catch {}
  try {
    const style = document.createElement('style');
    style.id = 'xmc-style';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
    return style;
  } catch (err) {
    console.warn('[XMC] 样式注入失败:', err);
  }
}

function xmcOpenDashboard() {
  const url = 'https://x.com/home#xmc';
  try {
    if (typeof GM_openInTab === 'function') {
      GM_openInTab(url, { active: true, insert: true, setParent: true });
      return;
    }
  } catch {}
  window.open(url, '_blank', 'noopener');
}

function xmcInjectLauncher() {
  if (document.getElementById('xmc-launcher')) return;
  const btn = document.createElement('button');
  btn.id = 'xmc-launcher';
  btn.type = 'button';
  btn.title = '打开 路南X助手';
  btn.innerHTML = `${xmcLogoHTML(22, 'xmc-launcher-logo')}<span>路南X助手</span>`;
  btn.style.cssText = 'position:fixed;right:18px;bottom:84px;z-index:2147483000;display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 14px 0 8px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:linear-gradient(135deg,#1d9bf0,#7c5cff);color:#fff;font:600 12.5px -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;box-shadow:0 10px 30px rgba(29,155,240,.35);cursor:pointer;';
  const logo = btn.querySelector('img');
  if (logo) logo.style.cssText = 'width:22px;height:22px;border-radius:7px;display:block;object-fit:cover;';
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    xmcOpenDashboard();
  });
  document.body.appendChild(btn);
}

function xmcRegisterMenu() {
  if (typeof GM_registerMenuCommand !== 'function') return;
  try {
    GM_registerMenuCommand('打开 路南X助手', () => xmcOpenDashboard());
    GM_registerMenuCommand('从当前页面采集已加载推文（备用）', async () => {
      try {
        const res = await DomCollector.collectVisibleTweets();
        if (!res.ok) {
          window.alert('路南X助手：' + res.error);
        } else {
          window.alert(`路南X助手：已采集 ${res.success} 条推文（失败 ${res.failed}），来源：${res.source === 'like' ? '点赞' : '书签'}。\n打开管理器即可查看。`);
        }
      } catch (err) {
        window.alert('路南X助手：采集失败 - ' + (err?.message || err));
      }
    });
  } catch (err) {
    console.warn('[XMC] 注册菜单失败:', err);
  }
}

(async function xmcBootstrap() {
  const isDashboard = location.hash === '#xmc' || location.hash.startsWith('#xmc-') || new URLSearchParams(location.search).has('xmc');

  if (isDashboard) {
    try { XApi.installPageHooks(); } catch (err) { console.warn('[XMC] 管理页钩子安装失败:', err); }
    document.documentElement.classList.add('xmc-mode');
    try {
      const hide = document.createElement('style');
      hide.id = 'xmc-hide-style';
      hide.textContent = 'html.xmc-mode #react-root, html.xmc-mode #layers, html.xmc-mode #modal-root, html.xmc-mode body > div:not(#xmc-root) { display: none !important; } html.xmc-mode, html.xmc-mode body { overflow: hidden !important; background: #090b10 !important; margin: 0 !important; }';
      (document.head || document.documentElement).appendChild(hide);
    } catch {}
    xmcInjectStyles(UI_CSS);

    const boot = async () => {
      if (document.getElementById('xmc-root')) return;
      const root = document.createElement('div');
      root.id = 'xmc-root';
      root.dataset.theme = 'dark';
      document.body.appendChild(root);
      try {
        await Dashboard.init(root);
      } catch (err) {
        console.error('[XMC] 管理页面初始化失败:', err);
        root.innerHTML = `<div class="xmc-empty"><div class="xmc-empty-icon">${xmcIcon('alert', 32)}</div><div class="xmc-empty-title">管理页面初始化失败</div><div class="xmc-empty-text">${xmcEsc(err?.message || String(err))}</div></div>`;
      }
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else boot();
    return;
  }

  // 普通 X 页面：立即安装请求钩子（document-start），学习 queryId 并被动捕获时间线
  try {
    XApi.installPageHooks();
  } catch (err) {
    console.warn('[XMC] 页面钩子安装失败:', err);
  }

  const setup = () => {
    try {
      xmcInjectLauncher();
      xmcRegisterMenu();
    } catch (err) {
      console.warn('[XMC] 页面入口初始化失败:', err);
    }
    try {
      const lastCheck = KV.get('lastBgDetect', 0);
      if (Date.now() - lastCheck > 10 * 60 * 1000 && Account.isProbablyLoggedIn()) {
        KV.set('lastBgDetect', Date.now());
        Account.detect({ silent: true }).catch((err) => {
          console.warn('[XMC] 后台账号识别失败:', err?.message || err);
        });
      }
    } catch {}
    try {
      const lastUpdate = Number(KV.get('lastUpdateCheck', 0)) || 0;
      if (Date.now() - lastUpdate > 6 * 60 * 60 * 1000 && typeof Updater !== 'undefined') {
        Updater.check().then((result) => {
          KV.set('lastUpdateCheck', Date.now());
          if (!result?.hasUpdate) return;
          try {
            if (typeof GM_notification === 'function') {
              GM_notification({
                title: '路南X助手 有新版本',
                text: `当前 ${result.current}，最新 ${result.latest}。打开脚本安装页即可更新。`,
                timeout: 8000,
                onclick: () => Updater.openInstallPage()
              });
            }
          } catch {}
        }).catch(() => {});
      }
    } catch {}
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup, { once: true });
  else setup();
})();
