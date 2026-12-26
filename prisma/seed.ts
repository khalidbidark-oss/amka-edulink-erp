import {
  PrismaClient,
  CourseLevel,
  UserRole,
  LeadSource,
  LeadStatus,
  ApplicationStatus,
  DocumentType,
  VerificationStatus,
  CommissionCalcType,
  CommissionEntryType,
  CommissionStatus,
  InstallmentStatus,
  PaymentMethod,
  PaymentStatus,
  AccountBookType,
  LedgerDirection,
  AttendanceStatus,
  IdCardHolderType,
  ExamResultStatus,
  BookCopyStatus,
  HostelType,
  PayrollStatus,
  WhatsAppEventType,
  WhatsAppMessageStatus,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";

const prisma = new PrismaClient();

function encryptSeedAadhaar(aadhaar: string): string {
  const hex = process.env.ENCRYPTION_KEY;
  const key =
    hex && hex.length === 64
      ? Buffer.from(hex, "hex")
      : crypto
          .createHash("sha256")
          .update(process.env.SESSION_SECRET ?? "amka-edulink-dev-encryption-key")
          .digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(aadhaar, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

async function main() {
  console.log("Seeding Amka EduLink Phase 1 + Phase 2 database...");

  const demoPasswordHash = await bcrypt.hash("Amka@1234", 12);

  // 1. Universities
  const makaut = await prisma.university.upsert({
    where: { code: "MAKAUT" },
    update: {},
    create: {
      name: "Maulana Abul Kalam Azad University of Technology",
      code: "MAKAUT",
      city: "Kolkata",
      state: "West Bengal",
      website: "https://makautwb.ac.in",
    },
  });

  const aktu = await prisma.university.upsert({
    where: { code: "AKTU" },
    update: {},
    create: {
      name: "Dr. A.P.J. Abdul Kalam Technical University",
      code: "AKTU",
      city: "Lucknow",
      state: "Uttar Pradesh",
      website: "https://aktu.ac.in",
    },
  });

  // 2. Two Separate Colleges
  const aitm = await prisma.college.upsert({
    where: { code: "AITM" },
    update: {},
    create: {
      universityId: makaut.id,
      name: "Amka Institute of Technology & Management",
      code: "AITM",
      slug: "amka-institute-technology-management",
      address: "Sector V, Salt Lake Electronics Complex",
      city: "Kolkata",
      state: "West Bengal",
      pincode: "700091",
      contactEmail: "info@aitm.amkaedulink.in",
      contactPhone: "+91 9830011223",
      website: "https://aitm.amkaedulink.in",
    },
  });

  const gvcsc = await prisma.college.upsert({
    where: { code: "GVCSC" },
    update: {},
    create: {
      universityId: aktu.id,
      name: "Green Valley College of Science & Commerce",
      code: "GVCSC",
      slug: "green-valley-college-science-commerce",
      address: "Gomti Nagar Extension, Phase 2",
      city: "Lucknow",
      state: "Uttar Pradesh",
      pincode: "226010",
      contactEmail: "info@gvcsc.amkaedulink.in",
      contactPhone: "+91 9415022334",
      website: "https://gvcsc.amkaedulink.in",
    },
  });

  // 3. Academic Sessions
  const aitmPrevSession = await prisma.academicSession.upsert({
    where: { collegeId_label: { collegeId: aitm.id, label: "2025-26" } },
    update: {},
    create: {
      collegeId: aitm.id,
      label: "2025-26",
      startDate: new Date("2025-07-01"),
      endDate: new Date("2026-06-30"),
      isCurrent: false,
    },
  });

  const aitmSession = await prisma.academicSession.upsert({
    where: { collegeId_label: { collegeId: aitm.id, label: "2026-27" } },
    update: {},
    create: {
      collegeId: aitm.id,
      label: "2026-27",
      startDate: new Date("2026-07-01"),
      endDate: new Date("2027-06-30"),
      isCurrent: true,
    },
  });

  const gvcscSession = await prisma.academicSession.upsert({
    where: { collegeId_label: { collegeId: gvcsc.id, label: "2026-27" } },
    update: {},
    create: {
      collegeId: gvcsc.id,
      label: "2026-27",
      startDate: new Date("2026-07-15"),
      endDate: new Date("2027-06-30"),
      isCurrent: true,
    },
  });

  // 4. Courses
  const [bca, bba, mca] = await Promise.all([
    prisma.course.upsert({
      where: { collegeId_code: { collegeId: aitm.id, code: "BCA" } },
      update: {},
      create: {
        collegeId: aitm.id,
        universityId: makaut.id,
        department: "Computer Applications",
        code: "BCA",
        name: "Bachelor of Computer Applications",
        level: CourseLevel.UG,
        durationMonths: 36,
        totalSeats: 120,
        filledSeats: 48,
        eligibility: "10+2 with Mathematics / Computer Application (min 50%)",
        description: "Full-time 3-year undergraduate program covering software engineering, databases, and web technologies.",
      },
    }),
    prisma.course.upsert({
      where: { collegeId_code: { collegeId: aitm.id, code: "BBA" } },
      update: {},
      create: {
        collegeId: aitm.id,
        universityId: makaut.id,
        department: "Management",
        code: "BBA",
        name: "Bachelor of Business Administration",
        level: CourseLevel.UG,
        durationMonths: 36,
        totalSeats: 90,
        filledSeats: 36,
        eligibility: "10+2 in any stream from a recognized board (min 45%)",
        description: "Industry-aligned management curriculum covering finance, HR, marketing, and operations.",
      },
    }),
    prisma.course.upsert({
      where: { collegeId_code: { collegeId: aitm.id, code: "MCA" } },
      update: {},
      create: {
        collegeId: aitm.id,
        universityId: makaut.id,
        department: "Computer Applications",
        code: "MCA",
        name: "Master of Computer Applications",
        level: CourseLevel.PG,
        durationMonths: 24,
        totalSeats: 60,
        filledSeats: 22,
        eligibility: "Graduation with Mathematics at 10+2 or UG level (min 50%)",
        description: "Postgraduate computing program with cloud, AI, and enterprise software specialization.",
      },
    }),
  ]);

  const [bcomH, bscCs] = await Promise.all([
    prisma.course.upsert({
      where: { collegeId_code: { collegeId: gvcsc.id, code: "BCOM-H" } },
      update: {},
      create: {
        collegeId: gvcsc.id,
        universityId: aktu.id,
        department: "Commerce",
        code: "BCOM-H",
        name: "B.Com (Honours)",
        level: CourseLevel.UG,
        durationMonths: 36,
        totalSeats: 150,
        filledSeats: 64,
        eligibility: "10+2 with Commerce or Mathematics (min 50%)",
        description: "Honours commerce program focused on corporate accounting, taxation, and auditing.",
      },
    }),
    prisma.course.upsert({
      where: { collegeId_code: { collegeId: gvcsc.id, code: "BSC-CS" } },
      update: {},
      create: {
        collegeId: gvcsc.id,
        universityId: aktu.id,
        department: "Computer Science",
        code: "BSC-CS",
        name: "B.Sc Computer Science",
        level: CourseLevel.UG,
        durationMonths: 36,
        totalSeats: 80,
        filledSeats: 31,
        eligibility: "10+2 with Physics, Chemistry, Mathematics (min 50%)",
        description: "Foundational computer science degree covering algorithms, networking, and data science.",
      },
    }),
  ]);

  // 5. Fee Structures
  await prisma.feeStructure.upsert({
    where: {
      collegeId_courseId_sessionId: { collegeId: aitm.id, courseId: bca.id, sessionId: aitmSession.id },
    },
    update: {},
    create: {
      collegeId: aitm.id,
      courseId: bca.id,
      sessionId: aitmSession.id,
      title: "BCA Annual Fee Plan (2026-27)",
      totalAmount: 78500,
      installmentsCount: 2,
      breakdown: [
        { head: "Admission Fee", amount: 10000, frequency: "ONE_TIME" },
        { head: "Tuition Fee", amount: 56000, frequency: "ANNUAL" },
        { head: "Computer Lab Fee", amount: 6500, frequency: "ANNUAL" },
        { head: "Library & Exam Fee", amount: 6000, frequency: "ANNUAL" },
      ],
      notes: "Payable in 2 semester-wise installments.",
    },
  });

  await prisma.feeStructure.upsert({
    where: {
      collegeId_courseId_sessionId: { collegeId: aitm.id, courseId: bba.id, sessionId: aitmSession.id },
    },
    update: {},
    create: {
      collegeId: aitm.id,
      courseId: bba.id,
      sessionId: aitmSession.id,
      title: "BBA Annual Fee Plan (2026-27)",
      totalAmount: 72000,
      installmentsCount: 2,
      breakdown: [
        { head: "Admission Fee", amount: 10000, frequency: "ONE_TIME" },
        { head: "Tuition Fee", amount: 52000, frequency: "ANNUAL" },
        { head: "Activity & Seminar Fee", amount: 5000, frequency: "ANNUAL" },
        { head: "Library Fee", amount: 5000, frequency: "ANNUAL" },
      ],
    },
  });

  await prisma.feeStructure.upsert({
    where: {
      collegeId_courseId_sessionId: { collegeId: aitm.id, courseId: mca.id, sessionId: aitmSession.id },
    },
    update: {},
    create: {
      collegeId: aitm.id,
      courseId: mca.id,
      sessionId: aitmSession.id,
      title: "MCA Annual Fee Plan (2026-27)",
      totalAmount: 108000,
      installmentsCount: 2,
      breakdown: [
        { head: "Admission Fee", amount: 12000, frequency: "ONE_TIME" },
        { head: "Tuition Fee", amount: 80000, frequency: "ANNUAL" },
        { head: "Lab & Cloud Credits", amount: 10000, frequency: "ANNUAL" },
        { head: "Examination Fee", amount: 6000, frequency: "ANNUAL" },
      ],
    },
  });

  await prisma.feeStructure.upsert({
    where: {
      collegeId_courseId_sessionId: { collegeId: aitm.id, courseId: bca.id, sessionId: aitmPrevSession.id },
    },
    update: {},
    create: {
      collegeId: aitm.id,
      courseId: bca.id,
      sessionId: aitmPrevSession.id,
      title: "BCA Annual Fee Plan (2025-26)",
      totalAmount: 72000,
      installmentsCount: 2,
      breakdown: [
        { head: "Admission Fee", amount: 9000, frequency: "ONE_TIME" },
        { head: "Tuition Fee", amount: 52000, frequency: "ANNUAL" },
        { head: "Lab & Library Fee", amount: 11000, frequency: "ANNUAL" },
      ],
      isActive: false,
    },
  });

  await prisma.feeStructure.upsert({
    where: {
      collegeId_courseId_sessionId: { collegeId: gvcsc.id, courseId: bcomH.id, sessionId: gvcscSession.id },
    },
    update: {},
    create: {
      collegeId: gvcsc.id,
      courseId: bcomH.id,
      sessionId: gvcscSession.id,
      title: "B.Com (H) Annual Fee Plan (2026-27)",
      totalAmount: 48000,
      installmentsCount: 2,
      breakdown: [
        { head: "Registration Fee", amount: 5000, frequency: "ONE_TIME" },
        { head: "Tuition Fee", amount: 38000, frequency: "ANNUAL" },
        { head: "Exam & Library Fee", amount: 5000, frequency: "ANNUAL" },
      ],
    },
  });

  await prisma.feeStructure.upsert({
    where: {
      collegeId_courseId_sessionId: { collegeId: gvcsc.id, courseId: bscCs.id, sessionId: gvcscSession.id },
    },
    update: {},
    create: {
      collegeId: gvcsc.id,
      courseId: bscCs.id,
      sessionId: gvcscSession.id,
      title: "B.Sc CS Annual Fee Plan (2026-27)",
      totalAmount: 58000,
      installmentsCount: 2,
      breakdown: [
        { head: "Registration Fee", amount: 6000, frequency: "ONE_TIME" },
        { head: "Tuition Fee", amount: 44000, frequency: "ANNUAL" },
        { head: "Computer Lab Fee", amount: 8000, frequency: "ANNUAL" },
      ],
    },
  });

  // 6. Demo Users for ALL 9 Roles (+ 2nd Agent to test Agent A vs Agent B isolation)
  const demoUsers: Array<{
    email: string;
    fullName: string;
    phone: string;
    role: UserRole;
    collegeId: string | null;
    department?: string;
  }> = [
    { email: "superadmin@amkaedulink.in", fullName: "Md Khalid (Super Admin)", phone: "+91 9800000001", role: UserRole.SUPER_ADMIN, collegeId: null, department: "Consultancy HQ" },
    { email: "admin.aitm@amkaedulink.in", fullName: "Ananya Chatterjee", phone: "+91 9800000002", role: UserRole.COLLEGE_ADMIN, collegeId: aitm.id, department: "Administration" },
    { email: "admin.gvcsc@amkaedulink.in", fullName: "Rajesh Verma", phone: "+91 9800000003", role: UserRole.COLLEGE_ADMIN, collegeId: gvcsc.id, department: "Administration" },
    { email: "admission.aitm@amkaedulink.in", fullName: "Suman Das", phone: "+91 9800000004", role: UserRole.ADMISSION_STAFF, collegeId: aitm.id, department: "Admissions" },
    { email: "accounts.aitm@amkaedulink.in", fullName: "Vikram Sethi", phone: "+91 9800000005", role: UserRole.ACCOUNTANT, collegeId: aitm.id, department: "Accounts & Finance" },
    { email: "agent.ravi@amkaedulink.in", fullName: "Ravi Kumar (Agent)", phone: "+91 9800000006", role: UserRole.AGENT, collegeId: aitm.id, department: "Partner Network" },
    { email: "agent.meera@amkaedulink.in", fullName: "Meera Sharma (Agent)", phone: "+91 9800000012", role: UserRole.AGENT, collegeId: aitm.id, department: "Partner Network" },
    { email: "teacher.priya@amkaedulink.in", fullName: "Dr. Priya Nair", phone: "+91 9800000007", role: UserRole.TEACHER_STAFF, collegeId: aitm.id, department: "Computer Applications" },
    { email: "librarian.aitm@amkaedulink.in", fullName: "Manoj Tiwari", phone: "+91 9800000008", role: UserRole.LIBRARIAN, collegeId: aitm.id, department: "Central Library" },
    { email: "hostel.aitm@amkaedulink.in", fullName: "Deepak Mishra", phone: "+91 9800000009", role: UserRole.HOSTEL_TRANSPORT_MANAGER, collegeId: aitm.id, department: "Hostel & Transport" },
    { email: "student.arjun@amkaedulink.in", fullName: "Arjun Sen", phone: "+91 9800000010", role: UserRole.STUDENT, collegeId: aitm.id, department: "BCA" },
    { email: "student.neha@amkaedulink.in", fullName: "Neha Gupta", phone: "+91 9800000011", role: UserRole.STUDENT, collegeId: gvcsc.id, department: "B.Com (H)" },
  ];

  const createdUsers: Record<string, { id: string }> = {};
  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, role: u.role, collegeId: u.collegeId, department: u.department },
      create: {
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        passwordHash: demoPasswordHash,
        role: u.role,
        collegeId: u.collegeId,
        department: u.department,
      },
    });
    createdUsers[u.email] = { id: user.id };
  }

  // 7. Phase 2: Agent Profiles & College Assignments
  const raviProfile = await prisma.agentProfile.upsert({
    where: { userId: createdUsers["agent.ravi@amkaedulink.in"].id },
    update: {},
    create: {
      userId: createdUsers["agent.ravi@amkaedulink.in"].id,
      agentCode: "AGT-AITM-001",
      agencyName: "BrightPath Education Consultancy",
      city: "Kolkata",
      state: "West Bengal",
      panMasked: "ABCDE****F",
      bankAccountMasked: "XXXXXX4512",
    },
  });

  const meeraProfile = await prisma.agentProfile.upsert({
    where: { userId: createdUsers["agent.meera@amkaedulink.in"].id },
    update: {},
    create: {
      userId: createdUsers["agent.meera@amkaedulink.in"].id,
      agentCode: "AGT-AITM-002",
      agencyName: "Horizon Career Advisors",
      city: "Siliguri",
      state: "West Bengal",
      panMasked: "PQRST****K",
      bankAccountMasked: "XXXXXX8891",
    },
  });

  await prisma.agentCollege.upsert({
    where: { agentUserId_collegeId: { agentUserId: createdUsers["agent.ravi@amkaedulink.in"].id, collegeId: aitm.id } },
    update: {},
    create: { agentUserId: createdUsers["agent.ravi@amkaedulink.in"].id, collegeId: aitm.id, agentCode: "AGT-AITM-001" },
  });

  await prisma.agentCollege.upsert({
    where: { agentUserId_collegeId: { agentUserId: createdUsers["agent.meera@amkaedulink.in"].id, collegeId: aitm.id } },
    update: {},
    create: { agentUserId: createdUsers["agent.meera@amkaedulink.in"].id, collegeId: aitm.id, agentCode: "AGT-AITM-002" },
  });

  // 8. Phase 2: Commission Rules
  const existingRules = await prisma.commissionRule.count();
  if (existingRules === 0) {
    await prisma.commissionRule.createMany({
      data: [
        { collegeId: aitm.id, agentId: null, courseId: bca.id, label: "Default BCA Referral Bonus", calcType: CommissionCalcType.FIXED, value: 5000 },
        { collegeId: aitm.id, agentId: null, courseId: mca.id, label: "Default MCA Referral (8% of Fee)", calcType: CommissionCalcType.PERCENTAGE, value: 8 },
        { collegeId: aitm.id, agentId: raviProfile.id, courseId: bba.id, label: "BrightPath BBA Partner Slab", calcType: CommissionCalcType.FIXED, value: 6500 },
      ],
    });
  }

  // 9. Phase 2: Leads & Follow-ups (strictly scoped)
  const existingLeads = await prisma.lead.count();
  if (existingLeads === 0) {
    const l1 = await prisma.lead.create({
      data: {
        collegeId: aitm.id,
        courseId: bca.id,
        assignedUserId: createdUsers["admission.aitm@amkaedulink.in"].id,
        agentId: raviProfile.id,
        fullName: "Rohan Ghosh",
        phone: "+91 9831122334",
        email: "rohan.ghosh@example.com",
        city: "Howrah",
        state: "West Bengal",
        source: LeadSource.AGENT,
        status: LeadStatus.FOLLOW_UP,
        notes: "Interested in morning batch BCA. Wants installment option details.",
        nextFollowUpAt: new Date(Date.now() + 2 * 24 * 3600 * 1000),
      },
    });
    await prisma.leadFollowUp.create({
      data: {
        collegeId: aitm.id,
        leadId: l1.id,
        userId: createdUsers["admission.aitm@amkaedulink.in"].id,
        notes: "Explained fee structure and scholarship criteria over phone.",
        outcome: "Requested campus visit on Friday",
        scheduledAt: new Date(Date.now() + 2 * 24 * 3600 * 1000),
      },
    });

    await prisma.lead.createMany({
      data: [
        {
          collegeId: aitm.id,
          courseId: bba.id,
          agentId: meeraProfile.id,
          fullName: "Ishita Banerjee",
          phone: "+91 9832233445",
          email: "ishita.b@example.com",
          city: "Siliguri",
          state: "West Bengal",
          source: LeadSource.AGENT,
          status: LeadStatus.QUALIFIED,
          notes: "12th Commerce 84%. Strong candidate for BBA.",
        },
        {
          collegeId: aitm.id,
          courseId: mca.id,
          assignedUserId: createdUsers["admission.aitm@amkaedulink.in"].id,
          fullName: "Sourav Mukherjee",
          phone: "+91 9833344556",
          email: "sourav.m@example.com",
          city: "Kolkata",
          state: "West Bengal",
          source: LeadSource.WEBSITE,
          status: LeadStatus.NEW,
          notes: "Submitted enquiry from public portal.",
        },
        {
          collegeId: gvcsc.id,
          courseId: bcomH.id,
          fullName: "Ankit Saxena",
          phone: "+91 9415566778",
          email: "ankit.s@example.com",
          city: "Lucknow",
          state: "Uttar Pradesh",
          source: LeadSource.WALK_IN,
          status: LeadStatus.CONTACTED,
          notes: "Visited GVCSC admission desk with parents.",
        },
      ],
    });
  }

  // 10. Phase 2: Applications, Confirmed Students, Consent & Commission Ledger
  const arjunApp = await prisma.application.upsert({
    where: { collegeId_applicationNo: { collegeId: aitm.id, applicationNo: "AITM-APP-2026-0001" } },
    update: {},
    create: {
      collegeId: aitm.id,
      courseId: bca.id,
      sessionId: aitmSession.id,
      agentId: raviProfile.id,
      applicationNo: "AITM-APP-2026-0001",
      currentStep: 4,
      status: ApplicationStatus.CONFIRMED,
      applicantName: "Arjun Sen",
      email: "student.arjun@amkaedulink.in",
      phone: "+91 9800000010",
      dob: new Date("2007-04-12"),
      gender: "Male",
      guardianName: "Subrata Sen",
      address: "14B Park Street",
      city: "Kolkata",
      state: "West Bengal",
      pincode: "700016",
      category: "General",
      aadhaarEncrypted: encryptSeedAadhaar("452189347612"),
      aadhaarLast4: "7612",
      tenthBoard: "WBBSE",
      tenthPercent: 86.5,
      twelfthBoard: "WBCHSE",
      twelfthPercent: 88.2,
      meritScore: 87.69,
      meritRank: 1,
      consentAccepted: true,
      consentPolicyVer: "v1.0",
      consentAt: new Date(),
      whatsappOptIn: true,
      submittedAt: new Date(),
      confirmedAt: new Date(),
    },
  });

  const arjunStudent = await prisma.student.upsert({
    where: { collegeId_enrollmentNo: { collegeId: aitm.id, enrollmentNo: "AITM-2026-0001" } },
    update: { userId: createdUsers["student.arjun@amkaedulink.in"].id },
    create: {
      collegeId: aitm.id,
      userId: createdUsers["student.arjun@amkaedulink.in"].id,
      applicationId: arjunApp.id,
      courseId: bca.id,
      sessionId: aitmSession.id,
      agentId: raviProfile.id,
      enrollmentNo: "AITM-2026-0001",
      rollNo: "BCA2601",
      fullName: "Arjun Sen",
      email: "student.arjun@amkaedulink.in",
      phone: "+91 9800000010",
      dob: new Date("2007-04-12"),
      gender: "Male",
      guardianName: "Subrata Sen",
      city: "Kolkata",
      state: "West Bengal",
      aadhaarEncrypted: encryptSeedAadhaar("452189347612"),
      aadhaarLast4: "7612",
      whatsappOptIn: true,
    },
  });

  const nehaApp = await prisma.application.upsert({
    where: { collegeId_applicationNo: { collegeId: gvcsc.id, applicationNo: "GVCSC-APP-2026-0001" } },
    update: {},
    create: {
      collegeId: gvcsc.id,
      courseId: bcomH.id,
      sessionId: gvcscSession.id,
      applicationNo: "GVCSC-APP-2026-0001",
      currentStep: 4,
      status: ApplicationStatus.CONFIRMED,
      applicantName: "Neha Gupta",
      email: "student.neha@amkaedulink.in",
      phone: "+91 9800000011",
      dob: new Date("2007-09-21"),
      gender: "Female",
      guardianName: "Ramesh Gupta",
      city: "Lucknow",
      state: "Uttar Pradesh",
      category: "OBC",
      aadhaarEncrypted: encryptSeedAadhaar("678912345678"),
      aadhaarLast4: "5678",
      tenthBoard: "CBSE",
      tenthPercent: 89.0,
      twelfthBoard: "CBSE",
      twelfthPercent: 91.4,
      meritScore: 90.68,
      meritRank: 1,
      consentAccepted: true,
      consentPolicyVer: "v1.0",
      consentAt: new Date(),
      whatsappOptIn: true,
      submittedAt: new Date(),
      confirmedAt: new Date(),
    },
  });

  const nehaStudent = await prisma.student.upsert({
    where: { collegeId_enrollmentNo: { collegeId: gvcsc.id, enrollmentNo: "GVCSC-2026-0001" } },
    update: { userId: createdUsers["student.neha@amkaedulink.in"].id },
    create: {
      collegeId: gvcsc.id,
      userId: createdUsers["student.neha@amkaedulink.in"].id,
      applicationId: nehaApp.id,
      courseId: bcomH.id,
      sessionId: gvcscSession.id,
      enrollmentNo: "GVCSC-2026-0001",
      rollNo: "BCOM2601",
      fullName: "Neha Gupta",
      email: "student.neha@amkaedulink.in",
      phone: "+91 9800000011",
      city: "Lucknow",
      state: "Uttar Pradesh",
      aadhaarEncrypted: encryptSeedAadhaar("678912345678"),
      aadhaarLast4: "5678",
      whatsappOptIn: true,
    },
  });

  // Pending & Approved demo applications for verification workflow
  await prisma.application.upsert({
    where: { collegeId_applicationNo: { collegeId: aitm.id, applicationNo: "AITM-APP-2026-0002" } },
    update: {},
    create: {
      collegeId: aitm.id,
      courseId: bca.id,
      sessionId: aitmSession.id,
      agentId: meeraProfile.id,
      applicationNo: "AITM-APP-2026-0002",
      currentStep: 4,
      status: ApplicationStatus.SUBMITTED,
      applicantName: "Karan Roy",
      email: "karan.roy@example.com",
      phone: "+91 9834455667",
      gender: "Male",
      city: "Siliguri",
      state: "West Bengal",
      aadhaarEncrypted: encryptSeedAadhaar("998877665544"),
      aadhaarLast4: "5544",
      tenthBoard: "ICSE",
      tenthPercent: 79.5,
      twelfthBoard: "ISC",
      twelfthPercent: 82.0,
      meritScore: 81.25,
      consentAccepted: true,
      consentPolicyVer: "v1.0",
      consentAt: new Date(),
      submittedAt: new Date(),
    },
  });

  // Consent record for Arjun
  const existingConsents = await prisma.consentRecord.count();
  if (existingConsents === 0) {
    await prisma.consentRecord.create({
      data: {
        collegeId: aitm.id,
        studentId: arjunStudent.id,
        purpose: "ADMISSION_PROCESSING_AND_ACADEMIC_RECORDS",
        policyVersion: "v1.0",
        accepted: true,
        ipAddress: "127.0.0.1",
      },
    });
  }

  // Commission ledger sample for Ravi (payable + earned)
  const existingComm = await prisma.commissionLedger.count();
  if (existingComm === 0) {
    await prisma.commissionLedger.createMany({
      data: [
        {
          collegeId: aitm.id,
          agentId: raviProfile.id,
          applicationId: arjunApp.id,
          entryType: CommissionEntryType.EARNED,
          amount: 5000,
          status: CommissionStatus.PAYABLE,
          notes: "Auto-accrued commission for BCA admission (Arjun Sen)",
        },
        {
          collegeId: aitm.id,
          agentId: meeraProfile.id,
          entryType: CommissionEntryType.EARNED,
          amount: 6500,
          status: CommissionStatus.PAID,
          referenceNo: "NEFT-2026-88412",
          paidAt: new Date(),
          notes: "Prior quarter referral payout",
        },
      ],
    });
  }

  // Seed placeholder document metadata (if none)
  const existingDocs = await prisma.document.count();
  if (existingDocs === 0) {
    await prisma.document.create({
      data: {
        collegeId: aitm.id,
        applicationId: arjunApp.id,
        studentId: arjunStudent.id,
        docType: DocumentType.MARKSHEET_12TH,
        originalName: "arjun-12th-marksheet.pdf",
        storageDriver: "local",
        storageKey: `colleges/${aitm.id}/seed/placeholder-12th.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 245760,
        verificationStatus: VerificationStatus.APPROVED,
        verifiedById: createdUsers["admission.aitm@amkaedulink.in"].id,
        verifiedAt: new Date(),
      },
    });
  }

  // ============================================================
  // 11. Phase 3: Fee Heads, Assignments, Payments, Receipts & Accounts
  // ============================================================
  for (const [code, name, isRecurring] of [
    ["TUITION", "Tuition Fee", true],
    ["ADMISSION", "Admission Fee", false],
    ["LAB", "Computer Lab Fee", true],
    ["LIBRARY", "Library & Exam Fee", true],
    ["LATE_FINE", "Late Payment Fine", false],
  ] as const) {
    await prisma.feeHead.upsert({
      where: { collegeId_code: { collegeId: aitm.id, code } },
      update: {},
      create: { collegeId: aitm.id, code, name, isRecurring },
    });
  }

  // Cash & Bank Books (AITM + GVCSC)
  const aitmCash = await prisma.accountBook.upsert({
    where: { collegeId_name: { collegeId: aitm.id, name: "AITM Main Cash Book" } },
    update: {},
    create: { collegeId: aitm.id, name: "AITM Main Cash Book", bookType: AccountBookType.CASH, openingBalance: 50000, isDefault: true },
  });
  const aitmBank = await prisma.accountBook.upsert({
    where: { collegeId_name: { collegeId: aitm.id, name: "AITM HDFC Current A/c" } },
    update: {},
    create: { collegeId: aitm.id, name: "AITM HDFC Current A/c", bookType: AccountBookType.BANK, bankName: "HDFC Bank", accountNoMask: "XXXXXX7821", openingBalance: 250000, isDefault: true },
  });
  await prisma.accountBook.upsert({
    where: { collegeId_name: { collegeId: gvcsc.id, name: "GVCSC SBI Current A/c" } },
    update: {},
    create: { collegeId: gvcsc.id, name: "GVCSC SBI Current A/c", bookType: AccountBookType.BANK, bankName: "State Bank of India", accountNoMask: "XXXXXX4409", openingBalance: 180000, isDefault: true },
  });

  // Expense Categories
  const expUtils = await prisma.expenseCategory.upsert({
    where: { collegeId_name: { collegeId: aitm.id, name: "Electricity & Utilities" } },
    update: {},
    create: { collegeId: aitm.id, name: "Electricity & Utilities" },
  });
  await prisma.expenseCategory.upsert({
    where: { collegeId_name: { collegeId: aitm.id, name: "Marketing & Outreach" } },
    update: {},
    create: { collegeId: aitm.id, name: "Marketing & Outreach" },
  });

  // Student Fee Assignment for Arjun (AITM) — 1st installment PAID with Receipt, 2nd PENDING
  const existingArjunFee = await prisma.studentFeeAssignment.findFirst({ where: { studentId: arjunStudent.id } });
  if (!existingArjunFee) {
    const arjunAssign = await prisma.studentFeeAssignment.create({
      data: {
        collegeId: aitm.id,
        studentId: arjunStudent.id,
        title: "BCA Annual Fee (2026-27)",
        grossAmount: 78500,
        discountAmount: 3500,
        discountReason: "Merit Scholarship (87.69%)",
        netAmount: 75000,
        installments: {
          create: [
            {
              collegeId: aitm.id,
              installmentNo: 1,
              label: "Installment 1 of 2",
              dueDate: new Date("2026-08-15"),
              amountDue: 37500,
              amountPaid: 37500,
              status: InstallmentStatus.PAID,
            },
            {
              collegeId: aitm.id,
              installmentNo: 2,
              label: "Installment 2 of 2",
              dueDate: new Date("2027-01-15"),
              amountDue: 37500,
              amountPaid: 0,
              status: InstallmentStatus.PENDING,
            },
          ],
        },
      },
      include: { installments: { orderBy: { installmentNo: "asc" } } },
    });

    const paidPay = await prisma.payment.create({
      data: {
        collegeId: aitm.id,
        studentId: arjunStudent.id,
        method: PaymentMethod.RAZORPAY,
        status: PaymentStatus.CAPTURED,
        razorpayOrderId: "order_seed_aitm_0001",
        razorpayPaymentId: "pay_seed_aitm_0001",
        amount: 37500,
        idempotencyKey: "seed_pay_arjun_inst1",
        isTestMode: true,
        paidAt: new Date("2026-08-10"),
        allocations: { create: { installmentId: arjunAssign.installments[0].id, amount: 37500 } },
      },
    });

    await prisma.receipt.create({
      data: {
        collegeId: aitm.id,
        paymentId: paidPay.id,
        receiptNo: "AITM-RCPT-2026-0001",
        issuedAt: new Date("2026-08-10"),
      },
    });

    await prisma.ledgerTransaction.createMany({
      data: [
        {
          collegeId: aitm.id,
          accountBookId: aitmBank.id,
          direction: LedgerDirection.INCOME,
          amount: 37500,
          referenceType: "PAYMENT",
          referenceId: paidPay.id,
          description: "Fee Receipt AITM-RCPT-2026-0001 — Arjun Sen (AITM-2026-0001)",
          txnDate: new Date("2026-08-10"),
        },
        {
          collegeId: aitm.id,
          accountBookId: aitmCash.id,
          categoryId: expUtils.id,
          direction: LedgerDirection.EXPENSE,
          amount: 12400,
          referenceType: "MANUAL",
          description: "Campus electricity bill (August 2026)",
          txnDate: new Date("2026-08-22"),
        },
      ],
    });
  }

  // Student Fee Assignment for Neha (GVCSC) to verify isolation
  const existingNehaFee = await prisma.studentFeeAssignment.findFirst({ where: { studentId: nehaStudent.id } });
  if (!existingNehaFee) {
    await prisma.studentFeeAssignment.create({
      data: {
        collegeId: gvcsc.id,
        studentId: nehaStudent.id,
        title: "B.Com (H) Annual Fee (2026-27)",
        grossAmount: 48000,
        discountAmount: 0,
        netAmount: 48000,
        installments: {
          create: [
            { collegeId: gvcsc.id, installmentNo: 1, label: "Installment 1 of 2", dueDate: new Date("2026-08-20"), amountDue: 24000, status: InstallmentStatus.PENDING },
            { collegeId: gvcsc.id, installmentNo: 2, label: "Installment 2 of 2", dueDate: new Date("2027-01-20"), amountDue: 24000, status: InstallmentStatus.PENDING },
          ],
        },
      },
    });
  }

  // ============================================================
  // 12. Phase 4: Staff, Subjects, Attendance, ID Cards, Timetable & LMS
  // ============================================================
  const priyaStaff = await prisma.staffProfile.upsert({
    where: { collegeId_employeeCode: { collegeId: aitm.id, employeeCode: "EMP-AITM-001" } },
    update: { userId: createdUsers["teacher.priya@amkaedulink.in"].id },
    create: {
      collegeId: aitm.id,
      userId: createdUsers["teacher.priya@amkaedulink.in"].id,
      employeeCode: "EMP-AITM-001",
      fullName: "Dr. Priya Nair",
      email: "teacher.priya@amkaedulink.in",
      phone: "+91 9800000007",
      department: "Computer Applications",
      designation: "Assistant Professor",
      joiningDate: new Date("2022-08-01"),
    },
  });

  const subDsa = await prisma.subject.upsert({
    where: { collegeId_code: { collegeId: aitm.id, code: "BCA-101" } },
    update: {},
    create: { collegeId: aitm.id, courseId: bca.id, teacherId: priyaStaff.id, code: "BCA-101", name: "Data Structures & Algorithms", semester: 1 },
  });
  const subDbms = await prisma.subject.upsert({
    where: { collegeId_code: { collegeId: aitm.id, code: "BCA-102" } },
    update: {},
    create: { collegeId: aitm.id, courseId: bca.id, teacherId: priyaStaff.id, code: "BCA-102", name: "Database Management Systems", semester: 1 },
  });

  // Sample Attendance Sessions
  const existingAtt = await prisma.attendanceSession.count();
  if (existingAtt === 0) {
    await prisma.attendanceSession.create({
      data: {
        collegeId: aitm.id,
        courseId: bca.id,
        subjectId: subDsa.id,
        date: new Date("2026-09-01"),
        markedById: createdUsers["teacher.priya@amkaedulink.in"].id,
        records: { create: { collegeId: aitm.id, studentId: arjunStudent.id, status: AttendanceStatus.PRESENT } },
      },
    });
    await prisma.attendanceSession.create({
      data: {
        collegeId: aitm.id,
        courseId: bca.id,
        subjectId: subDbms.id,
        date: new Date("2026-09-02"),
        markedById: createdUsers["teacher.priya@amkaedulink.in"].id,
        records: { create: { collegeId: aitm.id, studentId: arjunStudent.id, status: AttendanceStatus.PRESENT } },
      },
    });
    await prisma.staffAttendance.upsert({
      where: { staffId_date: { staffId: priyaStaff.id, date: new Date("2026-09-01") } },
      update: {},
      create: { collegeId: aitm.id, staffId: priyaStaff.id, date: new Date("2026-09-01"), status: AttendanceStatus.PRESENT },
    });
  }

  // Sample QR ID Cards
  await prisma.idCard.upsert({
    where: { collegeId_cardNo: { collegeId: aitm.id, cardNo: "AITM-ID-S-0001" } },
    update: {},
    create: {
      collegeId: aitm.id,
      holderType: IdCardHolderType.STUDENT,
      studentId: arjunStudent.id,
      cardNo: "AITM-ID-S-0001",
      qrToken: "seed_qr_aitm_student_arjun_01",
      validUntil: new Date("2029-06-30"),
    },
  });
  await prisma.idCard.upsert({
    where: { collegeId_cardNo: { collegeId: aitm.id, cardNo: "AITM-ID-E-0001" } },
    update: {},
    create: {
      collegeId: aitm.id,
      holderType: IdCardHolderType.STAFF,
      staffId: priyaStaff.id,
      cardNo: "AITM-ID-E-0001",
      qrToken: "seed_qr_aitm_staff_priya_01",
      validUntil: new Date("2028-12-31"),
    },
  });

  // Sample Timetable Slots
  const existingTT = await prisma.timetableSlot.count();
  if (existingTT === 0) {
    await prisma.timetableSlot.createMany({
      data: [
        { collegeId: aitm.id, courseId: bca.id, subjectId: subDsa.id, teacherId: priyaStaff.id, dayOfWeek: 1, startTime: "09:30", endTime: "10:30", roomNo: "Lab-201" },
        { collegeId: aitm.id, courseId: bca.id, subjectId: subDbms.id, teacherId: priyaStaff.id, dayOfWeek: 1, startTime: "11:00", endTime: "12:00", roomNo: "Room-104" },
        { collegeId: aitm.id, courseId: bca.id, subjectId: subDsa.id, teacherId: priyaStaff.id, dayOfWeek: 3, startTime: "09:30", endTime: "10:30", roomNo: "Lab-201" },
      ],
    });
  }

  // Sample LMS Material & Assignment
  const existingMat = await prisma.studyMaterial.count();
  if (existingMat === 0) {
    await prisma.studyMaterial.create({
      data: {
        collegeId: aitm.id,
        subjectId: subDsa.id,
        title: "Unit 1: Arrays, Linked Lists & Complexity Notes",
        description: "Lecture slides covering Big-O notation and linear data structures.",
        externalUrl: "https://example.edu/notes/dsa-unit1",
        uploadedById: createdUsers["teacher.priya@amkaedulink.in"].id,
      },
    });
    await prisma.assignment.create({
      data: {
        collegeId: aitm.id,
        subjectId: subDbms.id,
        title: "ER Diagram Design for Hospital Management",
        description: "Submit normalized ER schema (up to 3NF) with primary/foreign keys and cardinality notes.",
        dueAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
        maxMarks: 25,
        createdById: createdUsers["teacher.priya@amkaedulink.in"].id,
      },
    });
  }

  // ============================================================
  // 13. Phase 5: Examinations, Results & Library
  // ============================================================
  const existingExam = await prisma.exam.findFirst({ where: { collegeId: aitm.id, name: "Semester 1 End Exam" } });
  if (!existingExam) {
    const exam = await prisma.exam.create({
      data: {
        collegeId: aitm.id,
        courseId: bca.id,
        sessionId: aitmSession.id,
        name: "Semester 1 End Exam",
        isPublished: true,
        isLocked: true,
        publishedAt: new Date("2026-12-10"),
        schedules: {
          create: [
            { collegeId: aitm.id, subjectId: subDsa.id, examDate: new Date("2026-11-20"), startTime: "10:00", endTime: "13:00", roomNo: "Hall-A", maxMarks: 100, passMarks: 40 },
            { collegeId: aitm.id, subjectId: subDbms.id, examDate: new Date("2026-11-22"), startTime: "10:00", endTime: "13:00", roomNo: "Hall-A", maxMarks: 100, passMarks: 40 },
          ],
        },
      },
      include: { schedules: true },
    });

    await prisma.admitCard.create({
      data: { collegeId: aitm.id, examId: exam.id, studentId: arjunStudent.id, seatNo: "SEAT-001" },
    });

    await prisma.examMark.createMany({
      data: [
        { collegeId: aitm.id, scheduleId: exam.schedules[0].id, studentId: arjunStudent.id, marksObtained: 86, grade: "A+", isAbsent: false },
        { collegeId: aitm.id, scheduleId: exam.schedules[1].id, studentId: arjunStudent.id, marksObtained: 91, grade: "O", isAbsent: false },
      ],
    });

    await prisma.resultPublication.create({
      data: {
        collegeId: aitm.id,
        examId: exam.id,
        studentId: arjunStudent.id,
        totalMarks: 177,
        maxTotal: 200,
        percentage: 88.5,
        overallGrade: "A+",
        resultStatus: ExamResultStatus.PASS,
        publishedAt: new Date("2026-12-10"),
      },
    });
  }

  const existingLib = await prisma.libraryBook.count();
  if (existingLib === 0) {
    await prisma.libraryBook.create({
      data: {
        collegeId: aitm.id,
        department: "Computer Applications",
        isbn: "978-0262033848",
        title: "Introduction to Algorithms",
        author: "Thomas H. Cormen",
        publisher: "MIT Press",
        edition: "3rd",
        copies: {
          create: [
            { collegeId: aitm.id, barcode: "AITM-DSA-01", status: BookCopyStatus.AVAILABLE },
            { collegeId: aitm.id, barcode: "AITM-DSA-02", status: BookCopyStatus.AVAILABLE },
          ],
        },
      },
    });
    await prisma.libraryBook.create({
      data: {
        collegeId: aitm.id,
        department: "Management",
        isbn: "978-0133856460",
        title: "Marketing Management",
        author: "Philip Kotler",
        publisher: "Pearson",
        edition: "15th",
        copies: {
          create: [
            { collegeId: aitm.id, barcode: "AITM-MGT-01", status: BookCopyStatus.AVAILABLE },
          ],
        },
      },
    });
  }

  // ============================================================
  // 14. Phase 6: Payroll, Leave, Hostel & Transport
  // ============================================================
  await prisma.salaryStructure.upsert({
    where: { staffId: priyaStaff.id },
    update: {},
    create: {
      collegeId: aitm.id,
      staffId: priyaStaff.id,
      basicPay: 35000,
      hra: 12000,
      allowances: 5000,
      pfEnabled: true,
      pfPercent: 12,
      esiEnabled: false,
      esiPercent: 0.75,
      tdsPercent: 5,
    },
  });

  for (const [name, quota, isPaid] of [
    ["Casual Leave", 12, true],
    ["Sick Leave", 10, true],
    ["Unpaid Leave (LOP)", 30, false],
  ] as const) {
    await prisma.leaveType.upsert({
      where: { collegeId_name: { collegeId: aitm.id, name } },
      update: {},
      create: { collegeId: aitm.id, name, annualQuota: quota, isPaid },
    });
  }

  const runCount = await prisma.payrollRun.count();
  if (runCount === 0) {
    const run = await prisma.payrollRun.create({
      data: { collegeId: aitm.id, month: 11, year: 2026, status: PayrollStatus.FINALIZED },
    });
    await prisma.payslip.create({
      data: {
        collegeId: aitm.id,
        payrollRunId: run.id,
        staffId: priyaStaff.id,
        workingDays: 30,
        unpaidLeaveDays: 0,
        grossSalary: 52000,
        leaveDeduction: 0,
        pfDeduction: 4200,
        esiDeduction: 0,
        tdsDeduction: 2600,
        netSalary: 45200,
      },
    });
  }

  const hostelA = await prisma.hostel.upsert({
    where: { collegeId_name: { collegeId: aitm.id, name: "Tagore Boys Hostel" } },
    update: {},
    create: { collegeId: aitm.id, name: "Tagore Boys Hostel", type: HostelType.BOYS, address: "Salt Lake Sector V" },
  });
  await prisma.hostelRoom.upsert({
    where: { hostelId_roomNo: { hostelId: hostelA.id, roomNo: "B-101" } },
    update: {},
    create: { collegeId: aitm.id, hostelId: hostelA.id, roomNo: "B-101", capacity: 2, monthlyFee: 6500 },
  });

  const routeCount = await prisma.transportRoute.count();
  if (routeCount === 0) {
    await prisma.transportRoute.create({
      data: {
        collegeId: aitm.id,
        routeName: "Route 1 — Howrah to Salt Lake",
        vehicleNo: "WB-04-E-4421",
        driverName: "Suresh Yadav",
        driverPhone: "+91 9830199887",
        stops: {
          create: [
            { collegeId: aitm.id, stopName: "Howrah Maidan", monthlyFee: 1800, sequence: 1 },
            { collegeId: aitm.id, stopName: "Park Circus", monthlyFee: 1200, sequence: 2 },
          ],
        },
      },
    });
  }

  // ============================================================
  // 15. Phase 7: College-Wise WhatsApp Settings, Templates & Log
  // ============================================================
  await prisma.whatsAppSetting.upsert({
    where: { collegeId: aitm.id },
    update: {},
    create: { collegeId: aitm.id, isEnabled: true, testMode: true },
  });
  for (const [ev, tpl, sample] of [
    [WhatsAppEventType.ADMISSION_STATUS, "amka_admission_status", "Dear {{1}}, your application {{2}} status is now {{3}}."],
    [WhatsAppEventType.FEE_DUE, "amka_fee_due", "Reminder: Fee installment of INR {{1}} is due on {{2}}."],
    [WhatsAppEventType.PAYMENT_RECEIPT, "amka_payment_receipt", "Thank you {{1}}! Payment of INR {{2}} received. Receipt: {{3}}."],
    [WhatsAppEventType.ATTENDANCE_ALERT, "amka_attendance_alert", "Alert: Your attendance is {{1}}%, which is below 75%."],
    [WhatsAppEventType.EXAM_SCHEDULE, "amka_exam_schedule", "Exam {{1}} starts on {{2}}. Download your admit card in the portal."],
    [WhatsAppEventType.RESULT_PUBLISHED, "amka_result_published", "Results for {{1}} are now live! Login to download your marksheet."],
  ] as const) {
    await prisma.whatsAppTemplate.upsert({
      where: { collegeId_eventType: { collegeId: aitm.id, eventType: ev } },
      update: {},
      create: { collegeId: aitm.id, eventType: ev, metaTemplateName: tpl, sampleBody: sample },
    });
  }

  const waLogCount = await prisma.whatsAppMessageLog.count();
  if (waLogCount === 0) {
    await prisma.whatsAppMessageLog.create({
      data: {
        collegeId: aitm.id,
        studentId: arjunStudent.id,
        recipientPhone: "+91 9800000010",
        eventType: WhatsAppEventType.PAYMENT_RECEIPT,
        templateName: "amka_payment_receipt",
        payload: { variables: ["Arjun Sen", "37500", "AITM-RCPT-2026-0001"] },
        status: WhatsAppMessageStatus.SENT,
        providerMessageId: "wamid.seed_mock_001",
        sentAt: new Date(),
      },
    });
  }

  const existingLogs = await prisma.auditLog.count();
  if (existingLogs === 0) {
    await prisma.auditLog.createMany({
      data: [
        {
          collegeId: null,
          actorUserId: createdUsers["superadmin@amkaedulink.in"].id,
          actorEmail: "superadmin@amkaedulink.in",
          actorRole: UserRole.SUPER_ADMIN,
          module: "SYSTEM",
          action: "SEED_INITIALIZED",
          entityType: "College",
          entityId: aitm.id,
          newValue: { colleges: ["AITM", "GVCSC"], phase: 2 },
        },
      ],
    });
  }

  console.log("Phase 1 + Phase 2 seed complete! Demo password: Amka@1234");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
