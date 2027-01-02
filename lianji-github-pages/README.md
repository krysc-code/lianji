# 练记 · 手机健身记录

[打开练记](https://krysc-code.github.io/lianji/) · [查看自动部署](https://github.com/krysc-code/lianji/actions)

支持手机竖屏、底部菜单、多用户身份、自选统计周期、本地截图识别与录入校验、动作备注、教练备注和 JSON 备份。训练默认时长为 60 分钟，已修复将 10/10 评分识别为 10 分钟的问题。

## 年度总结和身体数据图片

- 在总览或趋势页点「年度总结」，按自然年回顾当前用户的训练日历、肌群分布、动作进步和身体变化。可调整对比年份、称呼、教练寄语和署名。
- 在身体页点「保存图片」，可选择全部体测、当前筛选范围、指定年份或单次体测。单次报告会与各项指标此前最近一次实测比较。超过 120 条体测时，第一张保留整个范围的趋势，每张最多列出 120 条明细，可切换图片逐张保存。
- 在趋势页点「保存趋势长图」，可保存当前周期统计、骨骼肌量曲线和已筛选的最佳表现。
- 手机上点「保存到相册」后，在系统菜单中选「存储图像」或相册应用。微信等浏览器如果无法打开系统菜单，页面会显示原图，长按图片选择保存即可。菜单选项由设备和浏览器决定，取消操作不会自动下载文件。
- 电脑上可以直接下载 PNG。报告在浏览器内生成，编辑报告不改动原始记录。迁移和恢复数据请使用 JSON 备份。

## 自动更新

仓库的 `main` 分支已连接 GitHub Pages。每次提交或推送到 `main`，GitHub Actions 会检查类型、构建网页并自动部署；构建失败则不会发布。仅修改本地文件或聊天中的预览不会更新网站。

项目源码位于仓库的 `lianji-github-pages/` 目录。发布工作流必须保留在仓库根目录的 `.github/workflows/pages.yml`，工作流已配置对应的源码目录。

发布成功后，刷新同一个正式网址即可看到新版。正在填写记录时先保存再刷新。首次配置使用 Settings → Pages → Source → GitHub Actions，当前仓库已完成此配置。

## 本地构建

需要 Node.js 22。在仓库根目录运行：

```sh
cd lianji-github-pages
npm ci
npm run build
```

结果是源码目录内的 `dist/index.html`，约 11 MB，包含中英文 OCR 模型，支持 `/lianji/` 子目录访问。`dist/release.json` 记录版本、校验值和部署的 Git 提交编号。

## 数据保存与迁移

记录和截图识别在浏览器本地处理。多用户身份不是云端登录账号，自动发布网页不会自动同步微信、Safari 或不同设备的数据。

首次切换网址前，在原来有记录的浏览器中逐个选择用户并导出 JSON；在新网址创建对应用户，再分别导入。请继续保留备份，并使用固定网址访问。

公开源码不包含真实训练记录和截图。`src/authorized-import.ts` 是空导入器，不要替换为含个人记录的旧导入模块，也不要提交个人备份。

## 常用修改位置

以下路径相对于源码目录 `lianji-github-pages/`：

- `src/fitness-app.tsx`：界面和记录表单。
- `src/style.css`、`src/phone.css`：样式和手机布局。
- `src/exercise-recognition.ts`、`src/import-parser.ts`、`src/training-duration.ts`：识别与解析。

[GitHub Pages 官方说明](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)

