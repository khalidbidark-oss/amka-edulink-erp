import { db } from "@/lib/db";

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

export interface PublicCatalogData {
  colleges: PublicCollegeItem[];
  courses: PublicCourseItem[];
  stats: {
    collegesCount: number;
    coursesCount: number;
    universitiesCount: number;
  };
}

/**
 * Safe read-only query exposing ONLY public college, university, and course fields.
 * Never returns student, staff, lead, fee payment, or internal records.
 */
export async function getPublicCatalog(): Promise<PublicCatalogData> {
  try {
    const [collegesRaw, universitiesCount] = await Promise.all([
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
    ]);

    const allCourses: PublicCourseItem[] = [];
    const colleges: PublicCollegeItem[] = collegesRaw.map((col) => {
      const mappedCourses: PublicCourseItem[] = col.courses.map((c) => ({
        ...c,
        collegeName: col.name,
        collegeCode: col.code,
        collegeCity: col.city,
        collegeState: col.state,
        universityName: col.university.name,
      }));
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

    return {
      colleges,
      courses: allCourses,
      stats: {
        collegesCount: colleges.length,
        coursesCount: allCourses.length,
        universitiesCount,
      },
    };
  } catch (err) {
    console.error("[Public Catalog Error]", err);
    return {
      colleges: [],
      courses: [],
      stats: {
        collegesCount: 0,
        coursesCount: 0,
        universitiesCount: 0,
      },
    };
  }
}
