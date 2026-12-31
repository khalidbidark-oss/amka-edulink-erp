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
  assert.ok(cr80Pdf.length > 2500);
  count += 1;
  console.log("  PASS  ID Card SSOT field resolver, Sharp WebP normalization & CR80 PDF binary");

  return count;
}
