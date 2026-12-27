import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { getPublicSiteSettings } from "@/lib/site-settings";
import {
  generateAccessionRegisterPdf,
  generateBookLabelsPdf,
  generateTitlesVsVolumesPdf,
} from "@/lib/pdf/library-pdfs";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:read");
    const type = (req.nextUrl.searchParams.get("type") || "accession").toLowerCase();
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const baseWhere = buildCollegeWhere(ctx, collegeId);

    const [site, logoSetting, books] = await Promise.all([
      getPublicSiteSettings(),
      db.siteSetting.findUnique({ where: { key: "custom_logo" } }).catch(() => null),
      db.libraryBook.findMany({
        where: { isActive: true, ...baseWhere },
        orderBy: [{ department: "asc" }, { title: "asc" }],
        include: {
          college: { select: { name: true, code: true } },
          course: { select: { name: true } },
          copies: { orderBy: { barcode: "asc" } },
        },
      }),
    ]);

    const logoBuffer = await loadCustomLogoBufferForPdf(
      logoSetting ? { driver: logoSetting.driver || "blob", storageKey: logoSetting.value, mimeType: logoSetting.mimeType || "image/png" } : null
    );
    const collegeLabel = books[0]?.college.name || site.brandName;

    if (type === "labels") {
      const labels = books.flatMap((b) =>
        b.copies.map((c) => ({
          accessionNo: c.accessionNo || c.barcode,
          title: b.title,
          author: b.author,
          rack: b.rackShelfNo || b.department,
          collegeCode: b.college.code,
        }))
      );
      const pdf = await generateBookLabelsPdf(labels.slice(0, 120));
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Library_Labels_${Date.now()}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    if (type === "summary") {
      const groupMap = new Map<string, { group: string; titles: number; volumes: number; journals: number; valueInr: number }>();
      for (const b of books) {
        const key = b.course?.name || b.department || "General";
        const cur = groupMap.get(key) ?? { group: key, titles: 0, volumes: 0, journals: 0, valueInr: 0 };
        cur.titles += 1;
        cur.volumes += b.copies.length;
        if (b.category === "JOURNAL") cur.journals += b.copies.length;
        cur.valueInr += Number(b.unitPrice || 0) * b.copies.length;
        groupMap.set(key, cur);
      }
      const pdf = await generateTitlesVsVolumesPdf(collegeLabel, Array.from(groupMap.values()), logoBuffer);
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Library_Titles_Vs_Volumes.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    // Default: accession register
    const rows = books.flatMap((b) =>
      b.copies.map((c) => ({
        accessionNo: c.accessionNo || c.barcode,
        date: c.purchaseDate || c.createdAt,
        author: b.author,
        title: b.title,
        publisher: b.publisher || "",
        edition: b.edition || "",
        billNo: c.billInvoiceNo || "",
        price: Number(b.unitPrice || 0),
        status: c.status,
      }))
    );
    const pdf = await generateAccessionRegisterPdf(collegeLabel, rows, logoBuffer);
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Library_Accession_Register.pdf"`, "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
