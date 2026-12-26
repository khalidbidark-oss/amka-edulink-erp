import { notFound, redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { loadReceiptData } from "@/lib/pdf/receipt-data";
import { PrintReceiptClient } from "@/components/modules/fees/print-receipt-client";

export const dynamic = "force-dynamic";

export default async function PrintReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "receipts:read")) redirect("/dashboard");

  const { id } = await params;
  const data = await loadReceiptData(id);
  if (!data) notFound();

  try {
    assertCollegeAccess(user, data.collegeId);
    if (user.role === "STUDENT" && data.studentId !== user.studentProfileId) {
      throw new TenantAccessError("Forbidden", 403);
    }
  } catch {
    redirect("/fees");
  }

  const dateText = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(data.issuedAt);

  return (
    <PrintReceiptClient
      data={{
        receiptId: data.id,
        receiptNo: data.receiptNo,
        dateText,
        collegeName: data.collegeName,
        collegeCode: data.collegeCode,
        collegeAddress: data.collegeAddress,
        collegePhone: data.collegePhone,
        collegeEmail: data.collegeEmail,
        studentName: data.studentName,
        fatherName: data.fatherName,
        enrollmentNo: data.enrollmentNo,
        courseName: data.courseName,
        sessionLabel: data.sessionLabel,
        paymentMethod: data.paymentMethod,
        referenceNo: data.referenceNo,
        receivedByName: data.receivedByName || "Accounts Office",
        remarks: data.remarks,
        status: data.status,
        voidReason: data.voidReason,
        totalAmount: data.totalAmount,
        totalNetFee: data.totalNetFee,
        totalPaidTillDate: data.totalPaidTillDate,
        remainingBalance: data.remainingBalance,
        logoUrl: data.logoUrl,
        allocations: data.allocations,
      }}
    />
  );
}
