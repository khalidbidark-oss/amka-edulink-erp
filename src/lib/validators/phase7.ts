import { z } from "zod";
import { WhatsAppEventType } from "@prisma/client";

export const whatsappSettingsSchema = z.object({
  collegeId: z.string().optional(),
  phoneNumberId: z.string().trim().max(80).optional().or(z.literal("")),
  businessAccountId: z.string().trim().max(80).optional().or(z.literal("")),
  accessToken: z.string().trim().max(500).optional().or(z.literal("")),
  isEnabled: z.boolean().default(true),
  testMode: z.boolean().default(true),
});

export const whatsappTemplateSchema = z.object({
  collegeId: z.string().optional(),
  eventType: z.nativeEnum(WhatsAppEventType),
  metaTemplateName: z.string().trim().min(2).max(100),
  languageCode: z.string().trim().min(2).max(10).default("en_US"),
  sampleBody: z.string().trim().min(4).max(600),
  isActive: z.boolean().optional(),
});

export const whatsappSendSchema = z.object({
  collegeId: z.string().optional(),
  studentId: z.string().optional().nullable(),
  recipientPhone: z.string().trim().min(8).max(20),
  eventType: z.nativeEnum(WhatsAppEventType),
  variables: z.array(z.string()).default([]),
});
