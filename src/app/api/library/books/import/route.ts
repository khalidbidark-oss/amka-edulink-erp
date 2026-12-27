import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { resolveWriteCollegeId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:manage");
    const fd = await req.formData();
    const collegeId = resolveWriteCollegeId(ctx, String(fd.get("collegeId") ?? ""));
    const sessionId = String(fd.get("academicSessionId") ?? "").trim() || null;
    const defaultCourseId = String(fd.get("courseId") ?? "").trim() || null;
    const defaultYearRaw = String(fd.get("academicYear") ?? "0").trim();
    const defaultYear = Math.max(0, Math.min(6, parseInt(defaultYearRaw, 10) || 0));
    const file = fd.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Attach an .xlsx workbook." }, { status: 400 });
    }
    if (!sessionId) {
      return NextResponse.json({ error: "Select an Academic Session before importing." }, { status: 400 });
    }

    const [college, setting, collegeCourses, existingCopies] = await Promise.all([
      db.college.findUnique({ where: { id: collegeId }, select: { code: true } }),
      db.librarySetting.findUnique({ where: { collegeId } }),
      db.course.findMany({ where: { collegeId, isActive: true }, select: { id: true, code: true, department: true } }),
      db.bookCopy.findMany({ where: { collegeId }, select: { accessionNo: true, barcode: true } }),
    ]);
    if (!college) return NextResponse.json({ error: "College not found." }, { status: 404 });

    const prefix = setting?.accessionPrefix?.trim() || `${college.code}-ACC`;
    const courseByCode = new Map(collegeCourses.map((c) => [c.code.toUpperCase(), c]));

    let maxSeq = 0;
    for (const c of existingCopies) {
      const m = (c.accessionNo || c.barcode || "").match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as unknown as ArrayBuffer);
    const sheet = wb.worksheets[0];
    if (!sheet) return NextResponse.json({ error: "Empty workbook." }, { status: 400 });

    let importedTitles = 0;
    let importedCopies = 0;
    const errors: string[] = [];

    for (let r = 2; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const title = String(row.getCell(1).value ?? "").trim();
      const author = String(row.getCell(2).value ?? "").trim();
      if (!title || !author) continue;

      const courseCodeCell = String(row.getCell(3).value ?? "").trim().toUpperCase();
      const yearCell = String(row.getCell(4).value ?? "").trim();
      const dept = String(row.getCell(5).value ?? "General").trim() || "General";
      const isbn = String(row.getCell(6).value ?? "").trim() || null;
      const publisher = String(row.getCell(7).value ?? "").trim() || null;
      const edition = String(row.getCell(8).value ?? "").trim() || null;
      const price = Math.max(0, Number(row.getCell(9).value ?? 0) || 0);
      const copies = Math.min(50, Math.max(1, parseInt(String(row.getCell(10).value ?? "1"), 10) || 1));

      let resolvedCourseId: string | null = defaultCourseId;
      if (courseCodeCell) {
        const matched = courseByCode.get(courseCodeCell);
        if (!matched) {
          errors.push(`Row ${r}: Course Code "${courseCodeCell}" is not assigned to this college.`);
          continue;
        }
        resolvedCourseId = matched.id;
      }
      const academicYear = yearCell !== "" ? Math.max(0, Math.min(6, parseInt(yearCell, 10) || 0)) : defaultYear;

      await db.libraryBook.create({
        data: {
          collegeId,
          academicSessionId: sessionId,
          courseId: resolvedCourseId,
          academicYear,
          title,
          author,
          department: dept,
          isbn,
          publisher,
          edition,
          unitPrice: price,
          createdById: ctx.userId,
          copies: {
            create: Array.from({ length: copies }, () => {
              maxSeq++;
              const acc = `${prefix}-${String(maxSeq).padStart(4, "0")}`;
              return { collegeId, barcode: acc, accessionNo: acc, purchaseDate: new Date(), unitPrice: price };
            }),
          },
        },
      });
      importedTitles++;
      importedCopies += copies;
    }

    await writeAuditLog({
      ctx,
      collegeId,
      module: "LIBRARY",
      action: "BULK_IMPORT_BOOKS",
      entityType: "LibraryBook",
      entityId: collegeId,
      newValue: { importedTitles, importedCopies, errorCount: errors.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      importedTitles,
      importedCopies,
      errors,
      message: `Imported ${importedTitles} title(s) (${importedCopies} copies)${errors.length > 0 ? ` · ${errors.length} skipped` : ""}!`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
