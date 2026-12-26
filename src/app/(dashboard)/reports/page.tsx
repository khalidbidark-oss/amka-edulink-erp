import { redirect } from "next/navigation";
import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const EXPORTS = [
  { label: "Courses & Fee Structures", desc: "Programs, seat intake, occupancy, and INR annual fees.", href: "/api/exports/courses", type: "Excel" },
  { label: "Enquiry / Leads CRM", desc: "Sources, statuses, follow-ups, and agent tags.", href: "/api/exports/leads", type: "Excel" },
  { label: "Enrolled Students", desc: "Enrollment numbers, masked Aadhaar, courses & agents.", href: "/api/exports/students", type: "Excel" },
  { label: "Pending Fee Dues Report", desc: "Overdue, partial & pending installments with late fines.", href: "/api/exports/dues", type: "Excel" },
  { label: "Accounts & Day Book", desc: "Income, expenses, agent payouts, cash & bank entries.", href: "/api/exports/accounts", type: "Excel" },
  { label: "Attendance Logs", desc: "Daily and subject-wise student attendance export.", href: "/api/exports/attendance", type: "Excel" },
  { label: "Library Stock Report", desc: "Department-wise titles, total, available & issued copies.", href: "/api/exports/library", type: "Excel" },
  { label: "Bulk QR Code ID Cards", desc: "Printable A4 2×4 grid PDF with scannable QR codes.", href: "/api/pdf/id-cards/bulk", type: "PDF" },
];

export default async function ReportsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "reports:export")) redirect("/dashboard");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reports &amp; Export Hub</h1>
        <p className="mt-1 text-sm text-slate-500">
          Every export enforces strict server-side college and role isolation automatically.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {EXPORTS.map((item) => (
          <Card key={item.href} className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-blue-700">
                {item.type === "PDF" ? <Printer className="h-5 w-5" /> : <FileSpreadsheet className="h-5 w-5" />}
                <h2 className="text-sm font-bold text-slate-900">{item.label}</h2>
              </div>
              <p className="text-xs text-slate-500">{item.desc}</p>
            </div>
            <a href={item.href} target={item.type === "PDF" ? "_blank" : undefined} rel="noreferrer">
              <Button variant="outline" size="sm" className="w-full">
                <Download className="h-3.5 w-3.5" /> Download {item.type}
              </Button>
            </a>
          </Card>
        ))}
      </div>
    </div>
  );
}
