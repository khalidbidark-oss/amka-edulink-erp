import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  assertCollegeAccess,
  assertOrganizationAccess,
  assertRecordOwnership,
  assertStudentSelfAccess,
  buildAgentScopedWhere,
  buildCollegeWhere,
  buildOrganizationWhere,
  buildSelfCollegeWhere,
  getAccessibleCollegeIds,
  resolveWriteCollegeId,
  TenantAccessError,
  type AuthContext,
} from "../../src/lib/tenant";
import { evaluatePermissionSnapshot } from "../../src/lib/permission-engine";
import { filterNavigationFromRegistry } from "../../src/lib/navigation-engine";
import { runPhase5EnginesTests } from "./phase5-engines.test";
import { canAssignRole, hasPermission } from "../../src/lib/rbac";
import {
  decryptSecret,
  encryptSecret,
  hashToken,
  maskAadhaar,
  safeEqual,
} from "../../src/lib/crypto";
import {
  signLocalDownloadToken,
  validateUploadedFile,
  verifyLocalDownloadToken,
} from "../../src/lib/storage";
import { computeMeritScore } from "../../src/lib/validators/phase2";
import { computeBookBalance, splitInstallments } from "../../src/lib/validators/phase3";
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from "../../src/lib/razorpay";
import { generateFeeReceiptPdf } from "../../src/lib/pdf/receipt";
import { generateIdCardsPdf } from "../../src/lib/pdf/id-card";
import {
  generateAdmitCardPdf,
  generateMarksheetPdf,
} from "../../src/lib/pdf/exam-docs";
import {
  computeLetterGrade,
  computeLibraryFine,
} from "../../src/lib/validators/phase5";
import { computePayrollBreakdown } from "../../src/lib/validators/phase6";
import { generatePayslipPdf } from "../../src/lib/pdf/payslip";
import {
  computeRetryBackoffMinutes,
  normalizeIndianPhone,
} from "../../src/lib/whatsapp";
import {
  computeAttendancePercentage,
  detectTimetableClash,
} from "../../src/lib/validators/phase4";

process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
process.env.SESSION_SECRET = crypto.randomBytes(32).toString("hex");

const COLLEGE_AITM = "college_aitm_1";
const COLLEGE_GVCSC = "college_gvcsc_2";

const superAdmin: AuthContext = {
  userId: "u_super",
  email: "superadmin@amkaedulink.in",
  fullName: "Super Admin",
  role: "SUPER_ADMIN",
  collegeId: null,
  collegeName: null,
  collegeCode: null,
  assignedCollegeIds: [],
  effectiveModules: ["dashboard"],
  firstAccessibleRoute: "/dashboard",
  agentProfileId: null,
  studentProfileId: null,
  sessionId: "s1",
};

const adminAitm: AuthContext = {
  userId: "u_aitm",
  email: "admin.aitm@amkaedulink.in",
  fullName: "AITM Admin",
  role: "COLLEGE_ADMIN",
  collegeId: COLLEGE_AITM,
  collegeName: "AITM",
  collegeCode: "AITM",
  assignedCollegeIds: [],
  effectiveModules: ["dashboard"],
  firstAccessibleRoute: "/dashboard",
  agentProfileId: null,
  studentProfileId: null,
  sessionId: "s2",
};

const adminGvcsc: AuthContext = {
  userId: "u_gvcsc",
  email: "admin.gvcsc@amkaedulink.in",
  fullName: "GVCSC Admin",
  role: "COLLEGE_ADMIN",
  collegeId: COLLEGE_GVCSC,
  collegeName: "GVCSC",
  collegeCode: "GVCSC",
  assignedCollegeIds: [],
  effectiveModules: ["dashboard"],
  firstAccessibleRoute: "/dashboard",
  agentProfileId: null,
  studentProfileId: null,
  sessionId: "s3",
};

const agentRavi: AuthContext = {
  userId: "u_agent_ravi",
  email: "agent.ravi@amkaedulink.in",
  fullName: "Ravi Agent",
  role: "AGENT",
  collegeId: COLLEGE_AITM,
  collegeName: "AITM",
  collegeCode: "AITM",
  assignedCollegeIds: [COLLEGE_AITM],
  effectiveModules: ["dashboard"],
  firstAccessibleRoute: "/dashboard",
  agentProfileId: "agent_ravi_1",
  studentProfileId: null,
  sessionId: "s4",
};

const agentMeera: AuthContext = {
  userId: "u_agent_meera",
  email: "agent.meera@amkaedulink.in",
  fullName: "Meera Agent",
  role: "AGENT",
  collegeId: COLLEGE_AITM,
  collegeName: "AITM",
  collegeCode: "AITM",
  assignedCollegeIds: [COLLEGE_AITM],
  effectiveModules: ["dashboard"],
  firstAccessibleRoute: "/dashboard",
  agentProfileId: "agent_meera_2",
  studentProfileId: null,
  sessionId: "s5",
};

const studentArjun: AuthContext = {
  userId: "u_arjun",
  email: "student.arjun@amkaedulink.in",
  fullName: "Arjun Sen",
  role: "STUDENT",
  collegeId: COLLEGE_AITM,
  collegeName: "AITM",
  collegeCode: "AITM",
  assignedCollegeIds: [],
  effectiveModules: ["dashboard"],
  firstAccessibleRoute: "/dashboard",
  agentProfileId: null,
  studentProfileId: "student_arjun_1",
  sessionId: "s6",
};

const unassignedUser: AuthContext = {
  userId: "u_orphan",
  email: "orphan@amkaedulink.in",
  fullName: "Orphan Staff",
  role: "ADMISSION_STAFF",
  collegeId: null,
  collegeName: null,
  collegeCode: null,
  assignedCollegeIds: [],
  effectiveModules: ["dashboard"],
  firstAccessibleRoute: "/dashboard",
  agentProfileId: null,
  studentProfileId: null,
  sessionId: "s7",
};

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

console.log("\nRunning Amka EduLink Phase 1 + Phase 2 Isolation & Security Tests...\n");

test("Super Admin has unrestricted access across all colleges", () => {
  assert.equal(getAccessibleCollegeIds(superAdmin), null);
  assert.deepEqual(buildCollegeWhere(superAdmin), {});
  assert.deepEqual(buildCollegeWhere(superAdmin, COLLEGE_GVCSC), { collegeId: COLLEGE_GVCSC });
  assert.equal(resolveWriteCollegeId(superAdmin, COLLEGE_GVCSC), COLLEGE_GVCSC);
  assertCollegeAccess(superAdmin, COLLEGE_AITM);
  assertCollegeAccess(superAdmin, COLLEGE_GVCSC);
});

test("AITM Admin is strictly scoped to AITM and blocked from GVCSC", () => {
  assert.deepEqual(buildCollegeWhere(adminAitm), { collegeId: COLLEGE_AITM });
  assert.deepEqual(buildSelfCollegeWhere(adminAitm), { id: COLLEGE_AITM });
  assert.throws(() => buildCollegeWhere(adminAitm, COLLEGE_GVCSC), TenantAccessError);
  assert.throws(() => resolveWriteCollegeId(adminAitm, COLLEGE_GVCSC), TenantAccessError);
  assert.throws(() => assertCollegeAccess(adminAitm, COLLEGE_GVCSC), TenantAccessError);
});

test("GVCSC Admin is blocked from AITM records", () => {
  assert.throws(() => assertCollegeAccess(adminGvcsc, COLLEGE_AITM), TenantAccessError);
  assert.throws(() => resolveWriteCollegeId(adminGvcsc, COLLEGE_AITM), TenantAccessError);
});

test("Agent A (Ravi) cannot see Agent B (Meera) leads, students or accounts", () => {
  assert.deepEqual(buildAgentScopedWhere(agentRavi), {
    agentId: "agent_ravi_1",
  });
  assertRecordOwnership(agentRavi, { collegeId: COLLEGE_AITM, agentId: "agent_ravi_1" });
  assertRecordOwnership(agentRavi, { collegeId: COLLEGE_GVCSC, agentId: "agent_ravi_1" });
  assert.throws(
    () => assertRecordOwnership(agentRavi, { collegeId: COLLEGE_AITM, agentId: "agent_meera_2" }),
    TenantAccessError
  );
  assert.throws(
    () => assertRecordOwnership(agentMeera, { collegeId: COLLEGE_AITM, agentId: "agent_ravi_1" }),
    TenantAccessError
  );
});

test("Student A cannot access Student B records", () => {
  assertRecordOwnership(studentArjun, {
    collegeId: COLLEGE_AITM,
    studentId: "student_arjun_1",
  });
  assert.throws(
    () =>
      assertRecordOwnership(studentArjun, {
        collegeId: COLLEGE_AITM,
        studentId: "student_other_2",
      }),
    TenantAccessError
  );
});

test("Unassigned staff fails closed", () => {
  assert.throws(() => buildCollegeWhere(unassignedUser), TenantAccessError);
  assert.throws(() => resolveWriteCollegeId(unassignedUser), TenantAccessError);
});

test("RBAC prevents privilege escalation & unauthorized payout/verification", () => {
  assert.equal(canAssignRole("COLLEGE_ADMIN", "SUPER_ADMIN"), false);
  assert.equal(canAssignRole("COLLEGE_ADMIN", "COLLEGE_ADMIN"), false);
  assert.equal(canAssignRole("COLLEGE_ADMIN", "AGENT"), true);
  assert.equal(hasPermission("AGENT", "admissions:confirm"), false);
  assert.equal(hasPermission("AGENT", "commissions:payout"), false);
  assert.equal(hasPermission("STUDENT", "documents:verify"), false);
  assert.equal(hasPermission("ACCOUNTANT", "commissions:payout"), true);
  assert.equal(hasPermission("ADMISSION_STAFF", "admissions:confirm"), true);
});

test("Aadhaar AES-256-GCM encryption & masking", () => {
  const aadhaar = "452189347612";
  const enc = encryptSecret(aadhaar);
  assert.notEqual(enc, aadhaar);
  assert.equal(decryptSecret(enc), aadhaar);
  assert.equal(maskAadhaar(aadhaar.slice(-4)), "XXXX-XXXX-7612");
});

test("Document upload magic-byte & size validation blocks fake PDFs and executables", () => {
  const realPdf = Buffer.from("%PDF-1.7 sample pdf content");
  assert.equal(validateUploadedFile(realPdf, "application/pdf").valid, true);

  const disguisedHtml = Buffer.from("<html><script>alert(1)</script></html>");
  assert.equal(validateUploadedFile(disguisedHtml, "application/pdf").valid, false);
  assert.equal(validateUploadedFile(realPdf, "text/html").valid, false);

  const oversized = Buffer.alloc(6 * 1024 * 1024, 0x25);
  oversized.write("%PDF", 0, "ascii");
  assert.equal(validateUploadedFile(oversized, "application/pdf").valid, false);
});

test("Private signed download token rejects tampered or expired URLs", () => {
  const futureExp = Math.floor(Date.now() / 1000) + 300;
  const sig = signLocalDownloadToken("doc_123", futureExp);
  assert.equal(verifyLocalDownloadToken("doc_123", futureExp, sig), true);
  assert.equal(verifyLocalDownloadToken("doc_other", futureExp, sig), false);
  assert.equal(verifyLocalDownloadToken("doc_123", futureExp - 600, sig), false);
  assert.equal(verifyLocalDownloadToken("doc_123", futureExp, "tampered"), false);
});

test("Merit score formula computes weighted average accurately", () => {
  assert.equal(computeMeritScore({ tenthPercent: 80, twelfthPercent: 90 }), 87);
  assert.equal(
    computeMeritScore({ tenthPercent: 80, twelfthPercent: 90, entranceScore: 70 }),
    81.9
  );
  assert.equal(computeMeritScore({}), null);
});

test("SHA-256 token hashing and constant-time comparison", () => {
  const h1 = hashToken("abc");
  const h2 = hashToken("abc");
  const h3 = hashToken("def");
  assert.equal(safeEqual(h1, h2), true);
  assert.equal(safeEqual(h1, h3), false);
});

test("Razorpay payment & webhook HMAC-SHA256 verification rejects tampered payloads", () => {
  const keySecret = "test_rzp_key_secret";
  const orderId = "order_ABC123";
  const paymentId = "pay_XYZ789";
  const validSig = crypto
    .createHmac("sha256", keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  assert.equal(
    verifyRazorpayPaymentSignature({ orderId, paymentId, signature: validSig, secretOverride: keySecret }),
    true
  );
  assert.equal(
    verifyRazorpayPaymentSignature({ orderId, paymentId: "pay_FAKE", signature: validSig, secretOverride: keySecret }),
    false
  );

  const whSecret = "test_rzp_wh_secret";
  const rawBody = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: paymentId } } } });
  const whSig = crypto.createHmac("sha256", whSecret).update(rawBody).digest("hex");
  assert.equal(
    verifyRazorpayWebhookSignature({ rawBody, signatureHeader: whSig, secretOverride: whSecret }),
    true
  );
  assert.equal(
    verifyRazorpayWebhookSignature({ rawBody: rawBody + " ", signatureHeader: whSig, secretOverride: whSecret }),
    false
  );
});

test("Installment splitting preserves exact total INR down to paise", () => {
  const slices = splitInstallments(10000, 3);
  assert.equal(slices.length, 3);
  const sum = Math.round(slices.reduce((a, b) => a + b, 0) * 100);
  assert.equal(sum, 1000000);
});

test("AccountBook balance invariant: opening + INCOME - EXPENSE - PAYOUT", () => {
  const bal = computeBookBalance(50000, [
    { direction: "INCOME", amount: 37500 },
    { direction: "EXPENSE", amount: 12400 },
    { direction: "PAYOUT", amount: 5000 },
  ]);
  assert.equal(bal, 70100);
});

test("Phase 3 RBAC blocks unauthorized finance access", () => {
  assert.equal(hasPermission("STUDENT", "accounts:read"), false);
  assert.equal(hasPermission("STUDENT", "fees:manage"), false);
  assert.equal(hasPermission("STUDENT", "fees:pay"), true);
  assert.equal(hasPermission("AGENT", "accounts:read"), false);
  assert.equal(hasPermission("ACCOUNTANT", "accounts:write"), true);
  assert.equal(hasPermission("ACCOUNTANT", "fees:manage"), true);
});

// Async PDF receipt smoke test
(async () => {
  const pdf = await generateFeeReceiptPdf({
    receiptNo: "AITM-RCPT-2026-0001",
    issuedAt: new Date(),
    collegeName: "Amka Institute of Technology & Management",
    collegeCode: "AITM",
    collegeAddress: "Sector V, Kolkata, WB",
    collegePhone: "+91 9830011223",
    collegeEmail: "info@aitm.amkaedulink.in",
    studentName: "Arjun Sen",
    enrollmentNo: "AITM-2026-0001",
    courseName: "BCA",
    sessionLabel: "2026-27",
    paymentMethod: "RAZORPAY",
    referenceNo: "pay_test_123",
    totalAmount: 37500,
    isTestMode: true,
    allocations: [{ label: "Installment 1 of 2", amount: 37500 }],
  });
  assert.equal(pdf.subarray(0, 4).toString("ascii"), "%PDF");
  assert.ok(pdf.length > 1000);
  passed += 1;
  console.log("  PASS  Server-side PDF fee receipt generates valid %PDF binary");

  const existingSlots = [
    {
      id: "slot_1",
      courseId: "course_bca",
      teacherId: "teacher_priya",
      dayOfWeek: 1,
      startTime: "09:30",
      endTime: "10:30",
      roomNo: "Lab-201",
    },
  ];
  assert.ok(
    detectTimetableClash(
      { courseId: "course_bba", teacherId: "other", dayOfWeek: 1, startTime: "10:00", endTime: "11:00", roomNo: "Lab-201" },
      existingSlots
    )?.includes("Room clash")
  );
  assert.ok(
    detectTimetableClash(
      { courseId: "course_bba", teacherId: "teacher_priya", dayOfWeek: 1, startTime: "09:00", endTime: "10:00", roomNo: "Room-9" },
      existingSlots
    )?.includes("Teacher clash")
  );
  assert.ok(
    detectTimetableClash(
      { courseId: "course_bca", teacherId: "other", dayOfWeek: 1, startTime: "09:45", endTime: "10:15", roomNo: "Room-9" },
      existingSlots
    )?.includes("Batch clash")
  );
  assert.equal(
    detectTimetableClash(
      { courseId: "course_bca", teacherId: "teacher_priya", dayOfWeek: 1, startTime: "10:30", endTime: "11:30", roomNo: "Lab-201" },
      existingSlots
    ),
    null
  );
  passed += 1;
  console.log("  PASS  Timetable clash detection catches room, teacher & batch overlaps");

  const healthyAtt = computeAttendancePercentage(["PRESENT", "LATE", "PRESENT", "ABSENT"]);
  assert.equal(healthyAtt.percent, 75);
  assert.equal(healthyAtt.isLow, false);
  const lowAtt = computeAttendancePercentage(["PRESENT", "ABSENT", "ABSENT", "LEAVE"]);
  assert.equal(lowAtt.percent, 25);
  assert.equal(lowAtt.isLow, true);
  passed += 1;
  console.log("  PASS  Attendance percentage & <75% low-attendance alert threshold");

  assert.equal(hasPermission("STUDENT", "attendance:mark"), false);
  assert.equal(hasPermission("STUDENT", "idcards:manage"), false);
  assert.equal(hasPermission("TEACHER_STAFF", "attendance:mark"), true);
  assert.equal(hasPermission("TEACHER_STAFF", "lms:manage"), true);
  assert.equal(hasPermission("TEACHER_STAFF", "accounts:read"), false);
  passed += 1;
  console.log("  PASS  Phase 4 RBAC enforces teacher vs student boundaries");

  const idPdf = await generateIdCardsPdf([
    {
      cardNo: "AITM-ID-S-0001",
      qrToken: "qr_test_1",
      holderType: "STUDENT",
      fullName: "Arjun Sen",
      identifier: "AITM-2026-0001",
      subtitle: "BCA",
      phone: "+91 9800000010",
      validUntil: new Date("2029-06-30"),
      collegeName: "Amka Institute of Technology & Management",
      collegeCode: "AITM",
    },
    {
      cardNo: "AITM-ID-E-0001",
      qrToken: "qr_test_2",
      holderType: "STAFF",
      fullName: "Dr. Priya Nair",
      identifier: "EMP-AITM-001",
      subtitle: "Assistant Professor · CA",
      phone: "+91 9800000007",
      validUntil: new Date("2028-12-31"),
      collegeName: "Amka Institute of Technology & Management",
      collegeCode: "AITM",
    },
  ]);
  assert.equal(idPdf.subarray(0, 4).toString("ascii"), "%PDF");
  assert.ok(idPdf.length > 3000);
  passed += 1;
  console.log("  PASS  Bulk QR Code ID Card PDF generates valid printable %PDF binary");

  // Phase 5 checks
  assert.equal(computeLetterGrade(95), "O");
  assert.equal(computeLetterGrade(84), "A+");
  assert.equal(computeLetterGrade(72), "A");
  assert.equal(computeLetterGrade(35), "F");
  assert.equal(computeLetterGrade(88, true), "AB");
  passed += 1;
  console.log("  PASS  Indian letter grading scale computes accurate grades & AB");

  assert.equal(computeLibraryFine(new Date("2026-10-10"), new Date("2026-10-08")), 0);
  assert.equal(computeLibraryFine(new Date("2026-10-10"), new Date("2026-10-13"), 5), 15);
  passed += 1;
  console.log("  PASS  Library overdue fine calculates ₹5/day accurately");

  assert.equal(hasPermission("LIBRARIAN", "library:manage"), true);
  assert.equal(hasPermission("LIBRARIAN", "exams:publish"), false);
  assert.equal(hasPermission("TEACHER_STAFF", "exams:marks"), true);
  assert.equal(hasPermission("TEACHER_STAFF", "exams:publish"), false);
  assert.equal(hasPermission("STUDENT", "exams:marks"), false);
  passed += 1;
  console.log("  PASS  Phase 5 RBAC enforces Librarian, Teacher & Student boundaries");

  const admitPdf = await generateAdmitCardPdf({
    collegeName: "Amka Institute of Technology & Management",
    collegeCode: "AITM",
    examName: "Semester 1 End Exam",
    sessionLabel: "2026-27",
    courseName: "BCA",
    studentName: "Arjun Sen",
    enrollmentNo: "AITM-2026-0001",
    seatNo: "SEAT-001",
    schedules: [{ date: "2026-11-20", time: "10:00-13:00", subjectCode: "BCA-101", subjectName: "DSA", roomNo: "Hall-A" }],
  });
  assert.equal(admitPdf.subarray(0, 4).toString("ascii"), "%PDF");

  const marksheetPdf = await generateMarksheetPdf({
    collegeName: "Amka Institute of Technology & Management",
    collegeCode: "AITM",
    examName: "Semester 1 End Exam",
    sessionLabel: "2026-27",
    courseName: "BCA",
    studentName: "Arjun Sen",
    enrollmentNo: "AITM-2026-0001",
    totalMarks: 177,
    maxTotal: 200,
    percentage: 88.5,
    overallGrade: "A+",
    resultStatus: "PASS",
    publishedAt: new Date(),
    subjects: [{ code: "BCA-101", name: "DSA", maxMarks: 100, passMarks: 40, marksObtained: 86, grade: "A+", isAbsent: false }],
  });
  assert.equal(marksheetPdf.subarray(0, 4).toString("ascii"), "%PDF");
  passed += 1;
  console.log("  PASS  Admit Card & Marksheet PDFs generate valid %PDF binaries");

  // Phase 6 checks
  const slipCalc = computePayrollBreakdown({
    basicPay: 30000,
    hra: 10000,
    allowances: 5000,
    pfEnabled: true,
    pfPercent: 12,
    esiEnabled: true,
    esiPercent: 0.75,
    tdsPercent: 5,
    workingDays: 30,
    unpaidLeaveDays: 3,
  });
  assert.equal(slipCalc.grossSalary, 45000);
  assert.equal(slipCalc.leaveDeduction, 4500);
  assert.equal(slipCalc.pfDeduction, 3240);
  assert.equal(slipCalc.esiDeduction, 303.75);
  assert.equal(slipCalc.tdsDeduction, 2025);
  assert.equal(slipCalc.netSalary, 34931.25);
  passed += 1;
  console.log("  PASS  Attendance-linked payroll math (LOP, PF, ESI, TDS) is exact");

  assert.equal(hasPermission("HOSTEL_TRANSPORT_MANAGER", "hostel:manage"), true);
  assert.equal(hasPermission("HOSTEL_TRANSPORT_MANAGER", "payroll:manage"), false);
  assert.equal(hasPermission("STUDENT", "hostel:manage"), false);
  assert.equal(hasPermission("ACCOUNTANT", "payroll:manage"), true);
  passed += 1;
  console.log("  PASS  Phase 6 RBAC enforces Payroll & Hostel/Transport boundaries");

  const payslipPdf = await generatePayslipPdf({
    collegeName: "Amka Institute of Technology & Management",
    collegeCode: "AITM",
    monthYear: "Nov 2026",
    employeeName: "Dr. Priya Nair",
    employeeCode: "EMP-AITM-001",
    department: "Computer Applications",
    designation: "Assistant Professor",
    workingDays: 30,
    unpaidLeaveDays: 0,
    grossSalary: 52000,
    leaveDeduction: 0,
    pfDeduction: 4200,
    esiDeduction: 0,
    tdsDeduction: 2600,
    netSalary: 45200,
  });
  assert.equal(payslipPdf.subarray(0, 4).toString("ascii"), "%PDF");
  passed += 1;
  console.log("  PASS  Server-side Payslip PDF generates valid %PDF binary");

  // Phase 7 checks
  assert.equal(normalizeIndianPhone("9800000010"), "919800000010");
  assert.equal(normalizeIndianPhone("+91 98000-00010"), "919800000010");
  assert.equal(computeRetryBackoffMinutes(1), 2);
  assert.equal(computeRetryBackoffMinutes(2), 4);
  assert.equal(computeRetryBackoffMinutes(3), 8);
  assert.equal(computeRetryBackoffMinutes(10), 60);
  passed += 1;
  console.log("  PASS  WhatsApp phone normalization & exponential retry backoff");

  assert.equal(hasPermission("STUDENT", "whatsapp:manage"), false);
  assert.equal(hasPermission("AGENT", "whatsapp:manage"), false);
  assert.equal(hasPermission("COLLEGE_ADMIN", "whatsapp:manage"), true);
  assert.equal(hasPermission("SUPER_ADMIN", "whatsapp:manage"), true);
  passed += 1;
  console.log("  PASS  Phase 7 RBAC restricts WhatsApp settings/sending to admins");

  // Phase 2 Master Multi-Organization Isolation checks
  const orgAdminA: AuthContext = {
    userId: "u_org_a",
    email: "orgadmin@orgA.in",
    fullName: "Org A Admin",
    role: "ORG_ADMIN",
    organizationId: "org_a",
    organizationName: "Org A",
    organizationStatus: "ACTIVE",
    collegeId: null,
    collegeName: null,
    collegeCode: null,
    assignedCollegeIds: [COLLEGE_AITM],
    effectiveModules: ["dashboard", "colleges", "students"],
    firstAccessibleRoute: "/dashboard",
    agentProfileId: null,
    studentProfileId: null,
    sessionId: "sess_org_a",
  };

  assertOrganizationAccess(superAdmin, "org_a");
  assertOrganizationAccess(superAdmin, "org_b");
  assert.deepEqual(buildOrganizationWhere(superAdmin, "org_b"), { organizationId: "org_b" });

  assertOrganizationAccess(orgAdminA, "org_a");
  assert.deepEqual(buildOrganizationWhere(orgAdminA), { organizationId: "org_a" });
  assert.throws(() => assertOrganizationAccess(orgAdminA, "org_b"), TenantAccessError);
  assert.throws(() => buildOrganizationWhere(orgAdminA, "org_b"), TenantAccessError);
  assert.throws(() => assertCollegeAccess(orgAdminA, COLLEGE_GVCSC), TenantAccessError);
  assert.equal(hasPermission("ORG_ADMIN", "agents:manage"), false);
  assert.equal(hasPermission("ORG_ADMIN", "settings:manage"), false);
  assert.equal(hasPermission("ORG_ADMIN", "colleges:read"), true);
  passed += 1;
  console.log("  PASS  ORG_ADMIN is strictly isolated to own organization & blocked from cross-org/AMKA HQ");

  // Phase 3 Master Registry & 15-Action Permission Evaluator checks
  const unpublishedRes = evaluatePermissionSnapshot({
    user: adminAitm,
    moduleCode: "students",
    action: "view",
    moduleMeta: { code: "students", status: "DRAFT", isRentableToColleges: true },
  });
  assert.equal(unpublishedRes.allowed, false);
  passed += 1;
  console.log("  PASS  DRAFT/UNPUBLISHED modules are blocked for non-Super-Admin");

  const hierarchyBlocked = evaluatePermissionSnapshot({
    user: adminAitm,
    moduleCode: "students",
    action: "delete",
    moduleMeta: { code: "students", status: "PUBLISHED", isRentableToColleges: true },
    assignments: [
      {
        id: "a_college",
        scopeLevel: "COLLEGE",
        collegeId: COLLEGE_AITM,
        allowedActions: ["view", "create", "edit"],
        deniedActions: [],
        status: "ACTIVE",
      },
      {
        id: "a_user",
        scopeLevel: "USER",
        targetUserId: adminAitm.userId,
        allowedActions: ["view", "create", "edit", "delete"],
        deniedActions: [],
        status: "ACTIVE",
      },
    ],
  });
  assert.equal(hierarchyBlocked.allowed, false);

  const expiredRes = evaluatePermissionSnapshot({
    user: adminAitm,
    moduleCode: "students",
    action: "view",
    moduleMeta: { code: "students", status: "PUBLISHED", isRentableToColleges: true },
    assignments: [
      {
        id: "a_exp",
        scopeLevel: "USER",
        targetUserId: adminAitm.userId,
        allowedActions: ["view"],
        deniedActions: [],
        status: "ACTIVE",
        expiresAt: new Date(Date.now() - 86400000),
      },
    ],
  });
  assert.equal(expiredRes.allowed, false);
  passed += 1;
  console.log("  PASS  Hierarchy precedence & expired assignment enforcement");

  const explicitDenyRes = evaluatePermissionSnapshot({
    user: adminAitm,
    moduleCode: "students",
    action: "export",
    moduleMeta: { code: "students", status: "PUBLISHED", isRentableToColleges: true },
    assignments: [
      {
        id: "a_role",
        scopeLevel: "ROLE",
        targetRole: "COLLEGE_ADMIN",
        allowedActions: ["view", "export", "print"],
        deniedActions: ["export"],
        status: "ACTIVE",
      },
    ],
  });
  assert.equal(explicitDenyRes.allowed, false);
  assert.equal(
    evaluatePermissionSnapshot({
      user: superAdmin,
      moduleCode: "master_control",
      action: "manage",
      moduleMeta: { code: "master_control", status: "DRAFT", isRentableToColleges: false },
    }).allowed,
    true
  );
  passed += 1;
  console.log("  PASS  15-action evaluation, explicit deniedActions override & SUPER_ADMIN control");

  for (const modCode of ["agents", "subscriptions", "master_control"]) {
    assert.equal(
      evaluatePermissionSnapshot({
        user: orgAdminA,
        moduleCode: modCode,
        action: "view",
        moduleMeta: { code: modCode, status: "PUBLISHED", isRentableToColleges: false },
      }).allowed,
      false
    );
    assert.equal(
      evaluatePermissionSnapshot({
        user: adminAitm,
        moduleCode: modCode,
        action: "view",
        moduleMeta: { code: modCode, status: "PUBLISHED", isRentableToColleges: false },
        collegeSubscribedErpModules: ["dashboard", "students"],
      }).allowed,
      false
    );
  }
  passed += 1;
  console.log("  PASS  Non-rentable HQ/Platform modules never leak to College Admin / ORG_ADMIN");

  // Phase 4 Student Portal Self-Isolation & DB-Driven Navigation checks
  assertStudentSelfAccess(studentArjun, "student_arjun_1");
  assert.throws(() => assertStudentSelfAccess(studentArjun, "student_other_2"), TenantAccessError);
  assert.throws(() => assertStudentSelfAccess(agentRavi, "student_arjun_1"), TenantAccessError);
  passed += 1;
  console.log("  PASS  assertStudentSelfAccess strictly isolates Student A from Student B & Agents");

  const collegeNav = filterNavigationFromRegistry({
    role: "COLLEGE_ADMIN",
    effectiveModules: ["dashboard", "students", "library", "agents", "subscriptions", "master_control"],
    isRentedCollege: true,
    collegeSubscribedErpModules: ["dashboard", "students", "library"],
    registryModules: [
      { code: "dashboard", status: "PUBLISHED", isRentableToColleges: true },
      { code: "students", status: "PUBLISHED", isRentableToColleges: true },
      { code: "library", status: "UNPUBLISHED", isRentableToColleges: true },
      { code: "agents", status: "PUBLISHED", isRentableToColleges: false },
      { code: "subscriptions", status: "PUBLISHED", isRentableToColleges: false },
      { code: "master_control", status: "PUBLISHED", isRentableToColleges: false },
    ],
  });
  const navHrefs = collegeNav.groups.flatMap((g) => g.items.map((i) => i.href));
  assert.equal(navHrefs.includes("/students"), true);
  assert.equal(navHrefs.includes("/library"), false);
  assert.equal(navHrefs.includes("/agents"), false);
  assert.equal(navHrefs.includes("/subscriptions"), false);
  assert.equal(navHrefs.includes("/master-control"), false);
  assert.equal(collegeNav.unpublishedModuleCodes.includes("library"), true);
  passed += 1;
  console.log("  PASS  DB-driven navigation hides UNPUBLISHED & non-rentable HQ/Platform modules");

  passed += await runPhase5EnginesTests();

  console.log(`\nAll ${passed} Phase 1–7 + Multi-Org + Master Registry + Student/Nav + Phase 5 Engine tests PASSED.\n`);
})();
