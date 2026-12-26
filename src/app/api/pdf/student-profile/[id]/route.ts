import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { maskAadhaar } from "@/lib/crypto";
import { assertRecordOwnership, TenantAccessError } from "@/lib/tenant";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { generateStudentProfilePdf } from "@/lib/pdf/student-profile";
import { getChecklistForStudent } from "@/lib/student-cleanup";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("students:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;

    const [student, logoSetting] = await Promise.all([
      db.student.findUnique({
        where: { id },
        include: {
          college: { select: { name: true, code: true } },
          course: { select: { name: true, code: true, level: true } },
          session: { select: { label: true } },
          agent: { select: { agentCode: true } },
          studentFeeAssignments: {
            include: { installments: { select: { amountDue: true, lateFine: true, amountPaid: true } } },
          },
        },
      }),
      db.siteSetting.findUnique({ where: { key: "custom_logo" } }),
    ]);

    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }
    if (ctx.role === "STUDENT") {
      if (student.id !== ctx.studentProfileId) throw new TenantAccessError("Forbidden", 403);
    } else if (!isSuperAdmin) {
      assertRecordOwnership(ctx, { collegeId: student.collegeId, agentId: student.agentId });
    }

    const [customLogoBuffer, photoBuffer] = await Promise.all([
      loadCustomLogoBufferForPdf(
        logoSetting
          ? { driver: logoSetting.driver || "blob", storageKey: logoSetting.value, mimeType: logoSetting.mimeType || "image/png" }
          : null
      ),
      student.photoKey && !student.photoKey.endsWith(".webp")
        ? loadCustomLogoBufferForPdf({
            driver: student.photoDriver || "blob",
            storageKey: student.photoKey,
            mimeType: student.photoKey.endsWith(".png") ? "image/png" : "image/jpeg",
          })
        : Promise.resolve(null),
    ]);

    const checklistSchema = getChecklistForStudent(student.course.name, student.course.level);
    const map =
      student.docChecklist && typeof student.docChecklist === "object" && !Array.isArray(student.docChecklist)
        ? (student.docChecklist as Record<string, boolean>)
        : {};

    const feeTotals = student.studentFeeAssignments.reduce(
      (acc, f) => {
        for (const i of f.installments) {
          const due = Number(i.amountDue) + Number(i.lateFine);
          const paid = Number(i.amountPaid);
          acc.billed += due;
          acc.paid += paid;
          acc.pending += Math.max(0, due - paid);
        }
        return acc;
      },
      { billed: 0, paid: 0, pending: 0 }
    );

    const pdfBuf = await generateStudentProfilePdf({
      enrollmentNo: student.enrollmentNo,
      fullName: student.fullName,
      guardianName: student.guardianName,
      motherName: student.motherName,
      dob: student.dob,
      gender: student.gender,
      bloodGroup: student.bloodGroup,
      phone: student.phone,
      email: student.email,
      address: student.address,
      city: student.city,
      state: student.state,
      aadhaarMasked: maskAadhaar(student.aadhaarLast4),
      collegeName: student.college.name,
      collegeCode: student.college.code,
      courseName: student.course.name,
      courseCode: student.course.code,
      sessionLabel: student.session.label,
      currentSemester: student.currentSemester,
      tenthPercent: student.tenthPercent !== null ? Number(student.tenthPercent) : null,
      twelfthPercent: student.twelfthPercent !== null ? Number(student.twelfthPercent) : null,
      neetRank: student.neetRank,
      status: student.status,
      admittedAt: student.admittedAt,
      agentCode: student.agent?.agentCode ?? null,
      remarks: student.remarks,
      checklist: checklistSchema.map((c) => ({ label: c.label, submitted: Boolean(map[c.key]) })),
      feeTotalBilled: feeTotals.billed,
      feeTotalPaid: feeTotals.paid,
      feeTotalPending: feeTotals.pending,
      customLogoBuffer,
      photoBuffer,
    });

    const safeFile = student.enrollmentNo.replace(/[^A-Za-z0-9_-]/g, "_");
    return new NextResponse(new Uint8Array(pdfBuf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${safeFile}_Admission_Profile.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
