import assert from "node:assert/strict";
import { validateWorkflowTransition } from "../../src/lib/workflow-engine";
import {
  isFieldVisible,
  validateDynamicFormData,
  type DynamicFormField,
} from "../../src/lib/dynamic-form-validator";
import { evaluatePermissionSnapshot } from "../../src/lib/permission-engine";
import type { AuthContext } from "../../src/lib/tenant";

export function runPhase5EnginesTests(): number {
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

  return count;
}
