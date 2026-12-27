"use client";

import * as React from "react";
import { formatINRCompact } from "@/lib/ist-date";
import { formatINR } from "@/lib/utils";

export interface TrendPoint {
  key: string;
  label: string;
  collected: number;
  billed: number;
}

export interface ModeSlice {
  method: string;
  label: string;
  amount: number;
  count: number;
  percent: number;
}

const MODE_COLORS = [
  "#2563eb", // blue
  "#059669", // emerald
  "#7c3aed", // violet
  "#d97706", // amber
  "#0891b2", // cyan
  "#64748b", // slate
];

export function MonthlyCollectionChart({ data }: { data: TrendPoint[] }) {
  const [range, setRange] = React.useState<6 | 12>(6);
  const [hoverIdx, setHoverIdx] = React.useState<number | null>(null);

  const visible = React.useMemo(
    () => (range === 6 ? data.slice(-6) : data),
    [data, range]
  );

  const maxVal = React.useMemo(() => {
    let m = 0;
    for (const p of visible) {
      if (p.collected > m) m = p.collected;
      if (p.billed > m) m = p.billed;
    }
    return m > 0 ? m * 1.15 : 10000;
  }, [visible]);

  const totalCollected = visible.reduce((s, p) => s + p.collected, 0);
  const totalBilled = visible.reduce((s, p) => s + p.billed, 0);

  const chartH = 210;
  const chartW = 640;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const groupW = innerW / Math.max(visible.length, 1);
  const barW = Math.min(24, Math.max(8, groupW * 0.28));

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoverIdx !== null ? visible[hoverIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Collected:{" "}
            <strong className="text-slate-900 tabular-nums">
              {formatINRCompact(totalCollected)}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-200 border border-indigo-300" />
            Billed:{" "}
            <strong className="text-slate-900 tabular-nums">
              {formatINRCompact(totalBilled)}
            </strong>
          </span>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setRange(6)}
            className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
              range === 6
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            6 Months
          </button>
          <button
            type="button"
            onClick={() => setRange(12)}
            className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
              range === 12
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            12 Months
          </button>
        </div>
      </div>

      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="w-full min-w-[380px] h-auto select-none"
          role="img"
          aria-label="Monthly fee collection versus billed trend"
        >
          {/* Horizontal gridlines */}
          {ticks.map((t) => {
            const y = padT + innerH - t * innerH;
            return (
              <g key={t}>
                <line
                  x1={padL}
                  y1={y}
                  x2={chartW - padR}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={t === 0 ? undefined : "3 3"}
                  strokeWidth={t === 0 ? 1.1 : 0.8}
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={10}
                  fill="#64748b"
                >
                  {formatINRCompact(t * maxVal)}
                </text>
              </g>
            );
          })}

          {/* Bar pairs */}
          {visible.map((p, idx) => {
            const cx = padL + idx * groupW + groupW / 2;
            const billedH = Math.max(0, (p.billed / maxVal) * innerH);
            const collH = Math.max(0, (p.collected / maxVal) * innerH);
            const isActive = hoverIdx === idx;
            return (
              <g
                key={p.key}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className="cursor-pointer"
              >
                {isActive && (
                  <rect
                    x={padL + idx * groupW + 2}
                    y={padT}
                    width={groupW - 4}
                    height={innerH}
                    rx={6}
                    fill="#f1f5f9"
                  />
                )}
                {/* Billed bar */}
                <rect
                  x={cx - barW - 1.5}
                  y={padT + innerH - billedH}
                  width={barW}
                  height={billedH}
                  rx={3}
                  fill={isActive ? "#818cf8" : "#c7d2fe"}
                />
                {/* Collected bar */}
                <rect
                  x={cx + 1.5}
                  y={padT + innerH - collH}
                  width={barW}
                  height={collH}
                  rx={3}
                  fill={isActive ? "#047857" : "#10b981"}
                />
                <text
                  x={cx}
                  y={chartH - 12}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={isActive ? 700 : 500}
                  fill={isActive ? "#0f172a" : "#64748b"}
                >
                  {p.label}
                </text>
              </g>
            );
          })}
        </svg>

        {hovered && (
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-900 px-3.5 py-2 text-xs text-white shadow-md">
            <span className="font-semibold">{hovered.label}</span>
            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              <span className="text-emerald-300">
                Collected: <strong>{formatINR(hovered.collected)}</strong>
              </span>
              <span className="text-indigo-200">
                Billed: <strong>{formatINR(hovered.billed)}</strong>
              </span>
              {hovered.billed > 0 && (
                <span className="text-slate-300">
                  Ratio: {Math.round((hovered.collected / hovered.billed) * 100)}%
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function PaymentModesDonutChart({
  data,
  totalAmount,
}: {
  data: ModeSlice[];
  totalAmount: number;
}) {
  const [hoverIdx, setHoverIdx] = React.useState<number | null>(null);

  if (!data.length || totalAmount <= 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <div className="h-24 w-24 rounded-full border-8 border-slate-100 flex items-center justify-center text-xs font-semibold text-slate-400">
          ₹0
        </div>
        <p className="mt-3 text-xs text-slate-500">
          No verified fee payments in the selected period.
        </p>
      </div>
    );
  }

  const size = 148;
  const cx = size / 2;
  const cy = size / 2;
  const r = 54;
  const strokeW = 18;
  const circ = 2 * Math.PI * r;

  let cumulative = 0;
  const segments = data.map((slice, idx) => {
    const frac = Math.max(0, slice.amount / totalAmount);
    const dashLen = frac * circ;
    const offset = -cumulative * circ;
    cumulative += frac;
    return {
      ...slice,
      color: MODE_COLORS[idx % MODE_COLORS.length],
      dashLen,
      offset,
    };
  });

  const active = hoverIdx !== null ? segments[hoverIdx] : null;

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-[148px] w-[148px]">
        <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90 h-full w-full">
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth={strokeW}
          />
          {segments.map((seg, idx) => (
            <circle
              key={seg.method}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth={hoverIdx === idx ? strokeW + 4 : strokeW}
              strokeDasharray={`${seg.dashLen} ${circ}`}
              strokeDashoffset={seg.offset}
              className="transition-all duration-150 cursor-pointer"
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {active ? active.label : "Total"}
          </span>
          <span className="text-sm font-bold text-slate-900 tabular-nums leading-tight">
            {formatINRCompact(active ? active.amount : totalAmount)}
          </span>
          {active && (
            <span className="text-[10px] font-medium text-slate-500">
              {active.percent}%
            </span>
          )}
        </div>
      </div>

      <div className="w-full space-y-1.5">
        {segments.map((seg, idx) => (
          <div
            key={seg.method}
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
            className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition cursor-pointer ${
              hoverIdx === idx ? "bg-slate-100" : "hover:bg-slate-50"
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: seg.color }}
              />
              <span className="font-medium text-slate-700 truncate">
                {seg.label}
              </span>
              <span className="text-[10px] text-slate-400">({seg.count})</span>
            </span>
            <span className="tabular-nums font-semibold text-slate-900 shrink-0">
              {formatINR(seg.amount)}{" "}
              <span className="text-[10px] font-normal text-slate-500">
                {seg.percent}%
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdmissionsFunnelChart({
  funnel,
}: {
  funnel: {
    totalLeads: number;
    websiteRegistrations: number;
    onlineApplications: number;
    confirmedStudents: number;
  };
}) {
  const steps = [
    { label: "Total Leads", value: funnel.totalLeads, color: "bg-blue-500" },
    {
      label: "Website Registrations",
      value: funnel.websiteRegistrations,
      color: "bg-cyan-500",
    },
    {
      label: "Online Applications",
      value: funnel.onlineApplications,
      color: "bg-indigo-500",
    },
    {
      label: "Confirmed Students",
      value: funnel.confirmedStudents,
      color: "bg-emerald-500",
    },
  ];
  const maxVal = Math.max(1, ...steps.map((s) => s.value));

  return (
    <div className="space-y-3 py-1">
      {steps.map((s, idx) => {
        const widthPct = s.value > 0 ? Math.max(8, Math.round((s.value / maxVal) * 100)) : 4;
        const prev = idx > 0 ? steps[idx - 1].value : null;
        const conv =
          prev && prev > 0 ? Math.round((s.value / prev) * 100) : null;
        return (
          <div key={s.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700">{s.label}</span>
              <span className="flex items-center gap-2 tabular-nums">
                {conv !== null && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    {conv}% step
                  </span>
                )}
                <strong className="text-slate-900">{s.value}</strong>
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full ${s.color} transition-all duration-300`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <span>Lead → Confirmed Conversion</span>
        <strong className="text-emerald-700 tabular-nums">
          {funnel.totalLeads > 0
            ? `${Math.round((funnel.confirmedStudents / funnel.totalLeads) * 1000) / 10}%`
            : "0%"}
        </strong>
      </div>
    </div>
  );
}
