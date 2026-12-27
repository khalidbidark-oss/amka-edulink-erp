import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { isTwoFaEligibleRole } from "@/lib/two-factor";
import { TwoFactorSecurityCard } from "@/components/modules/two-factor-security-card";

export const dynamic = "force-dynamic";

export default async function SecurityPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!isTwoFaEligibleRole(user.role)) redirect("/dashboard");

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Security &amp; 2-Step Verification
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Protect your account with an Authenticator App (TOTP), single-use backup recovery codes, optional Email OTP, and trusted device controls.
        </p>
      </div>
      <TwoFactorSecurityCard userEmail={user.email} />
    </div>
  );
}
