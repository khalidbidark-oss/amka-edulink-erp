import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { TenantAccessError, type AuthContext } from "@/lib/tenant";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";

export async function requireAgentSession(): Promise<{
  ctx: AuthContext;
  agent: {
    id: string;
    userId: string;
    agentCode: string;
    agencyName: string;
    referralSlug: string | null;
    collegeScopeMode: string;
    allowedCollegeIds: unknown;
    whatsappPhone: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    panNumber: string | null;
    panMasked: string | null;
    bankName: string | null;
    accountHolderName: string | null;
    bankAccountNo: string | null;
    bankAccountMasked: string | null;
    ifscCode: string | null;
    upiId: string | null;
    tdsApplicable: boolean;
    tdsRatePct: unknown;
    status: string;
  };
}> {
  const ctx = await requireAuth();
  if (String(ctx.role).toUpperCase() !== "AGENT") {
    throw new TenantAccessError(
      "Forbidden: Agent Partner Portal is strictly restricted to partner agent accounts.",
      403
    );
  }
  await ensureAgents2026Schema();

  // ALWAYS derive agent identity strictly from session.userId — NEVER from query/body!
  const agent = await db.agentProfile.findUnique({
    where: { userId: ctx.userId },
    select: {
      id: true,
      userId: true,
      agentCode: true,
      agencyName: true,
      referralSlug: true,
      collegeScopeMode: true,
      allowedCollegeIds: true,
      whatsappPhone: true,
      address: true,
      city: true,
      state: true,
      panNumber: true,
      panMasked: true,
      bankName: true,
      accountHolderName: true,
      bankAccountNo: true,
      bankAccountMasked: true,
      ifscCode: true,
      upiId: true,
      tdsApplicable: true,
      tdsRatePct: true,
      status: true,
    },
  });

  if (!agent) {
    throw new TenantAccessError("Agent profile is not linked to this login.", 403);
  }
  if (agent.status !== "ACTIVE") {
    throw new TenantAccessError(
      "Your partner agent account is currently suspended or inactive.",
      403
    );
  }

  return { ctx, agent };
}
