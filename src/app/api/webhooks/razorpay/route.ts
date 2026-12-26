import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay";
import { finalizeCapturedPayment } from "@/lib/fees-ledger";
import { writeAuditLog } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signatureHeader = req.headers.get("x-razorpay-signature") ?? "";

  if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    return NextResponse.json(
      { error: "RAZORPAY_WEBHOOK_SECRET is not configured on the server." },
      { status: 503 }
    );
  }

  const valid = verifyRazorpayWebhookSignature({ rawBody, signatureHeader });
  if (!valid) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
  }

  try {
    const event = JSON.parse(rawBody) as {
      event?: string;
      payload?: {
        payment?: {
          entity?: { id?: string; order_id?: string };
        };
      };
    };

    if (event.event === "payment.captured" || event.event === "order.paid") {
      const entity = event.payload?.payment?.entity;
      const orderId = entity?.order_id;
      const rzpPayId = entity?.id;

      if (orderId) {
        const payment = await db.payment.findUnique({
          where: { razorpayOrderId: orderId },
        });
        if (payment) {
          const finalized = await finalizeCapturedPayment({
            paymentId: payment.id,
            razorpayPaymentId: rzpPayId,
          });
          await writeAuditLog({
            collegeId: payment.collegeId,
            module: "PAYMENTS",
            action: "RAZORPAY_WEBHOOK_CAPTURED",
            entityType: "Payment",
            entityId: payment.id,
            newValue: {
              event: event.event,
              alreadyProcessed: finalized.alreadyProcessed,
              receiptNo: finalized.receipt.receiptNo,
            },
          });
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("[Razorpay Webhook Error]", err);
    return NextResponse.json({ error: "Malformed webhook payload" }, { status: 400 });
  }
}
