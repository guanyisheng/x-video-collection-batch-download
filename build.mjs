// ============================================================
// build.mjs — 将 src/ 模块合并为单文件 ScriptCat 用户脚本
// 用法：node build.mjs
// ============================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dirname, 'src');
const DIST = path.join(__dirname, 'dist');
const OUT_FILE = path.join(DIST, 'x-media-collector.user.js');

const FILES = [
  'core/database.js',
  'core/message.js',
  'core/storage.js',
  'media/parser.js',
  'media/normalizer.js',
  'media/deduplicator.js',
  'collectors/x-adapter.js',
  'core/update.js',
  'collectors/pagination.js',
  'collectors/likes.js',
  'collectors/bookmarks.js',
  'collectors/dom-collector.js',
  'core/account.js',
  'tags/manager.js',
  'downloader/plugin-bridge.js',
  'downloader/queue.js',
  'downloader/adapter.js',
  'ui/icons.js',
  'ui/logo.js',
  'ui/styles.js',
  'ui/dashboard.js',
  'main.js'
];

const pkg = {
  name: 'x-media-collector',
  version: '1.1.0'
};

const REPO = {
  homepage: 'https://github.com/guanyisheng/x-video-collection-batch-download',
  rawBase: 'https://raw.githubusercontent.com/guanyisheng/x-video-collection-batch-download/main'
};

const UPDATE_URL = `${REPO.rawBase}/dist/x-media-collector.meta.js`;
const DOWNLOAD_URL = `${REPO.rawBase}/dist/x-media-collector.user.js`;

const META = `// ==UserScript==
// @name         路南X助手
// @namespace    ${REPO.homepage}
// @version      ${pkg.version}
// @description  路南X助手：整理 X 点赞与书签中的图片、视频、GIF，支持搜索、标签和批量下载。
// @author       guanyisheng
// @license      MIT
// @icon         ${REPO.rawBase}/assets/logo.png
// @homepageURL  ${REPO.homepage}
// @supportURL   ${REPO.homepage}/issues
// @updateURL    ${UPDATE_URL}
// @downloadURL  ${DOWNLOAD_URL}
// @match        *://x.com/*
// @match        *://*.x.com/*
// @match        *://twitter.com/*
// @match        *://*.twitter.com/*
// @connect      x.com
// @connect      api.x.com
// @connect      twitter.com
// @connect      api.twitter.com
// @connect      abs.twimg.com
// @connect      pbs.twimg.com
// @connect      video.twimg.com
// @connect      twimg.com
// @connect      github.com
// @connect      raw.githubusercontent.com
// @connect      *
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_openInTab
// @grant        GM_notification
// @grant        GM_info
// @grant        unsafeWindow
// @run-at       document-start
// ==/UserScript==
`;

const chunks = [];
for (const rel of FILES) {
  const full = path.join(SRC, rel);
  if (!fs.existsSync(full)) {
    console.error('缺少源文件:', rel);
    process.exit(1);
  }
  const code = fs.readFileSync(full, 'utf8');
  chunks.push(`\n// ==================== ${rel} ====================\n${code}`);
}

const banner = `
/* ============================================================
 * 路南X助手 v${pkg.version}
 * 单文件构建产物 — 由 build.mjs 自动生成，请修改 src/ 后重新构建
 * 下载引擎：移植自「视频下载助手 - 多平台 v0.2.10」(MIT, Makoto)
 * 数据存储：浏览器本地 IndexedDB（数据库 x-media-collector）
 * ============================================================ */
`;

const buildInfo = `const XMC_BUILD = ${JSON.stringify({
  version: pkg.version,
  updateURL: UPDATE_URL,
  downloadURL: DOWNLOAD_URL,
  homepageURL: REPO.homepage
})};\n`;

const output = `${META}${banner}(function () {\n'use strict';\n${buildInfo}${chunks.join('\n')}\n})();\n`;

fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(OUT_FILE, output, 'utf8');
fs.writeFileSync(path.join(DIST, 'x-media-collector.meta.js'), META, 'utf8');
const kb = (Buffer.byteLength(output, 'utf8') / 1024).toFixed(1);
console.log(`构建完成: ${path.relative(__dirname, OUT_FILE)} (${kb} KB, ${FILES.length} 个模块)`);
