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
    const file = fd.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Attach an .xlsx workbook." }, { status: 400 });
    }

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as unknown as ArrayBuffer);
    const sheet = wb.worksheets[0];
    if (!sheet) return NextResponse.json({ error: "Empty workbook." }, { status: 400 });

    const existingCopies = await db.bookCopy.findMany({ where: { collegeId }, select: { accessionNo: true, barcode: true } });
    let maxSeq = 0;
    for (const c of existingCopies) {
      const m = (c.accessionNo || c.barcode || "").match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }

    let importedTitles = 0;
    let importedCopies = 0;

    for (let r = 2; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const title = String(row.getCell(1).value ?? "").trim();
      const author = String(row.getCell(2).value ?? "").trim();
      if (!title || !author) continue;
      const department = String(row.getCell(3).value ?? "General").trim() || "General";
      const isbn = String(row.getCell(4).value ?? "").trim() || null;
      const publisher = String(row.getCell(5).value ?? "").trim() || null;
      const edition = String(row.getCell(6).value ?? "").trim() || null;
      const price = Math.max(0, Number(row.getCell(7).value ?? 0) || 0);
      const copies = Math.min(50, Math.max(1, parseInt(String(row.getCell(8).value ?? "1"), 10) || 1));

      await db.libraryBook.create({
        data: {
          collegeId,
          title,
          author,
          department,
          isbn,
          publisher,
          edition,
          unitPrice: price,
          copies: {
            create: Array.from({ length: copies }, () => {
              maxSeq++;
              const acc = `ACC-${String(maxSeq).padStart(4, "0")}`;
              return { collegeId, barcode: acc, accessionNo: acc, purchaseDate: new Date() };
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
      newValue: { importedTitles, importedCopies },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      importedTitles,
      importedCopies,
      message: `Imported ${importedTitles} book title(s) (${importedCopies} accession copies)!`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
