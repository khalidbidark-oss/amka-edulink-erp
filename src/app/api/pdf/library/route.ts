import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { getPublicSiteSettings } from "@/lib/site-settings";
import { computeLibraryFine } from "@/lib/validators/phase5";
import { formatCourseYearOption } from "@/lib/library-lms-2026";
import {
  generateAccessionRegisterPdf,
  generateBookLabelsPdf,
  generateNoDuesCertificatePdf,
  generateTitlesVsVolumesPdf,
} from "@/lib/pdf/library-pdfs";

export const dynamic = "force-dynamic";

function fmtShortDate(d: Date | null | undefined): string {
  if (!d) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("library:read");
    const sp = req.nextUrl.searchParams;
    const type = (sp.get("type") || "accession").toLowerCase();
    const collegeId = sp.get("collegeId")?.trim() || null;
    const sessionId = sp.get("sessionId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const yearRaw = sp.get("academicYear")?.trim();
    const academicYear = yearRaw !== undefined && yearRaw !== "" ? Number(yearRaw) : null;
    const baseWhere = buildCollegeWhere(ctx, collegeId);

    const [site, logoSetting] = await Promise.all([
      getPublicSiteSettings(),
      db.siteSetting.findUnique({ where: { key: "custom_logo" } }).catch(() => null),
    ]);
    const logoBuffer = await loadCustomLogoBufferForPdf(
      logoSetting ? { driver: logoSetting.driver || "blob", storageKey: logoSetting.value, mimeType: logoSetting.mimeType || "image/png" } : null
    );

    if (type === "nodues") {
      const borrowerType = (sp.get("borrowerType") || "STUDENT").toUpperCase() === "STAFF" ? "STAFF" : "STUDENT";
      const borrowerId = sp.get("borrowerId")?.trim() || "";
      if (!borrowerId) {
        return NextResponse.json({ error: "Select a Student or Faculty member for the No-Dues Certificate." }, { status: 400 });
      }

      if (borrowerType === "STUDENT") {
        const student = await db.student.findUnique({
          where: { id: borrowerId },
          include: {
            college: { select: { id: true, name: true, code: true, address: true } },
            course: { select: { name: true, code: true, masterCourse: { select: { name: true } } } },
            session: { select: { label: true } },
          },
        });
        if (!student) return NextResponse.json({ error: "Student not found." }, { status: 404 });
        if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN" && ctx.collegeId && student.collegeId !== ctx.collegeId) {
          return NextResponse.json({ error: "Forbidden." }, { status: 403 });
        }
        const [issues, setting] = await Promise.all([
          db.bookIssue.findMany({
            where: { studentId: student.id },
            orderBy: { issuedAt: "desc" },
            include: { copy: { include: { book: { select: { title: true } } } } },
          }),
          db.librarySetting.findUnique({ where: { collegeId: student.collegeId } }),
        ]);
        const now = new Date();
        const defaultRate = Number(setting?.finePerDayInr ?? 5);
        let activeBooksCount = 0;
        let pendingFineInr = 0;
        let lostOrDamagedCount = 0;
        const pendingItems: Array<{ title: string; accessionNo: string; dueDate: string; fine: number; status: string }> = [];
        for (const iss of issues) {
          const fine = iss.returnedAt ? Number(iss.fineAmount) : computeLibraryFine(iss.dueDate, now, Number(iss.finePerDay || defaultRate));
          if (iss.copy.status === "LOST" || iss.copy.status === "DAMAGED") lostOrDamagedCount++;
          const isUnreturned = !iss.returnedAt;
          const isUnpaidFine = (!iss.returnedAt && fine > 0) || iss.fineStatus === "PENDING";
          if (isUnreturned) activeBooksCount++;
          if (isUnpaidFine) pendingFineInr += fine;
          if (isUnreturned || isUnpaidFine) {
            pendingItems.push({
              title: iss.copy.book.title,
              accessionNo: iss.copy.accessionNo || iss.copy.barcode,
              dueDate: fmtShortDate(iss.dueDate),
              fine,
              status: isUnreturned ? (iss.dueDate < now ? "Overdue" : "Issued") : "Fine Pending",
            });
          }
        }
        const pdf = await generateNoDuesCertificatePdf({
          collegeName: student.college.name,
          collegeAddress: student.college.address || undefined,
          brandName: site.brandName,
          refNo: `ND-${student.college.code}-${student.enrollmentNo}`,
          borrowerType: "STUDENT",
          name: student.fullName,
          code: student.enrollmentNo,
          courseOrDesignation: student.course.masterCourse?.name || student.course.name,
          yearLabel: formatCourseYearOption(student.currentYear),
          phone: student.phone,
          sessionLabel: student.session?.label,
          activeBooksCount,
          pendingFineInr,
          totalEverBorrowed: issues.length,
          lostOrDamagedCount,
          pendingItems,
          logoBuffer,
        });
        return new NextResponse(new Uint8Array(pdf), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="NoDues_${student.enrollmentNo}.pdf"`,
            "Cache-Control": "private, no-store",
          },
        });
      } else {
        const staff = await db.staffProfile.findUnique({
          where: { id: borrowerId },
          include: { college: { select: { id: true, name: true, code: true, address: true } } },
        });
        if (!staff) return NextResponse.json({ error: "Faculty/Staff not found." }, { status: 404 });
        const [issues, setting] = await Promise.all([
          db.bookIssue.findMany({
            where: { staffId: staff.id },
            orderBy: { issuedAt: "desc" },
            include: { copy: { include: { book: { select: { title: true } } } } },
          }),
          staff.collegeId ? db.librarySetting.findUnique({ where: { collegeId: staff.collegeId } }) : Promise.resolve(null),
        ]);
        const now = new Date();
        const defaultRate = Number(setting?.finePerDayInr ?? 5);
        let activeBooksCount = 0;
        let pendingFineInr = 0;
        let lostOrDamagedCount = 0;
        const pendingItems: Array<{ title: string; accessionNo: string; dueDate: string; fine: number; status: string }> = [];
        for (const iss of issues) {
          const fine = iss.returnedAt ? Number(iss.fineAmount) : computeLibraryFine(iss.dueDate, now, Number(iss.finePerDay || defaultRate));
          if (iss.copy.status === "LOST" || iss.copy.status === "DAMAGED") lostOrDamagedCount++;
          const isUnreturned = !iss.returnedAt;
          const isUnpaidFine = (!iss.returnedAt && fine > 0) || iss.fineStatus === "PENDING";
          if (isUnreturned) activeBooksCount++;
          if (isUnpaidFine) pendingFineInr += fine;
          if (isUnreturned || isUnpaidFine) {
            pendingItems.push({
              title: iss.copy.book.title,
              accessionNo: iss.copy.accessionNo || iss.copy.barcode,
              dueDate: fmtShortDate(iss.dueDate),
              fine,
              status: isUnreturned ? (iss.dueDate < now ? "Overdue" : "Issued") : "Fine Pending",
            });
          }
        }
        const colName = staff.college?.name || site.brandName;
        const colCode = staff.college?.code || "AMKA";
        const pdf = await generateNoDuesCertificatePdf({
          collegeName: colName,
          collegeAddress: staff.college?.address || undefined,
          brandName: site.brandName,
          refNo: `ND-${colCode}-${staff.employeeCode}`,
          borrowerType: "STAFF",
          name: staff.fullName,
          code: staff.employeeCode,
          courseOrDesignation: staff.designation || "Faculty / Staff",
          phone: staff.phone || undefined,
          activeBooksCount,
          pendingFineInr,
          totalEverBorrowed: issues.length,
          lostOrDamagedCount,
          pendingItems,
          logoBuffer,
        });
        return new NextResponse(new Uint8Array(pdf), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="NoDues_${staff.employeeCode}.pdf"`,
            "Cache-Control": "private, no-store",
          },
        });
      }
    }

    const bookWhere: Record<string, unknown> = {
      isActive: true,
      ...baseWhere,
      ...(sessionId ? { academicSessionId: sessionId } : {}),
      ...(courseId === "COMMON" ? { courseId: null } : courseId ? { courseId } : {}),
      ...(academicYear !== null && Number.isFinite(academicYear) ? { academicYear } : {}),
    };

    const books = await db.libraryBook.findMany({
      where: bookWhere,
      orderBy: [{ department: "asc" }, { academicYear: "asc" }, { title: "asc" }],
      include: {
        college: { select: { name: true, code: true } },
        academicSession: { select: { label: true } },
        course: { select: { name: true, code: true, masterCourse: { select: { name: true } } } },
        subject: { select: { code: true, name: true } },
        copies: { orderBy: { barcode: "asc" } },
      },
    });

    const uniqueColleges = new Set(books.map((b) => b.college.name));
    const collegeLabel = uniqueColleges.size === 1 ? (books[0]?.college.name || site.brandName) : site.brandName;
    const filterParts: string[] = [];
    if (sessionId && books[0]?.academicSession?.label) filterParts.push(`Session: ${books[0].academicSession.label}`);
    if (courseId === "COMMON") filterParts.push("Course: Common");
    else if (courseId && books[0]?.course) filterParts.push(`Course: ${books[0].course.masterCourse?.name || books[0].course.name}`);
    if (academicYear !== null && Number.isFinite(academicYear)) filterParts.push(`Year: ${formatCourseYearOption(academicYear)}`);
    const filterSubtitle = filterParts.length > 0 ? filterParts.join("  |  ") : "All Sessions, Courses & Years";

    if (type === "labels") {
      const labels = books.flatMap((b) =>
        b.copies.map((c) => ({
          accessionNo: c.accessionNo || c.barcode,
          title: b.title,
          author: b.author,
          rack: b.rackShelfNo || b.department,
          collegeCode: b.college.code,
          courseLabel: b.course ? b.course.code : "COMMON",
          yearLabel: b.academicYear > 0 ? `Y${b.academicYear}` : "All Yrs",
        }))
      );
      const pdf = await generateBookLabelsPdf(labels.slice(0, 120));
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Library_Labels_${Date.now()}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    if (type === "summary") {
      const groupMap = new Map<string, { college: string; course: string; year: string; titles: number; volumes: number; journals: number; valueInr: number }>();
      for (const b of books) {
        const cLabel = b.course ? b.course.masterCourse?.name || b.course.name : "Common / All Courses";
        const yLabel = formatCourseYearOption(b.academicYear);
        const key = `${b.college.code}||${cLabel}||${yLabel}`;
        const cur = groupMap.get(key) ?? { college: b.college.code, course: cLabel, year: yLabel, titles: 0, volumes: 0, journals: 0, valueInr: 0 };
        cur.titles += 1;
        cur.volumes += b.copies.length;
        if (b.category === "JOURNAL") cur.journals += b.copies.length;
        cur.valueInr += Number(b.unitPrice || 0) * b.copies.length;
        groupMap.set(key, cur);
      }
      const pdf = await generateTitlesVsVolumesPdf(collegeLabel, Array.from(groupMap.values()), logoBuffer, filterSubtitle);
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Library_Titles_Vs_Volumes.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    // Default: accession register
    const rows = books.flatMap((b) => {
      const cName = b.course ? b.course.code : "Common";
      const yTag = b.academicYear > 0 ? `Y${b.academicYear}` : "All";
      return b.copies.map((c) => ({
        accessionNo: c.accessionNo || c.barcode,
        date: c.purchaseDate || c.createdAt,
        collegeCode: b.college.code,
        courseYear: `${cName} · ${yTag}`,
        subject: b.subject?.name || b.department || "",
        author: b.author,
        title: b.title,
        publisher: b.publisher || "",
        edition: b.edition || "",
        pubYear: b.publicationYear ? String(b.publicationYear) : "",
        billNo: c.billInvoiceNo || "",
        vendor: c.vendorName || "",
        price: Number(c.unitPrice ?? b.unitPrice ?? 0),
        status: c.status,
      }));
    });
    const pdf = await generateAccessionRegisterPdf(collegeLabel, rows, logoBuffer, filterSubtitle);
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Library_Accession_Register.pdf"`, "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
