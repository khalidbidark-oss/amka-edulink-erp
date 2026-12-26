import crypto from "crypto";
import { safeEqual } from "@/lib/crypto";

export interface RazorpayOrderResult {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string | null;
  isTestMode: boolean;
}

export function isRazorpayConfigured(): boolean {
  return Boolean(
    process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
  );
}

/**
 * Creates a Razorpay order via the official REST API when credentials are present,
 * or returns a simulated test-mode order when keys aren't configured.
 */
export async function createRazorpayOrder(params: {
  amountINR: number;
  receiptRef: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrderResult> {
  const amountPaise = Math.round(params.amountINR * 100);
  if (amountPaise <= 0) {
    throw new Error("Payment amount must be greater than zero.");
  }

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const explicitTest = (process.env.RAZORPAY_MODE ?? "test") !== "live";

  if (!keyId || !keySecret) {
    return {
      orderId: `order_test_${crypto.randomBytes(8).toString("hex")}`,
      amountPaise,
      currency: "INR",
      keyId: null,
      isTestMode: true,
    };
  }

  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: params.receiptRef.slice(0, 40),
      notes: params.notes ?? {},
    }),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw new Error(`Razorpay order creation failed (${res.status}): ${bodyText}`);
  }

  const data = (await res.json()) as { id: string; amount: number; currency: string };
  return {
    orderId: data.id,
    amountPaise: data.amount,
    currency: data.currency,
    keyId,
    isTestMode: explicitTest || keyId.startsWith("rzp_test_"),
  };
}

/**
 * Verifies Razorpay Checkout payment signature:
 * HMAC-SHA256(orderId + "|" + paymentId, keySecret)
 */
export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secretOverride?: string;
}): boolean {
  const secret = params.secretOverride ?? process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest("hex");
  return safeEqual(expected, params.signature);
}

/**
 * Verifies Razorpay Webhook signature:
 * HMAC-SHA256(rawBody, webhookSecret)
 */
export function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string;
  secretOverride?: string;
}): boolean {
  const secret = params.secretOverride ?? process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !params.signatureHeader) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(params.rawBody)
    .digest("hex");
  return safeEqual(expected, params.signatureHeader);
}

/** Helper used exclusively for signing simulated payments in test mode (no keys). */
export function createTestModeSignature(orderId: string, paymentId: string): string {
  if ((process.env.RAZORPAY_MODE ?? "test") === "live") {
    throw new Error("Simulated test signatures are disabled when RAZORPAY_MODE=live.");
  }
  const secret =
    process.env.RAZORPAY_KEY_SECRET || process.env.SESSION_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET or RAZORPAY_KEY_SECRET must be set.");
    }
    return crypto
      .createHmac("sha256", "amka-edulink-test-rzp-secret")
      .update(`${orderId}|${paymentId}`)
      .digest("hex");
  }
  return crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}
