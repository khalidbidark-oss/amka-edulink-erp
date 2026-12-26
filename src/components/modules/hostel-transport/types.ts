export type BillingCycleValue = "YEAR" | "SEMESTER" | "MONTH";
export type MessFacilityValue = "INCLUDED" | "OPTIONAL" | "NOT_INCLUDED";
export type VehicleTypeValue = "BUS" | "MINI_BUS" | "VAN" | "TEMPO";

export interface CollegeOption {
  id: string;
  name: string;
  code: string;
}

export interface StudentOption {
  id: string;
  fullName: string;
  enrollmentNo: string;
  collegeId: string;
  gender?: string | null;
  phone?: string | null;
  college?: { code: string };
}

export interface LinkedFeeInfo {
  id: string;
  title: string;
  netAmount: number;
  paidAmount: number;
  pendingAmount: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
}

export interface HostelAllocationItem {
  id: string;
  collegeId: string;
  roomId: string;
  studentId: string;
  bedNo: number;
  startDate: string;
  feeAssignmentId: string | null;
  feeAmount: string;
  messFee: string;
  guardianPhone: string | null;
  remarks: string | null;
  vacatedAt: string | null;
  vacateReason: string | null;
  isActive: boolean;
  linkedFee: LinkedFeeInfo | null;
  student: {
    id: string;
    fullName: string;
    enrollmentNo: string;
    phone: string;
    gender: string | null;
    collegeId: string;
    college: { code: string; name: string };
    course: { name: string; code: string };
  };
}

export interface HostelRoomItem {
  id: string;
  collegeId: string | null;
  hostelId: string;
  roomNo: string;
  floor: string | null;
  roomType: string;
  acType: string;
  capacity: number;
  monthlyFee: string;
  billingCycle: BillingCycleValue;
  isActive: boolean;
  allocations: HostelAllocationItem[];
  historyAllocations: HostelAllocationItem[];
}

export interface HostelItem {
  id: string;
  collegeId: string | null;
  name: string;
  type: "BOYS" | "GIRLS" | "COED";
  address: string | null;
  wardenName: string | null;
  wardenPhone: string | null;
  messFacility: MessFacilityValue;
  defaultHostelFee: string;
  defaultMessFee: string;
  securityDeposit: string;
  billingCycle: BillingCycleValue;
  isActive: boolean;
  college: { id: string; name: string; code: string } | null;
  rooms: HostelRoomItem[];
}

export interface VehicleItem {
  id: string;
  collegeId: string | null;
  vehicleNo: string;
  vehicleType: VehicleTypeValue;
  seatingCapacity: number;
  driverName: string;
  driverPhone: string;
  driverLicenseNo: string | null;
  conductorName: string | null;
  conductorPhone: string | null;
  insuranceExpiry: string | null;
  fitnessExpiry: string | null;
  isActive: boolean;
  college: { id: string; name: string; code: string } | null;
  _count?: { routes: number };
}

export interface TransportStopItem {
  id: string;
  collegeId: string | null;
  routeId: string;
  stopName: string;
  pickupTime: string | null;
  dropTime: string | null;
  distanceKm: string | null;
  monthlyFee: string;
  sequence: number;
}

export interface TransportAllocationItem {
  id: string;
  collegeId: string;
  routeId: string;
  stopId: string;
  studentId: string;
  startDate: string;
  feeAssignmentId: string | null;
  feeAmount: string;
  passNo: string | null;
  remarks: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  isActive: boolean;
  linkedFee: LinkedFeeInfo | null;
  student: {
    id: string;
    fullName: string;
    enrollmentNo: string;
    phone: string;
    collegeId: string;
    college: { code: string; name: string };
    course: { name: string; code: string };
  };
  stop: {
    id: string;
    stopName: string;
    monthlyFee: string;
    pickupTime: string | null;
    dropTime: string | null;
  };
}

export interface TransportRouteItem {
  id: string;
  collegeId: string | null;
  vehicleId: string | null;
  routeCode: string | null;
  routeName: string;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  startPoint: string | null;
  endPoint: string | null;
  morningPickupTime: string | null;
  eveningDropTime: string | null;
  billingCycle: BillingCycleValue;
  isActive: boolean;
  college: { id: string; name: string; code: string } | null;
  vehicle: VehicleItem | null;
  stops: TransportStopItem[];
  allocations: TransportAllocationItem[];
  historyAllocations: TransportAllocationItem[];
}

export const BILLING_SHORT: Record<BillingCycleValue, string> = {
  YEAR: "year",
  SEMESTER: "sem",
  MONTH: "month",
};

export const BILLING_LABEL: Record<BillingCycleValue, string> = {
  YEAR: "Per Year (Annual)",
  SEMESTER: "Per Semester",
  MONTH: "Per Month",
};

export const MESS_LABEL: Record<MessFacilityValue, string> = {
  INCLUDED: "Mess Included",
  OPTIONAL: "Mess Optional",
  NOT_INCLUDED: "No Mess",
};

export function getExpiryStatus(dateStr: string | null | undefined): {
  status: "OK" | "SOON" | "EXPIRED" | "NONE";
  label: string;
} {
  if (!dateStr) return { status: "NONE", label: "Not set" };
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return { status: "NONE", label: "Invalid" };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const formatted = dateStr.slice(0, 10);
  if (diffDays < 0) return { status: "EXPIRED", label: `Expired (${formatted})` };
  if (diffDays <= 30) return { status: "SOON", label: `Expires in ${diffDays}d (${formatted})` };
  return { status: "OK", label: formatted };
}
