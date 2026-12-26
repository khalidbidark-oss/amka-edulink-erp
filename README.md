# Amka EduLink — Multi-College Admission & ERP Platform

A production-ready multi-college ERP web application built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **PostgreSQL**, and **Prisma ORM**.

---

## Tech Stack
- **Frontend & Backend:** Next.js 16 (App Router) + React 19 + TypeScript
- **Styling:** Tailwind CSS v4 + clean light-theme shadcn/ui-style components
- **Database:** PostgreSQL + Prisma ORM (strict server-enforced `collegeId` isolation)
- **Auth & Security:** DB-backed HTTP-only opaque sessions, `bcryptjs` password hashing, OTP password reset, rate limiting, Zod validation, AES-256-GCM encryption helpers, Aadhaar masking, immutable `AuditLog`
- **Exports:** Excel (`.xlsx`) via `exceljs`

---

## Build Phases Status
- **Phase 1 (Complete):** Database schema (core), Auth (login/logout/OTP reset), RBAC (9 roles), Audit Logs, Universities, Colleges, Academic Sessions, Courses, Fee Structures, Excel export, Super Admin & College Admin dashboards.
- **Phase 2 (Complete):** Lead CRM (public capture `/apply/[collegeSlug]`, sources, follow-ups, pipeline, convert to application), Online Admissions (multi-step wizard, private S3/local document uploads with magic-byte & size checks, short-lived signed URLs, verification with reason, merit list computation, enrollment confirmation), Enrolled Students (masked Aadhaar & DPDP consent records), Agents & Commission Ledger (separate logins, rules, auto-accrual, payout tracking, strict agent-own-data isolation).
- **Phase 3 (Complete):** Fee Heads, Student Fee Assignments & Installment splitting, Discounts & Late Fines (audit-logged), Razorpay Checkout order/verify (HMAC-SHA256 + Test Mode Simulator), Idempotent Webhook (`/api/webhooks/razorpay`), Manual Counter Payments, Auto-numbered PDF Receipts (`/api/pdf/receipts/[id]` via `pdfkit`), College Accounts (Cash/Bank Books, Expense Categories, Day Book, auto-posted Fee Income & Agent Payouts), Dues & Accounts Excel exports.
- **Phase 4 (Complete):** Staff & Subjects, Student & Staff Attendance (daily & subject-wise, `<75%` low-attendance alerts, Excel export), Auto QR Code ID Cards (single & bulk 2×4 A4 printable PDFs via `qrcode` + `pdfkit`), Timetable with automatic server-side room/teacher/batch clash detection, and LMS (study materials, assignments, student submissions & teacher grading).
- **Phase 5 (Complete):** Examinations (schedules, Admit Card PDFs, marks entry with auto-grading, audit logging, **Publish & Lock Result** blocking further edits with `409 Conflict`, Marksheet PDFs) & Department-wise Library (books catalog, auto-barcodes, barcode issue/return, ₹5/day overdue fine calculation, stock Excel export).
- **Phase 6 (Complete):** Payroll & Leave (salary structures, leave types, apply/approve workflow, attendance-linked monthly payroll with configurable PF/ESI/TDS, Payslip PDFs via `pdfkit`), Hostel & Transport (rooms & bed capacity checks, routes, stops, vehicles, **auto-linked student fee assignments** billed inside `/fees`).
- **Phase 7 (Complete):** College-wise WhatsApp Business Cloud API (encrypted tokens at rest, templates, opt-in enforcement, delivery log & exponential-backoff retry), unified Reports & Export Hub (`/reports`), PostgreSQL backup scripts (`scripts/backup-db.ps1`, `scripts/backup-db.sh`), and full production [DEPLOYMENT.md](DEPLOYMENT.md).

**All 7 phases (14 ERP modules) are complete!**

---

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure `.env`
Copy `.env.example` to `.env` (already generated with random local secrets if you use this workspace) and set your PostgreSQL `DATABASE_URL`:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/amka_edulink?schema=public"
```

**PostgreSQL Options:**
- **Cloud (fastest, zero install):** Create a free PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com) and paste the connection string into `DATABASE_URL`.
- **Local Windows:** Install PostgreSQL 16+ from [postgresql.org](https://www.postgresql.org/download/windows/), create database `amka_edulink`, and set `DATABASE_URL`.

### 3. Push Schema & Seed Demo Data
```bash
npm run db:generate
npm run db:push
npm run db:seed
```

### 4. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 5. Run Security & Tenant Isolation Tests
```bash
npm run test:isolation
```

---

## Demo Logins (All 9 Roles across 2 Isolated Colleges)

> **Demo Password for every account:** `Amka@1234`  
> *(Change or remove seeded accounts before deploying to production.)*

| Role | College Scope | Email |
| :--- | :--- | :--- |
| **Super Admin** | Global (All Colleges) | `superadmin@amkaedulink.in` |
| **College Admin** | AITM (Kolkata) | `admin.aitm@amkaedulink.in` |
| **College Admin** | GVCSC (Lucknow) | `admin.gvcsc@amkaedulink.in` |
| **Admission Staff** | AITM | `admission.aitm@amkaedulink.in` |
| **Accountant** | AITM | `accounts.aitm@amkaedulink.in` |
| **Agent A** | AITM *(own referrals only)* | `agent.ravi@amkaedulink.in` |
| **Agent B** | AITM *(own referrals only)* | `agent.meera@amkaedulink.in` |
| **Teacher / Staff** | AITM | `teacher.priya@amkaedulink.in` |
| **Librarian** | AITM | `librarian.aitm@amkaedulink.in` |
| **Hostel/Transport Manager** | AITM | `hostel.aitm@amkaedulink.in` |
| **Student** | AITM | `student.arjun@amkaedulink.in` |
| **Student** | GVCSC | `student.neha@amkaedulink.in` |

---

## External Integrations & Test Mode
Until real API keys are added to `.env`, Amka EduLink runs safely in test mode:
- **Email / OTP Reset:** If `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` are empty, 6-digit OTPs are logged to the server terminal.
- **S3 Storage (Phase 2+):** Defaults to `STORAGE_DRIVER="local"` inside private `/storage-private/`.
- **Razorpay (Phase 3+):** Defaults to `RAZORPAY_MODE="test"`.
- **WhatsApp Cloud API (Phase 7+):** Defaults to `WHATSAPP_MODE="mock"`.
