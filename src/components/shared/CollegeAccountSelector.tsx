"use client";

import * as React from "react";
import { Label, Select } from "@/components/ui/inputs";
import { formatINR } from "@/lib/utils";
import {
  fetchMasterOptions,
  type MasterAccountOption,
  type MasterOptionsPayload,
} from "@/components/shared/AcademicCascadeSelector";

export function CollegeAccountSelector({
  collegeId,
  paymentMode,
  value,
  onChange,
  masterOptions: externalOptions,
  label = "Cash / Bank Account",
  required = false,
  includeHq = true,
  showBalance = true,
  disabled = false,
}: {
  collegeId?: string | null;
  paymentMode?: string | null;
  value: string;
  onChange: (accountId: string, account?: MasterAccountOption | null) => void;
  masterOptions?: MasterOptionsPayload | null;
  label?: string;
  required?: boolean;
  includeHq?: boolean;
  showBalance?: boolean;
  disabled?: boolean;
}) {
  const [accounts, setAccounts] = React.useState<MasterAccountOption[]>(
    externalOptions?.cash_bank_accounts ?? []
  );
  const [loading, setLoading] = React.useState(!externalOptions);

  React.useEffect(() => {
    if (externalOptions) {
      setAccounts(externalOptions.cash_bank_accounts);
      setLoading(false);
      return;
    }
    let mounted = true;
    fetchMasterOptions(false).then((data) => {
      if (!mounted) return;
      if (data) setAccounts(data.cash_bank_accounts);
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [externalOptions]);

  const filtered = React.useMemo(() => {
    return accounts.filter((a) => {
      if (!includeHq && a.is_trust_hq) return false;
      if (collegeId && collegeId !== "ALL" && !a.is_trust_hq && a.college_id !== collegeId) {
        return false;
      }
      return true;
    });
  }, [accounts, collegeId, includeHq]);

  // Auto-select default Cash Book for CASH, or Default Fee Bank Account for UPI/BANK/CHEQUE/CARD
  React.useEffect(() => {
    if (filtered.length === 0) return;
    const stillValid = filtered.some((a) => a.id === value);
    if (value && stillValid && !paymentMode) return;

    const upperMode = (paymentMode ?? "").toUpperCase();
    const wantsCash = upperMode === "CASH";
    const wantsBank = ["UPI", "BANK_TRANSFER", "CHEQUE", "CARD", "RAZORPAY"].includes(upperMode);

    let preferred: MasterAccountOption | undefined;
    if (wantsCash) {
      preferred =
        filtered.find((a) => a.account_type === "CASH" && a.is_default) ??
        filtered.find((a) => a.account_type === "CASH");
    } else if (wantsBank) {
      preferred =
        filtered.find((a) => a.account_type === "BANK" && a.is_default_fee_account) ??
        filtered.find((a) => a.account_type === "BANK" && a.is_default) ??
        filtered.find((a) => a.account_type === "BANK");
    }

    if (preferred && preferred.id !== value) {
      onChange(preferred.id, preferred);
    } else if (!stillValid && filtered[0]) {
      onChange(filtered[0].id, filtered[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collegeId, paymentMode, filtered.length]);

  return (
    <div>
      <Label>
        {label} {required && "*"}
      </Label>
      <Select
        value={value}
        onChange={(e) => {
          const picked = filtered.find((a) => a.id === e.target.value) ?? null;
          onChange(e.target.value, picked);
        }}
        disabled={disabled || loading}
        required={required}
      >
        <option value="">
          {loading ? "Loading accounts..." : "Select Cash / Bank Account..."}
        </option>
        {filtered.map((a) => (
          <option key={a.id} value={a.id}>
            {a.account_name} ({a.account_type === "CASH" ? "Cash Book" : a.bank_name || "Bank"}) —{" "}
            {a.college_name}
            {showBalance ? ` [Bal: ${formatINR(a.current_balance)}]` : ""}
          </option>
        ))}
      </Select>
    </div>
  );
}
