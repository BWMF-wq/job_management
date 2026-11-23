# 课序 · 作业管理

聚合学习通、中国大学 MOOC、头歌三个平台的作业与截止时间，提供统一工作台、邮件提醒和同步日志。

## 结构

| 目录 | 说明 |
| --- | --- |
| `apps/web` | React 19 + Vite 工作台前端 |
| `apps/api` | NestJS 11 + Prisma + SQLite 后端 |
| `packages/contracts` | 前后端共享类型 |

## 快速开始

```powershell
pnpm install
pnpm prisma:generate
pnpm dev:api      # http://127.0.0.1:3000
pnpm dev:web      # http://localhost:5173
```

未配置 `VITE_API_BASE` 时，前端运行在**本地工作台模式**：作业、偏好存在浏览器，账号/平台/同步相关的界面会明确标注"尚未接通"。

## 接通账号、平台连接与同步

1. 复制 `.env.example` 为 `.env`，按需设置 `CREDENTIAL_KEY`（凭证加密密钥）。
2. 用 `pnpm --filter api prisma db push` 建表，然后 `pnpm dev:api`。
3. 在 `apps/web` 下新建 `.env.local`：

   ```
   VITE_API_BASE=http://127.0.0.1:3000
   ```

4. 重启前端。顶栏登录后即可在「同步与连接」页添加平台凭证、检查连接、发起同步并查看日志。

### API 端点

- `POST /auth/register`、`POST /auth/login`、`GET /auth/me`
- `GET|POST /connections`、`DELETE /connections/:id`、`POST /connections/:id/check`
- `GET /sync-jobs`、`POST /sync`

除注册/登录外均需 `Authorization: Bearer <token>`。凭证经 AES-256-GCM 加密存储，响应中不返回。

## 验证

```powershell
pnpm test   # web + api 全部测试
pnpm build  # web + api 构建
```
