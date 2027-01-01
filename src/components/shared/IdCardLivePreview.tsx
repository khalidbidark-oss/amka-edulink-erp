"use client";

import * as React from "react";
import { QrCode } from "lucide-react";
import {
  DEFAULT_BACK_INSTRUCTIONS,
  formatValidityDate,
} from "@/lib/id-cards-2026";
import {
  resolveIdCardFields,
  type IdCardFieldConfigItem,
} from "@/lib/id-card-fields";
import {
  getCssFontFamily,
  sanitizeIdCardDesignConfig,
  type IdCardDesignConfig,
} from "@/lib/id-card-design";
import { cn } from "@/lib/utils";

export function IdCardLivePreview({
  collegeName,
  collegeCode,
  collegeAddress,
  collegePhone,
  holderType = "STUDENT",
  cardNo = "AMKA-ID-2026-0001",
  fullName = "Aarav Sharma",
  identifier = "AMKA-2026-0001",
  courseAndYear = "B.Sc. Nursing (Year 1)",
  dob = "2005-05-14",
  fatherName = "Rajesh Sharma",
  bloodGroup = "O+",
  academicSession = "2026-27",
  campusSection = "Main Campus / Sec A",
  phone = "9876543210",
  studentAddress = "Bidar, Karnataka",
  validUntil = "2030-05-31",
  validityLabel,
  photoUrl,
  hostelBusTag,
  backSideInstructions,
  principalSignatureData,
  fieldConfigJson,
  designConfigJson,
  showEmergencyPhone = true,
  showBloodGroup = true,
}: {
  collegeName: string;
  collegeCode: string;
  collegeAddress?: string | null;
  collegePhone?: string | null;
  holderType?: "STUDENT" | "STAFF";
  cardNo?: string;
  fullName?: string;
  identifier?: string;
  courseAndYear?: string;
  dob?: string | null;
  fatherName?: string | null;
  bloodGroup?: string | null;
  academicSession?: string | null;
  campusSection?: string | null;
  phone?: string;
  studentAddress?: string | null;
  validUntil?: string;
  validityLabel?: string | null;
  photoUrl?: string | null;
  hostelBusTag?: string;
  backSideInstructions?: string | null;
  principalSignatureData?: string | null;
  fieldConfigJson?: IdCardFieldConfigItem[] | unknown;
  designConfigJson?: Partial<IdCardDesignConfig> | unknown;
  showEmergencyPhone?: boolean;
  showBloodGroup?: boolean;
}) {
  const design = sanitizeIdCardDesignConfig(designConfigJson);
  const cssFont = getCssFontFamily(design.fontFamily);
  const isPortrait = design.orientation === "PORTRAIT";
  const resolved = resolveIdCardFields(
    {
      fullName,
      registrationNo: identifier,
      courseAndYear,
      dob,
      fatherName,
      bloodGroup: showBloodGroup ? bloodGroup : null,
      academicSession,
      campusSection,
      phone,
      address: studentAddress,
      cardNo,
      validUntil,
    },
    fieldConfigJson
  );

  const photoRadiusClass =
    design.photoShape === "SQUARE"
      ? "rounded-none"
      : design.photoShape === "CIRCLE"
        ? "rounded-full"
        : "rounded-md";

  const isTopCenter = design.photoPosition === "TOP_CENTER" || isPortrait;

  return (
    <div
      className="grid grid-cols-1 md:grid-cols-2 gap-4"
      style={{ fontFamily: cssFont }}
    >
      {/* FRONT */}
      <div
        className={cn(
          "rounded-xl border border-slate-300 shadow-md overflow-hidden flex flex-col mx-auto w-full",
          isPortrait ? "max-w-[240px] aspect-[54/85.6]" : "max-w-[360px] aspect-[85.6/54]"
        )}
        style={{ backgroundColor: design.cardBgColor }}
      >
        {/* Header */}
        <div
          className="px-3 flex items-center justify-between gap-2 shrink-0"
          style={{
            backgroundColor: design.headerBgColor,
            color: design.headerTextColor,
            minHeight: `${Math.round(design.headerHeight * 1.25)}px`,
          }}
        >
          <div className="min-w-0 flex-1" style={{ textAlign: design.headerAlign }}>
            <p
              className="font-bold truncate leading-tight"
              style={{ fontSize: `${Math.round(design.headerTitleSize * 1.25)}px` }}
            >
              {collegeName.toUpperCase()}
            </p>
            <p
              className="opacity-85 truncate leading-tight"
              style={{ fontSize: `${Math.round(design.headerSubtitleSize * 1.35)}px` }}
            >
              {holderType === "STUDENT" ? "STUDENT IDENTITY CARD" : "FACULTY / STAFF ID CARD"}
            </p>
          </div>
          <span
            className="rounded px-1.5 py-0.5 text-[8px] font-bold text-white shrink-0"
            style={{ backgroundColor: design.accentColor }}
          >
            {holderType === "STUDENT" ? "STUDENT" : "FACULTY"}
          </span>
        </div>

        {/* Body */}
        <div
          className={cn(
            "flex-1 flex gap-2.5 overflow-hidden",
            isTopCenter
              ? "flex-col items-center justify-start"
              : design.photoPosition === "RIGHT"
                ? "flex-row-reverse items-start"
                : "flex-row items-start"
          )}
          style={{ padding: `${design.cardPadding}px` }}
        >
          {/* Photo */}
          <div
            className={cn(
              "shrink-0 bg-slate-100 overflow-hidden flex items-center justify-center",
              photoRadiusClass
            )}
            style={{
              width: `${Math.round(design.photoWidth * 1.25)}px`,
              height: `${Math.round(
                (design.photoShape === "CIRCLE" ? design.photoWidth : design.photoHeight) * 1.2
              )}px`,
              border: `${design.photoBorderWidth}px solid ${design.accentColor}`,
              transform: `translate(${design.photoOffsetX}px, ${design.photoOffsetY}px)`,
            }}
          >
            {photoUrl ? (
              <img src={photoUrl} alt={fullName} className="h-full w-full object-cover" />
            ) : (
              <span className="text-xs font-bold text-slate-400">
                {fullName.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>

          {/* Details */}
          <div
            className="min-w-0 flex-1 overflow-hidden"
            style={{
              textAlign: design.detailsAlign,
              transform: `translate(${design.detailsOffsetX}px, ${design.detailsOffsetY}px)`,
              lineHeight: design.lineSpacing,
            }}
          >
            {resolved.frontFields.map((f) => {
              if (f.key === "fullName") {
                return (
                  <p
                    key={f.key}
                    className="font-bold truncate"
                    style={{
                      color: design.nameColor,
                      fontSize: `${Math.round(design.studentNameSize * 1.25)}px`,
                    }}
                  >
                    {f.value}
                  </p>
                );
              }
              if (f.key === "registrationNo") {
                return (
                  <p
                    key={f.key}
                    className="font-mono font-bold truncate"
                    style={{
                      color: design.accentColor,
                      fontSize: `${Math.round(design.fieldTextSize * 1.35)}px`,
                    }}
                  >
                    {f.value}
                  </p>
                );
              }
              return (
                <p
                  key={f.key}
                  className="truncate"
                  style={{
                    color: f.key === "bloodGroup" ? "#991b1b" : design.valueColor,
                    fontSize: `${Math.round(design.fieldTextSize * 1.25)}px`,
                  }}
                >
                  <span style={{ color: design.labelColor }} className="font-semibold">
                    {f.label}:{" "}
                  </span>
                  {f.value}
                </p>
              );
            })}
            {hostelBusTag && (
              <p className="text-emerald-700 font-bold text-[8px] truncate">
                {hostelBusTag.replace(/·/g, "|")}
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        {resolved.showValidUpto && (
          <div
            className="px-3 py-1 flex items-center justify-between border-t border-slate-200 shrink-0"
            style={{
              backgroundColor: design.footerBgColor,
              color: design.footerTextColor,
              fontSize: `${Math.round(design.footerTextSize * 1.3)}px`,
            }}
          >
            <span className="font-bold truncate">Card No: {cardNo}</span>
            <span className="truncate">
              {validityLabel || `Valid Upto: ${formatValidityDate(validUntil)}`}
            </span>
          </div>
        )}
      </div>

      {/* BACK */}
      <div
        className={cn(
          "rounded-xl border border-slate-300 shadow-md overflow-hidden flex flex-col mx-auto w-full",
          isPortrait ? "max-w-[240px] aspect-[54/85.6]" : "max-w-[360px] aspect-[85.6/54]"
        )}
        style={{ backgroundColor: design.cardBgColor }}
      >
        <div
          className="px-3 py-1.5 text-center font-bold text-[9px] shrink-0"
          style={{ backgroundColor: design.headerBgColor, color: design.headerTextColor }}
        >
          TERMS, RULES &amp; RETURN ADDRESS
        </div>

        <div
          className="flex-1 flex flex-col justify-between overflow-hidden"
          style={{ padding: `${design.cardPadding}px` }}
        >
          <div
            className={cn(
              "flex gap-2.5 items-start flex-1 overflow-hidden",
              design.qrPosition === "BOTTOM_LEFT" ? "flex-row-reverse" : "flex-row"
            )}
          >
            <div className="flex-1 min-w-0 space-y-1 overflow-hidden" style={{ textAlign: design.backAlign }}>
              {resolved.backFields.map((f) => (
                <p
                  key={f.key}
                  className="truncate"
                  style={{
                    color: design.valueColor,
                    fontSize: `${Math.round(design.backTextSize * 1.35)}px`,
                  }}
                >
                  <span style={{ color: design.labelColor }} className="font-semibold">
                    {f.label}:{" "}
                  </span>
                  {f.value}
                </p>
              ))}
              <p
                className="line-clamp-3 leading-snug"
                style={{
                  color: design.labelColor,
                  fontSize: `${Math.round(design.backTextSize * 1.25)}px`,
                }}
              >
                {backSideInstructions?.trim() || DEFAULT_BACK_INSTRUCTIONS}
              </p>
              {showEmergencyPhone && collegePhone && (
                <p className="text-[8px] font-bold text-red-700 truncate">
                  Emergency: {collegePhone}
                </p>
              )}
              {collegeAddress && (
                <p className="text-[8px] truncate" style={{ color: design.labelColor }}>
                  {collegeAddress}
                </p>
              )}
            </div>

            {resolved.showQrCode && (
              <div className="shrink-0 flex flex-col items-center justify-end">
                <div
                  className="rounded border border-slate-200 bg-white flex items-center justify-center"
                  style={{
                    width: `${Math.round(design.qrSize * 1.2)}px`,
                    height: `${Math.round(design.qrSize * 1.2)}px`,
                  }}
                >
                  <QrCode className="h-7 w-7 text-slate-800" />
                </div>
                <span className="text-[6px] font-bold text-slate-500 mt-0.5">SCAN TO VERIFY</span>
              </div>
            )}
          </div>

          <div
            className="pt-1 border-t border-slate-100 flex items-center justify-between shrink-0"
            style={{ fontSize: `${Math.round(design.footerTextSize * 1.3)}px` }}
          >
            <span className="font-bold truncate" style={{ color: design.accentColor }}>
              {cardNo} | {collegeCode}
            </span>
            {resolved.showPrincipalSignature && (
              <div className="flex items-center gap-1.5">
                {principalSignatureData && (
                  <img
                    src={principalSignatureData}
                    alt="Signature"
                    className="h-4 object-contain"
                  />
                )}
                <span className="text-[7px] font-bold" style={{ color: design.valueColor }}>
                  Authorised Signatory
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
