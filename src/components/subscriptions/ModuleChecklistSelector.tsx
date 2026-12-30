"use client";

import * as React from "react";
import { CheckSquare, Square } from "lucide-react";
import {
  ALL_COLLEGE_MODULE_KEYS,
  COLLEGE_MODULES,
  COLLEGE_MODULE_CATEGORIES,
  type CollegeModuleCategory,
} from "@/lib/college-modules";
import { cn } from "@/lib/utils";

interface ModuleChecklistSelectorProps {
  value: string[];
  onChange: (nextKeys: string[]) => void;
  disabled?: boolean;
}

export function ModuleChecklistSelector({
  value,
  onChange,
  disabled = false,
}: ModuleChecklistSelectorProps) {
  const selectedSet = React.useMemo(() => new Set(value), [value]);

  function toggleKey(key: string) {
    if (disabled) return;
    const next = new Set(selectedSet);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onChange(Array.from(next));
  }

  function setCategoryAll(category: CollegeModuleCategory, checked: boolean) {
    if (disabled) return;
    const categoryKeys = COLLEGE_MODULES.filter((m) => m.category === category).map((m) => m.key);
    const next = new Set(selectedSet);
    for (const k of categoryKeys) {
      if (checked) next.add(k);
      else next.delete(k);
    }
    onChange(Array.from(next));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <span className="text-xs font-semibold text-slate-700">
          {selectedSet.size} of {ALL_COLLEGE_MODULE_KEYS.length} Modules Enabled
        </span>
        {!disabled && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChange([...ALL_COLLEGE_MODULE_KEYS])}
              className="rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 cursor-pointer"
            >
              Tick All Modules
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Untick All
            </button>
          </div>
        )}
      </div>

      <div className="space-y-4">
        {COLLEGE_MODULE_CATEGORIES.map((category) => {
          const items = COLLEGE_MODULES.filter((m) => m.category === category);
          const selectedInCat = items.filter((m) => selectedSet.has(m.key)).length;
          return (
            <div
              key={category}
              className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {category}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {selectedInCat}/{items.length}
                  </span>
                </div>
                {!disabled && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setCategoryAll(category, true)}
                      className="font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      Tick All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setCategoryAll(category, false)}
                      className="font-semibold text-slate-500 hover:underline cursor-pointer"
                    >
                      Untick All
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {items.map((mod) => {
                  const checked = selectedSet.has(mod.key);
                  return (
                    <button
                      key={mod.key}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleKey(mod.key)}
                      className={cn(
                        "flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors",
                        checked
                          ? "border-blue-300 bg-blue-50/70 text-slate-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                        disabled ? "opacity-70 cursor-default" : "cursor-pointer"
                      )}
                    >
                      {checked ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-blue-700 mt-0.5" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-slate-400 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold leading-tight">{mod.label}</p>
                        <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                          {mod.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
