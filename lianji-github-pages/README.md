# 练记 · 手机健身记录

用 GitHub Pages 托管、GitHub Actions 自动构建和发布的个人健身记录网页。

支持手机竖屏、底部菜单、多用户身份、自选统计周期、本地截图识别与录入校验、动作备注、教练备注和 JSON 备份。训练默认时长为 60 分钟，已修复将 10/10 评分识别为 10 分钟的问题。

## 一次性开启自动发布

1. 将本项目完整源码放在 `krysc-code/lianji` 仓库的 `main` 分支。仓库根目录必须直接包含 `package.json`，同时保留隐藏目录 `.github/workflows/pages.yml`。
2. 打开仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
3. 在 **Actions** 页运行 **Deploy Lianji to GitHub Pages → Run workflow**，或者提交一次代码触发发布。
4. 等待 `build`、`deploy` 都通过。部署结果页面会给出实际访问网址；默认项目网址为 `https://krysc-code.github.io/lianji/`。配置完成并首次发布成功前，该网址尚不可用。

以后在同一个项目中修改代码，检查通过后提交并推送到 `main`，GitHub 就会自动构建和更新网站。单纯修改聊天中的预览或本地文件不会触发发布。刷新同一个正式网址即可看到新版；正在填写记录时先保存再刷新。

工作流不需要 Vercel 账号，也不需要手动添加发布令牌。它只把 `dist` 里的构建结果发布出去。构建时先做 TypeScript 检查，检查失败就不会进入发布步骤。

## 本地构建

需要 Node.js 22 和 npm：

```sh
npm ci
npm run build
```

结果是 `dist/index.html`，约 11 MB，包含完整中英文 OCR 模型；页面资源都内嵌，支持 GitHub Pages 的 `/lianji/` 子目录。`dist/release.json` 记录版本、校验值和触发部署的 Git 提交编号。

## 数据保存与迁移

网页和 OCR 在浏览器运行。训练记录仍保存在当前浏览器本地，多用户身份不是云端登录账号。GitHub Pages 自动发布网页，不会自动同步微信、Safari 或不同设备里的训练数据。

更换正式网址前，在原来有记录的浏览器中逐个选择用户并导出 JSON；在新网址创建对应用户，再分别导入。继续保留备份，并使用固定网址访问。

源码不包含个人训练记录或截图。`src/authorized-import.ts` 是空导入器；不要把个人备份 JSON、真实截图或包含这些数据的旧导入模块提交到公开仓库。

## 常用修改位置

- `src/fitness-app.tsx`：主要界面和记录表单。
- `src/style.css`、`src/phone.css`：样式与手机布局。
- `src/exercise-recognition.ts`、`src/import-parser.ts`、`src/training-duration.ts`：截图识别和解析。
- `.github/workflows/pages.yml`：自动构建与发布。

## 官方文档

- [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
- [配置发布来源](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [自定义发布工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
