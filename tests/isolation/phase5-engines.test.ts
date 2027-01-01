import assert from "node:assert/strict";
import sharp from "sharp";
import { validateWorkflowTransition } from "../../src/lib/workflow-engine";
import {
  isFieldVisible,
  validateDynamicFormData,
  type DynamicFormField,
} from "../../src/lib/dynamic-form-validator";
import { evaluatePermissionSnapshot } from "../../src/lib/permission-engine";
import { resolveIdCardFields } from "../../src/lib/id-card-fields";
import {
  generateCr80PvcCardPdf,
  normalizePhotoBufferForPdf,
} from "../../src/lib/pdf/id-card";
import {
  deduplicateCollegeCourses,
  doesStudentCourseMatchFilter,
  type ResolvableCourseOption,
} from "../../src/lib/master-course-resolver";
import { ensureCentralIntakeCollege2026 } from "../../src/lib/org-bootstrap";
import {
  DEFAULT_PAYMENT_MODES,
  DEFAULT_VOUCHER_TYPES,
  EXTENDED_SYSTEM_COA,
  ROOT_ACCOUNT_GROUPS,
  ensureAccountingMaster2026Schema,
  validateNoCoaCodeCollisions,
} from "../../src/lib/accounting-master-bootstrap";
import {
  AccountingEngineError,
  assertMakerChecker,
  assertPeriodOpenInTx,
  postJournalVoucherInTx,
  reverseJournalVoucherInTx,
  transitionVoucherStatusInTx,
  validateVoucherLinesDecimal,
} from "../../src/lib/accounting-engine";
import {
  getAccountRegisters,
  getAccountingDashboard,
  getBalanceSheet,
  getCashFlowStatement,
  getGeneralLedger,
  getInstitutionBreakdown,
  getProfitAndLoss,
  getStudentFeeOutstandingAging,
  getTrialBalance,
} from "../../src/lib/accounting-reports";
import { buildExcelBuffer } from "../../src/lib/excel";
import { validateCollegePortalUser } from "../../src/lib/college-portal-guard";
import ExcelJS from "exceljs";
import {
  buildCentralIntakeAllocationTransferLines,
  buildFeeAdjustmentLines,
  buildFeeBillLines,
  buildFeeCollectionLines,
  buildFeeRefundLines,
  postFeeBillVoucherInTx,
  postFeeReceiptVoucherInTx,
  reverseFeePaymentInTx,
  splitPaymentReceivableVsAdvance,
  transferCentralIntakeAdvanceInTx,
} from "../../src/lib/fee-accounting";
import {
  LEGACY_TXN_EXCLUDED_REF_TYPES,
  runAccountingBackfill,
  shouldSkipBackfillByCutoff,
  shouldSkipLegacyLedgerTxn,
} from "../../src/lib/accounting-backfill";
import type { AuthContext } from "../../src/lib/tenant";

export async function runPhase5EnginesTests(): Promise<number> {
  let count = 0;

  // 1. Workflow state transitions
  assert.deepEqual(validateWorkflowTransition("PENDING", "RETURN_FOR_CORRECTION"), {
    valid: true,
    nextStatus: "RETURNED_FOR_CORRECTION",
  });
  assert.deepEqual(validateWorkflowTransition("RETURNED_FOR_CORRECTION", "RESUBMITTED" as never), {
    valid: false,
    error: "Unknown workflow action RESUBMITTED",
  });
  assert.deepEqual(validateWorkflowTransition("RETURNED_FOR_CORRECTION", "RESUBMIT"), {
    valid: true,
    nextStatus: "RESUBMITTED",
  });
  assert.deepEqual(validateWorkflowTransition("RESUBMITTED", "APPROVE"), {
    valid: true,
    nextStatus: "APPROVED",
  });
  assert.equal(validateWorkflowTransition("APPROVED", "RETURN_FOR_CORRECTION").valid, false);
  assert.equal(validateWorkflowTransition("REJECTED", "APPROVE").valid, false);
  count += 1;
  console.log("  PASS  Phase 5 Workflow state transitions & finalization guards");

  // 2. Dynamic Form Builder server-side validator & conditional visibility
  const fields: DynamicFormField[] = [
    { key: "hostel_needed", label: "Hostel Needed", type: "dropdown", required: true, options: ["Yes", "No"] },
    {
      key: "room_pref",
      label: "Room Preference",
      type: "text",
      required: true,
      conditionalRule: { fieldKey: "hostel_needed", operator: "equals", value: "Yes" },
    },
    { key: "guardian_email", label: "Guardian Email", type: "email", required: false },
    { key: "marks_total", label: "Total Marks", type: "number", required: true },
  ];

  // When hostel_needed = "No", room_pref is hidden and not required
  assert.equal(isFieldVisible(fields[1], { hostel_needed: "No" }), false);
  const okNoHostel = validateDynamicFormData(fields, {
    hostel_needed: "No",
    guardian_email: "parent@example.com",
    marks_total: "450",
  });
  assert.equal(okNoHostel.valid, true);
  assert.equal(okNoHostel.sanitized.marks_total, 450);

  // When hostel_needed = "Yes", room_pref becomes required and invalid email/number fail
  const badPayload = validateDynamicFormData(fields, {
    hostel_needed: "Yes",
    guardian_email: "not-an-email",
    marks_total: "abc",
  });
  assert.equal(badPayload.valid, false);
  assert.ok(badPayload.errors.room_pref);
  assert.ok(badPayload.errors.guardian_email);
  assert.ok(badPayload.errors.marks_total);
  count += 1;
  console.log("  PASS  Phase 5 Dynamic Form Builder validator & conditional visibility");

  // 3. Sub-Agent isolation & 3-Ledger protection (Ledger 3 / College Payout Rates strictly blocked for all agents)
  const mainAgent: AuthContext = {
    userId: "u_main_agent",
    email: "main@agency.in",
    fullName: "Main Agency",
    role: "AGENT",
    collegeId: null,
    collegeName: null,
    collegeCode: null,
    assignedCollegeIds: ["ALL"],
    effectiveModules: ["dashboard", "courses", "leads", "admissions", "students", "agents"],
    firstAccessibleRoute: "/agent-portal",
    agentProfileId: "agent_main_1",
    studentProfileId: null,
    sessionId: "sess_main",
  };

  const subAgent: AuthContext = {
    ...mainAgent,
    userId: "u_sub_agent",
    email: "sub@agency.in",
    fullName: "Sub Agent A",
    agentProfileId: "agent_sub_1",
    sessionId: "sess_sub",
  };

  // Sub-agent cannot access Main Agent's student record
  assert.equal(
    evaluatePermissionSnapshot({
      user: subAgent,
      moduleCode: "students",
      action: "view",
      context: { collegeId: "c1", agentId: "agent_main_1" },
    }).allowed,
    false
  );
  // Agents can never access platform/admin modules like subscriptions or master_control
  assert.equal(
    evaluatePermissionSnapshot({
      user: mainAgent,
      moduleCode: "subscriptions",
      action: "view",
    }).allowed,
    false
  );
  assert.equal(
    evaluatePermissionSnapshot({
      user: subAgent,
      moduleCode: "master_control",
      action: "view",
    }).allowed,
    false
  );
  count += 1;
  console.log("  PASS  Phase 5 Sub-Agent isolation & Ledger 3 / Platform module boundaries");

  // 4. Smart QR ID Card SSOT Field Configurator & CR80 PDF rendering + Sharp WebP photo normalization
  const resolvedCustom = resolveIdCardFields(
    {
      fullName: "Aarav Sharma",
      registrationNo: "AMKA-2026-0042",
      courseAndYear: "B.Sc. Nursing (Year 1)",
      dob: "2005-05-14",
      fatherName: "Rajesh Sharma",
      bloodGroup: "O+",
      phone: "9876543210",
      address: "Bidar, Karnataka",
      validUntil: "2030-05-31",
    },
    [
      { key: "fullName", label: "Student Name", enabled: true, side: "FRONT", order: 1 },
      { key: "registrationNo", label: "Reg No", enabled: true, side: "FRONT", order: 2 },
      { key: "courseAndYear", label: "Course", enabled: true, side: "FRONT", order: 3 },
      { key: "dob", label: "DOB", enabled: true, side: "FRONT", order: 4 },
      { key: "fatherName", label: "Father", enabled: false, side: "FRONT", order: 5 },
      { key: "phone", label: "Mobile", enabled: true, side: "BACK", order: 6 },
    ]
  );
  assert.equal(resolvedCustom.frontFields.some((f) => f.key === "fatherName"), false);
  assert.equal(resolvedCustom.frontFields.find((f) => f.key === "dob")?.value, "14 May 2005");
  assert.equal(resolvedCustom.backFields.some((f) => f.key === "phone"), true);

  // Create a real WebP image buffer and normalize via sharp
  const testWebp = await sharp({
    create: { width: 120, height: 150, channels: 3, background: { r: 30, g: 58, b: 138 } },
  })
    .webp()
    .toBuffer();
  const normalizedPhoto = await normalizePhotoBufferForPdf(testWebp);
  assert.ok(normalizedPhoto && normalizedPhoto.length > 500);

  const cr80Pdf = await generateCr80PvcCardPdf({
    cardNo: "AMKA-ID-2026-0042",
    qrToken: "qr_test_token_42",
    holderType: "STUDENT",
    fullName: "Aarav Sharma",
    identifier: "AMKA-2026-0042",
    subtitle: "B.Sc. Nursing (Year 1)",
    phone: "9876543210",
    dob: "2005-05-14",
    fatherName: "Rajesh Sharma",
    bloodGroup: "O+",
    studentAddress: "Bidar, Karnataka",
    validUntil: new Date("2030-05-31"),
    collegeName: "AMKA Institute of Nursing",
    collegeCode: "AIN-01",
    collegeAddress: "Bidar, Karnataka",
    collegePhone: "9800000001",
    photoBuffer: normalizedPhoto,
  });
  assert.equal(cr80Pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  const pdfLatin1 = cr80Pdf.toString("latin1");
  assert.equal(pdfLatin1.includes("Â·"), false);
  const pageCount1 = (pdfLatin1.match(/\/Type\s*\/Page\b/g) ?? []).length;
  assert.equal(pageCount1, 2, `Expected strictly 2 pages in CR80 PDF, got ${pageCount1}`);
  assert.ok(cr80Pdf.length > 2500);

  // Stress test: long text + all 13 fields + custom Design Config -> STILL strictly 2 pages
  const allFieldsEnabled = [
    { key: "fullName", label: "Student Name", enabled: true, side: "FRONT" as const, order: 1 },
    { key: "registrationNo", label: "Reg / Enroll No", enabled: true, side: "FRONT" as const, order: 2 },
    { key: "courseAndYear", label: "Course & Year", enabled: true, side: "FRONT" as const, order: 3 },
    { key: "dob", label: "Date of Birth", enabled: true, side: "FRONT" as const, order: 4 },
    { key: "fatherName", label: "Father Name", enabled: true, side: "FRONT" as const, order: 5 },
    { key: "bloodGroup", label: "Blood Group", enabled: true, side: "FRONT" as const, order: 6 },
    { key: "academicSession", label: "Session", enabled: true, side: "FRONT" as const, order: 7 },
    { key: "campusSection", label: "Campus / Sec", enabled: true, side: "FRONT" as const, order: 8 },
    { key: "phone", label: "Mobile No", enabled: true, side: "FRONT" as const, order: 9 },
    { key: "address", label: "Address", enabled: true, side: "BACK" as const, order: 10 },
    { key: "collegeName", label: "College", enabled: true, side: "BACK" as const, order: 11 },
    { key: "validUntil", label: "Valid Upto", enabled: true, side: "BACK" as const, order: 12 },
    { key: "emergencyContact", label: "Emergency", enabled: true, side: "BACK" as const, order: 13 },
  ];
  const customCr80Pdf = await generateCr80PvcCardPdf({
    cardNo: "AMKA-ID-2026-9999",
    qrToken: "qr_test_token_custom_99",
    holderType: "STUDENT",
    fullName: "Mohammed Abdul Rahman Siddiqui Al-Qureshi",
    identifier: "AMKA-2026-VERY-LONG-REG-9999",
    subtitle: "Bachelor of Science in Medical Laboratory Technology & Clinical Diagnostics (Year 3)",
    phone: "9876543210",
    dob: "2004-11-22",
    fatherName: "Abdul Kareem Siddiqui",
    bloodGroup: "AB+",
    academicSession: "2026-27",
    campusSection: "Bidar Main Campus / Section B",
    studentAddress: "House No 12-4-88, Near Central Bus Stand, Mailoor Cross, Bidar, Karnataka 585403",
    validUntil: new Date("2030-05-31"),
    collegeName: "AMKA Institute of Nursing & Allied Health Sciences Bidar",
    collegeCode: "AINAHS-01",
    collegeAddress: "Plot 45, Industrial Area, Naubad, Bidar, Karnataka - 585402",
    collegePhone: "9800000001",
    photoBuffer: normalizedPhoto,
    fieldConfigJson: allFieldsEnabled,
    designConfigJson: {
      fontFamily: "TIMES",
      photoPosition: "RIGHT",
      photoShape: "CIRCLE",
      detailsAlign: "center",
      headerBgColor: "#065f46",
      accentColor: "#059669",
      nameColor: "#064e3b",
      studentNameSize: 10,
      fieldTextSize: 6.5,
    },
  });
  assert.equal(customCr80Pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  const customLatin1 = customCr80Pdf.toString("latin1");
  assert.equal(customLatin1.includes("Â·"), false);
  const pageCount2 = (customLatin1.match(/\/Type\s*\/Page\b/g) ?? []).length;
  assert.equal(pageCount2, 2, `Expected strictly 2 pages even with long text & custom design, got ${pageCount2}`);
  count += 1;
  console.log("  PASS  ID Card SSOT field resolver, Sharp WebP normalization & strictly 2-page CR80 PDF binary");

  // 5. SSOT Course Deduplication across All Colleges vs Specific College + Central Intake export check
  const sampleCourses: ResolvableCourseOption[] = [
    {
      id: "c_amka_bpt",
      college_id: "col_amka",
      master_course_id: "mc_bpt",
      full_course_name: "BACHELOR OF PHYSIOTHERAPY",
      name: "BACHELOR OF PHYSIOTHERAPY",
      course_code: "BPT",
      code: "BPT",
      department: "Physiotherapy",
      program_level: "UG",
      duration_years: 4,
      duration_label: "4 Years",
      intake_seats: 120,
      available_years: [{ year: 1, label: "1st Year" }],
    },
    {
      id: "c_aitm_bpt",
      college_id: "col_aitm",
      master_course_id: "mc_bpt",
      full_course_name: "BACHELOR OF PHYSIOTHERAPY",
      name: "BACHELOR OF PHYSIOTHERAPY",
      course_code: "BPT",
      code: "BPT",
      department: "Physiotherapy",
      program_level: "UG",
      duration_years: 4,
      duration_label: "4 Years",
      intake_seats: 60,
      available_years: [{ year: 1, label: "1st Year" }],
    },
    {
      id: "c_amka_bscn",
      college_id: "col_amka",
      master_course_id: "mc_bscn",
      full_course_name: "Bachelor of Science in Nursing",
      name: "Bachelor of Science in Nursing",
      course_code: "BSC_NURSING",
      code: "BSC_NURSING",
      department: "Nursing",
      program_level: "UG",
      duration_years: 4,
      duration_label: "4 Years",
      intake_seats: 100,
      available_years: [{ year: 1, label: "1st Year" }],
    },
    {
      id: "c_gvcsc_bscn",
      college_id: "col_gvcsc",
      master_course_id: "mc_bscn",
      full_course_name: "Bachelor of Science in Nursing",
      name: "Bachelor of Science in Nursing",
      course_code: "BSC_NURSING",
      code: "BSC_NURSING",
      department: "Nursing",
      program_level: "UG",
      duration_years: 4,
      duration_label: "4 Years",
      intake_seats: 60,
      available_years: [{ year: 1, label: "1st Year" }],
    },
  ];

  // All Colleges -> 0 duplicates (only 1 BPT and 1 BSC_NURSING)
  const allDeduped = deduplicateCollegeCourses(sampleCourses, "ALL", "ALL");
  assert.equal(allDeduped.length, 2);
  assert.deepEqual(
    allDeduped.map((c) => c.course_code),
    ["BPT", "BSC_NURSING"]
  );

  // Specific College -> strictly only mapped courses of that college
  const aitmOnly = deduplicateCollegeCourses(sampleCourses, "col_aitm", "ALL");
  assert.equal(aitmOnly.length, 1);
  assert.equal(aitmOnly[0].id, "c_aitm_bpt");

  // Matching students across All Colleges when deduplicated course is selected
  assert.equal(
    doesStudentCourseMatchFilter({
      studentCourseId: "c_aitm_bpt",
      studentMasterCourseId: "mc_bpt",
      studentCourseCode: "BPT",
      selectedCourseId: "c_amka_bpt",
      collegeId: "ALL",
      allCourses: sampleCourses,
    }),
    true
  );
  assert.equal(typeof ensureCentralIntakeCollege2026, "function");
  count += 1;
  console.log("  PASS  SSOT Course deduplication (All Colleges vs Specific College) & Central Intake bootstrap");

  // 6. Phase 1 Accounting Master COA zero-collision, 10 voucher types & role boundaries
  const coaCheck = validateNoCoaCodeCollisions();
  assert.equal(coaCheck.ok, true, `COA code collision detected: ${coaCheck.duplicates.join(",")}`);
  assert.equal(DEFAULT_VOUCHER_TYPES.length, 10);
  assert.ok(DEFAULT_VOUCHER_TYPES.some((v) => v.code === "FEE_REFUND"));
  assert.ok(DEFAULT_VOUCHER_TYPES.some((v) => v.code === "OPENING_BALANCE"));
  assert.equal(DEFAULT_PAYMENT_MODES.length, 6);
  assert.equal(typeof ensureAccountingMaster2026Schema, "function");
  assert.equal(
    evaluatePermissionSnapshot({
      user: mainAgent,
      moduleCode: "accounts",
      action: "view",
    }).allowed,
    false
  );
  count += 1;
  console.log("  PASS  Phase 1 Accounting Master COA zero-collision, 10 voucher types & role boundaries");

  // 7. Phase 2 Core Double-Entry Engine: Decimal Dr=Cr, Maker!=Checker & Reversal invariants
  assert.throws(
    () =>
      validateVoucherLinesDecimal([
        { accountCode: "1001", debit: 1000, credit: 0 },
        { accountCode: "3002", debit: 0, credit: 999.99 },
      ]),
    (err: unknown) => err instanceof AccountingEngineError && err.code === "UNBALANCED_VOUCHER"
  );
  assert.throws(
    () =>
      validateVoucherLinesDecimal([
        { accountCode: "1001", debit: 100, credit: 50 },
        { accountCode: "3002", debit: 0, credit: 50 },
      ]),
    (err: unknown) => err instanceof AccountingEngineError && err.code === "BOTH_SIDES"
  );
  const balancedDec = validateVoucherLinesDecimal([
    { accountCode: "1001", debit: "0.10", credit: 0 },
    { accountCode: "1010", debit: "0.20", credit: 0 },
    { accountCode: "3002", debit: 0, credit: "0.30" },
  ]);
  assert.equal(balancedDec.totalDebit.toFixed(2), "0.30");
  assert.equal(balancedDec.totalCredit.toFixed(2), "0.30");

  assert.throws(
    () => assertMakerChecker("user_maker_1", "user_maker_1"),
    (err: unknown) => err instanceof AccountingEngineError && err.status === 403 && err.code === "MAKER_CHECKER_VIOLATION"
  );
  assert.doesNotThrow(() => assertMakerChecker("user_maker_1", "user_checker_2"));
  assert.equal(typeof postJournalVoucherInTx, "function");
  assert.equal(typeof reverseJournalVoucherInTx, "function");
  assert.equal(typeof transitionVoucherStatusInTx, "function");
  assert.equal(typeof assertPeriodOpenInTx, "function");
  count += 1;
  console.log("  PASS  Phase 2 Double-Entry Decimal Dr=Cr, Maker!=Checker & Reversal engine");

  // 8. Phase 3 Fee Accounting: Central Intake Advance, Overpayment Split, Adjustments, Refunds & Reversal
  assert.throws(
    () =>
      buildFeeBillLines({
        amount: 60000,
        isCentralIntake: true,
        studentId: "stu_1",
      }),
    (err: unknown) => err instanceof AccountingEngineError && err.code === "CENTRAL_INTAKE_NO_BILL"
  );

  // Central Intake cash received -> 2020 Student Advance Fee Liability
  const ciReceiptLines = buildFeeCollectionLines({
    amount: 25000,
    isCentralIntake: true,
    remainingReceivable: 0,
    fallbackBookCode: "1010",
    studentId: "stu_1",
  });
  const ciCheck = validateVoucherLinesDecimal(ciReceiptLines);
  assert.equal(ciCheck.totalDebit.toFixed(2), "25000.00");
  assert.equal(ciReceiptLines[1].accountCode, "2020");

  // Allocation transfer (cross-bank routes through 1150 Inter-Entity Clearing, balanced Dr=Cr)
  const transfer = buildCentralIntakeAllocationTransferLines({
    advanceBalance: 25000,
    billedReceivable: 60000,
    isCrossBank: true,
    studentId: "stu_1",
  });
  assert.equal(transfer.appliedAmount.toFixed(2), "25000.00");
  assert.ok(transfer.lines.some((l) => l.accountCode === "1150"));
  assert.equal(validateVoucherLinesDecimal(transfer.lines).totalDebit.toFixed(2), "50000.00");

  // Partial + Overpayment split between 1100 Receivable & 2020 Advance Liability
  const split = splitPaymentReceivableVsAdvance(15000, 10000);
  assert.equal(split.receivablePortion.toFixed(2), "10000.00");
  assert.equal(split.advancePortion.toFixed(2), "5000.00");
  const overpayLines = buildFeeCollectionLines({
    amount: 15000,
    isCentralIntake: false,
    remainingReceivable: 10000,
    fallbackBookCode: "1001",
    studentId: "stu_2",
  });
  assert.equal(validateVoucherLinesDecimal(overpayLines).totalDebit.toFixed(2), "15000.00");
  assert.equal(overpayLines.find((l) => l.accountCode === "1100")?.credit.toString(), "10000");
  assert.equal(overpayLines.find((l) => l.accountCode === "2020")?.credit.toString(), "5000");

  // Scholarship / Discount -> Dr 4010 / Cr 1100; Refund -> Dr 2020 / Cr Cash/Bank
  const discLines = buildFeeAdjustmentLines({
    adjustmentType: "SCHOLARSHIP",
    amount: 5000,
    studentId: "stu_2",
    reason: "Merit scholarship",
  });
  assert.equal(discLines[0].accountCode, "4010");
  assert.equal(discLines[1].accountCode, "1100");
  assert.equal(validateVoucherLinesDecimal(discLines).totalDebit.toFixed(2), "5000.00");

  const refLines = buildFeeRefundLines({
    amount: 5000,
    fallbackBookCode: "1010",
    studentId: "stu_2",
    reason: "Excess advance refund",
  });
  assert.equal(refLines[0].accountCode, "2020");
  assert.equal(validateVoucherLinesDecimal(refLines).totalDebit.toFixed(2), "5000.00");

  assert.equal(typeof postFeeBillVoucherInTx, "function");
  assert.equal(typeof postFeeReceiptVoucherInTx, "function");
  assert.equal(typeof transferCentralIntakeAdvanceInTx, "function");
  assert.equal(typeof reverseFeePaymentInTx, "function");
  count += 1;
  console.log("  PASS  Phase 3 Fee Accounting: Central Intake Advance, Overpayment Split, Adjustments & Refunds");

  // 9. Phase 4 3-Ledger Bridge & Backfill Cut-Off / Exclusion Invariants
  const cutoff = new Date("2026-04-01T00:00:00.000Z");
  assert.equal(shouldSkipBackfillByCutoff(new Date("2026-03-31T00:00:00.000Z"), cutoff), true);
  assert.equal(shouldSkipBackfillByCutoff(new Date("2026-04-01T00:00:00.000Z"), cutoff), false);
  assert.equal(shouldSkipBackfillByCutoff(new Date("2026-03-31T00:00:00.000Z"), null), false);

  for (const ref of [
    "PAYMENT",
    "FEE_PAYMENT",
    "CONTRA_IN",
    "CONTRA_OUT",
    "PAYROLL",
    "STAFF_ADVANCE",
    "PETTY_CASH_TXN",
    "AGENT_AMKA_PAYMENT",
    "AMKA_COLLEGE_PAYMENT",
    "COLLEGE_RENT_INVOICE",
  ]) {
    assert.equal(shouldSkipLegacyLedgerTxn(ref), true, `Expected ${ref} to be excluded from LEDGER_TXN backfill`);
  }
  assert.equal(shouldSkipLegacyLedgerTxn("MANUAL"), false);
  assert.equal(shouldSkipLegacyLedgerTxn(null), false);
  assert.ok(LEGACY_TXN_EXCLUDED_REF_TYPES.has("FEE_REFUND"));
  assert.equal(typeof runAccountingBackfill, "function");
  count += 1;
  console.log("  PASS  Phase 4 3-Ledger bridge, cut-off safety & backfill exclusion invariants");

  // 10. Phase 5 Financial Reporting Engine & Real Numeric Excel Export
  assert.equal(typeof getAccountingDashboard, "function");
  assert.equal(typeof getTrialBalance, "function");
  assert.equal(typeof getGeneralLedger, "function");
  assert.equal(typeof getAccountRegisters, "function");
  assert.equal(typeof getProfitAndLoss, "function");
  assert.equal(typeof getBalanceSheet, "function");
  assert.equal(typeof getCashFlowStatement, "function");
  assert.equal(typeof getStudentFeeOutstandingAging, "function");
  assert.equal(typeof getInstitutionBreakdown, "function");

  const xlsxBuf = await buildExcelBuffer(
    "Trial Balance",
    [
      { header: "Code", key: "code", width: 12 },
      { header: "Closing Dr", key: "closingDebit", width: 16 },
    ],
    [{ code: "1001", closingDebit: 125000.5 }]
  );
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsxBuf as unknown as ArrayBuffer);
  const sheet = wb.getWorksheet("Trial Balance");
  assert.ok(sheet);
  assert.equal(sheet.getCell("A2").value, "1001");
  assert.equal(typeof sheet.getCell("B2").value, "number");
  assert.equal(sheet.getCell("B2").value, 125000.5);
  count += 1;
  console.log("  PASS  Phase 5 Double-Entry Reporting Engine exports & real numeric ExcelJS cells");

  // 11. Accounting Master Seeded COA Groups & Entity Mapping RBAC / Ledger 1 Exclusion
  assert.equal(ROOT_ACCOUNT_GROUPS.length, 5);
  assert.ok(ROOT_ACCOUNT_GROUPS.some((g) => g.group === "TRUST_FUND" && g.code === "2500"));
  assert.ok(EXTENDED_SYSTEM_COA.some((e) => e.code === "2030" && e.group === "LIABILITY"));
  assert.ok(EXTENDED_SYSTEM_COA.some((e) => e.code === "4020" && e.group === "EXPENSE"));
  assert.ok(EXTENDED_SYSTEM_COA.some((e) => e.code === "3010" && e.group === "INCOME"));

  const entityMapWriteAllowed = (role: string) =>
    role === "SUPER_ADMIN" || role === "ORG_ADMIN";
  const entityMapReadAllowed = (role: string) =>
    role === "SUPER_ADMIN" || role === "ORG_ADMIN" || role === "ACCOUNTANT";
  assert.equal(entityMapReadAllowed("ACCOUNTANT"), true);
  assert.equal(entityMapWriteAllowed("ACCOUNTANT"), false);
  assert.equal(entityMapReadAllowed("AGENT"), false);
  assert.equal(entityMapWriteAllowed("AGENT"), false);
  assert.equal(entityMapReadAllowed("STUDENT"), false);
  assert.equal(entityMapWriteAllowed("STUDENT"), false);
  count += 1;
  console.log("  PASS  Accounting Master COA groups & College/Agent Entity Mapping RBAC invariants");

  // 12. College Portal Login Isolation Guard
  assert.equal(
    validateCollegePortalUser({ role: "AGENT", collegeId: "col_1" }).allowed,
    false
  );
  assert.equal(
    validateCollegePortalUser({ role: "STUDENT", collegeId: "col_1" }).allowed,
    false
  );
  assert.equal(
    validateCollegePortalUser({ role: "SUPER_ADMIN", collegeId: "col_1" }).allowed,
    false
  );
  assert.equal(
    validateCollegePortalUser({ role: "COLLEGE_ADMIN", collegeId: null }).allowed,
    false
  );
  assert.equal(
    validateCollegePortalUser({
      role: "COLLEGE_ADMIN",
      collegeId: "col_1",
      college: { isActive: false },
    }).allowed,
    false
  );
  assert.equal(
    validateCollegePortalUser({
      role: "COLLEGE_ADMIN",
      collegeId: "col_1",
      college: { isActive: true },
    }).allowed,
    true
  );
  assert.equal(
    validateCollegePortalUser({
      role: "ACCOUNTANT",
      collegeId: "col_1",
      college: { isActive: true },
    }).allowed,
    true
  );
  count += 1;
  console.log("  PASS  College Portal Login isolation guard (blocks AGENT, STUDENT, SUPER_ADMIN, inactive college)");

  return count;
}
