import { db } from "@/lib/db";

export type IdCardFieldKey =
  | "fullName"
  | "registrationNo"
  | "courseAndYear"
  | "dob"
  | "fatherName"
  | "bloodGroup"
  | "academicSession"
  | "campusSection"
  | "phone"
  | "address"
  | "validUpto"
  | "qrCode"
  | "principalSignature";

export type IdCardFieldPlacement = "FRONT" | "BACK";

export interface IdCardFieldConfigItem {
  key: IdCardFieldKey;
  label: string;
  enabled: boolean;
  side: IdCardFieldPlacement;
  order: number;
}

export interface IdCardStudentSource {
  fullName: string;
  registrationNo: string;
  courseAndYear: string;
  dob?: Date | string | null;
  fatherName?: string | null;
  bloodGroup?: string | null;
  academicSession?: string | null;
  campusSection?: string | null;
  phone?: string | null;
  address?: string | null;
  cardNo?: string | null;
  validUntil?: Date | string | null;
}

export interface ResolvedIdCardField {
  key: IdCardFieldKey;
  label: string;
  value: string;
  side: IdCardFieldPlacement;
}

export interface ResolvedIdCardFieldsResult {
  frontFields: ResolvedIdCardField[];
  backFields: ResolvedIdCardField[];
  showValidUpto: boolean;
  showQrCode: boolean;
  showPrincipalSignature: boolean;
}

export const DEFAULT_ID_CARD_FIELD_CONFIG: IdCardFieldConfigItem[] = [
  { key: "fullName", label: "Student Name", enabled: true, side: "FRONT", order: 1 },
  { key: "registrationNo", label: "Reg. / Enrollment No.", enabled: true, side: "FRONT", order: 2 },
  { key: "courseAndYear", label: "Course & Year", enabled: true, side: "FRONT", order: 3 },
  { key: "dob", label: "Date of Birth", enabled: true, side: "FRONT", order: 4 },
  { key: "fatherName", label: "Father / Guardian", enabled: true, side: "FRONT", order: 5 },
  { key: "bloodGroup", label: "Blood Group", enabled: true, side: "FRONT", order: 6 },
  { key: "academicSession", label: "Academic Session", enabled: false, side: "FRONT", order: 7 },
  { key: "campusSection", label: "Campus / Section", enabled: false, side: "FRONT", order: 8 },
  { key: "phone", label: "Mobile", enabled: true, side: "BACK", order: 9 },
  { key: "address", label: "Residential Address", enabled: true, side: "BACK", order: 10 },
  { key: "validUpto", label: "Card ID & Valid Upto", enabled: true, side: "FRONT", order: 11 },
  { key: "qrCode", label: "Live Verification QR", enabled: true, side: "BACK", order: 12 },
  { key: "principalSignature", label: "Authorised Signatory", enabled: true, side: "BACK", order: 13 },
];

let idCardSchemaReadyPromise: Promise<void> | null = null;

export async function ensureIdCardFieldConfigSchema(): Promise<void> {
  if (!idCardSchemaReadyPromise) {
    idCardSchemaReadyPromise = (async () => {
      try {
        await db.$executeRawUnsafe(
          `ALTER TABLE "id_card_templates" ADD COLUMN IF NOT EXISTS "field_config_json" JSONB;`
        );
        await db.$executeRawUnsafe(
          `ALTER TABLE "id_card_templates" ADD COLUMN IF NOT EXISTS "design_config_json" JSONB;`
        );
      } catch (err) {
        idCardSchemaReadyPromise = null;
        throw err;
      }
    })();
  }
  return idCardSchemaReadyPromise;
}

export function formatIdCardDob(dob: Date | string | null | undefined): string {
  if (!dob) return "";
  const d = dob instanceof Date ? dob : new Date(dob);
  if (Number.isNaN(d.getTime())) return "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = String(d.getUTCDate()).padStart(2, "0");
  const mon = months[d.getUTCMonth()] ?? "";
  const yr = d.getUTCFullYear();
  return `${day} ${mon} ${yr}`;
}

export function sanitizeIdCardFieldConfig(raw: unknown): IdCardFieldConfigItem[] {
  const byKey = new Map<string, Partial<IdCardFieldConfigItem>>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item === "object" && "key" in item) {
        byKey.set(String((item as { key: unknown }).key), item as Partial<IdCardFieldConfigItem>);
      }
    }
  }
  return DEFAULT_ID_CARD_FIELD_CONFIG.map((def) => {
    const ov = byKey.get(def.key);
    if (!ov) return { ...def };
    return {
      key: def.key,
      label: typeof ov.label === "string" && ov.label.trim() ? ov.label.trim() : def.label,
      enabled: typeof ov.enabled === "boolean" ? ov.enabled : def.enabled,
      side: ov.side === "FRONT" || ov.side === "BACK" ? ov.side : def.side,
      order: typeof ov.order === "number" && Number.isFinite(ov.order) ? ov.order : def.order,
    };
  }).sort((a, b) => a.order - b.order);
}

/**
 * Single Source of Truth resolver used by Web Preview Modal, CR80 PVC PDF, and A4 Bulk PDF.
 */
export function resolveIdCardFields(
  student: IdCardStudentSource,
  rawConfig?: unknown
): ResolvedIdCardFieldsResult {
  const config = sanitizeIdCardFieldConfig(rawConfig);

  const valueMap: Record<IdCardFieldKey, string> = {
    fullName: (student.fullName || "").trim(),
    registrationNo: (student.registrationNo || "").trim(),
    courseAndYear: (student.courseAndYear || "").trim(),
    dob: formatIdCardDob(student.dob),
    fatherName: (student.fatherName || "").trim(),
    bloodGroup: (student.bloodGroup || "").trim(),
    academicSession: (student.academicSession || "").trim(),
    campusSection: (student.campusSection || "").trim(),
    phone: (student.phone || "").trim(),
    address: (student.address || "").trim(),
    validUpto: student.validUntil
      ? formatIdCardDob(student.validUntil)
      : "",
    qrCode: "QR",
    principalSignature: "SIGN",
  };

  const frontFields: ResolvedIdCardField[] = [];
  const backFields: ResolvedIdCardField[] = [];
  let showValidUpto = true;
  let showQrCode = true;
  let showPrincipalSignature = true;

  for (const item of config) {
    if (item.key === "validUpto") {
      showValidUpto = item.enabled;
      continue;
    }
    if (item.key === "qrCode") {
      showQrCode = item.enabled;
      continue;
    }
    if (item.key === "principalSignature") {
      showPrincipalSignature = item.enabled;
      continue;
    }
    if (!item.enabled) continue;
    const val = valueMap[item.key];
    if (!val) continue;
    const entry: ResolvedIdCardField = {
      key: item.key,
      label: item.label,
      value: val,
      side: item.side,
    };
    if (item.side === "FRONT") frontFields.push(entry);
    else backFields.push(entry);
  }

  return {
    frontFields,
    backFields,
    showValidUpto,
    showQrCode,
    showPrincipalSignature,
  };
}
