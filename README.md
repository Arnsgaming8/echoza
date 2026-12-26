<p align="center">
  <img src="client/public/icon-192-v2.png" width="96" height="96" alt="Echoza logo" />
</p>

<h1 align="center">Echoza</h1>

<p align="center"><strong>Text. Talk. Connect.</strong></p>

<p align="center">
  A free chat app for the friends without phones. Text, share files, and make audio and video calls from any browser. Install it as a PWA for notifications and home-screen access.
</p>

<p align="center">
  <a href="https://echozachat.com"><strong>Open Echoza →</strong></a>
</p>

<p align="center">
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" /></a>
  <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white" alt="TypeScript" /></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js 22" /></a>
  <a href="https://expressjs.com"><img src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white" alt="Express 4" /></a>
  <a href="https://socket.io"><img src="https://img.shields.io/badge/Socket.IO-4-010101?logo=socketdotio&logoColor=white" alt="Socket.IO 4" /></a>
  <a href="https://neon.tech"><img src="https://img.shields.io/badge/PostgreSQL-Neon-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL on Neon" /></a>
  <a href="https://www.cloudflare.com/developer-platform/r2/"><img src="https://img.shields.io/badge/Cloudflare-R2-F38020?logo=cloudflare&logoColor=white" alt="Cloudflare R2" /></a>
</p>

![Echoza landing page](docs/preview.png)

## Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [API overview](#api-overview)
- [Deployment notes](#deployment-notes)
- [Security](#security)
- [Author](#author)

---

## Overview

Echoza started as a way for friends who have internet but no phone number to stay in touch. It is a full-stack web app with realtime messaging, WebRTC calls, a PWA frontend, and a PostgreSQL backend. Large attachments use a two-tier storage pipeline: local disk for small files and Cloudflare R2 for large files after compression.

> **Production client note**
> The live site at [echozachat.com](https://echozachat.com) runs the deployed bundle in `client/dist/` (gitignored). That bundle includes the upload loader (`upload-loader-<hash>.js`) that removes per-type picker limits, streams files over 10 MB directly to the server, and shows the realtime progress card. Those client changes live in the deployed bundle and are **not** in `client/src` in this repository. Building `client/src` produces the older client UI with 5 MB image/audio/file and 25 MB video picker limits. The server code in `server/src` (R2 storage, compression, quota, progress endpoint, raw upload endpoint) matches production.

---

## Features

### Messaging
- **Direct and group chats** in real time over Socket.IO.
- **Typing indicators**, online presence, unread counts, and read receipts.
- **Message selection**, bulk message delete, and chat delete.
- **Offline outbox** that retries delivery when the connection returns.
- **Message encryption at rest** with AES-256-GCM when `MESSAGE_ENC_KEY` is set.
- **Attachments**: images, videos, and audio in the current picker, plus other non-HTML files accepted by the server API.

### Calls
- **WebRTC audio and video calls** with ring, answer, decline, ICE restart, and renegotiation handling in the client.
- **Call signalling** for group calls (`call:group-offer`, `call:group-joined`, `call:group-left`) is implemented on the server; the current client UI handles 1:1 calls.
- **TURN/STUN support** through `/api/ice-config`, including time-limited HMAC TURN credentials when `TURN_SECRET` is set.
- **Incoming call push notifications** so calls can ring on installed devices.

### Accounts and safety
- **Username + password sign-in** with optional email. Passwords are hashed with bcrypt.
- **JWT access tokens** and **rotating, single-use refresh tokens** (stored hashed).
- **QR sign-in**: start pairing on a signed-in device to show a QR code and 6-digit code. Scan the QR on the other device, enter the code, and approve on the first device.
- **Password reset by email code** through Resend.
- **Account lifecycle**: self-service deletion, inactivity reminders after 7 days, expiry warnings 1 day before deletion, and deletion after 14 days of inactivity.
- **Rate limits**: global API limit, auth attempt limits and account lockout, socket event throttling, and a daily upload count on `POST /api/uploads`.
- **Security headers** via Helmet with CSP, strict MIME allowlist, and blocked HTML uploads.

### Notifications and PWA
- **Web Push** with VAPID keys, service worker push handling, and cleanup of expired subscriptions.
- **Installable PWA** with install banner, iOS guide, and a legacy browser bundle (`@vitejs/plugin-legacy`, iOS ≥ 12).
- **Email alerts** for bounces, spam complaints, and password reset codes.
- **Discord webhook alerts** for account and email events.

### Large file storage, compression, and upload progress
- Files **≤ 10 MB** are saved on local disk (`uploads/`, served from `/uploads/...`).
- Files **> 10 MB** sent through the production client loader use a raw stream endpoint, are compressed, and are stored in **Cloudflare R2** when R2 is configured.
- **Video**: ffmpeg H.264, CRF 24, max 1080p, AAC 128 kbps, `+faststart`.
- **Audio**: ffmpeg AAC 128 kbps, M4A, `+faststart`.
- **Images**: sharp, max 2000 px, JPEG q82 mozjpeg, PNG max compression, WebP/AVIF/GIF recompression.
- The **original file is kept** when compression fails or does not make the file smaller.
- **Hard 10 GB R2 cap** checked against real bucket usage before every upload, behind a lock so two uploads cannot both pass the check.
- **Range requests (HTTP 206)** when serving R2 objects through `/api/files/<key>`.
- **Realtime upload progress** for the deployed loading card: uploading, compressing (ffmpeg progress for video/audio), and saving to R2, polled from `/api/files/progress/:id`.
- **Automatic cleanup**: deleting messages removes their local files and R2 objects.

> Images report coarse progress steps (10, 30, 99%) because sharp has no progress callback. Video and audio report real ffmpeg progress.

---

## Architecture

```mermaid
flowchart LR
  U["Browser / PWA"] -->|"HTTPS + WSS"| N["nginx"]
  subgraph SRV["Oracle Cloud server (Ubuntu)"]
    N --> A["Express API + Socket.IO"]
    A --> F["Local uploads folder"]
  end
  A --> DB[("PostgreSQL / Neon")]
  A --> R2[("Cloudflare R2 (10 GB cap)")]
  A --> IC["TURN / STUN"]
  A --> WP["Web Push (VAPID)"]
  A --> EM["Resend email"]
  A --> DC["Discord webhook"]
```

### Upload pipeline

```mermaid
flowchart TD
  S["Choose file in browser"] --> T{"Size > 10 MB?"}
  T -->|"No"| L["POST /api/uploads (JSON + base64)"] --> F["Save to uploads/YYYY/MM/uuid.ext"]
  T -->|"Yes"| R["Loader converts to Blob, sends raw XHR to /api/files/upload"] --> TMP["Stream body to temp file (max 500 MB)"]
  TMP --> C["Compress with ffmpeg / sharp (keep original if not smaller)"]
  C --> Q["Check R2 quota under lock (10 GB cap)"]
  Q --> P["Stream file to R2 with PutObject"] --> OK["201 JSON with URL"]
  R -.->|"X-Upload-Id"| PR["GET /api/files/progress/:id every 400 ms"]
  PR -.-> UI["Loading card: uploading / compressing / saving + percent"]
```

`POST /api/uploads` can also receive JSON payloads over 10 MB (up to the 50 MB JSON body limit). When R2 is configured, `saveAttachment` compresses and routes those payloads to R2 as well. The raw endpoint is the streaming path that avoids large base64 JSON and memory buffers.

---

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 6, styled-components, React Router 7, Socket.IO client, `qrcode`, `qr-scanner` |
| Backend | Node.js 22, TypeScript, Express 4, Socket.IO 4, `tsx`, `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit`, `compression` |
| Database | PostgreSQL (Neon) with `pg`; full schema in `server/schema.sql`, startup bootstrap adds newer columns/tables |
| Storage | Local disk for files ≤ 10 MB; Cloudflare R2 via `@aws-sdk/client-s3` for files > 10 MB |
| Media | `ffmpeg-static` (video/audio), `sharp` (images) |
| Notifications | `web-push` (VAPID), Resend (email), Discord webhooks |
| Calls | WebRTC, coturn TURN/STUN (`turn/`) |
| Hosting | Oracle Cloud Ubuntu server, nginx reverse proxy, PM2 process manager, Let's Encrypt TLS |

---

## Project structure

```text
echoza/
├── client/                       # React + Vite frontend
│   ├── public/                   # PWA assets, service worker, icons
│   └── src/
│       ├── components/           # chat, call, onboarding, pair, common UI
│       ├── contexts/             # Auth, Socket, Theme providers
│       ├── pages/                # Landing, Login, Signup, Dashboard, Pair
│       ├── styles/               # theme and global styles
│       └── utils/                # API helper, call hook, outbox, device ID
├── server/                       # Express + Socket.IO backend
│   ├── src/
│   │   ├── routes/               # auth, users, files, push, admin, webhook
│   │   ├── attachments.ts        # local/R2 routing, delete attachments
│   │   ├── compress.ts           # ffmpeg + sharp compression (buffer and file modes)
│   │   ├── r2.ts                 # R2 client, quota lock, range streaming, URLs
│   │   ├── upload-progress.ts    # in-memory upload stage/percent map
│   │   ├── socket.ts             # messaging, presence, calls
│   │   ├── socket.pair.ts        # QR sign-in pairing sessions
│   │   ├── auth.ts               # JWT, refresh rotation, password reset
│   │   ├── message-crypto.ts     # AES-256-GCM message encryption
│   │   ├── account-deletion.ts   # inactivity deletion and expiry warning sweepers
│   │   ├── db.ts / bootstrap.ts  # PostgreSQL pool and startup schema bootstrap
│   │   └── index.ts              # HTTP + Socket.IO entry point
│   ├── schema.sql                # full PostgreSQL schema (validated against production)
│   ├── ecosystem.config.cjs      # PM2 config, loads server/.env
│   └── .env.example              # full environment template (no secrets)
├── docs/preview.png              # landing page preview used in this README
├── turn/                         # coturn configuration and setup scripts
├── backup-uploads.sh             # daily backup cron for local uploads
├── watchdog.sh                   # process watchdog used by cron
└── render.yaml                   # legacy Render blueprint (secrets scrubbed)
```

---

## Quick start

### Requirements

- Node.js **22+** and npm
- PostgreSQL **14+** (local server or a free Neon database)
- Optional: Cloudflare R2 bucket + API token, TURN server, VAPID keys, Resend API key

`ffmpeg-static` and `sharp` ship their own binaries, so you do not need to install ffmpeg separately.

### 1. Clone and install

```bash
git clone https://github.com/Arnsgaming8/echoza.git
cd echoza
npm install --prefix server
npm install --prefix client
```

### 2. Configure environment

```bash
cp server/.env.example server/.env
# Edit server/.env — at minimum set DATABASE_URL and JWT_SECRET
```

`server/.env.example` lists every supported variable with safe placeholders. The [environment variables](#environment-variables) section explains each one.

### 3. Create the database schema

Run the full schema on a fresh database (use your `DATABASE_URL` from `server/.env`):

```bash
psql "$DATABASE_URL" -f server/schema.sql
```

`server/schema.sql` matches the production schema (10 tables, constraints, and indexes). On startup the server also runs `bootstrapSchema()` to add newer columns and helper tables. The old `server/migration.sql` is a partial legacy schema and is no longer used.

### 4. Run in development

Node 22 can load `server/.env` directly. Do **not** use `source server/.env`; database URLs often contain `&` and break shell parsing.

```bash
# Terminal 1 — backend on http://localhost:3001
cd server
node --env-file=.env --import tsx --watch src/index.ts

# Terminal 2 — frontend on http://localhost:5173 (proxies /api and /socket.io)
cd ..
npm run dev --prefix client
```

Open <http://localhost:5173>.

### 5. Build and run for production

```bash
npm run build --prefix client     # outputs client/dist
(cd server && npx tsc)            # outputs server/dist
pm2 startOrRestart server/ecosystem.config.cjs --update-env
```

`server/ecosystem.config.cjs` parses `server/.env` itself, sets `NODE_ENV=production`, and runs `server/dist/index.js` as the `echoza` PM2 app. The Express server serves `client/dist` and falls back to `index.html` for client-side routes.

> The server must be started with `server/.env` loaded. `npm run dev` and `npm start` use `tsx` and do not read `.env` on their own; use the PM2 config, `node --env-file=.env --import tsx ...`, or export the variables into the process environment.

---

## Environment variables

All variables live in `server/.env` in production. Only `DATABASE_URL` and `JWT_SECRET` are required. Missing optional variables disable their feature or log a warning.

### Core

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | — (required) | PostgreSQL connection string |
| `JWT_SECRET` | — (required) | Secret used to sign access and refresh tokens |
| `PORT` | `3001` | HTTP port for the API and static client |
| `ACCESS_TOKEN_TTL_MS` | 7 days | Access token lifetime in milliseconds |
| `REFRESH_TOKEN_TTL_MS` | 365 days | Refresh token lifetime in milliseconds |
| `UPLOAD_DIR` | `echoza/uploads` | Override the local uploads folder |
| `RENDER_EXTERNAL_URL` | `http://localhost:PORT` | Base URL for the internal keep-alive ping |
| `PAIR_BASE_URL` | request host | Public base URL used in QR sign-in links |

### Security and alerts

| Variable | Purpose |
| --- | --- |
| `MESSAGE_ENC_KEY` | Base64 32-byte key for AES-256-GCM message encryption at rest (`openssl rand -base64 32`). Messages are stored as plain text if unset. |
| `ADMIN_SECRET` | Secret word for admin unlock and account tooling endpoints |
| `RESEND_WEBHOOK_SECRET` | Svix signing secret for `POST /api/webhooks/resend` |
| `DISCORD_WEBHOOK_URL` | Discord webhook for account/email alerts |
| `MONITORED_USERNAME` | Account monitored for inactivity alerts |
| `RECAPTCHA_SITE_KEY` / `RECAPTCHA_SECRET_KEY` | Google reCAPTCHA v2 for signup |
| `RECAPTCHA_V3_SITE_KEY` / `RECAPTCHA_V3_SECRET_KEY` | Google reCAPTCHA v3 for login |

### Uploads and Cloudflare R2

| Variable | Purpose |
| --- | --- |
| `R2_ACCOUNT_ID` | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | R2 API token access key ID |
| `R2_SECRET_ACCESS_KEY` | R2 API token secret |
| `R2_BUCKET_NAME` | Bucket name |
| `R2_PUBLIC_URL` | Optional public bucket/custom domain. If unset, files are served through `/api/files/<key>` with Range support. |

When the four required R2 variables are unset, `POST /api/files/upload` returns `503 r2_not_configured`, and `POST /api/uploads` writes files to local disk instead.

### Calls (TURN / STUN)

| Variable | Purpose |
| --- | --- |
| `TURN_URL` | Comma-separated TURN URLs, e.g. `turn:turn.example.com:3478` |
| `TURN_USERNAME` / `TURN_CREDENTIAL` | Static TURN credentials |
| `TURN_SECRET` | Optional shared secret for time-limited HMAC TURN credentials (12-hour TTL) |
| `TURN_TLS_URL` | Optional `turns:` URL added to the ICE server list |

### Push, email, and client

| Variable | Purpose |
| --- | --- |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Web Push key pair; push is disabled if missing |
| `RESEND_API_KEY` | Resend API key for password reset codes and alerts |
| `VITE_API_URL` (client build) | Optional API base URL; leave unset to use the same origin and the Vite dev proxy |

---

## API overview

All routes are under `/api` unless noted. Endpoints marked “Bearer” require `Authorization: Bearer <access token>`.

### Auth
| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create account (username, password, optional email, reCAPTCHA) |
| `POST` | `/api/auth/login` | Sign in, returns access + refresh tokens |
| `POST` | `/api/auth/refresh` | Rotate refresh token and issue a new access token |
| `GET` | `/api/auth/me` | Current profile (Bearer) |
| `POST` | `/api/auth/delete-account` | Delete the signed-in account (Bearer + password) |
| `POST` | `/api/auth/forgot-password/send-code` | Email a 6-digit reset code |
| `POST` | `/api/auth/forgot-password/verify-code` | Verify code and set a new password |
| `POST` | `/api/auth/forgot-password/start` | Device-based reset challenge (legacy) |
| `POST` | `/api/auth/forgot-password/change` | Complete device challenge (legacy, disabled) |

### Files and attachments
| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/uploads` | JSON upload `{ name, mime, data }` (Bearer, 50 files/day). Files ≤ 10 MB go to local disk; larger payloads are compressed and sent to R2 when configured. JSON body limit is 50 MB. |
| `POST` | `/api/files/upload` | Raw streaming upload (Bearer, R2 required, 500 MB ceiling). Headers: `Content-Type: application/octet-stream`, `X-File-Name`, `X-File-Type`, optional `X-Upload-Id`. No daily count limit. |
| `GET` | `/api/files/progress/:id` | Progress for an in-flight raw upload: `{ stage: "receiving" \| "compressing" \| "saving", percent }` |
| `GET` / `HEAD` | `/api/files/:key` | Serve an R2 object; supports `Range` and returns `206` |
| `GET` | `/uploads/*` | Serve local uploads with immutable caching |

### App, users, and admin
| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check (`{ status: "ok" }`) |
| `GET` | `/api/db-status` | Database connectivity/paused status |
| `GET` | `/api/users/search?q=` | Search usernames |
| `GET` | `/api/conversations` | List conversations with unread counts and last message (Bearer) |
| `GET` | `/api/ice-config` | ICE servers for WebRTC |
| `POST` | `/api/heartbeat` | Presence heartbeat (Bearer) |
| `GET` | `/api/calls/pending` | Fetch a pending incoming call (Bearer) |
| `GET` | `/api/push/vapid-public-key` | Public VAPID key |
| `POST` | `/api/push/subscribe` / `/unsubscribe` | Manage push subscriptions |
| `GET` | `/api/push/subscriptions` | List your subscriptions |
| `POST` | `/api/push/test` | Send a test push |
| `POST` | `/api/admin/unlock` | Exchange admin secret for an admin token |
| `GET` / `POST` | `/api/admin/search`, `/api/admin/access`, `/api/admin/delete` | Account tooling (admin token required) |
| `POST` | `/api/webhooks/resend` | Resend email event webhook (Svix verified) |

### Socket.IO events
- **Messages:** `message:send`, `message:read`, `messages:get`, `messages:list`, `messages:delete`, `typing:start`, `typing:stop`
- **Conversations:** `conversations:list`, `conversation:viewing`, `conversation:delete`, `direct:start`, `group:create`, `group:addMember`
- **Presence and profile:** `online-users`, `profile:update`, `users:search`, `presence:heartbeat`
- **Calls:** `call:offer`, `call:answer`, `call:ice-candidate`, `call:renegotiate`, `call:ringing`, `call:missed`, `call:end`, `call:group-offer`, `call:group-joined`, `call:group-left`
- **QR sign-in:** `pair:start`, `pair:code-submit`, `pair:approve`, `pair:deny`, `pair:cancel`

---

## Deployment notes

Production runs at [echozachat.com](https://echozachat.com) on an Oracle Cloud Ubuntu server behind nginx and PM2.

- **PM2** runs the compiled backend from `server/dist/index.js` on port `3001`:
  ```bash
  cd server
  ./node_modules/.bin/tsc
  pm2 startOrRestart ecosystem.config.cjs --update-env
  ```
- **Database**: apply `server/schema.sql` once on a new database; startup `bootstrapSchema()` adds newer columns and helper tables.
- **nginx** terminates TLS and proxies `/api`, `/socket.io` (with WebSocket upgrade), and `/uploads` to port `3001`. Large uploads and long calls need:
  ```nginx
  client_max_body_size 500m;
  proxy_read_timeout 86400s;
  ```
- **Local uploads** live in `~/echoza/uploads` and are included in the daily backup cron (`backup-uploads.sh`).
- **Process watchdog** runs from cron every minute (`watchdog.sh`).
- **TURN** is configured with coturn (`turn/turnserver.conf`, `turn/setup-linux.sh`).
- **Reverse proxy awareness:** Express uses `trust proxy` so rate limits and client IPs work behind nginx.

### Operational limits

| Limit | Value |
| --- | --- |
| Local storage threshold | Files ≤ 10 MB stay on local disk; files > 10 MB go to R2 when configured (local fallback otherwise) |
| Raw stream upload ceiling | 500 MB per file (`POST /api/files/upload`) |
| R2 bucket cap | 10 GB total |
| Daily upload count | 50 files/day per user on `POST /api/uploads`; the raw endpoint has no daily per-user counter |
| Global API rate limit | 120 requests/minute (progress polling excluded) |
| Auth attempts | 10 per 15 minutes; account lockout after 5 failed logins for 15 minutes |
| ffmpeg compression timeout | 10 minutes per file |

---

## Security

- Never commit real credentials or `.env` files. Keep secrets in `server/.env` (gitignored) and use `sync: false` placeholders in deploy blueprints.
- `render.yaml` in this repository is a legacy Render blueprint that is not used in production. Its real values were replaced with `sync: false` placeholders, but earlier commits still contain the old values in public git history. Treat those values as exposed and rotate them.
- Rotate at least: `JWT_SECRET`, `MESSAGE_ENC_KEY`, the PostgreSQL password, R2 access keys, VAPID keys, `RESEND_API_KEY`, `DISCORD_WEBHOOK_URL`, `ADMIN_SECRET`, and `TURN_SECRET` / TURN credentials.
- `MESSAGE_ENC_KEY` encrypts message text at rest only. Transport security comes from HTTPS/WSS.

---

## Author

Built by **Arnav Jugessur**.

Echoza exists so friends without phones can still stay connected online.

© 2026 Arnav Jugessur · All Rights Reserved Echoza
