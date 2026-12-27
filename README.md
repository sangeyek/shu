# shu · 术数统计总台

基于 Next.js + Cloudflare Pages + Cloudflare KV 的轻量级统计与档案查看后台。可一键部署到**你自己的 Cloudflare 账号**，完全独立运行、不依赖任何外部私有服务。

## 部署到你自己的 Cloudflare Pages

1. Fork 本仓库并在 **Cloudflare Dashboard → Workers & Pages → Create → Pages** 关联你的仓库。
2. 构建配置：
   - Framework preset：`Next.js`（或使用 `@cloudflare/next-on-pages`）
   - Build output directory：`.vercel/output/static`
   - Compatibility flag：`nodejs_compat`
3. 在 **Settings → Functions → KV namespace bindings** 绑定你自己创建的 KV 命名空间：
   - Variable name：`ARCHIVE_KV`
4. 在 **Settings → Variables and Secrets** 配置环境变量（建议选 Encrypt/Secret）：
   - `ADMIN_USER`：后台登录用户名（默认 `admin`）
   - `ADMIN_PASSWORD`：后台登录密码（必填）
   - `AUTH_TOKEN`：随机长字符串，用于接口 Bearer 鉴权（必填）
   - `GEMINI_API_KEY_1` / `_2` / `_3`（可选）：仅用于检测你自己的 Gemini Key 状态
5. 触发部署即可使用。详见 `.env.example`。
