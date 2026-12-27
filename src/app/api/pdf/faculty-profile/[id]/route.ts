import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { maskAadhaar } from "@/lib/crypto";
import { readLocalPrivateObject, readPrivateBlobObject } from "@/lib/storage";
import {
  FACULTY_CATEGORY_LABELS,
  formatFacultyFullName,
} from "@/lib/faculty-constants";
import { generateFacultyProfilePdf } from "@/lib/pdf/faculty-profile";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("attendance:read");
    const { id } = await context.params;
    const staff = await db.staffProfile.findUnique({
      where: { id },
      include: {
        college: { select: { name: true, code: true } },
        facultyCourses: {
          include: {
            course: { select: { name: true } },
            masterCourse: { select: { name: true } },
          },
        },
      },
    });
    if (!staff) return NextResponse.json({ error: "Faculty not found." }, { status: 404 });

    let photoBuffer: Buffer | null = null;
    if (staff.photoKey) {
      try {
        if ((staff.photoDriver || "blob") === "blob") {
          const res = await readPrivateBlobObject(staff.photoKey);
          if (res && res.statusCode === 200) {
            const chunks: Buffer[] = [];
            const reader = res.stream.getReader();
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) chunks.push(Buffer.from(value));
            }
            photoBuffer = Buffer.concat(chunks);
          }
        } else {
          photoBuffer = await readLocalPrivateObject(staff.photoKey);
        }
      } catch {
        photoBuffer = null;
      }
    }

    const buf = await generateFacultyProfilePdf({
      employeeCode: staff.employeeCode,
      fullName: formatFacultyFullName(staff.salutation, staff.fullName),
      categoryLabel: FACULTY_CATEGORY_LABELS[staff.facultyCategory],
      designation: staff.designation,
      department: staff.department,
      collegeLabel: staff.college ? `${staff.college.name} (${staff.college.code})` : "All Affiliated Colleges",
      qualification: staff.qualification ?? "—",
      specialization: staff.specialization ?? "—",
      experience: staff.experienceYears !== null ? `${Number(staff.experienceYears)} Years` : "—",
      employmentType: staff.employmentType,
      joiningDate: new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(staff.joiningDate),
      councilRegNo: staff.councilRegNo ?? "—",
      phone: staff.phone ?? "—",
      email: staff.email,
      address: staff.address ?? "—",
      aadhaarMasked: maskAadhaar(staff.aadhaarLast4),
      courses: staff.facultyCourses
        .map((fc) => fc.course?.name ?? fc.masterCourse?.name ?? "")
        .filter(Boolean),
      bio: staff.bio ?? "",
      photoBuffer,
    });

    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="faculty-${staff.employeeCode}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
