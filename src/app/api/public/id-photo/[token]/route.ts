import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { computeEffectiveCardStatus } from "@/lib/id-cards-2026";
import { readLocalPrivateObject, readPrivateBlobObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Public photo endpoint for /verify/id/[token] ONLY.
 * Strictly returns the portrait photo ONLY if the QR token matches an ACTIVE unexpired card.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const card = await db.idCard.findUnique({
      where: { qrToken: token },
      include: {
        student: { select: { photoKey: true, photoDriver: true } },
        staff: { select: { photoKey: true, photoDriver: true } },
      },
    });
    if (!card || computeEffectiveCardStatus(card) !== "ACTIVE") {
      return new NextResponse("Not found", { status: 404 });
    }
    const key = card.student?.photoKey || card.staff?.photoKey;
    const driver = card.student?.photoDriver || card.staff?.photoDriver || "blob";
    if (!key) return new NextResponse("Not found", { status: 404 });

    if (driver === "blob") {
      const result = await readPrivateBlobObject(key);
      if (!result || result.statusCode !== 200) return new NextResponse("Not found", { status: 404 });
      return new NextResponse(result.stream, {
        headers: {
          "Content-Type": result.blob.contentType || "image/jpeg",
          "Cache-Control": "public, max-age=300",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const buf = await readLocalPrivateObject(key);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
