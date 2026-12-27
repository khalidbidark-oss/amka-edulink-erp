-- ============================================================================
-- Amka EduLink — Idempotent Production Database Setup Script (Supabase / PG)
-- ============================================================================
-- Generated directly from prisma/schema.sql (61 tables, 26 enums, 176 indexes, 138 FKs).
-- Safe to run multiple times in Supabase Dashboard -> SQL Editor.
--
-- Architecture & RBAC Note:
--   Amka EduLink enforces authentication, strict multi-college tenant isolation
--   (collegeId scoping), and 9-role RBAC server-side in Next.js API routes via
--   Prisma ORM (using the privileged Postgres connection string):
--     SUPER_ADMIN, COLLEGE_ADMIN, ADMISSION_STAFF, ACCOUNTANT, AGENT,
--     TEACHER_STAFF, LIBRARIAN, HOSTEL_TRANSPORT_MANAGER, STUDENT
--
--   Therefore, this script ENABLES Row Level Security (RLS) on every table in
--   "public" AND revokes direct Data API (PostgREST) privileges from Supabase
--   roles ("anon", "authenticated") so zero tenant records can be leaked via
--   Supabase REST/GraphQL endpoints. Prisma connects as "postgres" (table owner)
--   and is unaffected by PostgREST lockdown.
--
-- Storage Note:
--   Creates private bucket "amka-edulink-private" (public = false, 5 MB limit,
--   PDF/JPEG/PNG/WEBP only) for student photos, ID cards, receipts & documents.
--   Files are served strictly via short-lived (5 min) server-generated S3
--   pre-signed URLs after RBAC & tenant ownership checks.
-- ============================================================================

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "UserRole" AS ENUM ('SUPER_ADMIN', 'COLLEGE_ADMIN', 'ADMISSION_STAFF', 'ACCOUNTANT', 'AGENT', 'TEACHER_STAFF', 'LIBRARIAN', 'HOSTEL_TRANSPORT_MANAGER', 'STUDENT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "CourseLevel" AS ENUM ('UG', 'PG', 'DIPLOMA', 'CERTIFICATE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "LeadSource" AS ENUM ('WEBSITE', 'WALK_IN', 'PHONE', 'REFERRAL', 'SOCIAL_MEDIA', 'AGENT', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "LeadStatus" AS ENUM ('NEW', 'CONTACTED', 'QUALIFIED', 'FOLLOW_UP', 'CONVERTED', 'LOST');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "ApplicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'WAITLISTED', 'CONFIRMED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "DocumentType" AS ENUM ('PHOTO', 'SIGNATURE', 'MARKSHEET_10TH', 'MARKSHEET_12TH', 'GRADUATION_MARKSHEET', 'AADHAAR_CARD', 'TRANSFER_CERTIFICATE', 'CASTE_CERTIFICATE', 'INCOME_CERTIFICATE', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "StudentStatus" AS ENUM ('ACTIVE', 'GRADUATED', 'DROPPED', 'SUSPENDED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "CommissionCalcType" AS ENUM ('FIXED', 'PERCENTAGE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "CommissionEntryType" AS ENUM ('EARNED', 'PAYOUT', 'ADJUSTMENT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "CommissionStatus" AS ENUM ('PAYABLE', 'PAID', 'VOID');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "InstallmentStatus" AS ENUM ('PENDING', 'PARTIAL', 'PAID', 'OVERDUE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "PaymentMethod" AS ENUM ('RAZORPAY', 'CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "PaymentStatus" AS ENUM ('CREATED', 'CAPTURED', 'FAILED', 'REFUNDED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "AccountBookType" AS ENUM ('CASH', 'BANK');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "LedgerDirection" AS ENUM ('INCOME', 'EXPENSE', 'PAYOUT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'LEAVE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "IdCardHolderType" AS ENUM ('STUDENT', 'STAFF');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "ExamResultStatus" AS ENUM ('PASS', 'FAIL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "BookCopyStatus" AS ENUM ('AVAILABLE', 'ISSUED', 'LOST', 'DAMAGED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "BorrowerType" AS ENUM ('STUDENT', 'STAFF');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "LeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "PayrollStatus" AS ENUM ('DRAFT', 'FINALIZED', 'PAID');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "HostelType" AS ENUM ('BOYS', 'GIRLS', 'COED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "WhatsAppEventType" AS ENUM ('ADMISSION_STATUS', 'FEE_DUE', 'PAYMENT_RECEIPT', 'ATTENDANCE_ALERT', 'EXAM_SCHEDULE', 'RESULT_PUBLISHED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "WhatsAppMessageStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'OPTED_OUT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "University" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "city" TEXT,
    "state" TEXT NOT NULL,
    "website" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "University_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "College" (
    "id" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT,
    "contactEmail" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "website" TEXT,
    "logoKey" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "College_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AcademicSession" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademicSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Course" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" "CourseLevel" NOT NULL DEFAULT 'UG',
    "durationMonths" INTEGER NOT NULL,
    "totalSeats" INTEGER NOT NULL,
    "filledSeats" INTEGER NOT NULL DEFAULT 0,
    "eligibility" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "FeeStructure" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "installmentsCount" INTEGER NOT NULL DEFAULT 1,
    "breakdown" JSONB NOT NULL,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeStructure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "department" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AgentProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "agentCode" TEXT NOT NULL,
    "agencyName" TEXT NOT NULL,
    "city" TEXT,
    "state" TEXT,
    "panMasked" TEXT,
    "bankAccountMasked" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AgentCollege" (
    "id" TEXT NOT NULL,
    "agentUserId" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "agentCode" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentCollege_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "otpHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "RateLimitBucket" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "resetAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AuditLog" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT,
    "actorUserId" TEXT,
    "actorEmail" TEXT,
    "actorRole" TEXT,
    "module" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "oldValue" JSONB,
    "newValue" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Lead" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "courseId" TEXT,
    "assignedUserId" TEXT,
    "agentId" TEXT,
    "fullName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "city" TEXT,
    "state" TEXT,
    "source" "LeadSource" NOT NULL DEFAULT 'WALK_IN',
    "status" "LeadStatus" NOT NULL DEFAULT 'NEW',
    "notes" TEXT,
    "nextFollowUpAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "LeadFollowUp" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "userId" TEXT,
    "notes" TEXT NOT NULL,
    "outcome" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Application" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "leadId" TEXT,
    "agentId" TEXT,
    "applicationNo" TEXT NOT NULL,
    "currentStep" INTEGER NOT NULL DEFAULT 1,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "applicantName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "dob" DATE,
    "gender" TEXT,
    "guardianName" TEXT,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "pincode" TEXT,
    "category" TEXT,
    "aadhaarEncrypted" TEXT,
    "aadhaarLast4" TEXT,
    "tenthBoard" TEXT,
    "tenthPercent" DECIMAL(5,2),
    "twelfthBoard" TEXT,
    "twelfthPercent" DECIMAL(5,2),
    "entranceScore" DECIMAL(6,2),
    "meritScore" DECIMAL(6,2),
    "meritRank" INTEGER,
    "consentAccepted" BOOLEAN NOT NULL DEFAULT false,
    "consentPolicyVer" TEXT,
    "consentAt" TIMESTAMP(3),
    "whatsappOptIn" BOOLEAN NOT NULL DEFAULT false,
    "rejectionReason" TEXT,
    "submittedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Student" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "userId" TEXT,
    "applicationId" TEXT,
    "courseId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "agentId" TEXT,
    "enrollmentNo" TEXT NOT NULL,
    "rollNo" TEXT,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "dob" DATE,
    "gender" TEXT,
    "guardianName" TEXT,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "photoKey" TEXT,
    "aadhaarEncrypted" TEXT,
    "aadhaarLast4" TEXT,
    "whatsappOptIn" BOOLEAN NOT NULL DEFAULT false,
    "status" "StudentStatus" NOT NULL DEFAULT 'ACTIVE',
    "admittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Student_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Document" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "applicationId" TEXT,
    "studentId" TEXT,
    "docType" "DocumentType" NOT NULL,
    "originalName" TEXT NOT NULL,
    "storageDriver" TEXT NOT NULL DEFAULT 'local',
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ConsentRecord" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "accepted" BOOLEAN NOT NULL,
    "ipAddress" TEXT,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CommissionRule" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "agentId" TEXT,
    "courseId" TEXT,
    "label" TEXT NOT NULL,
    "calcType" "CommissionCalcType" NOT NULL DEFAULT 'FIXED',
    "value" DECIMAL(12,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CommissionLedger" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "applicationId" TEXT,
    "entryType" "CommissionEntryType" NOT NULL DEFAULT 'EARNED',
    "amount" DECIMAL(12,2) NOT NULL,
    "status" "CommissionStatus" NOT NULL DEFAULT 'PAYABLE',
    "referenceNo" TEXT,
    "notes" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "FeeHead" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "isLateFineEligible" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeHead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StudentFeeAssignment" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "feeStructureId" TEXT,
    "title" TEXT NOT NULL,
    "grossAmount" DECIMAL(12,2) NOT NULL,
    "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "discountReason" TEXT,
    "netAmount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentFeeAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "FeeInstallment" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "installmentNo" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "amountDue" DECIMAL(12,2) NOT NULL,
    "lateFine" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "amountPaid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "InstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeInstallment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Payment" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "razorpayOrderId" TEXT,
    "razorpayPaymentId" TEXT,
    "razorpaySignature" TEXT,
    "method" "PaymentMethod" NOT NULL DEFAULT 'RAZORPAY',
    "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "referenceNo" TEXT,
    "notes" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "isTestMode" BOOLEAN NOT NULL DEFAULT true,
    "paidAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PaymentAllocation" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "installmentId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Receipt" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "receiptNo" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AccountBook" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bookType" "AccountBookType" NOT NULL DEFAULT 'CASH',
    "accountNoMask" TEXT,
    "bankName" TEXT,
    "openingBalance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountBook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ExpenseCategory" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "LedgerTransaction" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "accountBookId" TEXT NOT NULL,
    "categoryId" TEXT,
    "direction" "LedgerDirection" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "referenceType" TEXT,
    "referenceId" TEXT,
    "description" TEXT NOT NULL,
    "txnDate" DATE NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StaffProfile" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "userId" TEXT,
    "employeeCode" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "department" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "photoKey" TEXT,
    "joiningDate" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Subject" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "teacherId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "semester" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AttendanceSession" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "subjectId" TEXT,
    "date" DATE NOT NULL,
    "markedById" TEXT,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AttendanceRecord" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "AttendanceStatus" NOT NULL DEFAULT 'PRESENT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StaffAttendance" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL DEFAULT 'PRESENT',
    "remarks" TEXT,
    "markedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "IdCard" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "holderType" "IdCardHolderType" NOT NULL,
    "studentId" TEXT,
    "staffId" TEXT,
    "cardNo" TEXT NOT NULL,
    "qrToken" TEXT NOT NULL,
    "validUntil" DATE NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "TimetableSlot" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "teacherId" TEXT,
    "dayOfWeek" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "roomNo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TimetableSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StudyMaterial" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "originalName" TEXT,
    "storageDriver" TEXT NOT NULL DEFAULT 'local',
    "storageKey" TEXT,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "externalUrl" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudyMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Assignment" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "maxMarks" DECIMAL(6,2) NOT NULL DEFAULT 100,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AssignmentSubmission" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "answerText" TEXT,
    "originalName" TEXT,
    "storageDriver" TEXT NOT NULL DEFAULT 'local',
    "storageKey" TEXT,
    "mimeType" TEXT,
    "marksObtained" DECIMAL(6,2),
    "feedback" TEXT,
    "gradedById" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gradedAt" TIMESTAMP(3),

    CONSTRAINT "AssignmentSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Exam" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "isLocked" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Exam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ExamSchedule" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "examDate" DATE NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "roomNo" TEXT NOT NULL,
    "maxMarks" DECIMAL(6,2) NOT NULL DEFAULT 100,
    "passMarks" DECIMAL(6,2) NOT NULL DEFAULT 40,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AdmitCard" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "seatNo" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdmitCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ExamMark" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "marksObtained" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "grade" TEXT NOT NULL,
    "isAbsent" BOOLEAN NOT NULL DEFAULT false,
    "enteredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamMark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ResultPublication" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "totalMarks" DECIMAL(8,2) NOT NULL,
    "maxTotal" DECIMAL(8,2) NOT NULL,
    "percentage" DECIMAL(5,2) NOT NULL,
    "overallGrade" TEXT NOT NULL,
    "resultStatus" "ExamResultStatus" NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResultPublication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "LibraryBook" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "isbn" TEXT,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "publisher" TEXT,
    "edition" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LibraryBook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "BookCopy" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "status" "BookCopyStatus" NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookCopy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "BookIssue" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "copyId" TEXT NOT NULL,
    "borrowerType" "BorrowerType" NOT NULL,
    "studentId" TEXT,
    "staffId" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueDate" DATE NOT NULL,
    "returnedAt" TIMESTAMP(3),
    "fineAmount" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "finePaid" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "BookIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SalaryStructure" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "basicPay" DECIMAL(12,2) NOT NULL,
    "hra" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "allowances" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "pfEnabled" BOOLEAN NOT NULL DEFAULT true,
    "pfPercent" DECIMAL(5,2) NOT NULL DEFAULT 12,
    "esiEnabled" BOOLEAN NOT NULL DEFAULT false,
    "esiPercent" DECIMAL(5,2) NOT NULL DEFAULT 0.75,
    "tdsPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalaryStructure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "LeaveType" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "annualQuota" INTEGER NOT NULL DEFAULT 12,
    "isPaid" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaveType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "LeaveRequest" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "leaveTypeId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "totalDays" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "approvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PayrollRun" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "status" "PayrollStatus" NOT NULL DEFAULT 'FINALIZED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Payslip" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "payrollRunId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "workingDays" INTEGER NOT NULL,
    "unpaidLeaveDays" INTEGER NOT NULL DEFAULT 0,
    "grossSalary" DECIMAL(12,2) NOT NULL,
    "leaveDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "pfDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "esiDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tdsDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "netSalary" DECIMAL(12,2) NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payslip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Hostel" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "HostelType" NOT NULL DEFAULT 'BOYS',
    "address" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Hostel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "HostelRoom" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "hostelId" TEXT NOT NULL,
    "roomNo" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 2,
    "monthlyFee" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HostelRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "HostelAllocation" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "bedNo" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HostelAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "TransportRoute" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "routeName" TEXT NOT NULL,
    "vehicleNo" TEXT NOT NULL,
    "driverName" TEXT NOT NULL,
    "driverPhone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransportRoute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "TransportStop" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "stopName" TEXT NOT NULL,
    "monthlyFee" DECIMAL(10,2) NOT NULL,
    "sequence" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "TransportStop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "TransportAllocation" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "stopId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransportAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "WhatsAppSetting" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "phoneNumberId" TEXT,
    "businessAccountId" TEXT,
    "accessTokenEncrypted" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "testMode" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "WhatsAppTemplate" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "eventType" "WhatsAppEventType" NOT NULL,
    "metaTemplateName" TEXT NOT NULL,
    "languageCode" TEXT NOT NULL DEFAULT 'en_US',
    "sampleBody" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "WhatsAppMessageLog" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "studentId" TEXT,
    "recipientPhone" TEXT NOT NULL,
    "eventType" "WhatsAppEventType" NOT NULL,
    "templateName" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "WhatsAppMessageStatus" NOT NULL DEFAULT 'QUEUED',
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "providerMessageId" TEXT,
    "errorMessage" TEXT,
    "nextRetryAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppMessageLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "University_code_key" ON "University"("code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "University_isActive_idx" ON "University"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "College_code_key" ON "College"("code");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "College_slug_key" ON "College"("slug");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "College_universityId_idx" ON "College"("universityId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "College_isActive_idx" ON "College"("isActive");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AcademicSession_collegeId_idx" ON "AcademicSession"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AcademicSession_collegeId_isCurrent_idx" ON "AcademicSession"("collegeId", "isCurrent");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AcademicSession_collegeId_label_key" ON "AcademicSession"("collegeId", "label");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Course_collegeId_idx" ON "Course"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Course_universityId_idx" ON "Course"("universityId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Course_collegeId_isActive_idx" ON "Course"("collegeId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Course_collegeId_code_key" ON "Course"("collegeId", "code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FeeStructure_collegeId_idx" ON "FeeStructure"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FeeStructure_courseId_idx" ON "FeeStructure"("courseId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FeeStructure_sessionId_idx" ON "FeeStructure"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "FeeStructure_collegeId_courseId_sessionId_key" ON "FeeStructure"("collegeId", "courseId", "sessionId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_collegeId_idx" ON "User"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_collegeId_role_idx" ON "User"("collegeId", "role");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AgentProfile_userId_key" ON "AgentProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AgentProfile_agentCode_key" ON "AgentProfile"("agentCode");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AgentCollege_collegeId_idx" ON "AgentCollege"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AgentCollege_agentUserId_idx" ON "AgentCollege"("agentUserId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AgentCollege_agentUserId_collegeId_key" ON "AgentCollege"("agentUserId", "collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AgentCollege_collegeId_agentCode_key" ON "AgentCollege"("collegeId", "agentCode");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PasswordResetToken_expiresAt_idx" ON "PasswordResetToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "RateLimitBucket_key_key" ON "RateLimitBucket"("key");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RateLimitBucket_resetAt_idx" ON "RateLimitBucket"("resetAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AuditLog_collegeId_createdAt_idx" ON "AuditLog"("collegeId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AuditLog_module_createdAt_idx" ON "AuditLog"("module", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lead_collegeId_idx" ON "Lead"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lead_collegeId_status_idx" ON "Lead"("collegeId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lead_agentId_idx" ON "Lead"("agentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lead_assignedUserId_idx" ON "Lead"("assignedUserId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lead_nextFollowUpAt_idx" ON "Lead"("nextFollowUpAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LeadFollowUp_collegeId_idx" ON "LeadFollowUp"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LeadFollowUp_leadId_idx" ON "LeadFollowUp"("leadId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LeadFollowUp_scheduledAt_idx" ON "LeadFollowUp"("scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Application_leadId_key" ON "Application"("leadId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Application_collegeId_idx" ON "Application"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Application_collegeId_status_idx" ON "Application"("collegeId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Application_collegeId_courseId_sessionId_meritRank_idx" ON "Application"("collegeId", "courseId", "sessionId", "meritRank");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Application_agentId_idx" ON "Application"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Application_collegeId_applicationNo_key" ON "Application"("collegeId", "applicationNo");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Student_userId_key" ON "Student"("userId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Student_applicationId_key" ON "Student"("applicationId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Student_collegeId_idx" ON "Student"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Student_collegeId_courseId_idx" ON "Student"("collegeId", "courseId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Student_agentId_idx" ON "Student"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Student_collegeId_enrollmentNo_key" ON "Student"("collegeId", "enrollmentNo");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Document_collegeId_idx" ON "Document"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Document_applicationId_idx" ON "Document"("applicationId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Document_studentId_idx" ON "Document"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Document_collegeId_verificationStatus_idx" ON "Document"("collegeId", "verificationStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ConsentRecord_collegeId_idx" ON "ConsentRecord"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ConsentRecord_studentId_idx" ON "ConsentRecord"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CommissionRule_collegeId_idx" ON "CommissionRule"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CommissionRule_agentId_idx" ON "CommissionRule"("agentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CommissionRule_courseId_idx" ON "CommissionRule"("courseId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CommissionLedger_collegeId_idx" ON "CommissionLedger"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CommissionLedger_agentId_idx" ON "CommissionLedger"("agentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CommissionLedger_collegeId_status_idx" ON "CommissionLedger"("collegeId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CommissionLedger_applicationId_idx" ON "CommissionLedger"("applicationId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FeeHead_collegeId_idx" ON "FeeHead"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "FeeHead_collegeId_code_key" ON "FeeHead"("collegeId", "code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudentFeeAssignment_collegeId_idx" ON "StudentFeeAssignment"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudentFeeAssignment_studentId_idx" ON "StudentFeeAssignment"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FeeInstallment_collegeId_idx" ON "FeeInstallment"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FeeInstallment_collegeId_status_idx" ON "FeeInstallment"("collegeId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FeeInstallment_dueDate_idx" ON "FeeInstallment"("dueDate");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "FeeInstallment_assignmentId_installmentNo_key" ON "FeeInstallment"("assignmentId", "installmentNo");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_razorpayOrderId_key" ON "Payment"("razorpayOrderId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_razorpayPaymentId_key" ON "Payment"("razorpayPaymentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_idempotencyKey_key" ON "Payment"("idempotencyKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Payment_collegeId_idx" ON "Payment"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Payment_studentId_idx" ON "Payment"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Payment_collegeId_status_idx" ON "Payment"("collegeId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PaymentAllocation_paymentId_idx" ON "PaymentAllocation"("paymentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PaymentAllocation_installmentId_idx" ON "PaymentAllocation"("installmentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Receipt_paymentId_key" ON "Receipt"("paymentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Receipt_collegeId_idx" ON "Receipt"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Receipt_collegeId_receiptNo_key" ON "Receipt"("collegeId", "receiptNo");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AccountBook_collegeId_idx" ON "AccountBook"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AccountBook_collegeId_name_key" ON "AccountBook"("collegeId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ExpenseCategory_collegeId_idx" ON "ExpenseCategory"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ExpenseCategory_collegeId_name_key" ON "ExpenseCategory"("collegeId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LedgerTransaction_collegeId_txnDate_idx" ON "LedgerTransaction"("collegeId", "txnDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LedgerTransaction_accountBookId_idx" ON "LedgerTransaction"("accountBookId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LedgerTransaction_collegeId_direction_idx" ON "LedgerTransaction"("collegeId", "direction");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "StaffProfile_userId_key" ON "StaffProfile"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StaffProfile_collegeId_idx" ON "StaffProfile"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "StaffProfile_collegeId_employeeCode_key" ON "StaffProfile"("collegeId", "employeeCode");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Subject_collegeId_idx" ON "Subject"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Subject_courseId_idx" ON "Subject"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Subject_collegeId_code_key" ON "Subject"("collegeId", "code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AttendanceSession_collegeId_date_idx" ON "AttendanceSession"("collegeId", "date");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AttendanceSession_courseId_date_idx" ON "AttendanceSession"("courseId", "date");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AttendanceRecord_collegeId_idx" ON "AttendanceRecord"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AttendanceRecord_studentId_idx" ON "AttendanceRecord"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AttendanceRecord_sessionId_studentId_key" ON "AttendanceRecord"("sessionId", "studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StaffAttendance_collegeId_date_idx" ON "StaffAttendance"("collegeId", "date");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "StaffAttendance_staffId_date_key" ON "StaffAttendance"("staffId", "date");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "IdCard_qrToken_key" ON "IdCard"("qrToken");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "IdCard_collegeId_idx" ON "IdCard"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "IdCard_studentId_idx" ON "IdCard"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "IdCard_staffId_idx" ON "IdCard"("staffId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "IdCard_collegeId_cardNo_key" ON "IdCard"("collegeId", "cardNo");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TimetableSlot_collegeId_dayOfWeek_idx" ON "TimetableSlot"("collegeId", "dayOfWeek");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TimetableSlot_courseId_dayOfWeek_idx" ON "TimetableSlot"("courseId", "dayOfWeek");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TimetableSlot_teacherId_dayOfWeek_idx" ON "TimetableSlot"("teacherId", "dayOfWeek");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudyMaterial_collegeId_idx" ON "StudyMaterial"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudyMaterial_subjectId_idx" ON "StudyMaterial"("subjectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Assignment_collegeId_idx" ON "Assignment"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Assignment_subjectId_idx" ON "Assignment"("subjectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AssignmentSubmission_collegeId_idx" ON "AssignmentSubmission"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AssignmentSubmission_studentId_idx" ON "AssignmentSubmission"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AssignmentSubmission_assignmentId_studentId_key" ON "AssignmentSubmission"("assignmentId", "studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Exam_collegeId_idx" ON "Exam"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Exam_collegeId_courseId_sessionId_name_key" ON "Exam"("collegeId", "courseId", "sessionId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ExamSchedule_collegeId_idx" ON "ExamSchedule"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ExamSchedule_examId_idx" ON "ExamSchedule"("examId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ExamSchedule_examId_subjectId_key" ON "ExamSchedule"("examId", "subjectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AdmitCard_collegeId_idx" ON "AdmitCard"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AdmitCard_studentId_idx" ON "AdmitCard"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AdmitCard_examId_studentId_key" ON "AdmitCard"("examId", "studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ExamMark_collegeId_idx" ON "ExamMark"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ExamMark_studentId_idx" ON "ExamMark"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ExamMark_scheduleId_studentId_key" ON "ExamMark"("scheduleId", "studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ResultPublication_collegeId_idx" ON "ResultPublication"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ResultPublication_studentId_idx" ON "ResultPublication"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ResultPublication_examId_studentId_key" ON "ResultPublication"("examId", "studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LibraryBook_collegeId_idx" ON "LibraryBook"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LibraryBook_collegeId_department_idx" ON "LibraryBook"("collegeId", "department");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BookCopy_collegeId_idx" ON "BookCopy"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BookCopy_bookId_idx" ON "BookCopy"("bookId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "BookCopy_collegeId_barcode_key" ON "BookCopy"("collegeId", "barcode");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BookIssue_collegeId_idx" ON "BookIssue"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BookIssue_copyId_idx" ON "BookIssue"("copyId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BookIssue_studentId_idx" ON "BookIssue"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "SalaryStructure_staffId_key" ON "SalaryStructure"("staffId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SalaryStructure_collegeId_idx" ON "SalaryStructure"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LeaveType_collegeId_idx" ON "LeaveType"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "LeaveType_collegeId_name_key" ON "LeaveType"("collegeId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LeaveRequest_collegeId_idx" ON "LeaveRequest"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LeaveRequest_staffId_idx" ON "LeaveRequest"("staffId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PayrollRun_collegeId_idx" ON "PayrollRun"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PayrollRun_collegeId_month_year_key" ON "PayrollRun"("collegeId", "month", "year");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Payslip_collegeId_idx" ON "Payslip"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Payslip_staffId_idx" ON "Payslip"("staffId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Payslip_payrollRunId_staffId_key" ON "Payslip"("payrollRunId", "staffId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Hostel_collegeId_idx" ON "Hostel"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Hostel_collegeId_name_key" ON "Hostel"("collegeId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HostelRoom_collegeId_idx" ON "HostelRoom"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "HostelRoom_hostelId_roomNo_key" ON "HostelRoom"("hostelId", "roomNo");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HostelAllocation_collegeId_idx" ON "HostelAllocation"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HostelAllocation_roomId_isActive_idx" ON "HostelAllocation"("roomId", "isActive");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HostelAllocation_studentId_idx" ON "HostelAllocation"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TransportRoute_collegeId_idx" ON "TransportRoute"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "TransportRoute_collegeId_routeName_key" ON "TransportRoute"("collegeId", "routeName");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TransportStop_collegeId_idx" ON "TransportStop"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TransportStop_routeId_idx" ON "TransportStop"("routeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TransportAllocation_collegeId_idx" ON "TransportAllocation"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TransportAllocation_studentId_idx" ON "TransportAllocation"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppSetting_collegeId_key" ON "WhatsAppSetting"("collegeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "WhatsAppTemplate_collegeId_idx" ON "WhatsAppTemplate"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppTemplate_collegeId_eventType_key" ON "WhatsAppTemplate"("collegeId", "eventType");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "WhatsAppMessageLog_collegeId_createdAt_idx" ON "WhatsAppMessageLog"("collegeId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "WhatsAppMessageLog_collegeId_status_idx" ON "WhatsAppMessageLog"("collegeId", "status");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "College" ADD CONSTRAINT "College_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AcademicSession" ADD CONSTRAINT "AcademicSession_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Course" ADD CONSTRAINT "Course_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Course" ADD CONSTRAINT "Course_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "User" ADD CONSTRAINT "User_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AgentProfile" ADD CONSTRAINT "AgentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AgentCollege" ADD CONSTRAINT "AgentCollege_agentUserId_fkey" FOREIGN KEY ("agentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AgentCollege" ADD CONSTRAINT "AgentCollege_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Lead" ADD CONSTRAINT "Lead_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Lead" ADD CONSTRAINT "Lead_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Lead" ADD CONSTRAINT "Lead_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Lead" ADD CONSTRAINT "Lead_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LeadFollowUp" ADD CONSTRAINT "LeadFollowUp_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LeadFollowUp" ADD CONSTRAINT "LeadFollowUp_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LeadFollowUp" ADD CONSTRAINT "LeadFollowUp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Application" ADD CONSTRAINT "Application_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Application" ADD CONSTRAINT "Application_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Application" ADD CONSTRAINT "Application_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Application" ADD CONSTRAINT "Application_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Application" ADD CONSTRAINT "Application_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Student" ADD CONSTRAINT "Student_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Student" ADD CONSTRAINT "Student_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Student" ADD CONSTRAINT "Student_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Student" ADD CONSTRAINT "Student_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Student" ADD CONSTRAINT "Student_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Student" ADD CONSTRAINT "Student_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Document" ADD CONSTRAINT "Document_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Document" ADD CONSTRAINT "Document_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Document" ADD CONSTRAINT "Document_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Document" ADD CONSTRAINT "Document_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CommissionRule" ADD CONSTRAINT "CommissionRule_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CommissionRule" ADD CONSTRAINT "CommissionRule_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CommissionRule" ADD CONSTRAINT "CommissionRule_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CommissionLedger" ADD CONSTRAINT "CommissionLedger_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CommissionLedger" ADD CONSTRAINT "CommissionLedger_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CommissionLedger" ADD CONSTRAINT "CommissionLedger_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "FeeHead" ADD CONSTRAINT "FeeHead_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StudentFeeAssignment" ADD CONSTRAINT "StudentFeeAssignment_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StudentFeeAssignment" ADD CONSTRAINT "StudentFeeAssignment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StudentFeeAssignment" ADD CONSTRAINT "StudentFeeAssignment_feeStructureId_fkey" FOREIGN KEY ("feeStructureId") REFERENCES "FeeStructure"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "FeeInstallment" ADD CONSTRAINT "FeeInstallment_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "FeeInstallment" ADD CONSTRAINT "FeeInstallment_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "StudentFeeAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Payment" ADD CONSTRAINT "Payment_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Payment" ADD CONSTRAINT "Payment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "FeeInstallment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AccountBook" ADD CONSTRAINT "AccountBook_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ExpenseCategory" ADD CONSTRAINT "ExpenseCategory_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LedgerTransaction" ADD CONSTRAINT "LedgerTransaction_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LedgerTransaction" ADD CONSTRAINT "LedgerTransaction_accountBookId_fkey" FOREIGN KEY ("accountBookId") REFERENCES "AccountBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LedgerTransaction" ADD CONSTRAINT "LedgerTransaction_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Subject" ADD CONSTRAINT "Subject_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Subject" ADD CONSTRAINT "Subject_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Subject" ADD CONSTRAINT "Subject_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "StaffProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AttendanceSession" ADD CONSTRAINT "AttendanceSession_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AttendanceSession" ADD CONSTRAINT "AttendanceSession_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AttendanceSession" ADD CONSTRAINT "AttendanceSession_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AttendanceSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StaffAttendance" ADD CONSTRAINT "StaffAttendance_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StaffAttendance" ADD CONSTRAINT "StaffAttendance_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "StaffProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StudyMaterial" ADD CONSTRAINT "StudyMaterial_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StudyMaterial" ADD CONSTRAINT "StudyMaterial_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AssignmentSubmission" ADD CONSTRAINT "AssignmentSubmission_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AssignmentSubmission" ADD CONSTRAINT "AssignmentSubmission_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AssignmentSubmission" ADD CONSTRAINT "AssignmentSubmission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Exam" ADD CONSTRAINT "Exam_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Exam" ADD CONSTRAINT "Exam_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Exam" ADD CONSTRAINT "Exam_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ExamSchedule" ADD CONSTRAINT "ExamSchedule_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ExamSchedule" ADD CONSTRAINT "ExamSchedule_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ExamSchedule" ADD CONSTRAINT "ExamSchedule_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AdmitCard" ADD CONSTRAINT "AdmitCard_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AdmitCard" ADD CONSTRAINT "AdmitCard_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AdmitCard" ADD CONSTRAINT "AdmitCard_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ExamMark" ADD CONSTRAINT "ExamMark_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ExamMark" ADD CONSTRAINT "ExamMark_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "ExamSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ExamMark" ADD CONSTRAINT "ExamMark_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ResultPublication" ADD CONSTRAINT "ResultPublication_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ResultPublication" ADD CONSTRAINT "ResultPublication_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ResultPublication" ADD CONSTRAINT "ResultPublication_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LibraryBook" ADD CONSTRAINT "LibraryBook_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "BookCopy" ADD CONSTRAINT "BookCopy_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "BookCopy" ADD CONSTRAINT "BookCopy_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "LibraryBook"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "BookIssue" ADD CONSTRAINT "BookIssue_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "BookIssue" ADD CONSTRAINT "BookIssue_copyId_fkey" FOREIGN KEY ("copyId") REFERENCES "BookCopy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "BookIssue" ADD CONSTRAINT "BookIssue_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "BookIssue" ADD CONSTRAINT "BookIssue_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "SalaryStructure" ADD CONSTRAINT "SalaryStructure_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "SalaryStructure" ADD CONSTRAINT "SalaryStructure_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LeaveType" ADD CONSTRAINT "LeaveType_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_leaveTypeId_fkey" FOREIGN KEY ("leaveTypeId") REFERENCES "LeaveType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "PayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Hostel" ADD CONSTRAINT "Hostel_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "HostelRoom" ADD CONSTRAINT "HostelRoom_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "HostelRoom" ADD CONSTRAINT "HostelRoom_hostelId_fkey" FOREIGN KEY ("hostelId") REFERENCES "Hostel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "HostelAllocation" ADD CONSTRAINT "HostelAllocation_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "HostelAllocation" ADD CONSTRAINT "HostelAllocation_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "HostelRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "HostelAllocation" ADD CONSTRAINT "HostelAllocation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TransportRoute" ADD CONSTRAINT "TransportRoute_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TransportStop" ADD CONSTRAINT "TransportStop_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TransportStop" ADD CONSTRAINT "TransportStop_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "TransportRoute"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TransportAllocation" ADD CONSTRAINT "TransportAllocation_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TransportAllocation" ADD CONSTRAINT "TransportAllocation_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "TransportRoute"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TransportAllocation" ADD CONSTRAINT "TransportAllocation_stopId_fkey" FOREIGN KEY ("stopId") REFERENCES "TransportStop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TransportAllocation" ADD CONSTRAINT "TransportAllocation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "WhatsAppSetting" ADD CONSTRAINT "WhatsAppSetting_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "WhatsAppTemplate" ADD CONSTRAINT "WhatsAppTemplate_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "WhatsAppMessageLog" ADD CONSTRAINT "WhatsAppMessageLog_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "WhatsAppMessageLog" ADD CONSTRAINT "WhatsAppMessageLog_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;



-- ============================================================================
-- Supabase Security Hardening: Enable RLS on all 61 tables
-- (Blocks unintended exposure through Supabase Data API / PostgREST)
-- ============================================================================
ALTER TABLE "public"."University" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."College" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AcademicSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Course" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FeeStructure" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AgentProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AgentCollege" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PasswordResetToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."RateLimitBucket" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Lead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LeadFollowUp" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Application" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Student" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Document" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ConsentRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CommissionRule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CommissionLedger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FeeHead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentFeeAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FeeInstallment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PaymentAllocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Receipt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AccountBook" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ExpenseCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LedgerTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StaffProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Subject" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AttendanceSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AttendanceRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StaffAttendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."IdCard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TimetableSlot" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudyMaterial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Assignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AssignmentSubmission" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Exam" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ExamSchedule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AdmitCard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ExamMark" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ResultPublication" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LibraryBook" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BookCopy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BookIssue" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SalaryStructure" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LeaveType" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LeaveRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PayrollRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Payslip" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Hostel" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."HostelRoom" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."HostelAllocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportRoute" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportStop" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportAllocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."WhatsAppSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."WhatsAppTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."WhatsAppMessageLog" ENABLE ROW LEVEL SECURITY;

-- Revoke direct browser/Data API privileges from anon & authenticated roles
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA "public" FROM "anon";
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA "public" FROM "anon";
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA "public" FROM "anon";
    ALTER DEFAULT PRIVILEGES IN SCHEMA "public" REVOKE ALL ON TABLES FROM "anon";
    ALTER DEFAULT PRIVILEGES IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "anon";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA "public" FROM "authenticated";
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA "public" FROM "authenticated";
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA "public" FROM "authenticated";
    ALTER DEFAULT PRIVILEGES IN SCHEMA "public" REVOKE ALL ON TABLES FROM "authenticated";
    ALTER DEFAULT PRIVILEGES IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "authenticated";
  END IF;
END $$;

-- ============================================================================
-- Supabase Private Storage Bucket Setup (Student Photos, ID Cards, Docs, Receipts)
-- Accessed strictly via server-side S3-compatible API & short-lived signed URLs.
-- No public / anon / authenticated storage.objects policies are granted.
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'amka-edulink-private',
      'amka-edulink-private',
      false,
      5242880,
      ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END $$;

-- ============================================================================
-- Performance Hardening: Covering Indexes for All Foreign Keys
-- (Resolves Supabase database linter 0001_unindexed_foreign_keys)
-- ============================================================================
CREATE INDEX IF NOT EXISTS "Application_courseId_idx" ON "public"."Application"("courseId");
CREATE INDEX IF NOT EXISTS "Application_sessionId_idx" ON "public"."Application"("sessionId");
CREATE INDEX IF NOT EXISTS "AttendanceSession_subjectId_idx" ON "public"."AttendanceSession"("subjectId");
CREATE INDEX IF NOT EXISTS "BookIssue_staffId_idx" ON "public"."BookIssue"("staffId");
CREATE INDEX IF NOT EXISTS "Document_verifiedById_idx" ON "public"."Document"("verifiedById");
CREATE INDEX IF NOT EXISTS "Exam_courseId_idx" ON "public"."Exam"("courseId");
CREATE INDEX IF NOT EXISTS "Exam_sessionId_idx" ON "public"."Exam"("sessionId");
CREATE INDEX IF NOT EXISTS "ExamSchedule_subjectId_idx" ON "public"."ExamSchedule"("subjectId");
CREATE INDEX IF NOT EXISTS "Lead_courseId_idx" ON "public"."Lead"("courseId");
CREATE INDEX IF NOT EXISTS "LeadFollowUp_userId_idx" ON "public"."LeadFollowUp"("userId");
CREATE INDEX IF NOT EXISTS "LeaveRequest_leaveTypeId_idx" ON "public"."LeaveRequest"("leaveTypeId");
CREATE INDEX IF NOT EXISTS "LedgerTransaction_categoryId_idx" ON "public"."LedgerTransaction"("categoryId");
CREATE INDEX IF NOT EXISTS "Student_courseId_idx" ON "public"."Student"("courseId");
CREATE INDEX IF NOT EXISTS "Student_sessionId_idx" ON "public"."Student"("sessionId");
CREATE INDEX IF NOT EXISTS "StudentFeeAssignment_feeStructureId_idx" ON "public"."StudentFeeAssignment"("feeStructureId");
CREATE INDEX IF NOT EXISTS "Subject_teacherId_idx" ON "public"."Subject"("teacherId");
CREATE INDEX IF NOT EXISTS "TimetableSlot_subjectId_idx" ON "public"."TimetableSlot"("subjectId");
CREATE INDEX IF NOT EXISTS "TransportAllocation_routeId_idx" ON "public"."TransportAllocation"("routeId");
CREATE INDEX IF NOT EXISTS "TransportAllocation_stopId_idx" ON "public"."TransportAllocation"("stopId");
CREATE INDEX IF NOT EXISTS "WhatsAppMessageLog_studentId_idx" ON "public"."WhatsAppMessageLog"("studentId");

-- Add CARD payment method idempotently for flexible partial fee collection
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'CARD';

-- ============================================================================
-- Upgrade: Extended Lead Registration Fields + Gallery Photos + Site Settings
-- (100% idempotent — safe to re-run without deleting any existing data)
-- ============================================================================
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "fatherName" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "motherName" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "dob" DATE;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "tenthPercent" DECIMAL(5,2);
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "englishMarks" DECIMAL(5,2);
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "physicsMarks" DECIMAL(5,2);
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "chemistryMarks" DECIMAL(5,2);
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "biologyMarks" DECIMAL(5,2);
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "twelfthPercent" DECIMAL(5,2);
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "eligibilityStatus" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "neetRank" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "aadhaarEncrypted" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "aadhaarLast4" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "aadhaarAddress" TEXT;

DO $$ BEGIN
  CREATE TYPE "GalleryCategory" AS ENUM ('COLLEGE_PHOTO', 'PROGRAM_PHOTO');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "public"."GalleryPhoto" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT,
    "uploadedById" TEXT,
    "title" TEXT NOT NULL,
    "caption" TEXT,
    "category" "GalleryCategory" NOT NULL DEFAULT 'COLLEGE_PHOTO',
    "eventDate" DATE,
    "storageDriver" TEXT NOT NULL DEFAULT 'blob',
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GalleryPhoto_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "public"."SiteSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "mimeType" TEXT,
    "driver" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SiteSetting_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SiteSetting_key_key" ON "public"."SiteSetting"("key");
CREATE INDEX IF NOT EXISTS "GalleryPhoto_category_isPublished_idx" ON "public"."GalleryPhoto"("category", "isPublished");
CREATE INDEX IF NOT EXISTS "GalleryPhoto_collegeId_idx" ON "public"."GalleryPhoto"("collegeId");
CREATE INDEX IF NOT EXISTS "GalleryPhoto_isPublished_createdAt_idx" ON "public"."GalleryPhoto"("isPublished", "createdAt");

DO $$ BEGIN
  ALTER TABLE "public"."GalleryPhoto" ADD CONSTRAINT "GalleryPhoto_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "public"."GalleryPhoto" ADD CONSTRAINT "GalleryPhoto_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "public"."GalleryPhoto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SiteSetting" ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- Upgrade: Agent Registration / Partner Enquiries + Interested Courses
-- (100% idempotent — safe to re-run without deleting any existing data)
-- ============================================================================
ALTER TABLE "public"."AgentProfile" ADD COLUMN IF NOT EXISTS "interestedCourseIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "public"."AgentProfile" ADD COLUMN IF NOT EXISTS "interestedCourseNames" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

DO $$ BEGIN
  CREATE TYPE "AgentEnquiryStatus" AS ENUM ('PENDING', 'CONTACTED', 'APPROVED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "public"."agent_enquiries" (
    "id" TEXT NOT NULL,
    "referenceNo" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "agencyName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "cityState" TEXT NOT NULL,
    "courseIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "courseNames" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "experienceIntake" TEXT,
    "notes" TEXT,
    "status" "AgentEnquiryStatus" NOT NULL DEFAULT 'PENDING',
    "approvedAgentId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "agent_enquiries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "agent_enquiries_referenceNo_key" ON "public"."agent_enquiries"("referenceNo");
CREATE INDEX IF NOT EXISTS "agent_enquiries_status_createdAt_idx" ON "public"."agent_enquiries"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "agent_enquiries_email_idx" ON "public"."agent_enquiries"("email");

ALTER TABLE "public"."agent_enquiries" ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- Upgrade: Shared / Common Multi-College Hostels & Transport Routes
-- Makes collegeId nullable so hostels/routes can serve ALL affiliated colleges.
-- (100% idempotent — safe to re-run without deleting any existing data)
-- ============================================================================
ALTER TABLE "public"."Hostel" ALTER COLUMN "collegeId" DROP NOT NULL;
ALTER TABLE "public"."HostelRoom" ALTER COLUMN "collegeId" DROP NOT NULL;
ALTER TABLE "public"."TransportRoute" ALTER COLUMN "collegeId" DROP NOT NULL;
ALTER TABLE "public"."TransportStop" ALTER COLUMN "collegeId" DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Hostel_common_name_key" ON "public"."Hostel"("name") WHERE "collegeId" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "TransportRoute_common_name_key" ON "public"."TransportRoute"("routeName") WHERE "collegeId" IS NULL;

DO $$ BEGIN
  ALTER TABLE "public"."Hostel" DROP CONSTRAINT IF EXISTS "Hostel_collegeId_fkey";
  ALTER TABLE "public"."Hostel" ADD CONSTRAINT "Hostel_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
END $$;

DO $$ BEGIN
  ALTER TABLE "public"."HostelRoom" DROP CONSTRAINT IF EXISTS "HostelRoom_collegeId_fkey";
  ALTER TABLE "public"."HostelRoom" ADD CONSTRAINT "HostelRoom_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
END $$;

DO $$ BEGIN
  ALTER TABLE "public"."TransportRoute" DROP CONSTRAINT IF EXISTS "TransportRoute_collegeId_fkey";
  ALTER TABLE "public"."TransportRoute" ADD CONSTRAINT "TransportRoute_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
END $$;

DO $$ BEGIN
  ALTER TABLE "public"."TransportStop" DROP CONSTRAINT IF EXISTS "TransportStop_collegeId_fkey";
  ALTER TABLE "public"."TransportStop" ADD CONSTRAINT "TransportStop_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
END $$;

-- ============================================================================
-- Upgrade: Super Admin Encrypted Password Vault (AES-256-GCM)
-- Stores reversible vault copy alongside bcrypt passwordHash for SUPER_ADMIN
-- audited password viewing. Never exposed in public/list APIs.
-- ============================================================================
ALTER TABLE "public"."User" ADD COLUMN IF NOT EXISTS "encrypted_password" TEXT;

-- ============================================================================
-- Upgrade: Full Hostel & Transport Management Suite
-- Adds billingCycle (default YEAR), Mess/Warden/Deposit fields, Room metadata,
-- TransportVehicle master, Stop timings/distance, and Allocation fee/shift tracking.
-- (100% idempotent — safe to re-run without deleting any existing data)
-- ============================================================================
DO $$ BEGIN
  CREATE TYPE "BillingCycle" AS ENUM ('YEAR', 'SEMESTER', 'MONTH');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "MessFacility" AS ENUM ('INCLUDED', 'OPTIONAL', 'NOT_INCLUDED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "VehicleType" AS ENUM ('BUS', 'MINI_BUS', 'VAN', 'TEMPO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "public"."Hostel" ADD COLUMN IF NOT EXISTS "wardenName" TEXT;
ALTER TABLE "public"."Hostel" ADD COLUMN IF NOT EXISTS "wardenPhone" TEXT;
ALTER TABLE "public"."Hostel" ADD COLUMN IF NOT EXISTS "messFacility" "MessFacility" NOT NULL DEFAULT 'OPTIONAL';
ALTER TABLE "public"."Hostel" ADD COLUMN IF NOT EXISTS "defaultHostelFee" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "public"."Hostel" ADD COLUMN IF NOT EXISTS "defaultMessFee" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "public"."Hostel" ADD COLUMN IF NOT EXISTS "securityDeposit" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "public"."Hostel" ADD COLUMN IF NOT EXISTS "billingCycle" "BillingCycle" NOT NULL DEFAULT 'YEAR';
ALTER TABLE "public"."Hostel" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "public"."HostelRoom" ADD COLUMN IF NOT EXISTS "floor" TEXT;
ALTER TABLE "public"."HostelRoom" ADD COLUMN IF NOT EXISTS "roomType" TEXT NOT NULL DEFAULT '2-Sharing';
ALTER TABLE "public"."HostelRoom" ADD COLUMN IF NOT EXISTS "acType" TEXT NOT NULL DEFAULT 'Non-AC';
ALTER TABLE "public"."HostelRoom" ADD COLUMN IF NOT EXISTS "billingCycle" "BillingCycle" NOT NULL DEFAULT 'YEAR';
ALTER TABLE "public"."HostelRoom" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "public"."HostelAllocation" ADD COLUMN IF NOT EXISTS "feeAssignmentId" TEXT;
ALTER TABLE "public"."HostelAllocation" ADD COLUMN IF NOT EXISTS "feeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "public"."HostelAllocation" ADD COLUMN IF NOT EXISTS "messFee" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "public"."HostelAllocation" ADD COLUMN IF NOT EXISTS "guardianPhone" TEXT;
ALTER TABLE "public"."HostelAllocation" ADD COLUMN IF NOT EXISTS "remarks" TEXT;
ALTER TABLE "public"."HostelAllocation" ADD COLUMN IF NOT EXISTS "vacatedAt" TIMESTAMP(3);
ALTER TABLE "public"."HostelAllocation" ADD COLUMN IF NOT EXISTS "vacateReason" TEXT;

CREATE INDEX IF NOT EXISTS "HostelAllocation_studentId_isActive_idx" ON "public"."HostelAllocation"("studentId", "isActive");

CREATE TABLE IF NOT EXISTS "public"."TransportVehicle" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT,
    "vehicleNo" TEXT NOT NULL,
    "vehicleType" "VehicleType" NOT NULL DEFAULT 'BUS',
    "seatingCapacity" INTEGER NOT NULL DEFAULT 40,
    "driverName" TEXT NOT NULL,
    "driverPhone" TEXT NOT NULL,
    "driverLicenseNo" TEXT,
    "conductorName" TEXT,
    "conductorPhone" TEXT,
    "insuranceExpiry" DATE,
    "fitnessExpiry" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TransportVehicle_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "TransportVehicle_collegeId_idx" ON "public"."TransportVehicle"("collegeId");
DO $$ BEGIN
  ALTER TABLE "public"."TransportVehicle" ADD CONSTRAINT "TransportVehicle_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE "public"."TransportVehicle" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."TransportRoute" ADD COLUMN IF NOT EXISTS "vehicleId" TEXT;
ALTER TABLE "public"."TransportRoute" ADD COLUMN IF NOT EXISTS "routeCode" TEXT;
ALTER TABLE "public"."TransportRoute" ADD COLUMN IF NOT EXISTS "startPoint" TEXT;
ALTER TABLE "public"."TransportRoute" ADD COLUMN IF NOT EXISTS "endPoint" TEXT;
ALTER TABLE "public"."TransportRoute" ADD COLUMN IF NOT EXISTS "morningPickupTime" TEXT;
ALTER TABLE "public"."TransportRoute" ADD COLUMN IF NOT EXISTS "eveningDropTime" TEXT;
ALTER TABLE "public"."TransportRoute" ADD COLUMN IF NOT EXISTS "billingCycle" "BillingCycle" NOT NULL DEFAULT 'YEAR';
ALTER TABLE "public"."TransportRoute" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS "TransportRoute_vehicleId_idx" ON "public"."TransportRoute"("vehicleId");
DO $$ BEGIN
  ALTER TABLE "public"."TransportRoute" ADD CONSTRAINT "TransportRoute_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "public"."TransportVehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "public"."TransportStop" ADD COLUMN IF NOT EXISTS "pickupTime" TEXT;
ALTER TABLE "public"."TransportStop" ADD COLUMN IF NOT EXISTS "dropTime" TEXT;
ALTER TABLE "public"."TransportStop" ADD COLUMN IF NOT EXISTS "distanceKm" DECIMAL(6,2);

ALTER TABLE "public"."TransportAllocation" ADD COLUMN IF NOT EXISTS "feeAssignmentId" TEXT;
ALTER TABLE "public"."TransportAllocation" ADD COLUMN IF NOT EXISTS "feeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "public"."TransportAllocation" ADD COLUMN IF NOT EXISTS "passNo" TEXT;
ALTER TABLE "public"."TransportAllocation" ADD COLUMN IF NOT EXISTS "remarks" TEXT;
ALTER TABLE "public"."TransportAllocation" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);
ALTER TABLE "public"."TransportAllocation" ADD COLUMN IF NOT EXISTS "cancelReason" TEXT;
CREATE INDEX IF NOT EXISTS "TransportAllocation_studentId_isActive_idx" ON "public"."TransportAllocation"("studentId", "isActive");

-- ============================================================================
-- Upgrade: Fees Void/Refund Audit Tracking & Collector Name
-- (100% idempotent — safe to re-run without deleting any existing data)
-- ============================================================================
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'VOIDED';
ALTER TABLE "public"."Payment" ADD COLUMN IF NOT EXISTS "receivedByName" TEXT;
ALTER TABLE "public"."Payment" ADD COLUMN IF NOT EXISTS "voidedAt" TIMESTAMP(3);
ALTER TABLE "public"."Payment" ADD COLUMN IF NOT EXISTS "voidReason" TEXT;
ALTER TABLE "public"."Payment" ADD COLUMN IF NOT EXISTS "voidedById" TEXT;

-- ============================================================
-- Public Website Registrations & Approvals Center Migration
-- ============================================================
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "referenceNo" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "approvalStatus" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "assignedCollegeId" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "approvedStudentId" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "reviewedById" TEXT;
ALTER TABLE "public"."Lead" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Lead_referenceNo_key" ON "public"."Lead"("referenceNo");
CREATE INDEX IF NOT EXISTS "Lead_source_approvalStatus_idx" ON "public"."Lead"("source", "approvalStatus");

-- Backfill reference numbers for existing website registrations (e.g., AMKA-2026-2Q1AFL)
UPDATE "public"."Lead"
SET "referenceNo" = 'AMKA-' || EXTRACT(YEAR FROM "createdAt")::int::text || '-' || UPPER(RIGHT(regexp_replace("id", '[^a-zA-Z0-9]', '', 'g'), 6))
WHERE "source" = 'WEBSITE' AND "referenceNo" IS NULL;

-- Mark already-converted website leads as APPROVED cleanly
UPDATE "public"."Lead"
SET "approvalStatus" = 'APPROVED'
WHERE "source" = 'WEBSITE' AND "status" = 'CONVERTED' AND "approvalStatus" = 'PENDING';

ALTER TABLE "public"."agent_enquiries" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;

-- ============================================================
-- Global Academic Sessions & Lifecycle Status Upgrade
-- ============================================================
DO $$ BEGIN
  CREATE TYPE "SessionStatus" AS ENUM ('CURRENT', 'UPCOMING', 'COMPLETED', 'ARCHIVED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "public"."AcademicSession" ALTER COLUMN "collegeId" DROP NOT NULL;

ALTER TABLE "public"."AcademicSession" DROP CONSTRAINT IF EXISTS "AcademicSession_collegeId_fkey";
DO $$ BEGIN
  ALTER TABLE "public"."AcademicSession"
    ADD CONSTRAINT "AcademicSession_collegeId_fkey"
    FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "public"."AcademicSession" ADD COLUMN IF NOT EXISTS "status" "SessionStatus" NOT NULL DEFAULT 'UPCOMING';
ALTER TABLE "public"."AcademicSession" ADD COLUMN IF NOT EXISTS "admissionsOpen" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "public"."AcademicSession" ADD COLUMN IF NOT EXISTS "admissionStartDate" DATE;
ALTER TABLE "public"."AcademicSession" ADD COLUMN IF NOT EXISTS "admissionEndDate" DATE;
ALTER TABLE "public"."AcademicSession" ADD COLUMN IF NOT EXISTS "notes" TEXT;

-- Prevent duplicate global session labels (PostgreSQL NULL != NULL workaround)
CREATE UNIQUE INDEX IF NOT EXISTS "AcademicSession_global_label_key"
  ON "public"."AcademicSession"("label")
  WHERE "collegeId" IS NULL;

CREATE INDEX IF NOT EXISTS "AcademicSession_status_idx" ON "public"."AcademicSession"("status");
CREATE INDEX IF NOT EXISTS "AcademicSession_admissionsOpen_idx" ON "public"."AcademicSession"("admissionsOpen");

-- Smart lifecycle status backfill (never falsely archive future sessions!)
UPDATE "public"."AcademicSession"
SET "status" = 'CURRENT', "admissionsOpen" = true
WHERE "isCurrent" = true;

UPDATE "public"."AcademicSession"
SET "status" = 'UPCOMING'
WHERE "isCurrent" = false AND "startDate" > CURRENT_DATE AND "status" <> 'ARCHIVED';

UPDATE "public"."AcademicSession"
SET "status" = 'COMPLETED'
WHERE "isCurrent" = false AND "endDate" < CURRENT_DATE AND "status" NOT IN ('ARCHIVED', 'CURRENT');

-- ============================================================
-- Admissions & Enrolled Students Full Upgrade Migration
-- ============================================================
ALTER TYPE "StudentStatus" ADD VALUE IF NOT EXISTS 'INACTIVE';
ALTER TYPE "StudentStatus" ADD VALUE IF NOT EXISTS 'ON_HOLD';
ALTER TYPE "StudentStatus" ADD VALUE IF NOT EXISTS 'WITHDRAWN';

ALTER TABLE "public"."Application" ADD COLUMN IF NOT EXISTS "motherName" TEXT;
ALTER TABLE "public"."Application" ADD COLUMN IF NOT EXISTS "neetRank" TEXT;
ALTER TABLE "public"."Application" ADD COLUMN IF NOT EXISTS "englishMarks" DECIMAL(5,2);
ALTER TABLE "public"."Application" ADD COLUMN IF NOT EXISTS "physicsMarks" DECIMAL(5,2);
ALTER TABLE "public"."Application" ADD COLUMN IF NOT EXISTS "chemistryMarks" DECIMAL(5,2);
ALTER TABLE "public"."Application" ADD COLUMN IF NOT EXISTS "biologyMarks" DECIMAL(5,2);
ALTER TABLE "public"."Application" ADD COLUMN IF NOT EXISTS "remarks" TEXT;

ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "motherName" TEXT;
ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "bloodGroup" TEXT;
ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "currentSemester" TEXT;
ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "tenthPercent" DECIMAL(5,2);
ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "twelfthPercent" DECIMAL(5,2);
ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "neetRank" TEXT;
ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "remarks" TEXT;
ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "photoDriver" TEXT;
ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "docChecklist" JSONB;

-- ============================================================
-- Itemized Year-Wise Fee Structures & Student Promotions Migration
-- ============================================================
DO $$ BEGIN
  CREATE TYPE "FeeHeadFrequency" AS ENUM ('ANNUAL', 'ONE_TIME_YEAR_1', 'OPTIONAL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "PromotionAction" AS ENUM ('PROMOTED', 'PROMOTED_WITH_BACKLOGS', 'DETAINED', 'GRADUATED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "currentYear" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "admissionSessionId" TEXT;
ALTER TABLE "public"."Student" ADD COLUMN IF NOT EXISTS "isKarnatakaStudent" BOOLEAN;

UPDATE "public"."Student"
SET "admissionSessionId" = "sessionId"
WHERE "admissionSessionId" IS NULL;

DO $$ BEGIN
  ALTER TABLE "public"."Student"
    ADD CONSTRAINT "Student_admissionSessionId_fkey"
    FOREIGN KEY ("admissionSessionId") REFERENCES "public"."AcademicSession"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "Student_collegeId_courseId_sessionId_currentYear_idx"
  ON "public"."Student"("collegeId", "courseId", "sessionId", "currentYear");

ALTER TABLE "public"."FeeHead" ADD COLUMN IF NOT EXISTS "frequency" "FeeHeadFrequency" NOT NULL DEFAULT 'ANNUAL';
ALTER TABLE "public"."FeeHead" ADD COLUMN IF NOT EXISTS "eligibilityScope" TEXT NOT NULL DEFAULT 'ALL';
ALTER TABLE "public"."FeeHead" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "public"."FeeHead" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "public"."course_year_fee_structures" (
  "id" TEXT NOT NULL,
  "collegeId" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "yearNumber" INTEGER NOT NULL,
  "yearLabel" TEXT NOT NULL,
  "totalAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "course_year_fee_structures_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "course_year_fee_structures_collegeId_courseId_sessionId_year_key"
  ON "public"."course_year_fee_structures"("collegeId", "courseId", "sessionId", "yearNumber");
CREATE INDEX IF NOT EXISTS "course_year_fee_structures_collegeId_courseId_idx"
  ON "public"."course_year_fee_structures"("collegeId", "courseId");
CREATE INDEX IF NOT EXISTS "course_year_fee_structures_sessionId_idx"
  ON "public"."course_year_fee_structures"("sessionId");

DO $$ BEGIN
  ALTER TABLE "public"."course_year_fee_structures"
    ADD CONSTRAINT "course_year_fee_structures_collegeId_fkey"
    FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."course_year_fee_structures"
    ADD CONSTRAINT "course_year_fee_structures_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "public"."Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."course_year_fee_structures"
    ADD CONSTRAINT "course_year_fee_structures_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "public"."AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "public"."course_year_fee_items" (
  "id" TEXT NOT NULL,
  "structureId" TEXT NOT NULL,
  "feeHeadId" TEXT NOT NULL,
  "headName" TEXT NOT NULL,
  "headCode" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "frequency" "FeeHeadFrequency" NOT NULL DEFAULT 'ANNUAL',
  "isOptional" BOOLEAN NOT NULL DEFAULT false,
  "eligibilityScope" TEXT NOT NULL DEFAULT 'ALL',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "course_year_fee_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "course_year_fee_items_structureId_feeHeadId_key"
  ON "public"."course_year_fee_items"("structureId", "feeHeadId");
CREATE INDEX IF NOT EXISTS "course_year_fee_items_structureId_idx"
  ON "public"."course_year_fee_items"("structureId");
CREATE INDEX IF NOT EXISTS "course_year_fee_items_feeHeadId_idx"
  ON "public"."course_year_fee_items"("feeHeadId");

DO $$ BEGIN
  ALTER TABLE "public"."course_year_fee_items"
    ADD CONSTRAINT "course_year_fee_items_structureId_fkey"
    FOREIGN KEY ("structureId") REFERENCES "public"."course_year_fee_structures"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."course_year_fee_items"
    ADD CONSTRAINT "course_year_fee_items_feeHeadId_fkey"
    FOREIGN KEY ("feeHeadId") REFERENCES "public"."FeeHead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "public"."StudentFeeAssignment" ADD COLUMN IF NOT EXISTS "yearFeeStructureId" TEXT;
ALTER TABLE "public"."StudentFeeAssignment" ADD COLUMN IF NOT EXISTS "sessionId" TEXT;
ALTER TABLE "public"."StudentFeeAssignment" ADD COLUMN IF NOT EXISTS "yearNumber" INTEGER;
ALTER TABLE "public"."StudentFeeAssignment" ADD COLUMN IF NOT EXISTS "yearLabel" TEXT;
ALTER TABLE "public"."StudentFeeAssignment" ADD COLUMN IF NOT EXISTS "feeHeadId" TEXT;
ALTER TABLE "public"."StudentFeeAssignment" ADD COLUMN IF NOT EXISTS "headCode" TEXT;
ALTER TABLE "public"."StudentFeeAssignment" ADD COLUMN IF NOT EXISTS "promotionBatchId" TEXT;
ALTER TABLE "public"."StudentFeeAssignment" ADD COLUMN IF NOT EXISTS "isCarryForward" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "StudentFeeAssignment_studentId_yearNumber_idx"
  ON "public"."StudentFeeAssignment"("studentId", "yearNumber");
CREATE INDEX IF NOT EXISTS "StudentFeeAssignment_sessionId_idx"
  ON "public"."StudentFeeAssignment"("sessionId");
CREATE INDEX IF NOT EXISTS "StudentFeeAssignment_promotionBatchId_idx"
  ON "public"."StudentFeeAssignment"("promotionBatchId");

DO $$ BEGIN
  ALTER TABLE "public"."StudentFeeAssignment"
    ADD CONSTRAINT "StudentFeeAssignment_yearFeeStructureId_fkey"
    FOREIGN KEY ("yearFeeStructureId") REFERENCES "public"."course_year_fee_structures"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."StudentFeeAssignment"
    ADD CONSTRAINT "StudentFeeAssignment_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "public"."AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."StudentFeeAssignment"
    ADD CONSTRAINT "StudentFeeAssignment_feeHeadId_fkey"
    FOREIGN KEY ("feeHeadId") REFERENCES "public"."FeeHead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "public"."student_promotions" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "collegeId" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "fromYear" INTEGER NOT NULL,
  "toYear" INTEGER,
  "fromSessionId" TEXT NOT NULL,
  "toSessionId" TEXT,
  "fromStatus" "StudentStatus" NOT NULL,
  "toStatus" "StudentStatus" NOT NULL,
  "action" "PromotionAction" NOT NULL,
  "pendingDuesAtPromotion" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "feesAutoAssigned" BOOLEAN NOT NULL DEFAULT false,
  "assignedFeeTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "assignedFeeCount" INTEGER NOT NULL DEFAULT 0,
  "remarks" TEXT,
  "promotedById" TEXT,
  "promotedByName" TEXT,
  "promotedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "rolledBackAt" TIMESTAMP(3),
  "rolledBackById" TEXT,
  "rollbackReason" TEXT,
  CONSTRAINT "student_promotions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "student_promotions_batchId_idx" ON "public"."student_promotions"("batchId");
CREATE INDEX IF NOT EXISTS "student_promotions_studentId_promotedAt_idx" ON "public"."student_promotions"("studentId", "promotedAt");
CREATE INDEX IF NOT EXISTS "student_promotions_collegeId_courseId_idx" ON "public"."student_promotions"("collegeId", "courseId");
CREATE INDEX IF NOT EXISTS "student_promotions_promotedAt_idx" ON "public"."student_promotions"("promotedAt");

DO $$ BEGIN
  ALTER TABLE "public"."student_promotions"
    ADD CONSTRAINT "student_promotions_collegeId_fkey"
    FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."student_promotions"
    ADD CONSTRAINT "student_promotions_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "public"."Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."student_promotions"
    ADD CONSTRAINT "student_promotions_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "public"."Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."student_promotions"
    ADD CONSTRAINT "student_promotions_fromSessionId_fkey"
    FOREIGN KEY ("fromSessionId") REFERENCES "public"."AcademicSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."student_promotions"
    ADD CONSTRAINT "student_promotions_toSessionId_fkey"
    FOREIGN KEY ("toSessionId") REFERENCES "public"."AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- Decoupled Master Course Catalog & College-Course Mapping
-- ============================================================
CREATE TABLE IF NOT EXISTS "public"."master_courses" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "department" TEXT NOT NULL,
  "level" "CourseLevel" NOT NULL DEFAULT 'UG',
  "durationYears" INTEGER NOT NULL DEFAULT 4,
  "durationMonthsExtra" INTEGER NOT NULL DEFAULT 0,
  "totalMonths" INTEGER NOT NULL DEFAULT 48,
  "durationLabel" TEXT NOT NULL,
  "durationNote" TEXT,
  "eligibility" TEXT NOT NULL,
  "description" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "master_courses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "master_courses_code_key" ON "public"."master_courses"("code");
CREATE INDEX IF NOT EXISTS "master_courses_level_idx" ON "public"."master_courses"("level");
CREATE INDEX IF NOT EXISTS "master_courses_isActive_idx" ON "public"."master_courses"("isActive");

ALTER TABLE "public"."Course" ADD COLUMN IF NOT EXISTS "masterCourseId" TEXT;
ALTER TABLE "public"."Course" ADD COLUMN IF NOT EXISTS "customDurationYears" INTEGER;
ALTER TABLE "public"."Course" ADD COLUMN IF NOT EXISTS "customDurationMonthsExtra" INTEGER;
ALTER TABLE "public"."Course" ADD COLUMN IF NOT EXISTS "customDurationLabel" TEXT;
ALTER TABLE "public"."Course" ADD COLUMN IF NOT EXISTS "affiliationCourseCode" TEXT;
ALTER TABLE "public"."Course" ADD COLUMN IF NOT EXISTS "admissionsOpen" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "Course_masterCourseId_idx" ON "public"."Course"("masterCourseId");
CREATE UNIQUE INDEX IF NOT EXISTS "Course_collegeId_masterCourseId_key"
  ON "public"."Course"("collegeId", "masterCourseId");

DO $$ BEGIN
  ALTER TABLE "public"."Course"
    ADD CONSTRAINT "Course_masterCourseId_fkey"
    FOREIGN KEY ("masterCourseId") REFERENCES "public"."master_courses"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- Faculty & Staff Management System Migration (Extends StaffProfile)
-- ============================================================
DO $$ BEGIN
  CREATE TYPE "FacultyCategory" AS ENUM ('TEACHING', 'EXTERNAL_VISITING', 'NON_TEACHING');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "FacultyStatus" AS ENUM ('ACTIVE', 'ON_LEAVE', 'RESIGNED', 'INACTIVE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "public"."StaffProfile" ALTER COLUMN "collegeId" DROP NOT NULL;

ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "salutation" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "gender" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "dob" DATE;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "bloodGroup" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "facultyCategory" "FacultyCategory" NOT NULL DEFAULT 'TEACHING';
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "qualification" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "specialization" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "experienceYears" DECIMAL(5,2);
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "employmentType" TEXT NOT NULL DEFAULT 'Full-Time';
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "councilRegNo" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "aadhaarEncrypted" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "aadhaarLast4" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "panNumber" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "bankName" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "bankAccountNo" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "bankIfsc" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "monthlySalary" DECIMAL(12,2);
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "photoDriver" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "bio" TEXT;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "showOnWebsite" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "displayOrder" INTEGER NOT NULL DEFAULT 100;
ALTER TABLE "public"."StaffProfile" ADD COLUMN IF NOT EXISTS "status" "FacultyStatus" NOT NULL DEFAULT 'ACTIVE';

CREATE INDEX IF NOT EXISTS "StaffProfile_facultyCategory_idx" ON "public"."StaffProfile"("facultyCategory");
CREATE INDEX IF NOT EXISTS "StaffProfile_showOnWebsite_status_idx" ON "public"."StaffProfile"("showOnWebsite", "status");
CREATE INDEX IF NOT EXISTS "StaffProfile_displayOrder_idx" ON "public"."StaffProfile"("displayOrder");

CREATE TABLE IF NOT EXISTS "public"."faculty_courses" (
  "id" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "courseId" TEXT,
  "masterCourseId" TEXT,
  "subjectsTaught" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "faculty_courses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "faculty_courses_staffId_idx" ON "public"."faculty_courses"("staffId");
CREATE INDEX IF NOT EXISTS "faculty_courses_courseId_idx" ON "public"."faculty_courses"("courseId");
CREATE INDEX IF NOT EXISTS "faculty_courses_masterCourseId_idx" ON "public"."faculty_courses"("masterCourseId");

DO $$ BEGIN
  ALTER TABLE "public"."faculty_courses"
    ADD CONSTRAINT "faculty_courses_staffId_fkey"
    FOREIGN KEY ("staffId") REFERENCES "public"."StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."faculty_courses"
    ADD CONSTRAINT "faculty_courses_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "public"."Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "public"."faculty_courses"
    ADD CONSTRAINT "faculty_courses_masterCourseId_fkey"
    FOREIGN KEY ("masterCourseId") REFERENCES "public"."master_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "public"."faculty_documents" (
  "id" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "docType" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "storageDriver" TEXT NOT NULL DEFAULT 'blob',
  "storageKey" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "faculty_documents_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "faculty_documents_staffId_idx" ON "public"."faculty_documents"("staffId");

DO $$ BEGIN
  ALTER TABLE "public"."faculty_documents"
    ADD CONSTRAINT "faculty_documents_staffId_fkey"
    FOREIGN KEY ("staffId") REFERENCES "public"."StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- Attendance Super Admin Lock, Override & Audit Trail Migration
-- ============================================================
ALTER TYPE "AttendanceStatus" ADD VALUE IF NOT EXISTS 'HALF_DAY';
ALTER TYPE "AttendanceStatus" ADD VALUE IF NOT EXISTS 'HOLIDAY';

ALTER TABLE "public"."AttendanceSession" ADD COLUMN IF NOT EXISTS "updatedById" TEXT;
ALTER TABLE "public"."AttendanceSession" ADD COLUMN IF NOT EXISTS "isLocked" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "public"."AttendanceSession" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "public"."AttendanceRecord" ADD COLUMN IF NOT EXISTS "remarks" TEXT;
ALTER TABLE "public"."AttendanceRecord" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "public"."AttendanceRecord" ADD COLUMN IF NOT EXISTS "isManualOverride" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "public"."AttendanceRecord" ADD COLUMN IF NOT EXISTS "updatedById" TEXT;
ALTER TABLE "public"."AttendanceRecord" ADD COLUMN IF NOT EXISTS "updateReason" TEXT;
ALTER TABLE "public"."AttendanceRecord" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "public"."StaffAttendance" ADD COLUMN IF NOT EXISTS "checkInTime" TEXT;
ALTER TABLE "public"."StaffAttendance" ADD COLUMN IF NOT EXISTS "checkOutTime" TEXT;
ALTER TABLE "public"."StaffAttendance" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "public"."StaffAttendance" ADD COLUMN IF NOT EXISTS "isManualOverride" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "public"."StaffAttendance" ADD COLUMN IF NOT EXISTS "isLocked" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "public"."StaffAttendance" ADD COLUMN IF NOT EXISTS "updatedById" TEXT;
ALTER TABLE "public"."StaffAttendance" ADD COLUMN IF NOT EXISTS "updateReason" TEXT;
ALTER TABLE "public"."StaffAttendance" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;




-- ============================================================
-- Idempotent 2026 Finance, Day Book & Petty Cash, Double-Entry
-- and Payroll/Leave/Advances Migration
-- ============================================================

DO $$ BEGIN CREATE TYPE "DayBookClosingStatus" AS ENUM ('OPEN', 'SUBMITTED', 'VERIFIED', 'RETURNED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "PettyCashTxnType" AS ENUM ('FLOAT_TOPUP', 'EXPENSE', 'REFUND'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "PettyCashMode" AS ENUM ('PETTY_CASH', 'OFFICE_UPI'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "VoucherType" AS ENUM ('PAYMENT', 'RECEIPT', 'JOURNAL', 'CONTRA', 'FLOAT_ISSUE', 'PAYROLL_PAYOUT', 'DAY_BOOK_POST'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "AccountGroup" AS ENUM ('ASSET', 'LIABILITY', 'INCOME', 'EXPENSE', 'TRUST_FUND'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "AdvanceStatus" AS ENUM ('ACTIVE', 'CLOSED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "PayrollStatus" ADD VALUE IF NOT EXISTS 'APPROVED_LOCKED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Additive columns on AccountBook
ALTER TABLE "AccountBook" ADD COLUMN IF NOT EXISTS "ifscCode" TEXT;
ALTER TABLE "AccountBook" ADD COLUMN IF NOT EXISTS "branch" TEXT;
ALTER TABLE "AccountBook" ADD COLUMN IF NOT EXISTS "accountHolderName" TEXT;
ALTER TABLE "AccountBook" ADD COLUMN IF NOT EXISTS "isTrustHq" BOOLEAN NOT NULL DEFAULT false;

-- Additive columns on LedgerTransaction
ALTER TABLE "LedgerTransaction" ADD COLUMN IF NOT EXISTS "voucherNo" TEXT;
ALTER TABLE "LedgerTransaction" ADD COLUMN IF NOT EXISTS "voucherType" TEXT;
ALTER TABLE "LedgerTransaction" ADD COLUMN IF NOT EXISTS "partyName" TEXT;
ALTER TABLE "LedgerTransaction" ADD COLUMN IF NOT EXISTS "isReconciled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "LedgerTransaction" ADD COLUMN IF NOT EXISTS "bankClearedDate" DATE;
ALTER TABLE "LedgerTransaction" ADD COLUMN IF NOT EXISTS "billStorageKey" TEXT;
ALTER TABLE "LedgerTransaction" ADD COLUMN IF NOT EXISTS "billStorageDriver" TEXT;
ALTER TABLE "LedgerTransaction" ADD COLUMN IF NOT EXISTS "billMimeType" TEXT;
ALTER TABLE "LedgerTransaction" ADD COLUMN IF NOT EXISTS "isLocked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "LedgerTransaction" ADD COLUMN IF NOT EXISTS "pettyCashClosingId" TEXT;
CREATE INDEX IF NOT EXISTS "LedgerTransaction_isReconciled_idx" ON "LedgerTransaction"("isReconciled");

-- Additive columns on SalaryStructure
ALTER TABLE "SalaryStructure" ADD COLUMN IF NOT EXISTS "da" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "SalaryStructure" ADD COLUMN IF NOT EXISTS "conveyance" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "SalaryStructure" ADD COLUMN IF NOT EXISTS "specialAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "SalaryStructure" ADD COLUMN IF NOT EXISTS "ptEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SalaryStructure" ADD COLUMN IF NOT EXISTS "ptAmount" DECIMAL(10,2) NOT NULL DEFAULT 200;
ALTER TABLE "SalaryStructure" ADD COLUMN IF NOT EXISTS "taxRegime" TEXT NOT NULL DEFAULT 'NEW';
ALTER TABLE "SalaryStructure" ADD COLUMN IF NOT EXISTS "uanNumber" TEXT;
ALTER TABLE "SalaryStructure" ADD COLUMN IF NOT EXISTS "esiNumber" TEXT;

-- Additive columns on LeaveType & LeaveRequest
ALTER TABLE "LeaveType" ADD COLUMN IF NOT EXISTS "code" TEXT;
ALTER TABLE "LeaveRequest" ADD COLUMN IF NOT EXISTS "isHalfDay" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "LeaveRequest" ADD COLUMN IF NOT EXISTS "attachmentKey" TEXT;
ALTER TABLE "LeaveRequest" ADD COLUMN IF NOT EXISTS "attachmentDriver" TEXT;
ALTER TABLE "LeaveRequest" ADD COLUMN IF NOT EXISTS "attachmentMime" TEXT;
ALTER TABLE "LeaveRequest" ADD COLUMN IF NOT EXISTS "decisionRemarks" TEXT;
ALTER TABLE "LeaveRequest" ADD COLUMN IF NOT EXISTS "decidedAt" TIMESTAMP(3);

-- Additive columns on PayrollRun & Payslip
ALTER TABLE "PayrollRun" ADD COLUMN IF NOT EXISTS "payoutDate" DATE;
ALTER TABLE "PayrollRun" ADD COLUMN IF NOT EXISTS "payoutBookId" TEXT;
ALTER TABLE "PayrollRun" ADD COLUMN IF NOT EXISTS "batchUtr" TEXT;
ALTER TABLE "PayrollRun" ADD COLUMN IF NOT EXISTS "approvedById" TEXT;
ALTER TABLE "PayrollRun" ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3);
ALTER TABLE "PayrollRun" ADD COLUMN IF NOT EXISTS "lockedAt" TIMESTAMP(3);
ALTER TABLE "PayrollRun" ADD COLUMN IF NOT EXISTS "ledgerTxnId" TEXT;
ALTER TABLE "PayrollRun" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "presentDays" DECIMAL(5,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "paidLeaveDays" DECIMAL(5,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "halfDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "payableDays" DECIMAL(5,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "basicPay" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "hra" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "da" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "conveyance" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "specialAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "bonus" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "ptDeduction" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "advanceEmi" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "employerPf" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "employerEsi" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "remarks" TEXT;

-- New Tables
CREATE TABLE IF NOT EXISTS "petty_cash_wallets" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "collegeId" TEXT REFERENCES "College"("id") ON DELETE SET NULL,
  "name" TEXT NOT NULL,
  "openingFloat" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "currentBalance" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "billMandatoryAbove" DECIMAL(10,2) NOT NULL DEFAULT 500,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "petty_cash_wallets_collegeId_idx" ON "petty_cash_wallets"("collegeId");

CREATE TABLE IF NOT EXISTS "day_book_closings" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "walletId" TEXT NOT NULL REFERENCES "petty_cash_wallets"("id") ON DELETE CASCADE,
  "collegeId" TEXT REFERENCES "College"("id") ON DELETE SET NULL,
  "closingDate" DATE NOT NULL,
  "openingCash" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "floatIssued" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "totalSpentCash" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "totalSpentUpi" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "expectedCash" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "physicalCash" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "difference" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "denominations" JSONB,
  "status" "DayBookClosingStatus" NOT NULL DEFAULT 'OPEN',
  "submittedById" TEXT,
  "submittedAt" TIMESTAMP(3),
  "verifiedById" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "remarks" TEXT,
  "ledgerPostedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE("walletId", "closingDate")
);
CREATE INDEX IF NOT EXISTS "day_book_closings_collegeId_closingDate_idx" ON "day_book_closings"("collegeId", "closingDate");
CREATE INDEX IF NOT EXISTS "day_book_closings_status_idx" ON "day_book_closings"("status");

CREATE TABLE IF NOT EXISTS "petty_cash_transactions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "voucherNo" TEXT NOT NULL UNIQUE,
  "walletId" TEXT NOT NULL REFERENCES "petty_cash_wallets"("id") ON DELETE CASCADE,
  "collegeId" TEXT REFERENCES "College"("id") ON DELETE SET NULL,
  "closingId" TEXT REFERENCES "day_book_closings"("id") ON DELETE SET NULL,
  "txnDate" DATE NOT NULL,
  "txnType" "PettyCashTxnType" NOT NULL,
  "category" TEXT NOT NULL,
  "partyName" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "mode" "PettyCashMode" NOT NULL DEFAULT 'PETTY_CASH',
  "billNo" TEXT,
  "remarks" TEXT,
  "billStorageKey" TEXT,
  "billStorageDriver" TEXT,
  "billMimeType" TEXT,
  "billOriginalName" TEXT,
  "sourceBookId" TEXT,
  "status" "DayBookClosingStatus" NOT NULL DEFAULT 'OPEN',
  "createdById" TEXT,
  "verifiedById" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "ledgerTxnId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "petty_cash_transactions_walletId_txnDate_idx" ON "petty_cash_transactions"("walletId", "txnDate");
CREATE INDEX IF NOT EXISTS "petty_cash_transactions_collegeId_txnDate_idx" ON "petty_cash_transactions"("collegeId", "txnDate");
CREATE INDEX IF NOT EXISTS "petty_cash_transactions_status_idx" ON "petty_cash_transactions"("status");

CREATE TABLE IF NOT EXISTS "chart_of_accounts" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "group" "AccountGroup" NOT NULL,
  "collegeId" TEXT REFERENCES "College"("id") ON DELETE SET NULL,
  "isSystem" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "chart_of_accounts_group_idx" ON "chart_of_accounts"("group");
CREATE INDEX IF NOT EXISTS "chart_of_accounts_collegeId_idx" ON "chart_of_accounts"("collegeId");

CREATE TABLE IF NOT EXISTS "journal_vouchers" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "voucherNo" TEXT NOT NULL UNIQUE,
  "collegeId" TEXT REFERENCES "College"("id") ON DELETE SET NULL,
  "voucherType" "VoucherType" NOT NULL,
  "voucherDate" DATE NOT NULL,
  "narration" TEXT NOT NULL,
  "referenceType" TEXT,
  "referenceId" TEXT,
  "totalDebit" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "totalCredit" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "isVerified" BOOLEAN NOT NULL DEFAULT true,
  "isLocked" BOOLEAN NOT NULL DEFAULT false,
  "createdById" TEXT,
  "verifiedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "journal_vouchers_collegeId_voucherDate_idx" ON "journal_vouchers"("collegeId", "voucherDate");
CREATE INDEX IF NOT EXISTS "journal_vouchers_voucherType_idx" ON "journal_vouchers"("voucherType");

CREATE TABLE IF NOT EXISTS "journal_lines" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "voucherId" TEXT NOT NULL REFERENCES "journal_vouchers"("id") ON DELETE CASCADE,
  "accountId" TEXT NOT NULL REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT,
  "debit" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "credit" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "lineNote" TEXT
);
CREATE INDEX IF NOT EXISTS "journal_lines_voucherId_idx" ON "journal_lines"("voucherId");
CREATE INDEX IF NOT EXISTS "journal_lines_accountId_idx" ON "journal_lines"("accountId");

CREATE TABLE IF NOT EXISTS "staff_advances" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "collegeId" TEXT REFERENCES "College"("id") ON DELETE SET NULL,
  "staffId" TEXT NOT NULL REFERENCES "StaffProfile"("id") ON DELETE CASCADE,
  "issueDate" DATE NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "monthlyEmi" DECIMAL(12,2) NOT NULL,
  "remainingBalance" DECIMAL(12,2) NOT NULL,
  "startMonth" INTEGER NOT NULL,
  "startYear" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "sourceBookId" TEXT,
  "ledgerTxnId" TEXT,
  "status" "AdvanceStatus" NOT NULL DEFAULT 'ACTIVE',
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "staff_advances_staffId_status_idx" ON "staff_advances"("staffId", "status");
CREATE INDEX IF NOT EXISTS "staff_advances_collegeId_idx" ON "staff_advances"("collegeId");

-- Seed standard Indian Educational Trust Chart of Accounts
INSERT INTO "chart_of_accounts" ("id","code","name","group","isSystem","isActive") VALUES
  ('coa-1001','1001','Cash in Hand (Main)','ASSET',true,true),
  ('coa-1002','1002','Petty Cash Imprest','ASSET',true,true),
  ('coa-1010','1010','Bank Accounts','ASSET',true,true),
  ('coa-1020','1020','Staff Advances Receivable','ASSET',true,true),
  ('coa-2001','2001','Trust Corpus / General Fund','TRUST_FUND',true,true),
  ('coa-2010','2010','Statutory Dues Payable (PF/ESI/PT/TDS)','LIABILITY',true,true),
  ('coa-3001','3001','Student Tuition & Academic Fees','INCOME',true,true),
  ('coa-3002','3002','Other Receipts & Miscellaneous Income','INCOME',true,true),
  ('coa-4001','4001','Staff Salaries & Allowances','EXPENSE',true,true),
  ('coa-4002','4002','Agent Commissions & Incentives','EXPENSE',true,true),
  ('coa-4003','4003','Petty Cash & Office Expenses','EXPENSE',true,true),
  ('coa-4004','4004','Utilities, Rent & Maintenance','EXPENSE',true,true),
  ('coa-4005','4005','General Operating Expenses','EXPENSE',true,true)
ON CONFLICT ("code") DO NOTHING;

-- Idempotent Cloudinary AI Photo Enhancement Columns on GalleryPhoto
ALTER TABLE "GalleryPhoto" ADD COLUMN IF NOT EXISTS "cloudinaryPublicId" TEXT;
ALTER TABLE "GalleryPhoto" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;
ALTER TABLE "GalleryPhoto" ADD COLUMN IF NOT EXISTS "originalUrl" TEXT;
ALTER TABLE "GalleryPhoto" ADD COLUMN IF NOT EXISTS "enhancementMode" TEXT;
ALTER TABLE "GalleryPhoto" ADD COLUMN IF NOT EXISTS "enhancementEngine" TEXT;

