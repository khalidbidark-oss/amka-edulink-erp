const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (IST) for any Date.
 */
export function getIstDateKey(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isValidDateKey(val: string | null | undefined): val is string {
  if (!val) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const d = new Date(`${val}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === val;
}

/**
 * Converts an IST calendar day (YYYY-MM-DD) into exact UTC timestamp bounds
 * plus the Prisma `@db.Date` midnight UTC Date object.
 */
export function getIstDayBounds(dateKey: string): {
  dateKey: string;
  startUtc: Date;
  endUtc: Date;
  dbDateUtc: Date;
} {
  const [y, m, d] = dateKey.split("-").map(Number);
  const startUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - IST_OFFSET_MS);
  const endUtc = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - IST_OFFSET_MS);
  const dbDateUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  return { dateKey, startUtc, endUtc, dbDateUtc };
}

/**
 * Returns UTC bounds for the full IST calendar month containing `dateKey`.
 */
export function getIstMonthBounds(dateKey: string): {
  startUtc: Date;
  endUtc: Date;
  startDbDate: Date;
  endDbDate: Date;
  label: string;
} {
  const [y, m] = dateKey.split("-").map(Number);
  const startUtc = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
  const endUtc = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999) - IST_OFFSET_MS);
  const startDbDate = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
  const endDbDate = new Date(Date.UTC(y, m, 0, 0, 0, 0, 0));
  const label = new Intl.DateTimeFormat("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(startUtc);
  return { startUtc, endUtc, startDbDate, endDbDate, label };
}

export interface MonthBucket {
  key: string;
  label: string;
  startUtc: Date;
  endUtc: Date;
  startDbDate: Date;
  endDbDate: Date;
}

/**
 * Generates the last `count` IST calendar months ending at the month of `refDateKey`.
 */
export function getIstLastMonths(count: number, refDateKey: string): MonthBucket[] {
  const [refY, refM] = refDateKey.split("-").map(Number);
  const buckets: MonthBucket[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(refY, refM - 1 - i, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const key = `${y}-${String(m + 1).padStart(2, "0")}`;
    const startUtc = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
    const endUtc = new Date(Date.UTC(y, m + 1, 0, 23, 59, 59, 999) - IST_OFFSET_MS);
    const startDbDate = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0));
    const endDbDate = new Date(Date.UTC(y, m + 1, 0, 0, 0, 0, 0));
    const label = new Intl.DateTimeFormat("en-IN", {
      month: "short",
      year: "2-digit",
      timeZone: "Asia/Kolkata",
    }).format(new Date(Date.UTC(y, m, 15)));
    buckets.push({ key, label, startUtc, endUtc, startDbDate, endDbDate });
  }
  return buckets;
}

export function getIstGreeting(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const hour = ist.getUTCHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function formatIstLongDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));
}

export function formatIstTimestamp(date: Date | string = new Date()): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return `${new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(d)} IST`;
}

export function formatIstShortTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(d);
}

/**
 * Formats INR cleanly for compact SaaS KPI cards / chart axes (Cr / L / K).
 */
export function formatINRCompact(amount: number): string {
  const n = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}K`;
  return `${sign}₹${Math.round(abs).toLocaleString("en-IN")}`;
}
