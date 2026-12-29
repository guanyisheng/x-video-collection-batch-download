# 路南X助手

<p align="center">
  <img src="assets/logo.png" alt="路南X助手" width="96" height="96">
</p>

路南X助手是一款 ScriptCat / Tampermonkey 用户脚本，用来整理 X（Twitter）点赞和书签里的图片、视频、GIF，并支持搜索、标签和批量下载。

当前版本：`1.1.0`

## 安装

1. 安装 [ScriptCat](https://docs.scriptcat.org/) 或 Tampermonkey。
2. 打开安装地址并确认安装：

   https://raw.githubusercontent.com/guanyisheng/x-video-collection-batch-download/main/dist/x-media-collector.user.js

3. 登录 [x.com](https://x.com)，页面右下角会出现「路南X助手」入口。也可以用脚本菜单打开管理页。

管理页地址：

```text
https://x.com/home#xmc
```

如果之前安装过旧名称脚本，请用上面的地址重新安装一次，之后即可按新仓库自动更新。

## 自动更新

脚本已写入更新地址：

- 检查版本：https://raw.githubusercontent.com/guanyisheng/x-video-collection-batch-download/main/dist/x-media-collector.meta.js
- 下载脚本：https://raw.githubusercontent.com/guanyisheng/x-video-collection-batch-download/main/dist/x-media-collector.user.js

脚本管理器会按 `@updateURL` 自动检查。管理页启动时也会检查一次；如果发现新版本，会提示，并可在「设置 → 插件更新」里打开安装页。

请在 ScriptCat / Tampermonkey 中保持该脚本的自动更新开启。

## 功能

- 同步点赞、书签时间线，可分别设置采集页数（`0` 表示不限制）
- 本地 IndexedDB 保存推文、媒体、标签和下载记录
- 按账号隔离数据，不上传服务器
- 网格浏览、搜索、筛选、自定义标签
- 批量下载图片原图、最高码率视频和 GIF
- 下载队列和「正在下载」页显示百分比、已下载大小和速度
- 刷新页面后，未完成的下载会留在「正在下载」，可继续下载
- 设置写入脚本存储，刷新后仍会保留

## 使用

1. 打开管理页，确认已识别当前登录账号。
2. 在同步菜单中拉取点赞或书签。页数可在同步菜单或设置页修改。
3. 勾选媒体后批量下载。视频下载过程中会显示例如：

   `下载中 · 46% · 12.4 MB / 28.1 MB · 3.2 MB/s`

4. 设置页改完后点击「保存设置」。每页数量、同步页数、并发、跳过已下载、刷新视频直链、被动捕获和 queryId 都会写入本地。

如果同步提示 queryId 失效，可在设置中点击「从 X 页面学习接口」，或手动填写 queryId 后保存。

## 本地构建

需要 Node.js。

```bash
node build.mjs
```

产物：

- `dist/x-media-collector.user.js`：完整脚本
- `dist/x-media-collector.meta.js`：仅元数据，供更新检查

修改 `src/` 后重新构建，再把新版本推到本仓库 `main` 分支。版本号在 `build.mjs` 的 `pkg.version`。

## 数据与权限

- 收藏数据保存在浏览器本地数据库 `x-media-collector`
- 设置、当前账号和 queryId 缓存在脚本存储中，并回写页面存储作为备份
- 脚本复用浏览器里已有的 X 登录状态，不收集密码
- 下载通过页面请求或脚本跨域请求获取媒体文件，再交给浏览器保存

## 许可

下载引擎移植自「视频下载助手 - 多平台 v0.2.10」（MIT）。本仓库其余代码按 MIT 许可使用。
