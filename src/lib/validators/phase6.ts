import { z } from "zod";
import { HostelType, LeaveStatus } from "@prisma/client";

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

export const hostelSchema = z.object({
  collegeId: z.string().trim().optional().nullable(),
  name: z.string().trim().min(2, "Hostel name must be at least 2 characters").max(120),
  type: z.nativeEnum(HostelType).default(HostelType.BOYS),
  address: z.string().trim().max(240).optional().or(z.literal("")),
});

export const hostelRoomSchema = z.object({
  hostelId: z.string().min(1, "Hostel is required"),
  roomNo: z.string().trim().min(1, "Room number is required").max(30),
  capacity: z.coerce.number().int().min(1, "Capacity must be at least 1").max(12).default(2),
  monthlyFee: z.coerce.number().positive("Monthly fee must be greater than 0"),
});

export const hostelAllocateSchema = z.object({
  roomId: z.string().min(1),
  studentId: z.string().min(1),
  startDate: z.string().min(1),
  linkFeeMonths: z.coerce.number().int().min(1).max(12).default(6),
});

export const transportRouteSchema = z.object({
  collegeId: z.string().trim().optional().nullable(),
  routeName: z.string().trim().min(2, "Route name must be at least 2 characters").max(120),
  vehicleNo: z.string().trim().min(2, "Vehicle number is required").max(40),
  driverName: z.string().trim().min(2, "Driver name is required").max(100),
  driverPhone: z.string().trim().min(8, "Enter a valid driver phone number").max(20),
  stopName: z.string().trim().min(2, "First stop name is required").max(100),
  monthlyFee: z.coerce.number().positive("Monthly fee must be greater than 0"),
});

export const transportStopSchema = z.object({
  routeId: z.string().min(1, "Route is required"),
  stopName: z.string().trim().min(2, "Stop name is required").max(100),
  monthlyFee: z.coerce.number().positive("Monthly fee must be greater than 0"),
});

export const transportAllocateSchema = z.object({
  routeId: z.string().min(1),
  stopId: z.string().min(1),
  studentId: z.string().min(1),
  startDate: z.string().min(1),
  linkFeeMonths: z.coerce.number().int().min(1).max(12).default(6),
});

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
