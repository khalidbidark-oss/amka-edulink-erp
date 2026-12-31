export type DynamicFieldType =
  | "text"
  | "number"
  | "date"
  | "email"
  | "phone"
  | "dropdown"
  | "radio"
  | "checkbox"
  | "textarea"
  | "file"
  | "multiselect";

export interface DynamicFormField {
  key: string;
  label: string;
  type: DynamicFieldType;
  required?: boolean;
  options?: string[];
  defaultValue?: string | boolean | string[];
  validationRegex?: string;
  order?: number;
  visibleForRoles?: string[];
  conditionalRule?: {
    fieldKey: string;
    operator: "equals" | "not_equals" | "contains";
    value: string;
  } | null;
}

/**
 * Evaluates declarative conditional & role-based visibility for a dynamic field.
 * Zero arbitrary code execution.
 */
export function isFieldVisible(
  field: DynamicFormField,
  values: Record<string, unknown>,
  role?: string | null
): boolean {
  if (
    role &&
    Array.isArray(field.visibleForRoles) &&
    field.visibleForRoles.length > 0 &&
    !field.visibleForRoles.map((r) => r.toUpperCase()).includes(role.toUpperCase())
  ) {
    return false;
  }

  const rule = field.conditionalRule;
  if (!rule || !rule.fieldKey) return true;

  const actual = String(values[rule.fieldKey] ?? "").trim();
  const target = String(rule.value ?? "").trim();

  switch (rule.operator) {
    case "equals":
      return actual === target;
    case "not_equals":
      return actual !== target;
    case "contains":
      return actual.toLowerCase().includes(target.toLowerCase());
    default:
      return true;
  }
}

/**
 * Server-side & client-side declarative validation of dynamic form answers.
 */
export function validateDynamicFormData(
  fields: DynamicFormField[],
  payload: Record<string, unknown>,
  role?: string | null
): {
  valid: boolean;
  errors: Record<string, string>;
  sanitized: Record<string, unknown>;
} {
  const errors: Record<string, string> = {};
  const sanitized: Record<string, unknown> = {};

  for (const field of fields) {
    if (!isFieldVisible(field, payload, role)) continue;

    const raw = payload[field.key];
    const isEmpty =
      raw === undefined ||
      raw === null ||
      (typeof raw === "string" && raw.trim() === "") ||
      (Array.isArray(raw) && raw.length === 0);

    if (field.required && isEmpty) {
      errors[field.key] = `${field.label} is required`;
      continue;
    }

    if (isEmpty) continue;

    switch (field.type) {
      case "number": {
        const n = Number(raw);
        if (!Number.isFinite(n)) {
          errors[field.key] = `${field.label} must be a valid number`;
        } else {
          sanitized[field.key] = n;
        }
        break;
      }
      case "email": {
        const s = String(raw).trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) {
          errors[field.key] = `${field.label} must be a valid email`;
        } else {
          sanitized[field.key] = s;
        }
        break;
      }
      case "phone": {
        const s = String(raw).replace(/\D/g, "");
        if (s.length < 10 || s.length > 15) {
          errors[field.key] = `${field.label} must be a valid phone number`;
        } else {
          sanitized[field.key] = s;
        }
        break;
      }
      case "dropdown":
      case "radio": {
        const s = String(raw).trim();
        if (Array.isArray(field.options) && field.options.length > 0 && !field.options.includes(s)) {
          errors[field.key] = `${field.label} has an invalid selection`;
        } else {
          sanitized[field.key] = s;
        }
        break;
      }
      case "multiselect": {
        const arr = Array.isArray(raw) ? raw.map((x) => String(x)) : [];
        sanitized[field.key] = arr;
        break;
      }
      case "checkbox": {
        sanitized[field.key] = Boolean(raw);
        break;
      }
      default: {
        const s = String(raw).trim();
        if (field.validationRegex) {
          try {
            const rx = new RegExp(field.validationRegex);
            if (!rx.test(s)) {
              errors[field.key] = `${field.label} format is invalid`;
              break;
            }
          } catch {
            // Ignore malformed regex in config safely
          }
        }
        sanitized[field.key] = s;
      }
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitized,
  };
}
