import { z } from "zod";
import {
  BillingCycle,
  HostelType,
  LeaveStatus,
  MessFacility,
  VehicleType,
} from "@prisma/client";

export const salaryStructureSchema = z.object({
  staffId: z.string().min(1),
  basicPay: z.coerce.number().positive(),
  hra: z.coerce.number().min(0).default(0),
  allowances: z.coerce.number().min(0).default(0),
  pfEnabled: z.boolean().default(true),
  pfPercent: z.coerce.number().min(0).max(25).default(12),
  esiEnabled: z.boolean().default(false),
  esiPercent: z.coerce.number().min(0).max(10).default(0.75),
  tdsPercent: z.coerce.number().min(0).max(40).default(0),
});

export const leaveRequestSchema = z.object({
  staffId: z.string().optional(),
  leaveTypeId: z.string().min(1),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  reason: z.string().trim().min(3).max(400),
});

export const leaveDecisionSchema = z.object({
  status: z.enum([LeaveStatus.APPROVED, LeaveStatus.REJECTED]),
});

export const runPayrollSchema = z.object({
  collegeId: z.string().optional(),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2020).max(2050),
  workingDays: z.coerce.number().int().min(1).max(31).default(30),
});

// ---------------- Hostels ----------------

export const hostelSchema = z.object({
  collegeId: z.string().trim().optional().nullable(),
  hostelCode: z.string().trim().toUpperCase().max(24).optional().or(z.literal("")),
  name: z.string().trim().min(2, "Hostel name must be at least 2 characters").max(120),
  type: z.nativeEnum(HostelType).default(HostelType.BOYS),
  address: z.string().trim().max(240).optional().or(z.literal("")),
  wardenFacultyId: z.string().trim().optional().nullable().or(z.literal("")),
  wardenName: z.string().trim().max(120).optional().or(z.literal("")),
  wardenPhone: z.string().trim().max(20).optional().or(z.literal("")),
  totalFloors: z.coerce.number().int().min(1).max(30).default(1),
  messFacility: z.nativeEnum(MessFacility).default(MessFacility.OPTIONAL),
  defaultHostelFee: z.coerce.number().min(0).default(0),
  defaultMessFee: z.coerce.number().min(0).default(0),
  securityDeposit: z.coerce.number().min(0).default(0),
  billingCycle: z.nativeEnum(BillingCycle).default(BillingCycle.YEAR),
  isActive: z.boolean().default(true),
});

export const hostelUpdateSchema = hostelSchema.partial();

export const hostelRoomSchema = z.object({
  hostelId: z.string().min(1, "Hostel is required"),
  roomNo: z.string().trim().min(1, "Room number is required").max(30),
  floor: z.string().trim().max(30).optional().or(z.literal("")),
  roomType: z.string().trim().min(1).max(40).default("2-Sharing"),
  acType: z.enum(["AC", "Non-AC"]).default("Non-AC"),
  capacity: z.coerce.number().int().min(1, "Capacity must be at least 1").max(30).default(2),
  monthlyFee: z.coerce.number().min(0, "Room fee cannot be negative"),
  monthlyMessFee: z.coerce.number().min(0).default(0),
  billingCycle: z.nativeEnum(BillingCycle).default(BillingCycle.YEAR),
  status: z.enum(["ACTIVE", "MAINTENANCE"]).default("ACTIVE"),
  isActive: z.boolean().default(true),
});

export const hostelRoomUpdateSchema = hostelRoomSchema.omit({ hostelId: true }).partial();

export const hostelAllocateSchema = z.object({
  roomId: z.string().min(1, "Room is required"),
  bedId: z.string().trim().optional().nullable(),
  academicSessionId: z.string().trim().optional().nullable().or(z.literal("")),
  studentId: z.string().min(1, "Student is required"),
  bedNo: z.coerce.number().int().min(1).optional(),
  startDate: z.string().min(1, "Check-in date is required"),
  linkFeeUnits: z.coerce.number().int().min(1).max(12).default(1),
  customFeeAmount: z.coerce.number().min(0).optional().nullable(),
  messFee: z.coerce.number().min(0).default(0),
  cautionDepositAmount: z.coerce.number().min(0).default(0),
  depositStatus: z.enum(["PENDING", "COLLECTED", "REFUNDED", "ADJUSTED"]).default("PENDING"),
  emergencyGuardianName: z.string().trim().max(120).optional().or(z.literal("")),
  guardianPhone: z.string().trim().max(20).optional().or(z.literal("")),
  remarks: z.string().trim().max(400).optional().or(z.literal("")),
  confirmGenderMismatch: z.boolean().optional(),
  createLinkedFee: z.boolean().default(true),
});

export const hostelAllocUpdateSchema = z.object({
  action: z.enum(["EDIT", "SHIFT"]).optional().default("EDIT"),
  bedNo: z.coerce.number().int().min(1).optional(),
  startDate: z.string().optional(),
  feeAmount: z.coerce.number().min(0).optional(),
  messFee: z.coerce.number().min(0).optional(),
  cautionDepositAmount: z.coerce.number().min(0).optional(),
  depositStatus: z.enum(["PENDING", "COLLECTED", "REFUNDED", "ADJUSTED"]).optional(),
  emergencyGuardianName: z.string().trim().max(120).optional().or(z.literal("")),
  guardianPhone: z.string().trim().max(20).optional().or(z.literal("")),
  remarks: z.string().trim().max(400).optional().or(z.literal("")),
  // Shift fields
  targetRoomId: z.string().optional(),
  targetBedNo: z.coerce.number().int().min(1).optional(),
  targetBedId: z.string().optional(),
  confirmGenderMismatch: z.boolean().optional(),
});

// ---------------- Transport ----------------

export const transportVehicleSchema = z.object({
  collegeId: z.string().trim().optional().nullable(),
  vehicleNo: z.string().trim().min(2, "Vehicle number is required").max(40),
  vehicleType: z.nativeEnum(VehicleType).default(VehicleType.BUS),
  seatingCapacity: z.coerce.number().int().min(1, "Capacity must be at least 1").max(120).default(40),
  driverName: z.string().trim().min(2, "Driver name is required").max(100),
  driverPhone: z.string().trim().min(8, "Enter a valid driver phone").max(20),
  driverLicenseNo: z.string().trim().max(50).optional().or(z.literal("")),
  conductorName: z.string().trim().max(100).optional().or(z.literal("")),
  conductorPhone: z.string().trim().max(20).optional().or(z.literal("")),
  insuranceExpiry: z.string().optional().nullable(),
  fitnessExpiry: z.string().optional().nullable(),
  permitExpiry: z.string().optional().nullable(),
  pucExpiry: z.string().optional().nullable(),
  gpsTrackerUrl: z.string().trim().max(300).optional().or(z.literal("")),
  status: z.enum(["ACTIVE", "MAINTENANCE", "INACTIVE"]).default("ACTIVE"),
  isActive: z.boolean().default(true),
});

export const transportVehicleUpdateSchema = transportVehicleSchema.partial();

export const transportRouteSchema = z.object({
  collegeId: z.string().trim().optional().nullable(),
  vehicleId: z.string().trim().optional().nullable(),
  routeCode: z.string().trim().max(30).optional().or(z.literal("")),
  routeName: z.string().trim().min(2, "Route name must be at least 2 characters").max(120),
  vehicleNo: z.string().trim().min(1, "Vehicle number is required").max(40).optional().or(z.literal("")),
  driverName: z.string().trim().min(1, "Driver name is required").max(100).optional().or(z.literal("")),
  driverPhone: z.string().trim().min(8, "Enter a valid driver phone").max(20).optional().or(z.literal("")),
  startPoint: z.string().trim().max(120).optional().or(z.literal("")),
  endPoint: z.string().trim().max(120).optional().or(z.literal("")),
  morningPickupTime: z.string().trim().max(30).optional().or(z.literal("")),
  eveningDropTime: z.string().trim().max(30).optional().or(z.literal("")),
  billingCycle: z.nativeEnum(BillingCycle).default(BillingCycle.YEAR),
  isActive: z.boolean().default(true),
  // Optional first stop when creating route
  stopName: z.string().trim().max(100).optional().or(z.literal("")),
  monthlyFee: z.coerce.number().min(0).optional(),
  pickupTime: z.string().trim().max(30).optional().or(z.literal("")),
  dropTime: z.string().trim().max(30).optional().or(z.literal("")),
  distanceKm: z.coerce.number().min(0).max(500).optional().nullable(),
});

export const transportRouteUpdateSchema = transportRouteSchema
  .omit({ stopName: true, monthlyFee: true, pickupTime: true, dropTime: true, distanceKm: true })
  .partial();

export const transportStopSchema = z.object({
  routeId: z.string().min(1, "Route is required"),
  stopName: z.string().trim().min(2, "Stop name is required").max(100),
  pickupTime: z.string().trim().max(30).optional().or(z.literal("")),
  dropTime: z.string().trim().max(30).optional().or(z.literal("")),
  distanceKm: z.coerce.number().min(0).max(500).optional().nullable(),
  monthlyFee: z.coerce.number().min(0, "Stop fee cannot be negative"),
  annualFee: z.coerce.number().min(0).optional().nullable(),
});

export const transportStopUpdateSchema = transportStopSchema.omit({ routeId: true }).partial().extend({
  direction: z.enum(["UP", "DOWN"]).optional(),
});

export const transportAllocateSchema = z.object({
  routeId: z.string().min(1, "Route is required"),
  stopId: z.string().min(1, "Pickup stop is required"),
  academicSessionId: z.string().trim().optional().nullable().or(z.literal("")),
  studentId: z.string().min(1, "Student is required"),
  startDate: z.string().min(1, "Start date is required"),
  linkFeeUnits: z.coerce.number().int().min(1).max(12).default(1),
  customFeeAmount: z.coerce.number().min(0).optional().nullable(),
  remarks: z.string().trim().max(400).optional().or(z.literal("")),
  createLinkedFee: z.boolean().default(true),
});

export const transportAllocUpdateSchema = z.object({
  action: z.enum(["EDIT", "SWITCH"]).optional().default("EDIT"),
  routeId: z.string().optional(),
  stopId: z.string().optional(),
  startDate: z.string().optional(),
  feeAmount: z.coerce.number().min(0).optional(),
  remarks: z.string().trim().max(400).optional().or(z.literal("")),
});

export function formatBillingCycleShort(cycle: BillingCycle | string | null | undefined): string {
  switch (cycle) {
    case "YEAR":
      return "year";
    case "SEMESTER":
      return "sem";
    case "MONTH":
      return "month";
    default:
      return "year";
  }
}

export function formatBillingCycleLabel(cycle: BillingCycle | string | null | undefined): string {
  switch (cycle) {
    case "YEAR":
      return "Per Year";
    case "SEMESTER":
      return "Per Semester";
    case "MONTH":
      return "Per Month";
    default:
      return "Per Year";
  }
}

/**
 * Computes attendance-linked monthly salary breakdown with configurable PF, ESI & TDS.
 */
export function computePayrollBreakdown(params: {
  basicPay: number;
  hra: number;
  allowances: number;
  pfEnabled: boolean;
  pfPercent: number;
  esiEnabled: boolean;
  esiPercent: number;
  tdsPercent: number;
  workingDays: number;
  unpaidLeaveDays: number;
}) {
  const grossSalary = params.basicPay + params.hra + params.allowances;
  const clampedUnpaid = Math.min(params.workingDays, Math.max(0, params.unpaidLeaveDays));
  const leaveDeduction = Math.round((grossSalary / params.workingDays) * clampedUnpaid * 100) / 100;
  const taxableGross = Math.max(0, grossSalary - leaveDeduction);
  const pfBasis = Math.max(0, params.basicPay - (params.basicPay / params.workingDays) * clampedUnpaid);
  const pfDeduction = params.pfEnabled ? Math.round((pfBasis * params.pfPercent) / 100 * 100) / 100 : 0;
  const esiDeduction = params.esiEnabled ? Math.round((taxableGross * params.esiPercent) / 100 * 100) / 100 : 0;
  const tdsDeduction = Math.round((taxableGross * params.tdsPercent) / 100 * 100) / 100;
  const netSalary = Math.max(0, Math.round((taxableGross - pfDeduction - esiDeduction - tdsDeduction) * 100) / 100);

  return {
    grossSalary: Math.round(grossSalary * 100) / 100,
    leaveDeduction,
    pfDeduction,
    esiDeduction,
    tdsDeduction,
    netSalary,
  };
}
