# AMKA EduLink ERP — Single Source of Truth (SSOT) Architecture Rules

**Strict Mandate:** Build Once, Link Everywhere. Every developer and AI coding session working in this repository MUST follow these 5 rules without exception.

---

## Rule 1 — Zero Rebuilds (Always Link Shared Components & APIs)
Before creating ANY form, dropdown, table filter, photo uploader, PDF header, or modal:
1. Check `src/components/shared/` and `src/app/api/master/options/route.ts`.
2. Import and link the existing shared component:
   - **`<AcademicCascadeSelector />`** (`src/components/shared/AcademicCascadeSelector.tsx`) — For ALL College → Session → Course → Department → Year → Subject cascading filters/inputs.
   - **`<UnifiedStudentRegistrationForm />`** (`src/components/shared/UnifiedStudentRegistrationForm.tsx`) — The ONE and ONLY Student Registration / Direct Enroll / Admission / Agent Submit form (`mode="PUBLIC" | "DIRECT_ENROLL" | "AGENT_SUBMIT" | "ONLINE_ADMISSION"`).
   - **`<CollegeAccountSelector />`** (`src/components/shared/CollegeAccountSelector.tsx`) — For ALL Cash/Bank account selections (`Fee Collection`, `Accounts`, `Day Book`, `Payroll Payout`, `Agent Payout`).
   - **`<SmartPhotoUploader />`** (`src/components/shared/SmartPhotoUploader.tsx`) — For ALL photo uploads (`Gallery`, `Settings`, `UnifiedStudentRegistrationForm`, `Students`, `Faculty`, `ID Cards`).
   - **`drawOfficialPdfHeader()` / `getOfficialPdfBranding()`** (`src/lib/pdf/officialHeader.ts`) — For ALL PDF generators.
3. **NEVER** create a duplicate student registration/enrollment form or standalone College/Course/Year/Department dropdown.

## Rule 2 — Super Admin Setup = Single Source of Truth
Colleges, Tick-Assigned Courses (`Course` linked to `MasterCourse`), Departments, Course Durations/Years, Global/College Sessions, Subjects (`Subject`), Rooms (`CollegeRoom`), Cash/Bank Accounts (`AccountBook`), and Site Branding (`SiteSetting`) are managed **ONLY** in their master setup pages and linked by Foreign Keys everywhere else. Never use free-text duplicates where a master FK exists.

## Rule 3 — Readable Names Always
Always display **Full College Name** (`full_name`) and **Full Course Name** (`full_course_name`), optionally paired with code (e.g., `B.Sc. Nursing (BSC-N)`). Never display raw codes like `AT-OT` or `C-64029` alone.

## Rule 4 — Strict RBAC & Unrestricted `SUPER_ADMIN` Access
- Every API route enforces `requirePermission(...)` and college/agent isolation (`src/lib/tenant.ts`, `src/lib/rbac.ts`).
- `SUPER_ADMIN` ALWAYS has 100% unrestricted access across all colleges and endpoints (never return `403 Forbidden` to `SUPER_ADMIN`).
- `AGENT` role is strictly isolated to their own referred leads/students/commissions and allowed colleges.

## Rule 5 — Live Fresh Data (Zero Stale Cache)
All ERP GET API routes MUST export `export const dynamic = "force-dynamic"` and return `Cache-Control: no-store` (or use `cache: "no-store"` on client fetches) so master setup changes reflect immediately across every module.
