import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { decryptPasswordVault } from "@/lib/crypto";
import { handleApiError } from "@/lib/api-response";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("users:read");
    if (ctx.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin may view stored passwords." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const user = await db.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        fullName: true,
        collegeId: true,
        encryptedPassword: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    if (!user.encryptedPassword) {
      return NextResponse.json(
        {
          error:
            "Password is not stored in the vault yet. Set a new password via Edit to enable viewing.",
        },
        { status: 404 }
      );
    }

    const password = decryptPasswordVault(user.encryptedPassword);

    // Log every password view in Audit Logs (NEVER log the password value itself!)
    await writeAuditLog({
      ctx,
      collegeId: user.collegeId,
      module: "USERS",
      action: "REVEAL_PASSWORD",
      entityType: "User",
      entityId: user.id,
      newValue: { viewedEmail: user.email },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      { password },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
