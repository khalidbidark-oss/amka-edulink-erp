import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { PublicEnquiryClient } from "@/components/modules/public-enquiry-client";

export const dynamic = "force-dynamic";

export default async function PublicApplyPage({
  params,
}: {
  params: Promise<{ collegeSlug: string }>;
}) {
  const { collegeSlug } = await params;

  const college = await db.college
    .findUnique({
      where: { slug: collegeSlug },
      select: {
        id: true,
        name: true,
        code: true,
        slug: true,
        city: true,
        state: true,
        isActive: true,
        university: { select: { name: true, code: true } },
        courses: {
          where: { isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true, level: true, durationMonths: true },
        },
      },
    })
    .catch(() => null);

  if (!college || !college.isActive) {
    notFound();
  }

  return <PublicEnquiryClient college={college} />;
}
