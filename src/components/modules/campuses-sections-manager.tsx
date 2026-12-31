"use client";

import * as React from "react";
import { Building2, Layers, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/inputs";
import {
  AcademicCascadeSelector,
  type AcademicCascadeValue,
} from "@/components/shared/AcademicCascadeSelector";

interface CollegeOption {
  id: string;
  name: string;
  code: string;
}

interface CampusRow {
  id: string;
  collegeId: string;
  code: string;
  name: string;
  city: string | null;
  isMainCampus: boolean;
  college?: { id: string; name: string; code: string };
}

interface SemesterRow {
  id: string;
  collegeId: string | null;
  semesterNumber: number;
  name: string;
}

interface SectionRow {
  id: string;
  collegeId: string;
  name: string;
  capacity: number | null;
  campus?: { id: string; name: string } | null;
  semester?: { id: string; name: string } | null;
}

export function CampusesSectionsManager({
  colleges,
  canWrite,
}: {
  colleges: CollegeOption[];
  canWrite: boolean;
}) {
  const [campuses, setCampuses] = React.useState<CampusRow[]>([]);
  const [semesters, setSemesters] = React.useState<SemesterRow[]>([]);
  const [sections, setSections] = React.useState<SectionRow[]>([]);
  const [selectedCollegeId, setSelectedCollegeId] = React.useState("");

  // Quick Add Campus
  const [campusCode, setCampusCode] = React.useState("");
  const [campusName, setCampusName] = React.useState("");
  const [campusCity, setCampusCity] = React.useState("");

  // Quick Add Semester
  const [semNum, setSemNum] = React.useState("1");
  const [semName, setSemName] = React.useState("");

  // Quick Add Section
  const [secName, setSecName] = React.useState("");
  const [secCapacity, setSecCapacity] = React.useState("60");
  const [secCampusId, setSecCampusId] = React.useState("");
  const [secSemesterId, setSecSemesterId] = React.useState("");

  const loadData = React.useCallback(async () => {
    try {
      const qs = selectedCollegeId
        ? `?collegeId=${encodeURIComponent(selectedCollegeId)}`
        : "";
      const res = await fetch(`/api/campuses${qs}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setCampuses(data.campuses ?? []);
      setSemesters(data.semesters ?? []);
      setSections(data.sections ?? []);
    } catch {
      // Non-blocking
    }
  }, [selectedCollegeId]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  React.useEffect(() => {
    if (!selectedCollegeId && colleges.length > 0) {
      setSelectedCollegeId(colleges[0].id);
    }
  }, [colleges, selectedCollegeId]);

  async function addCampus(e: React.FormEvent) {
    e.preventDefault();
    const targetCollege = selectedCollegeId || colleges[0]?.id;
    if (!targetCollege) return;
    try {
      const res = await fetch("/api/campuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "campus",
          collegeId: targetCollege,
          code: campusCode,
          name: campusName,
          city: campusCity || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add campus");
      toast.success("Campus added");
      setCampusCode("");
      setCampusName("");
      setCampusCity("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function addSemester(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/campuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "semester",
          collegeId: selectedCollegeId || null,
          semesterNumber: Number(semNum),
          name: semName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add semester");
      toast.success("Semester added");
      setSemName("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function addSection(e: React.FormEvent) {
    e.preventDefault();
    const targetCollege = selectedCollegeId || colleges[0]?.id;
    if (!targetCollege) return;
    try {
      const res = await fetch("/api/campuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "section",
          collegeId: targetCollege,
          campusId: secCampusId || null,
          semesterId: secSemesterId || null,
          name: secName,
          capacity: secCapacity ? Number(secCapacity) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add section");
      toast.success("Section added");
      setSecName("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <Card className="p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Layers className="h-4 w-4 text-blue-700" />
            Multi-Campus, Semesters &amp; Sections Setup
          </h2>
          <p className="text-xs text-slate-500">
            Configure branch campuses, semesters, and classroom sections per college (synced to SSOT).
          </p>
        </div>
        <div className="w-72">
          <AcademicCascadeSelector
            value={{ collegeId: selectedCollegeId }}
            onChange={(next: AcademicCascadeValue) =>
              setSelectedCollegeId(next.collegeId || "")
            }
            showCollege={true}
            showCourse={false}
            showSession={false}
            showDepartment={false}
            showYear={false}
            showSubject={false}
            allowAllOption={false}
            gridClassName="grid grid-cols-1"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Campuses */}
        <div className="space-y-3 rounded-xl border border-slate-200 p-4 bg-slate-50/50">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-blue-700" />
              Campuses ({campuses.length})
            </h3>
          </div>
          {canWrite && (
            <form onSubmit={addCampus} className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <Input
                  placeholder="Code"
                  value={campusCode}
                  onChange={(e) => setCampusCode(e.target.value.toUpperCase())}
                  required
                />
                <Input
                  className="col-span-2"
                  placeholder="Campus Name"
                  value={campusName}
                  onChange={(e) => setCampusName(e.target.value)}
                  required
                />
              </div>
              <div className="flex gap-2">
                <Input
                  placeholder="City (optional)"
                  value={campusCity}
                  onChange={(e) => setCampusCity(e.target.value)}
                />
                <Button type="submit" size="sm">
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </form>
          )}
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {campuses.length === 0 ? (
              <p className="text-xs text-slate-400">No campuses configured yet.</p>
            ) : (
              campuses.map((cp) => (
                <div
                  key={cp.id}
                  className="flex items-center justify-between rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-xs"
                >
                  <span className="font-medium text-slate-800">
                    {cp.name} ({cp.code})
                  </span>
                  {cp.city && <Badge variant="default">{cp.city}</Badge>}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Semesters */}
        <div className="space-y-3 rounded-xl border border-slate-200 p-4 bg-slate-50/50">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Semesters ({semesters.length})
          </h3>
          {canWrite && (
            <form onSubmit={addSemester} className="flex gap-2">
              <Input
                type="number"
                min={1}
                max={16}
                className="w-16"
                value={semNum}
                onChange={(e) => setSemNum(e.target.value)}
                required
              />
              <Input
                placeholder="e.g. Semester 1"
                value={semName}
                onChange={(e) => setSemName(e.target.value)}
                required
              />
              <Button type="submit" size="sm">
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </form>
          )}
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {semesters.length === 0 ? (
              <p className="text-xs text-slate-400">No semesters added yet.</p>
            ) : (
              semesters.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-xs"
                >
                  <span className="font-medium text-slate-800">{s.name}</span>
                  <Badge variant="info">Sem #{s.semesterNumber}</Badge>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Sections */}
        <div className="space-y-3 rounded-xl border border-slate-200 p-4 bg-slate-50/50">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Sections ({sections.length})
          </h3>
          {canWrite && (
            <form onSubmit={addSection} className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Select
                  value={secCampusId}
                  onChange={(e) => setSecCampusId(e.target.value)}
                >
                  <option value="">Any Campus</option>
                  {campuses.map((cp) => (
                    <option key={cp.id} value={cp.id}>
                      {cp.name}
                    </option>
                  ))}
                </Select>
                <Select
                  value={secSemesterId}
                  onChange={(e) => setSecSemesterId(e.target.value)}
                >
                  <option value="">Any Semester</option>
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex gap-2">
                <Input
                  placeholder="Section A"
                  value={secName}
                  onChange={(e) => setSecName(e.target.value)}
                  required
                />
                <Input
                  type="number"
                  className="w-20"
                  placeholder="Cap"
                  value={secCapacity}
                  onChange={(e) => setSecCapacity(e.target.value)}
                />
                <Button type="submit" size="sm">
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </form>
          )}
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {sections.length === 0 ? (
              <p className="text-xs text-slate-400">No sections added yet.</p>
            ) : (
              sections.map((sec) => (
                <div
                  key={sec.id}
                  className="flex items-center justify-between rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-xs"
                >
                  <span className="font-medium text-slate-800">
                    {sec.name}
                    {sec.campus?.name ? ` · ${sec.campus.name}` : ""}
                  </span>
                  {sec.capacity && <Badge variant="default">Cap: {sec.capacity}</Badge>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
