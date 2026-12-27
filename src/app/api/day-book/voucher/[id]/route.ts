import { NextRequest, NextResponse } from "next/server";
import PDFDocument from "pdfkit";
import { DayBookClosingStatus, PettyCashMode, PettyCashTxnType } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { readLocalPrivateObject, readPrivateBlobObject } from "@/lib/storage";
import { drawAmkaPdfEmblem } from "@/lib/pdf/logo-emblem";
import { amountToIndianWords } from "@/lib/pdf/number-to-words";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    const isSuper = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuper && !hasPermission(ctx.role, "daybook:read")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const txn = await db.pettyCashTransaction.findUnique({
      where: { id },
      include: { wallet: true, college: { select: { name: true, code: true } } },
    });
    if (!txn) return NextResponse.json({ error: "Voucher not found." }, { status: 404 });

    // Download uploaded bill attachment
    if (req.nextUrl.searchParams.get("file") === "1") {
      if (!txn.billStorageKey) {
        return NextResponse.json({ error: "No bill attachment on this voucher." }, { status: 404 });
      }
      let buf: Buffer | null = null;
      if (txn.billStorageDriver === "blob") {
        const res = await readPrivateBlobObject(txn.billStorageKey);
        if (res && res.statusCode === 200) {
          const reader = res.stream.getReader();
          const chunks: Buffer[] = [];
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) chunks.push(Buffer.from(value));
          }
          buf = Buffer.concat(chunks);
        }
      } else {
        buf = await readLocalPrivateObject(txn.billStorageKey);
      }
      if (!buf) return NextResponse.json({ error: "File unavailable." }, { status: 404 });
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": txn.billMimeType || "application/octet-stream",
          "Content-Disposition": `inline; filename="${txn.billOriginalName || `${txn.voucherNo}-bill`}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    // Generate printable Petty Cash Voucher PDF (A5 landscape inside A4 portrait top half)
    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: "A5", layout: "landscape", margin: 24 });
      const chunks: Buffer[] = [];
      doc.on("data", (c) => chunks.push(Buffer.from(c)));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const W = doc.page.width;
      doc.roundedRect(16, 16, W - 32, doc.page.height - 32, 6).stroke("#cbd5e1");
      doc.rect(16, 16, W - 32, 54).fill("#0f294a");
      drawAmkaPdfEmblem(doc, 28, 25, 34);
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(13).text("AMKA EDULINK — PETTY CASH VOUCHER", 72, 26);
      doc.fillColor("#cbd5e1").font("Helvetica").fontSize(8.5).text(
        txn.college ? `${txn.college.name} (${txn.college.code})` : "AMKA EduLink HQ (Trust)",
        72,
        44
      );
      doc.fillColor("#bfdbfe").font("Helvetica-Bold").fontSize(9).text(`Voucher: ${txn.voucherNo}`, W - 180, 32, { width: 152, align: "right" });

      let y = 86;
      const amt = Number(txn.amount);
      const row = (k: string, v: string) => {
        doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(8.5).text(k, 32, y, { width: 130 });
        doc.fillColor("#0f172a").font("Helvetica").fontSize(9.5).text(v, 160, y, { width: W - 200 });
        y += 20;
      };
      row("Date:", txn.txnDate.toISOString().slice(0, 10));
      row("Wallet / Office:", txn.wallet.name);
      row("Type / Mode:", `${txn.txnType}  (${txn.mode.replace("_", " ")})`);
      row("Category:", txn.category);
      row("Paid To / Source:", txn.partyName);
      row("Bill / Ref No.:", txn.billNo || "—");
      row("Amount:", `Rs. ${amt.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`);
      row("Amount in Words:", amountToIndianWords(amt));
      row("Status:", txn.status);
      if (txn.remarks) row("Remarks:", txn.remarks);

      const sigY = doc.page.height - 62;
      doc.moveTo(32, sigY).lineTo(152, sigY).stroke("#94a3b8");
      doc.moveTo(W / 2 - 60, sigY).lineTo(W / 2 + 60, sigY).stroke("#94a3b8");
      doc.moveTo(W - 152, sigY).lineTo(W - 32, sigY).stroke("#94a3b8");
      doc.fillColor("#475569").font("Helvetica-Bold").fontSize(7.5);
      doc.text("Prepared By", 32, sigY + 5, { width: 120, align: "center" });
      doc.text("Accountant / Verified", W / 2 - 60, sigY + 5, { width: 120, align: "center" });
      doc.text("Receiver's Signature", W - 152, sigY + 5, { width: 120, align: "center" });

      doc.end();
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${txn.voucherNo}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    const isSuper = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;
    const existing = await db.pettyCashTransaction.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Voucher not found." }, { status: 404 });

    if (!isSuper) {
      if (
        !hasPermission(ctx.role, "daybook:write") ||
        (existing.status !== DayBookClosingStatus.OPEN &&
          existing.status !== DayBookClosingStatus.RETURNED)
      ) {
        return NextResponse.json(
          { error: "Forbidden: Submitted or verified entries can only be deleted by Super Admin." },
          { status: 403 }
        );
      }
    }

    let reason = "";
    try {
      const b = await req.json();
      if (typeof b?.reason === "string") reason = b.reason.trim();
    } catch { /* empty */ }

    await db.$transaction(async (tx) => {
      if (existing.txnType === PettyCashTxnType.EXPENSE && existing.mode === PettyCashMode.PETTY_CASH) {
        await tx.pettyCashWallet.update({
          where: { id: existing.walletId },
          data: { currentBalance: { increment: Number(existing.amount) } },
        });
      }
      if (existing.ledgerTxnId) {
        await tx.ledgerTransaction.delete({ where: { id: existing.ledgerTxnId } }).catch(() => undefined);
      }
      await tx.pettyCashTransaction.delete({ where: { id } });
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "DAY_BOOK",
      action: "DELETE_PETTY_CASH_TXN",
      entityType: "PettyCashTransaction",
      entityId: id,
      oldValue: { voucherNo: existing.voucherNo, amount: Number(existing.amount), category: existing.category },
      newValue: { deleted: true, reason: reason || null },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true, message: `Deleted voucher ${existing.voucherNo}.` });
  } catch (err) {
    return handleApiError(err);
  }
}
