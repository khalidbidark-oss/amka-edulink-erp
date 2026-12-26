import crypto from "crypto";
import { decryptSecret } from "@/lib/crypto";

export interface SendWhatsAppResult {
  success: boolean;
  status: "SENT" | "FAILED";
  providerMessageId?: string;
  errorMessage?: string;
  isMockMode: boolean;
}

/** Exponential backoff in minutes: 2m, 4m, 8m (capped at 60m). */
export function computeRetryBackoffMinutes(retryCount: number): number {
  return Math.min(60, 2 ** Math.max(1, retryCount));
}

export function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/**
 * Dispatches a template message via Meta WhatsApp Business Cloud API (v21.0),
 * or simulates delivery safely in mock/test mode when live credentials aren't set.
 */
export async function sendWhatsAppTemplateMessage(params: {
  phoneNumberId?: string | null;
  accessTokenEncrypted?: string | null;
  testMode: boolean;
  toPhone: string;
  templateName: string;
  languageCode: string;
  variables: string[];
}): Promise<SendWhatsAppResult> {
  const envMock = (process.env.WHATSAPP_MODE ?? "mock") !== "live";
  const recipient = normalizeIndianPhone(params.toPhone);

  if (
    envMock ||
    params.testMode ||
    !params.phoneNumberId ||
    !params.accessTokenEncrypted
  ) {
    return {
      success: true,
      status: "SENT",
      providerMessageId: `wamid.mock_${crypto.randomBytes(6).toString("hex")}`,
      isMockMode: true,
    };
  }

  try {
    const accessToken = decryptSecret(params.accessTokenEncrypted);
    const url = `https://graph.facebook.com/v21.0/${params.phoneNumberId}/messages`;

    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: recipient,
        type: "template",
        template: {
          name: params.templateName,
          language: { code: params.languageCode },
          components:
            params.variables.length > 0
              ? [
                  {
                    type: "body",
                    parameters: params.variables.map((text) => ({ type: "text", text })),
                  },
                ]
              : [],
        },
      }),
    });

    const data = (await res.json()) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      return {
        success: false,
        status: "FAILED",
        errorMessage: data.error?.message ?? `WhatsApp API error (${res.status})`,
        isMockMode: false,
      };
    }

    return {
      success: true,
      status: "SENT",
      providerMessageId: data.messages?.[0]?.id,
      isMockMode: false,
    };
  } catch (err) {
    return {
      success: false,
      status: "FAILED",
      errorMessage: err instanceof Error ? err.message : "Network error",
      isMockMode: false,
    };
  }
}
