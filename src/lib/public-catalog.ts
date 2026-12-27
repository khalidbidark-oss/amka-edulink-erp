import { db } from "@/lib/db";
import { getPublicSiteSettings, type PublicSiteSettings } from "@/lib/site-settings";

export interface PublicCourseItem {
  id: string;
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  collegeCity: string;
  collegeState: string;
  universityName: string;
  department: string;
  code: string;
  name: string;
  level: "UG" | "PG" | "DIPLOMA" | "CERTIFICATE";
  durationMonths: number;
  totalSeats: number;
  eligibility: string;
  description: string | null;
}

/**
 * Public course item with ALL college names/mappings stripped,
 * deduplicated case-insensitively by course name.
 */
export interface PublicUniqueCourseItem {
  id: string;
  name: string;
  department: string;
  level: "UG" | "PG" | "DIPLOMA" | "CERTIFICATE";
  durationMonths: number;
  durationLabel?: string;
  eligibility: string;
  description: string | null;
}

export interface PublicCollegeItem {
  id: string;
  name: string;
  code: string;
  slug: string;
  address: string | null;
  city: string;
  state: string;
  pincode: string | null;
  contactEmail: string;
  contactPhone: string;
  website: string | null;
  university: {
    name: string;
    code: string;
    city: string | null;
    state: string;
    website: string | null;
  };
  courses: PublicCourseItem[];
}

export interface PublicGalleryItem {
  id: string;
  title: string;
  caption: string | null;
  category: "COLLEGE_PHOTO" | "PROGRAM_PHOTO";
  eventDate: string | null;
  collegeId: string | null;
  collegeName: string | null;
  collegeCode: string | null;
  imageUrl: string;
}

export interface PublicFacultyItem {
  id: string;
  salutation: string | null;
  fullName: string;
  category: "TEACHING" | "EXTERNAL_VISITING" | "NON_TEACHING";
  designation: string;
  department: string;
  qualification: string | null;
  specialization: string | null;
  experienceYears: number | null;
  bio: string | null;
  displayOrder: number;
  collegeId: string | null;
  collegeName: string;
  collegeCode: string;
  photoUrl: string | null;
}

export interface PublicCatalogData {
  colleges: PublicCollegeItem[];
  courses: PublicCourseItem[];
  /** Deduplicated active courses (NO college names or codes exposed) */
  uniqueCourses: PublicUniqueCourseItem[];
  gallery: PublicGalleryItem[];
  faculty: PublicFacultyItem[];
  customLogoUrl: string | null;
  siteSettings: PublicSiteSettings;
  stats: {
    collegesCount: number;
    coursesCount: number;
    universitiesCount: number;
    galleryCount: number;
    facultyCount: number;
    studentsCount: number;
  };
}

/**
 * Deduplicates active courses by course name (case-insensitive) and removes
 * all college names, codes, and university references.
 */
export async function getPublicUniqueCourses(): Promise<PublicUniqueCourseItem[]> {
  try {
    const masters = await db.masterCourse.findMany({
      where: { isActive: true },
      orderBy: [{ name: "asc" }],
      select: {
        id: true,
        name: true,
        department: true,
        level: true,
        totalMonths: true,
        durationLabel: true,
        eligibility: true,
        description: true,
      },
    });
    if (masters.length > 0) {
      return masters.map((m) => ({
        id: m.id,
        name: m.name.trim(),
        department: m.department,
        level: m.level,
        durationMonths: m.totalMonths,
        durationLabel: m.durationLabel,
        eligibility: m.eligibility,
        description: m.description,
      }));
    }

    const raw = await db.course.findMany({
      where: {
        isActive: true,
        college: { isActive: true },
      },
      orderBy: [{ name: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        department: true,
        level: true,
        durationMonths: true,
        eligibility: true,
        description: true,
      },
    });

    const seen = new Set<string>();
    const unique: PublicUniqueCourseItem[] = [];
    for (const c of raw) {
      const key = c.name.trim().toLowerCase().replace(/\s+/g, " ");
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push({
        id: c.id,
        name: c.name.trim(),
        department: c.department,
        level: c.level,
        durationMonths: c.durationMonths,
        eligibility: c.eligibility,
        description: c.description,
      });
    }
    return unique;
  } catch (err) {
    console.error("[Public Unique Courses Error]", err);
    return [];
  }
}

/**
 * Safe read-only query exposing ONLY public college, university, course,
 * published gallery, and optional custom logo info. NO row limits!
 * Never returns student, staff, lead, Aadhaar, fee payment, or internal data.
 */
export async function getPublicCatalog(): Promise<PublicCatalogData> {
  try {
    const [collegesRaw, universitiesCount, galleryRaw, siteSettings, masterUniqueCourses, facultyRaw, studentsCount] = await Promise.all([
      db.college.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          code: true,
          slug: true,
          address: true,
          city: true,
          state: true,
          pincode: true,
          contactEmail: true,
          contactPhone: true,
          website: true,
          university: {
            select: {
              name: true,
              code: true,
              city: true,
              state: true,
              website: true,
            },
          },
          courses: {
            where: { isActive: true },
            orderBy: [{ level: "asc" }, { name: "asc" }],
            select: {
              id: true,
              collegeId: true,
              department: true,
              code: true,
              name: true,
              level: true,
              durationMonths: true,
              totalSeats: true,
              eligibility: true,
              description: true,
            },
          },
        },
      }),
      db.university.count({ where: { isActive: true } }),
      db.galleryPhoto
        .findMany({
          where: { isPublished: true },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            title: true,
            caption: true,
            category: true,
            eventDate: true,
            collegeId: true,
            college: { select: { name: true, code: true } },
          },
        })
        .catch(() => []),
      getPublicSiteSettings(),
      getPublicUniqueCourses(),
      db.staffProfile
        .findMany({
          where: {
            status: "ACTIVE",
            showOnWebsite: true,
            isActive: true,
          },
          orderBy: [{ displayOrder: "asc" }, { fullName: "asc" }],
          select: {
            id: true,
            salutation: true,
            fullName: true,
            facultyCategory: true,
            designation: true,
            department: true,
            qualification: true,
            specialization: true,
            experienceYears: true,
            bio: true,
            displayOrder: true,
            photoKey: true,
            updatedAt: true,
            college: { select: { id: true, name: true, code: true } },
          },
        })
        .catch(() => []),
      db.student.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    ]);

    const allCourses: PublicCourseItem[] = [];
    const seenCourseNames = new Set<string>();
    const uniqueCourses: PublicUniqueCourseItem[] = masterUniqueCourses;

    const colleges: PublicCollegeItem[] = collegesRaw.map((col) => {
      const mappedCourses: PublicCourseItem[] = col.courses.map((c) => {
        if (masterUniqueCourses.length === 0) {
          const key = c.name.trim().toLowerCase().replace(/\s+/g, " ");
          if (!seenCourseNames.has(key)) {
            seenCourseNames.add(key);
            uniqueCourses.push({
              id: c.id,
              name: c.name.trim(),
              department: c.department,
              level: c.level,
              durationMonths: c.durationMonths,
              eligibility: c.eligibility,
              description: c.description,
            });
          }
        }
        return {
          ...c,
          collegeName: col.name,
          collegeCode: col.code,
          collegeCity: col.city,
          collegeState: col.state,
          universityName: col.university.name,
        };
      });
      allCourses.push(...mappedCourses);
      return {
        id: col.id,
        name: col.name,
        code: col.code,
        slug: col.slug,
        address: col.address,
        city: col.city,
        state: col.state,
        pincode: col.pincode,
        contactEmail: col.contactEmail,
        contactPhone: col.contactPhone,
        website: col.website,
        university: col.university,
        courses: mappedCourses,
      };
    });

    uniqueCourses.sort((a, b) => a.name.localeCompare(b.name));

    const gallery: PublicGalleryItem[] = galleryRaw.map((g) => ({
      id: g.id,
      title: g.title,
      caption: g.caption,
      category: g.category,
      eventDate: g.eventDate ? g.eventDate.toISOString().slice(0, 10) : null,
      collegeId: g.collegeId,
      collegeName: g.college?.name ?? null,
      collegeCode: g.college?.code ?? null,
      imageUrl: `/api/public/media/${g.id}`,
    }));

    const faculty: PublicFacultyItem[] = facultyRaw.map((f) => ({
      id: f.id,
      salutation: f.salutation,
      fullName: f.fullName,
      category: f.facultyCategory,
      designation: f.designation,
      department: f.department,
      qualification: f.qualification,
      specialization: f.specialization,
      experienceYears: f.experienceYears !== null ? Number(f.experienceYears) : null,
      bio: f.bio,
      displayOrder: f.displayOrder,
      collegeId: f.college?.id ?? null,
      collegeName: f.college?.name ?? "AMKA EduLink (All Colleges)",
      collegeCode: f.college?.code ?? "AMKA",
      photoUrl: f.photoKey ? `/api/faculty/${f.id}/photo?v=${f.updatedAt.getTime()}` : null,
    }));

    return {
      colleges,
      courses: allCourses,
      uniqueCourses,
      gallery,
      faculty,
      customLogoUrl: siteSettings.logoLightUrl,
      siteSettings,
      stats: {
        collegesCount: colleges.length,
        coursesCount: uniqueCourses.length,
        universitiesCount,
        galleryCount: gallery.length,
        facultyCount: faculty.length,
        studentsCount,
      },
    };
  } catch (err) {
    console.error("[Public Catalog Error]", err);
    const fallbackSettings = await getPublicSiteSettings();
    return {
      colleges: [],
      courses: [],
      uniqueCourses: [],
      gallery: [],
      faculty: [],
      customLogoUrl: fallbackSettings.logoLightUrl,
      siteSettings: fallbackSettings,
      stats: {
        collegesCount: 0,
        coursesCount: 0,
        universitiesCount: 0,
        galleryCount: 0,
        facultyCount: 0,
        studentsCount: 0,
      },
    };
  }
}
