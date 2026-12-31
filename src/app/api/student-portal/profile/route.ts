import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireStudentPortalContext } from "@/lib/student-portal-auth";
import { signLocalDownloadToken } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sp = await requireStudentPortalContext();
    if (sp.subscriptionLocked) {
      return NextResponse.json(
        { error: sp.lockReason || "College subscription is currently suspended.", locked: true },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [student, documents, idCards] = await Promise.all([
      db.student.findUnique({
        where: { id: sp.studentId },
        select: {
          id: true,
          enrollmentNo: true,
          rollNo: true,
          fullName: true,
          email: true,
          phone: true,
          dob: true,
          gender: true,
          guardianName: true,
          motherName: true,
          bloodGroup: true,
          address: true,
          city: true,
          state: true,
          photoKey: true,
          currentYear: true,
          currentSemester: true,
          status: true,
          admittedAt: true,
          college: {
            select: {
              id: true,
              name: true,
              code: true,
              address: true,
              city: true,
              state: true,
              contactEmail: true,
              contactPhone: true,
            },
          },
          course: { select: { id: true, name: true, code: true, department: true } },
          session: { select: { id: true, label: true } },
          campus: { select: { id: true, name: true, code: true } },
          section: { select: { id: true, name: true } },
        },
      }),
      db.document.findMany({
        where: { studentId: sp.studentId },
        select: {
          id: true,
          docType: true,
          originalName: true,
          verificationStatus: true,
          rejectionReason: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      db.idCard.findMany({
        where: { studentId: sp.studentId },
        select: {
          id: true,
          cardNo: true,
          status: true,
          issuedAt: true,
          validUntil: true,
        },
        orderBy: { issuedAt: "desc" },
        take: 1,
      }),
    ]);

    const exp = Math.floor(Date.now() / 1000) + 900;
    const docsWithUrls = documents.map((d) => {
      const sig = signLocalDownloadToken(d.id, exp);
      return {
        ...d,
        verificationStatus: d.verificationStatus === "APPROVED" ? "VERIFIED" : d.verificationStatus,
        downloadUrl: `/api/documents/${d.id}/download?exp=${exp}&sig=${sig}`,
      };
    });

    const card = idCards[0];

    return NextResponse.json(
      {
        student,
        documents: docsWithUrls,
        idCard: card
          ? {
              id: card.id,
              cardNumber: card.cardNo,
              status: card.status,
              issueDate: card.issuedAt.toISOString().slice(0, 10),
              expiryDate: card.validUntil.toISOString().slice(0, 10),
            }
          : null,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
