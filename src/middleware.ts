import { NextRequest, NextResponse } from "next/server";

const PROTECTED_PREFIXES = [
  "/agent-portal",
  "/student-portal",
  "/dashboard",
  "/approvals",
  "/universities",
  "/colleges",
  "/sessions",
  "/courses",
  "/leads",
  "/admissions",
  "/students",
  "/faculty",
  "/agents",
  "/fee-structure",
  "/fee-collection",
  "/fees",
  "/day-book",
  "/receipts",
  "/accounts",
  "/attendance",
  "/id-cards",
  "/timetable",
  "/lms",
  "/exams",
  "/library",
  "/payroll",
  "/hostel-transport",
  "/hostel",
  "/whatsapp",
  "/reports",
  "/gallery",
  "/settings",
  "/organizations",
  "/subscriptions",
  "/master-control",
  "/accounting-master",
  "/users",
  "/audit-logs",
  "/security",
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasSessionCookie = Boolean(req.cookies.get("amka_session")?.value);

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (isProtected && !hasSessionCookie) {
    const loginPath =
      pathname === "/agent-portal" || pathname.startsWith("/agent-portal/")
        ? "/agent-login"
        : pathname === "/student-portal" || pathname.startsWith("/student-portal/")
          ? "/student-login"
          : "/login";
    const loginUrl = new URL(loginPath, req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/agent-portal/:path*",
    "/student-portal/:path*",
    "/dashboard/:path*",
    "/approvals/:path*",
    "/universities/:path*",
    "/colleges/:path*",
    "/sessions/:path*",
    "/courses/:path*",
    "/leads/:path*",
    "/admissions/:path*",
    "/students/:path*",
    "/faculty/:path*",
    "/agents/:path*",
    "/fee-structure/:path*",
    "/fee-collection/:path*",
    "/fees/:path*",
    "/day-book/:path*",
    "/receipts/:path*",
    "/accounts/:path*",
    "/attendance/:path*",
    "/id-cards/:path*",
    "/timetable/:path*",
    "/lms/:path*",
    "/exams/:path*",
    "/library/:path*",
    "/payroll/:path*",
    "/hostel-transport/:path*",
    "/hostel/:path*",
    "/whatsapp/:path*",
    "/reports/:path*",
    "/gallery/:path*",
    "/settings/:path*",
    "/organizations/:path*",
    "/subscriptions/:path*",
    "/master-control/:path*",
    "/accounting-master/:path*",
    "/users/:path*",
    "/audit-logs/:path*",
    "/security/:path*",
  ],
};
