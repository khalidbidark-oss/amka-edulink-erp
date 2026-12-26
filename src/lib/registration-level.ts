export type ProgramCategory = "BACHELOR" | "MASTER";

/**
 * Reliable Master/PG vs Bachelor/UG detection from DB Course.level + course name fallback.
 * - Courses matching PG level OR M.Sc / MSc / MPT / M.Pharm / Master / PG / Post Graduate / MD / MS
 *   -> MASTER ("Master's / PG")
 * - All other Bachelor / UG / Diploma courses (B.Sc, BPT, Bachelor, GNM, D-Pharm, BAMS, etc.)
 *   -> BACHELOR ("Bachelor's / UG")
 */
export function detectProgramCategory(
  courseName: string | null | undefined,
  courseLevel?: string | null
): ProgramCategory {
  if (String(courseLevel ?? "").trim().toUpperCase() === "PG") {
    return "MASTER";
  }
  const name = String(courseName ?? "").trim();
  const masterRegex =
    /(?:^|[\s(/.,-])(?:m\.?\s*sc\.?|msc|mpt|m\.?\s*pharm\.?|mpharm|master(?:'?s)?|pg|post\s*graduate|m\.?d\.?|m\.?s\.?|m\.?\s*tech|mba|mca)(?=[\s)/.,-]|$)/i;
  if (masterRegex.test(name)) {
    return "MASTER";
  }
  return "BACHELOR";
}

export function getProgramCategoryLabel(category: ProgramCategory): string {
  return category === "MASTER" ? "Master's / PG" : "Bachelor's / UG";
}

export function getDocumentsChecklistForCourse(category: ProgramCategory): {
  title: string;
  items: string[];
} {
  if (category === "MASTER") {
    return {
      title: "Mandatory Original Documents Required for Master's Admission:",
      items: [
        "10th Marks Card (Original)",
        "12th / PUC Marks Card (Original)",
        "12th Transfer Certificate — TC (Original)",
        "Bachelor's Degree — ALL Originals (All Year/Semester Marks Cards, Degree / Provisional Degree Certificate, Transfer/Migration Certificate & Registration Certificate)",
        "Aadhaar Card (Original + Photocopy)",
        "Recent Passport-Size Photographs",
      ],
    };
  }
  return {
    title: "Mandatory Original Documents Required for Bachelor's Admission:",
    items: [
      "10th Marks Card (Original)",
      "12th / PUC Marks Card (Original)",
      "12th Transfer Certificate — TC (Original)",
      "Aadhaar Card (Original + Photocopy)",
      "Recent Passport-Size Photographs",
    ],
  };
}
