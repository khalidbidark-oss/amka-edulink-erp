# CLAUDE.md — AMKA EduLink ERP Engineering Rules

Always follow `ERP_ARCHITECTURE_RULES.md` in this repository root:

1. **Zero Rebuilds — Always Link:** Before creating any form, dropdown, account selector, photo uploader, or PDF header, inspect `src/components/shared/` and `GET /api/master/options` (`src/app/api/master/options/route.ts`) and reuse them.
   - College / Session / Course / Department / Year / Subject selectors → `src/components/shared/AcademicCascadeSelector.tsx`
   - Student registration / enrollment / admission / agent lead submit → `src/components/shared/UnifiedStudentRegistrationForm.tsx`
   - Cash / Bank book selectors → `src/components/shared/CollegeAccountSelector.tsx`
   - Photo uploads with Cloudinary/Auto-Clear → `src/components/shared/SmartPhotoUploader.tsx`
   - PDF headers & branding → `src/lib/pdf/officialHeader.ts`
2. **Super Admin Setup = Single Source of Truth:** Master data comes from `GET /api/master/options` and master setup pages only. Never hardcode courses, departments, or years.
3. **Readable Names Always:** Always render Full College Name & Full Course Name (never raw codes alone).
4. **Strict RBAC:** Enforce `requirePermission()` + tenant isolation; `SUPER_ADMIN` is always unrestricted.
5. **Fresh Data:** Use `export const dynamic = "force-dynamic"` and `cache: "no-store"` on all ERP GET routes.
