import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readLocalPrivateObject, verifyLocalDownloadToken } from "@/lib/storage";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const exp = Number(req.nextUrl.searchParams.get("exp") ?? "0");
  const sig = req.nextUrl.searchParams.get("sig") ?? "";

  if (!verifyLocalDownloadToken(id, exp, sig)) {
    return NextResponse.json(
      { error: "Signed URL is invalid or expired." },
      { status: 403 }
    );
  }

  const doc = await db.document.findUnique({ where: { id } });
  if (!doc || doc.storageDriver !== "local") {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  try {
    const fileBuf = await readLocalPrivateObject(doc.storageKey);
    return new NextResponse(new Uint8Array(fileBuf), {
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `inline; filename="${encodeURIComponent(doc.originalName)}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "File binary not found in private storage (e.g., seeded placeholder)." },
      { status: 404 }
    );
  }
}
