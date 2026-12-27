import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import { maskBankAcc, maskPan } from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

const profilePatchSchema = z.object({
  phone: z.string().trim().max(24).optional().or(z.literal("")),
  whatsappPhone: z.string().trim().max(24).optional().or(z.literal("")),
  address: z.string().trim().max(300).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  panNumber: z.string().trim().toUpperCase().max(20).optional().or(z.literal("")),
  bankName: z.string().trim().max(120).optional().or(z.literal("")),
  accountHolderName: z.string().trim().max(120).optional().or(z.literal("")),
  bankAccountNo: z.string().trim().max(40).optional().or(z.literal("")),
  ifscCode: z.string().trim().toUpperCase().max(20).optional().or(z.literal("")),
  upiId: z.string().trim().max(100).optional().or(z.literal("")),
});

export async function GET() {
  try {
    const { ctx, agent } = await requireAgentSession();
    const user = await db.user.findUnique({
      where: { id: ctx.userId },
      select: { fullName: true, email: true, phone: true },
    });

    const appUrl =
      process.env.APP_URL?.replace(/\/+$/, "") ||
      "https://amka-edulink-erp.vercel.app";
    const referralSlug = agent.referralSlug || agent.agentCode;
    const referralUrl = `${appUrl}/?ref=${encodeURIComponent(referralSlug)}#register`;
    const referralQrDataUrl = await QRCode.toDataURL(referralUrl, {
      margin: 2,
      width: 340,
      color: { dark: "#0f172a", light: "#ffffff" },
    }).catch(() => null);

    return NextResponse.json(
      {
        data: {
          ...agent,
          tdsRatePct: Number(agent.tdsRatePct || 0),
          fullName: user?.fullName ?? ctx.fullName,
          email: user?.email ?? ctx.email,
          phone: user?.phone ?? "",
          referralSlug,
          referralUrl,
          referralQrDataUrl,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { ctx, agent } = await requireAgentSession();
    const body = await req.json();
    const parsed = profilePatchSchema.parse(body);

    const updated = await db.$transaction(async (tx) => {
      if (parsed.phone !== undefined) {
        await tx.user.update({
          where: { id: ctx.userId },
          data: { phone: parsed.phone || null },
        });
      }
      return tx.agentProfile.update({
        where: { id: agent.id },
        data: {
          ...(parsed.whatsappPhone !== undefined
            ? { whatsappPhone: parsed.whatsappPhone || null }
            : {}),
          ...(parsed.address !== undefined ? { address: parsed.address || null } : {}),
          ...(parsed.city !== undefined ? { city: parsed.city || null } : {}),
          ...(parsed.state !== undefined ? { state: parsed.state || null } : {}),
          ...(parsed.panNumber !== undefined
            ? { panNumber: parsed.panNumber || null, panMasked: maskPan(parsed.panNumber) }
            : {}),
          ...(parsed.bankName !== undefined ? { bankName: parsed.bankName || null } : {}),
          ...(parsed.accountHolderName !== undefined
            ? { accountHolderName: parsed.accountHolderName || null }
            : {}),
          ...(parsed.bankAccountNo !== undefined
            ? {
                bankAccountNo: parsed.bankAccountNo || null,
                bankAccountMasked: maskBankAcc(parsed.bankAccountNo),
              }
            : {}),
          ...(parsed.ifscCode !== undefined ? { ifscCode: parsed.ifscCode || null } : {}),
          ...(parsed.upiId !== undefined ? { upiId: parsed.upiId || null } : {}),
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "AGENT_PORTAL",
      action: "AGENT_UPDATE_PROFILE_KYC",
      entityType: "AgentProfile",
      entityId: agent.id,
      newValue: {
        agentCode: agent.agentCode,
        updatedBank: Boolean(parsed.bankAccountNo || parsed.bankName || parsed.upiId),
        city: updated.city,
        state: updated.state,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true, message: "Profile & payout details saved." });
  } catch (err) {
    return handleApiError(err);
  }
}
