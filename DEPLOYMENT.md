# Amka EduLink — Vercel + Supabase Production Deployment Guide

Complete step-by-step guide to deploy **Amka EduLink** (Next.js 16 + Prisma 6 + Supabase PostgreSQL + Supabase S3-compatible private storage) live on **Vercel**.

---

## 1. Set Up Supabase (Database + Private Storage)

### a) Create Project & Run `database_setup.sql`
1. Go to [supabase.com](https://supabase.com), sign in, and create a new project (choose region closest to your users, e.g., **Mumbai / `ap-south-1`**). Save your database password somewhere safe.
2. In the left sidebar, open **SQL Editor → New Query**.
3. Copy the entire contents of `database_setup.sql` (in this project's root folder), paste it, and click **Run**.
   - Creates **61 tables**, **26 enums**, **176 indexes**, and **138 foreign keys** (100% idempotent — safe to re-run).
   - Enables **Row Level Security (RLS)** on every table in `public` and revokes direct Data API (`anon`/`authenticated`) access so tenant data can only be accessed through your Next.js server.
   - Creates the private Storage bucket **`amka-edulink-private`** (`public = false`, 5 MB max, PDF/JPEG/PNG/WEBP only).

### b) Get Your Connection Strings (Important for Vercel!)
In Supabase Dashboard → click **Connect** (top bar) → **Connection string**:
- **For Vercel Runtime (`DATABASE_URL`)** — choose **Transaction pooler (port `6543`)** and append `?pgbouncer=true&connection_limit=1&sslmode=require`:
  ```env
  postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1&sslmode=require
  ```
- **For Local `prisma db seed` / `db push` (one-time)** — choose **Session pooler (port `5432`)**:
  ```env
  postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres?sslmode=require
  ```
*(URL-encode any special characters in `<PASSWORD>` such as `@`, `#`, `:`, `/`.)*

### c) Get Supabase S3-Compatible Storage Keys
1. In Supabase Dashboard → **Storage → Settings** (or **Project Settings → Storage**).
2. Enable **S3 Connection** (if not enabled) and copy:
   - `S3_ENDPOINT`: `https://<PROJECT_REF>.supabase.co/storage/v1/s3`
   - `S3_REGION`: your project region (e.g. `ap-south-1`)
   - `S3_BUCKET`: `amka-edulink-private`
   - Generate an **S3 Access Key ID** and **Secret Access Key**.

### d) Auth URL Settings Note
Amka EduLink uses its own **DB-backed HTTP-only session cookies** (`amka_session`) — **not** Supabase Auth. So you do **not** need to configure Supabase Auth redirect URLs or email templates. Your password-reset OTP emails are sent directly via SMTP (`nodemailer`).

### e) Optional: Seed Initial Admin & Demo Data
Only run this once from your local machine using the **Session pooler (port 5432)** URL in a temporary `.env`:
```powershell
$env:DATABASE_URL="postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres?sslmode=require"
npm run db:seed
```
> **Security Warning:** Immediately change the password for every seeded account (default: `Amka@1234`) or deactivate unused demo users after first login!

---

## 2. Generate Production Security Keys
Run these two commands in PowerShell to generate two **different** 64-character hex secrets:
```powershell
node -e "console.log('SESSION_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
```

---

## 3. Push the Project Safely to GitHub
Run these commands **inside** `amka-edulink-complete-bundle`:
```powershell
cd "c:\Users\Md Khalid\Downloads\amka edulink abbuzaid\amka-edulink-complete-bundle"
git init
git add .
git status   # Confirm .env, .env.local, node_modules, .next, backups are NOT listed!
git commit -m "Production-ready Amka EduLink ERP"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

---

## 4. Deploy Live on Vercel
1. Go to [vercel.com](https://vercel.com) → **Add New → Project** → import your GitHub repository.
2. Vercel auto-detects **Next.js** and uses `vercel.json` (`buildCommand: npm run build`, which runs `prisma generate && next build`).
3. Under **Environment Variables**, add these keys (select **Production**):

| Variable | Value |
| :--- | :--- |
| `APP_URL` | Your live Vercel URL (e.g. `https://amka-edulink.vercel.app`) — update after first deploy |
| `NODE_ENV` | `production` |
| `NEXT_PUBLIC_SHOW_DEMO_LOGINS` | `false` |
| `DATABASE_URL` | Supabase **Transaction pooler (port 6543)** URL with `?pgbouncer=true&connection_limit=1&sslmode=require` |
| `SESSION_SECRET` | 64-char hex key #1 |
| `ENCRYPTION_KEY` | 64-char hex key #2 |
| `STORAGE_DRIVER` | `s3` |
| `S3_ENDPOINT` | `https://<PROJECT_REF>.supabase.co/storage/v1/s3` |
| `S3_REGION` | Your Supabase region (e.g. `ap-south-1`) |
| `S3_BUCKET` | `amka-edulink-private` |
| `S3_ACCESS_KEY_ID` | Supabase S3 Access Key ID |
| `S3_SECRET_ACCESS_KEY` | Supabase S3 Secret Access Key |
| `RAZORPAY_MODE` | `test` (switch to `live` + set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` when ready) |
| `WHATSAPP_MODE` | `mock` (switch to `live` after configuring college WhatsApp tokens in `/whatsapp`) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `EMAIL_FROM` | Your SMTP provider (Brevo, Resend SMTP, Amazon SES, Gmail App Password) for real OTP reset emails |

4. Click **Deploy**.
5. After the first deploy finishes, copy the assigned `https://<project>.vercel.app` URL, set `APP_URL` to it in Vercel Environment Variables, and trigger a quick **Redeploy**.

*(Optional later: if you enable Razorpay live payments, register `https://<your-vercel-url>/api/webhooks/razorpay` in Razorpay Dashboard → Settings → Webhooks with events `payment.captured` and `order.paid`.)*

---

## 5. Post-Deployment Live Verification Checklist
- [ ] Open `https://<your-vercel-url>/api/health` → returns `{"status":"ok","database":"connected"}`.
- [ ] Open `/login` → confirm demo quick-fill buttons are **hidden** in production.
- [ ] Log in as Admin → open `/dashboard` → refresh page (`F5`) → confirm session persists and no 404 or console errors occur.
- [ ] Add a college / course / lead / admission record → open in a second browser or phone → confirm live Supabase sync.
- [ ] Upload a student photo/document inside `/admissions` → click view/download → confirm it returns a Supabase S3 pre-signed URL and persists across refreshes.
- [ ] Generate a fee receipt PDF (`/fees`) and QR ID card PDF (`/id-cards`) → confirm PDFs download cleanly.
- [ ] Test **Forgot Password** → confirm OTP email arrives via SMTP (if configured).
- [ ] Log out → confirm visiting `/dashboard` redirects back to `/login`.
- [ ] Rotate all demo passwords (`Amka@1234`) before inviting real staff or students.

---

## 6. Database Backups
Supabase Pro includes automated daily backups. On the Free tier, run periodic manual backups with:
- Windows PowerShell: `.\scripts\backup-db.ps1`
- Linux / macOS: `./scripts/backup-db.sh`
*(Requires `pg_dump` installed and `DATABASE_URL` pointing to the Session pooler port `5432`.)*
