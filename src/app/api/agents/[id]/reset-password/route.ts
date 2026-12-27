import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  getRequestIp,
  hashPassword,
  requireAuth,
  revokeAllUserSessions,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { encryptPasswordVault } from "@/lib/crypto";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const resetPwdSchema = z.object({
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(120),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin may reset agent passwords." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await req.json();
    const parsed = resetPwdSchema.parse(body);

    const agent = await db.agentProfile.findUnique({
      where: { id },
      include: { user: { select: { id: true, email: true } } },
    });
    if (!agent) {
      return NextResponse.json({ error: "Agent not found." }, { status: 404 });
    }

    const [passwordHash, encryptedPassword] = await Promise.all([
      hashPassword(parsed.newPassword),
      Promise.resolve(encryptPasswordVault(parsed.newPassword)),
    ]);

    await db.user.update({
      where: { id: agent.userId },
      data: { passwordHash, encryptedPassword },
    });
    await revokeAllUserSessions(agent.userId);

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "AGENTS",
      action: "RESET_AGENT_PASSWORD",
      entityType: "AgentProfile",
      entityId: id,
      newValue: { agentCode: agent.agentCode, email: agent.user.email },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      message: `Password reset for ${agent.agencyName} (${agent.agentCode}) and synced to vault.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
