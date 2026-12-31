"use client";

import * as React from "react";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";
import {
  isFieldVisible,
  type DynamicFormField,
} from "@/lib/dynamic-form-validator";

export function DynamicFormFieldsSection({
  targetForm = "STUDENT_ADMISSION",
  collegeId,
  masterCourseId,
  values,
  onChange,
  role,
}: {
  targetForm?: "STUDENT_ADMISSION" | "AGENT_REGISTRATION" | "ENQUIRY";
  collegeId?: string | null;
  masterCourseId?: string | null;
  values: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  role?: string | null;
}) {
  const [fields, setFields] = React.useState<DynamicFormField[]>([]);

  React.useEffect(() => {
    const qs = new URLSearchParams({ targetForm });
    if (collegeId) qs.set("collegeId", collegeId);
    if (masterCourseId) qs.set("masterCourseId", masterCourseId);
    fetch(`/api/v1/forms/resolve?${qs.toString()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (Array.isArray(j?.fields)) setFields(j.fields);
      })
      .catch(() => undefined);
  }, [targetForm, collegeId, masterCourseId]);

  const visibleFields = React.useMemo(
    () => fields.filter((f) => isFieldVisible(f, values, role)),
    [fields, values, role]
  );

  if (visibleFields.length === 0) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
        Additional Institutional Details
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {visibleFields.map((field) => {
          const val = values[field.key];
          if (field.type === "checkbox") {
            return (
              <label
                key={field.key}
                className="flex items-center gap-2 text-xs font-medium text-slate-800 sm:col-span-2 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  onChange={(e) => onChange({ ...values, [field.key]: e.target.checked })}
                />
                <span>
                  {field.label} {field.required ? "*" : ""}
                </span>
              </label>
            );
          }

          if (field.type === "textarea") {
            return (
              <div key={field.key} className="sm:col-span-2">
                <Label>
                  {field.label} {field.required ? "*" : ""}
                </Label>
                <Textarea
                  rows={2}
                  required={field.required}
                  value={String(val ?? "")}
                  onChange={(e) => onChange({ ...values, [field.key]: e.target.value })}
                />
              </div>
            );
          }

          if (field.type === "dropdown" || field.type === "radio") {
            return (
              <div key={field.key}>
                <Label>
                  {field.label} {field.required ? "*" : ""}
                </Label>
                <Select
                  required={field.required}
                  value={String(val ?? "")}
                  onChange={(e) => onChange({ ...values, [field.key]: e.target.value })}
                >
                  <option value="">Select...</option>
                  {(field.options ?? []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </Select>
              </div>
            );
          }

          return (
            <div key={field.key}>
              <Label>
                {field.label} {field.required ? "*" : ""}
              </Label>
              <Input
                type={
                  field.type === "number" || field.type === "date" || field.type === "email"
                    ? field.type
                    : "text"
                }
                required={field.required}
                value={String(val ?? "")}
                onChange={(e) => onChange({ ...values, [field.key]: e.target.value })}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
