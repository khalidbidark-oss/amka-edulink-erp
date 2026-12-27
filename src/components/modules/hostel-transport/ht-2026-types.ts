export interface HtCollege { id: string; name: string; code: string }
export interface HtSession { id: string; label: string; isCurrent: boolean; collegeId: string | null }
export interface HtFaculty { id: string; fullName: string; phone: string | null; designation: string; employeeCode: string }

export interface HtStudentOpt {
  id: string;
  fullName: string;
  enrollmentNo: string;
  phone: string;
  gender: string | null;
  collegeId: string;
  college: { name: string; code: string };
  course: { name: string; code: string };
  hostelAllocations: Array<{ id: string; roomId: string; bedNo: number; room: { roomNo: string; hostel: { name: string } } }>;
  transportAllocations: Array<{ id: string; routeId: string; stopId: string; passNo: string | null; route: { routeName: string } }>;
}

export interface HtLinkedFee {
  id: string;
  title: string;
  netAmount: number;
  paidAmount: number;
  pendingAmount: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
}

export interface HtBed {
  id: string;
  roomId: string;
  bedNumber: number;
  bedLabel: string;
  status: "VACANT" | "OCCUPIED" | "RESERVED" | "MAINTENANCE";
}

export interface HtHostelAlloc {
  id: string;
  collegeId: string;
  roomId: string;
  bedId: string | null;
  studentId: string;
  bedNo: number;
  startDate: string;
  vacatedAt: string | null;
  vacateReason: string | null;
  feeAmount: string | number;
  messFee: string | number;
  cautionDepositAmount: string | number;
  depositStatus: string;
  emergencyGuardianName: string | null;
  guardianPhone: string | null;
  remarks: string | null;
  isActive: boolean;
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
  linkedFee: HtLinkedFee | null;
}

export interface HtRoom {
  id: string;
  hostelId: string;
  roomNo: string;
  floor: string | null;
  roomType: string;
  acType: string;
  capacity: number;
  monthlyFee: string | number;
  monthlyMessFee: string | number;
  billingCycle: "YEAR" | "SEMESTER" | "MONTH";
  status: string;
  isActive: boolean;
  beds?: HtBed[];
  allocations: HtHostelAlloc[];
  historyAllocations: HtHostelAlloc[];
}

export interface HtHostel {
  id: string;
  collegeId: string | null;
  hostelCode: string | null;
  name: string;
  type: "BOYS" | "GIRLS" | "COED";
  address: string | null;
  wardenFacultyId: string | null;
  wardenName: string | null;
  wardenPhone: string | null;
  totalFloors: number;
  messFacility: string;
  defaultHostelFee: string | number;
  defaultMessFee: string | number;
  securityDeposit: string | number;
  billingCycle: "YEAR" | "SEMESTER" | "MONTH";
  isActive: boolean;
  college: HtCollege | null;
  rooms: HtRoom[];
}

export interface HtGatePass {
  id: string;
  passNo: string;
  passType: string;
  outDatetime: string;
  expectedReturnDatetime: string;
  actualReturnDatetime: string | null;
  destination: string;
  reason: string;
  parentConsentVerified: boolean;
  status: string;
  effectiveStatus: string;
  student: {
    id: string;
    fullName: string;
    enrollmentNo: string;
    phone: string;
    guardianName: string | null;
    college: { name: string; code: string };
    course: { name: string; code: string };
  };
  allocation: {
    id: string;
    bedNo: number;
    guardianPhone: string | null;
    room: { roomNo: string; hostel: { name: string; wardenPhone: string | null } };
  };
}

export interface HtVehicle {
  id: string;
  collegeId: string | null;
  vehicleNo: string;
  vehicleType: string;
  seatingCapacity: number;
  driverName: string;
  driverPhone: string;
  driverLicenseNo: string | null;
  conductorName: string | null;
  conductorPhone: string | null;
  insuranceExpiry: string | null;
  fitnessExpiry: string | null;
  permitExpiry: string | null;
  pucExpiry: string | null;
  gpsTrackerUrl: string | null;
  status: string;
  isActive: boolean;
  college: HtCollege | null;
  _count?: { routes: number };
}

export interface HtStop {
  id: string;
  routeId: string;
  stopName: string;
  pickupTime: string | null;
  dropTime: string | null;
  distanceKm: string | number | null;
  monthlyFee: string | number;
  annualFee: string | number | null;
  sequence: number;
}

export interface HtTransportAlloc {
  id: string;
  collegeId: string;
  routeId: string;
  stopId: string;
  studentId: string;
  startDate: string;
  feeAmount: string | number;
  passNo: string | null;
  remarks: string | null;
  isActive: boolean;
  student: {
    id: string;
    fullName: string;
    enrollmentNo: string;
    phone: string;
    collegeId: string;
    college: { code: string; name: string };
    course: { name: string; code: string };
  };
  stop: { id: string; stopName: string; monthlyFee: string | number; pickupTime: string | null; dropTime: string | null };
  linkedFee: HtLinkedFee | null;
}

export interface HtRoute {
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
  billingCycle: "YEAR" | "SEMESTER" | "MONTH";
  isActive: boolean;
  college: HtCollege | null;
  vehicle: HtVehicle | null;
  stops: HtStop[];
  allocations: HtTransportAlloc[];
  historyAllocations: HtTransportAlloc[];
}

export interface HtFuelLog {
  id: string;
  vehicleId: string;
  logDate: string;
  logType: string;
  odometerKm: number | null;
  fuelLiters: string | number | null;
  amount: string | number;
  vendorName: string | null;
  billNo: string | null;
  remarks: string | null;
  vehicle: { id: string; vehicleNo: string; vehicleType: string; driverName: string };
}

export interface HtKpis {
  occupiedBeds: number;
  totalBeds: number;
  vacancyPct: number;
  inHostel: number;
  currentlyOut: number;
  overdueCount: number;
  busAllocated: number;
  totalBusSeats: number;
  activeBuses: number;
  complianceAlerts: number;
}

export interface HtReportData {
  byCollege: Array<{
    collegeId: string;
    collegeName: string;
    collegeCode: string;
    hostelStudents: number;
    hostelBilled: number;
    hostelPaid: number;
    hostelPending: number;
    cautionDeposits: number;
    busStudents: number;
    transportBilled: number;
    transportPaid: number;
    transportPending: number;
  }>;
  totals: {
    hostelStudents: number;
    hostelBilled: number;
    hostelPaid: number;
    hostelPending: number;
    cautionDeposits: number;
    busStudents: number;
    transportBilled: number;
    transportPaid: number;
    transportPending: number;
  };
}
