"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Award,
  BadgeIndianRupee,
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  Building2,
  Bus,
  CalendarClock,
  CalendarRange,
  ChevronDown,
  ChevronsUpDown,
  ClipboardCheck,
  ContactRound,
  FileCheck2,
  GraduationCap,
  Handshake,
  IdCard,
  Images,
  Inbox,
  IndianRupee,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  Library,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { cn, getInitials } from "@/lib/utils";
import {
  ROLE_BADGE_COLORS,
  ROLE_LABELS,
  SIDEBAR_GROUP_ORDER,
  SIDEBAR_NAV,
  UPCOMING_PHASE_MODULES,
} from "@/lib/rbac";
import { getModuleKeyForPath, MODULE_MAP } from "@/lib/module-access";
import type { AuthContext } from "@/lib/tenant";
import type { TenantSubscriptionContext } from "@/lib/college-subscriptions";
import type { NavigationPayload, ResolvedNavGroup } from "@/lib/navigation-engine";

type LiveUserContext = AuthContext & {
  subscription?: TenantSubscriptionContext | null;
};

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Landmark,
  Layers,
  Building2,
  CalendarRange,
  GraduationCap,
  UserPlus,
  FileCheck2,
  ContactRound,
  Handshake,
  IndianRupee,
  BookMarked,
  BookOpenCheck,
  ClipboardCheck,
  IdCard,
  CalendarClock,
  BookOpen,
  Award,
  Library,
  BadgeIndianRupee,
  Bus,
  MessageCircle,
  BarChart3,
  Images,
  Inbox,
  Settings,
  Users,
  UserCheck,
  ShieldCheck,
};

export function AppShell({
  user,
  customLogoUrl,
  brandName = "AMKA EduLink",
  primaryColor,
  initialPendingApprovals = 0,
  children,
}: {
  user: AuthContext;
  customLogoUrl?: string | null;
  brandName?: string;
  primaryColor?: string;
  initialPendingApprovals?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [liveUser, setLiveUser] = React.useState<LiveUserContext>(user);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [pendingApprovals, setPendingApprovals] = React.useState(initialPendingApprovals);
  const [pendingAgentRequests, setPendingAgentRequests] = React.useState(0);
  const [expandedGroups, setExpandedGroups] = React.useState<Record<string, boolean>>({
    overview: true,
  });
  const [dbNavGroups, setDbNavGroups] = React.useState<ResolvedNavGroup[] | null>(null);
  const [unpublishedCodes, setUnpublishedCodes] = React.useState<string[]>([]);
  const [newTabMode, setNewTabMode] = React.useState<boolean>(true);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [unreadNotifs, setUnreadNotifs] = React.useState(0);
  const [notifs, setNotifs] = React.useState<
    Array<{
      id: string;
      category: string;
      title: string;
      message: string;
      actionUrl: string | null;
      isRead: boolean;
      createdAt: string;
    }>
  >([]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem("amka_new_tab_mode");
    if (saved === "true") setNewTabMode(true);
    else if (saved === "false") setNewTabMode(false);
    else setNewTabMode(window.innerWidth >= 1024);
  }, []);

  // Always refresh assigned modules, user & DB-driven navigation live (zero stale cache)
  React.useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401 && typeof window !== "undefined") {
          window.location.replace("/login");
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then((j) => {
        if (active && j?.user) setLiveUser(j.user as LiveUserContext);
      })
      .catch(() => undefined);

    fetch("/api/v1/navigation", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((nav: NavigationPayload | null) => {
        if (!active || !nav) return;
        setDbNavGroups(nav.groups ?? null);
        setUnpublishedCodes(nav.unpublishedModuleCodes ?? []);
        if (typeof window !== "undefined" && window.localStorage.getItem("amka_new_tab_mode") === null) {
          setNewTabMode(window.innerWidth >= 1024 ? nav.defaultOpenInNewTab : false);
        }
      })
      .catch(() => undefined);

    fetch("/api/v1/notifications", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!active || !j) return;
        setNotifs(j.notifications ?? []);
        setUnreadNotifs(Number(j.unreadCount ?? 0));
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [pathname]);

  React.useEffect(() => {
    setPendingApprovals(initialPendingApprovals);
  }, [initialPendingApprovals]);

  const refreshPendingCount = React.useCallback(() => {
    const canApprove =
      liveUser.role === "SUPER_ADMIN" ||
      (liveUser.effectiveModules ?? []).includes("approvals");
    const canAgents =
      liveUser.role === "SUPER_ADMIN" ||
      (liveUser.effectiveModules ?? []).includes("agents");

    if (canApprove) {
      fetch("/api/approvals?status=PENDING", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.summary && typeof j.summary.totalPending === "number") {
            setPendingApprovals(j.summary.totalPending);
          }
          if (j?.summary && typeof j.summary.pendingAgents === "number") {
            setPendingAgentRequests(j.summary.pendingAgents);
          }
        })
        .catch(() => undefined);
    } else if (canAgents && liveUser.role !== "AGENT") {
      fetch("/api/agents/requests?status=PENDING", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.summary && typeof j.summary.pending === "number") {
            setPendingAgentRequests(j.summary.pending);
          }
        })
        .catch(() => undefined);
    }
  }, [liveUser.role, liveUser.effectiveModules]);

  React.useEffect(() => {
    refreshPendingCount();
  }, [pathname, refreshPendingCount]);

  React.useEffect(() => {
    const handler = () => refreshPendingCount();
    window.addEventListener("amka:approvals-updated", handler);
    return () => window.removeEventListener("amka:approvals-updated", handler);
  }, [refreshPendingCount]);
  const [loggingOut, setLoggingOut] = React.useState(false);
  const [pwdModalOpen, setPwdModalOpen] = React.useState(false);
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [changingPwd, setChangingPwd] = React.useState(false);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match.");
      return;
    }
    setChangingPwd(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not update password");
        return;
      }
      toast.success("Password updated successfully!");
      setPwdModalOpen(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      toast.error("Network error while changing password");
    } finally {
      setChangingPwd(false);
    }
  }

  const isSuperAdmin = String(liveUser.role).trim().toUpperCase() === "SUPER_ADMIN";
  const isOrgAdmin = String(liveUser.role).trim().toUpperCase() === "ORG_ADMIN";
  const isAgentRole = String(liveUser.role).trim().toUpperCase() === "AGENT";
  const isStudentRole = String(liveUser.role).trim().toUpperCase() === "STUDENT";
  const [profileMenuAnchor, setProfileMenuAnchor] = React.useState<"sidebar" | "topbar" | null>(null);
  const sidebarProfileRef = React.useRef<HTMLDivElement | null>(null);
  const topbarProfileRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!profileMenuAnchor) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        sidebarProfileRef.current?.contains(target) ||
        topbarProfileRef.current?.contains(target)
      ) {
        return;
      }
      setProfileMenuAnchor(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProfileMenuAnchor(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [profileMenuAnchor]);
  const isOrgSuspended =
    !isSuperAdmin &&
    String(liveUser.organizationStatus ?? "").trim().toUpperCase() === "SUSPENDED";
  const effectiveSet = React.useMemo(
    () => new Set(liveUser.effectiveModules ?? []),
    [liveUser.effectiveModules]
  );

  const AGENT_PORTAL_NAV = React.useMemo(
    () => [
      { label: "My Dashboard", href: "/agent-portal", icon: "LayoutDashboard" },
      { label: "Submit New Student", href: "/agent-portal/submit", icon: "UserPlus" },
      { label: "My Admissions", href: "/agent-portal/students", icon: "ContactRound" },
      { label: "Student Fee Collection", href: "/agent-portal/student-collection", icon: "Wallet" },
      { label: "Student Payment History", href: "/agent-portal/student-history", icon: "FileCheck2" },
      { label: "Student Pending Fees", href: "/agent-portal/student-pending", icon: "IndianRupee" },
      { label: "Course-wise Agreement Rates", href: "/agent-portal/fixed-rates", icon: "Layers" },
      { label: "AMKA Payment Due", href: "/agent-portal/amka-due", icon: "IndianRupee" },
      { label: "AMKA Payment History", href: "/agent-portal/payments", icon: "Receipt" },
      { label: "Payment Receipts", href: "/agent-portal/receipts", icon: "FileCheck2" },
      { label: "Course-wise Reports", href: "/agent-portal/reports", icon: "BarChart3" },
      { label: "My Profile & Referral Kit", href: "/agent-portal/profile", icon: "Handshake" },
    ],
    []
  );

  const STUDENT_PORTAL_NAV = React.useMemo(
    () => [
      { label: "My Dashboard", href: "/student-portal", icon: "LayoutDashboard" },
      { label: "Profile, Docs & ID Card", href: "/student-portal/profile", icon: "IdCard" },
      { label: "Fees & Receipts", href: "/student-portal/fees", icon: "IndianRupee" },
      { label: "Academics & Timetable", href: "/student-portal/academics", icon: "GraduationCap" },
      { label: "Help & Support", href: "/student-portal/support", icon: "MessageCircle" },
    ],
    []
  );

  // Strictly show ONLY assigned modules for non-Super Admin users!
  const subscription = liveUser.subscription ?? null;
  const isRentedCollege = Boolean(!isSuperAdmin && !isAgentRole && subscription?.hasSubscription);
  const effectiveBrandName =
    isRentedCollege && subscription?.branding?.customBrandName
      ? subscription.branding.customBrandName
      : brandName;
  const effectiveLogoUrl =
    isRentedCollege && subscription?.branding?.customLogoUrl
      ? subscription.branding.customLogoUrl
      : customLogoUrl;

  const unpublishedSet = React.useMemo(() => new Set(unpublishedCodes), [unpublishedCodes]);

  const visibleNav = React.useMemo(() => {
    if (isAgentRole || isStudentRole) return [];
    if (dbNavGroups && dbNavGroups.length > 0) {
      return dbNavGroups.flatMap((g) => g.items);
    }
    if (isSuperAdmin) return SIDEBAR_NAV.map((i) => ({ ...i, openInNewTab: i.href !== "/dashboard" }));
    return SIDEBAR_NAV.filter((item) => {
      const modKey = getModuleKeyForPath(item.href);
      if (!modKey) return false;
      if (["settings", "users", "audit_logs", "subscriptions", "organizations", "master_control"].includes(modKey)) return false;
      if ((isRentedCollege || isOrgAdmin) && modKey === "agents") return false;
      if (unpublishedSet.has(modKey)) return false;
      return effectiveSet.has(modKey);
    }).map((i) => ({ ...i, openInNewTab: i.href !== "/dashboard" }));
  }, [isSuperAdmin, isOrgAdmin, isAgentRole, isStudentRole, isRentedCollege, dbNavGroups, unpublishedSet, effectiveSet]);

  const activeGroupKey = React.useMemo(() => {
    const match = visibleNav.find(
      (item) =>
        pathname === item.href ||
        (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`))
    );
    return match?.group ?? "overview";
  }, [visibleNav, pathname]);

  React.useEffect(() => {
    setExpandedGroups((prev) => ({
      ...prev,
      [activeGroupKey]: true,
    }));
  }, [activeGroupKey]);

  const upcomingForRole =
    isAgentRole || isStudentRole
      ? []
      : UPCOMING_PHASE_MODULES.filter((item) => item.roles.includes(liveUser.role));

  const isAgentDashboardRedirect =
    isAgentRole && (pathname === "/dashboard" || pathname.startsWith("/dashboard/"));
  const isStudentRedirect =
    isStudentRole &&
    !pathname.startsWith("/student-portal") &&
    !pathname.startsWith("/security");

  // Strict Route Guard: show clean "Access Not Assigned" screen when opening unassigned/unpublished URL
  const currentModuleKey = React.useMemo(() => getModuleKeyForPath(pathname), [pathname]);
  const isRouteBlocked = React.useMemo(() => {
    if (isSuperAdmin) return false;
    if (isAgentRole) {
      if (isAgentDashboardRedirect) return false;
      return !(
        pathname === "/agent-portal" ||
        pathname.startsWith("/agent-portal/") ||
        pathname === "/security" ||
        pathname.startsWith("/security/")
      );
    }
    if (isStudentRole) {
      if (isStudentRedirect) return false;
      return !(
        pathname === "/student-portal" ||
        pathname.startsWith("/student-portal/") ||
        pathname === "/security" ||
        pathname.startsWith("/security/")
      );
    }
    if (pathname === "/security" || pathname.startsWith("/security/")) return false;
    if (!currentModuleKey) return false;
    if (["settings", "users", "audit_logs", "subscriptions", "organizations", "master_control"].includes(currentModuleKey)) return true;
    if ((isRentedCollege || isOrgAdmin) && currentModuleKey === "agents") return true;
    if (unpublishedSet.has(currentModuleKey)) return true;
    return !effectiveSet.has(currentModuleKey);
  }, [isSuperAdmin, isOrgAdmin, isAgentRole, isStudentRole, isRentedCollege, isAgentDashboardRedirect, isStudentRedirect, pathname, currentModuleKey, unpublishedSet, effectiveSet]);

  // Immediately redirect AGENT to /agent-portal and STUDENT to /student-portal
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (isAgentRole && pathname === "/dashboard") {
      window.location.replace("/agent-portal");
    } else if (isStudentRedirect) {
      window.location.replace("/student-portal");
    }
  }, [isAgentRole, isStudentRedirect, pathname]);

  async function handleLogout() {
    setLoggingOut(true);
    const currentRole = String(liveUser.role || "").trim().toUpperCase();
    const logoutTarget =
      currentRole === "AGENT"
        ? "/agent-login"
        : currentRole === "STUDENT"
          ? "/student-login"
          : "/login";
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Signed out safely");
      if (typeof window !== "undefined") {
        window.location.assign(logoutTarget);
      } else {
        router.push(logoutTarget);
      }
    } catch {
      toast.error("Failed to sign out");
      setLoggingOut(false);
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-slate-100 px-4">
        <Link href={isAgentRole ? "/agent-portal" : "/dashboard"} className="flex items-center min-w-0">
          <img
            src={effectiveLogoUrl || "/logo.svg"}
            alt={effectiveBrandName}
            className="h-9 w-auto max-w-[175px] object-contain"
          />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Tenant Context Banner */}
      <div className="px-4 pt-4">
        <div className={cn("rounded-lg border px-3 py-2.5", isAgentRole ? "border-amber-200 bg-amber-50/70" : "border-blue-100 bg-blue-50/70")}>
          <p className={cn("text-[10px] font-semibold uppercase tracking-wider", isAgentRole ? "text-amber-700" : "text-blue-700")}>
            {isAgentRole ? "Partner Portal" : "Data Scope"}
          </p>
          <p className="mt-0.5 text-xs font-semibold text-slate-900 truncate">
            {isAgentRole
              ? "My Referred Students Only"
              : isOrgAdmin
                ? `${liveUser.organizationName ?? "Organization"} (${liveUser.assignedCollegeIds?.filter((id) => id !== "__org_no_colleges__").length ?? 0} Colleges)`
                : isRentedCollege
                  ? liveUser.collegeName ?? "Subscribed Campus"
                  : liveUser.assignedCollegeIds?.includes("ALL") || isSuperAdmin
                    ? "All Affiliated Colleges"
                    : liveUser.assignedCollegeIds && liveUser.assignedCollegeIds.length > 1
                      ? `${liveUser.assignedCollegeIds.length} Assigned Colleges`
                      : liveUser.collegeName ?? "Unassigned College"}
          </p>
          {isStudentRole ? (
          <div className="space-y-1">
            <p className="px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Student Portal Menu
            </p>
            {STUDENT_PORTAL_NAV.map((item) => {
              const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
              const isActive =
                pathname === item.href ||
                (item.href !== "/student-portal" && pathname.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  )}
                  style={isActive ? { backgroundColor: primaryColor || "#1d4ed8" } : undefined}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ) : isAgentRole ? (
            <p className="text-[11px] text-amber-800/80">Strictly isolated read-only fees</p>
          ) : (
            <>
              {liveUser.workTitle && !isSuperAdmin && (
                <p className="text-[11px] font-medium text-blue-700 truncate">{liveUser.workTitle}</p>
              )}
              {liveUser.collegeCode && (isRentedCollege || !liveUser.assignedCollegeIds || liveUser.assignedCollegeIds.length <= 1) && (
                <p className="text-[11px] text-slate-500">Code: {liveUser.collegeCode}</p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Grouped Standard ERP Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
        {isStudentRole ? (
          <div className="space-y-1">
            <p className="px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Student Portal Menu
            </p>
            {STUDENT_PORTAL_NAV.map((item) => {
              const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
              const isActive =
                pathname === item.href ||
                (item.href !== "/student-portal" && pathname.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  )}
                  style={isActive ? { backgroundColor: primaryColor || "#1d4ed8" } : undefined}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ) : isAgentRole ? (
          <div className="space-y-1">
            <p className="px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Agent Partner Menu
            </p>
            {AGENT_PORTAL_NAV.map((item) => {
              const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
              const isActive =
                pathname === item.href ||
                (item.href !== "/agent-portal" && pathname.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  )}
                  style={isActive ? { backgroundColor: primaryColor || "#1d4ed8" } : undefined}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ) : SIDEBAR_GROUP_ORDER.map((group) => {
          const items = visibleNav.filter((item) => item.group === group.key);
          if (items.length === 0) return null;
          const isExpanded = Boolean(expandedGroups[group.key] ?? (group.key === activeGroupKey));
          const groupBadgeCount =
            group.key === "agent_system" ? pendingAgentRequests : 0;
          return (
            <div key={group.key} className="space-y-1">
              <button
                type="button"
                onClick={() =>
                  setExpandedGroups((prev) => ({
                    ...prev,
                    [group.key]: !isExpanded,
                  }))
                }
                className="flex w-full items-center justify-between rounded-md px-3 py-1 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 min-w-0 truncate">
                  <span className="truncate">{group.label}</span>
                  {groupBadgeCount > 0 && (
                    <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold text-white leading-none">
                      {groupBadgeCount}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 shrink-0 transition-transform duration-150",
                    isExpanded ? "rotate-0" : "-rotate-90"
                  )}
                />
              </button>
              {isExpanded && items.map((item) => {
                const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/dashboard" &&
                    item.href !== "/students" &&
                    item.href !== "/agents" &&
                    pathname.startsWith(`${item.href}/`)) ||
                  (item.href === "/agents" &&
                    pathname.startsWith("/agents/") &&
                    !pathname.startsWith("/agents/requests") &&
                    !pathname.startsWith("/agents/fixed-rates") &&
                    !pathname.startsWith("/agents/payments") &&
                    !pathname.startsWith("/agents/college-payments") &&
                    !pathname.startsWith("/agents/consolidated") &&
                    !pathname.startsWith("/agents/reports")) ||
                  (item.href === "/students" &&
                    pathname.startsWith("/students/") &&
                    !pathname.startsWith("/students/promote")) ||
                  (item.href === "/fee-collection" && pathname === "/fees");
                const openNewTab =
                  newTabMode &&
                  item.href !== "/dashboard" &&
                  item.href !== "/agent-portal" &&
                  item.href !== "/student-portal";
                const linkClass = cn(
                  "flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                );
                const innerContent = (
                  <>
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.href === "/approvals" && pendingApprovals > 0 && (
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                          isActive
                            ? "bg-white text-blue-800"
                            : "bg-red-600 text-white"
                        )}
                      >
                        {pendingApprovals}
                      </span>
                    )}
                    {item.href === "/agents/requests" && pendingAgentRequests > 0 && (
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                          isActive
                            ? "bg-white text-blue-800"
                            : "bg-amber-500 text-white"
                        )}
                      >
                        {pendingAgentRequests}
                      </span>
                    )}
                  </>
                );
                return openNewTab ? (
                  <a
                    key={item.href}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobileOpen(false)}
                    className={linkClass}
                    style={isActive ? { backgroundColor: primaryColor || "#1d4ed8" } : undefined}
                  >
                    {innerContent}
                  </a>
                ) : (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={linkClass}
                    style={isActive ? { backgroundColor: primaryColor || "#1d4ed8" } : undefined}
                  >
                    {innerContent}
                  </Link>
                );
              })}
            </div>
          );
        })}

        {upcomingForRole.length > 0 && (
          <div className="pt-5">
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Upcoming Phases
            </p>
            <div className="space-y-0.5">
              {upcomingForRole.map((mod) => (
                <div
                  key={mod.label}
                  className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs text-slate-400"
                  title={`Scheduled for Phase ${mod.phase}`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{mod.label}</span>
                  </span>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                    P{mod.phase}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </nav>

      {/* User Profile Footer */}
      <div ref={sidebarProfileRef} className="relative border-t border-slate-100 p-3">
        {profileMenuAnchor === "sidebar" && (
          <div className="absolute bottom-full left-3 right-3 mb-2 z-50 rounded-xl border border-slate-200 bg-white shadow-lg p-1.5 text-xs">
            <div className="px-2.5 py-2 border-b border-slate-100 mb-1">
              <p className="font-semibold text-slate-900 truncate">{liveUser.fullName}</p>
              <p className="text-[11px] text-slate-500 truncate">{liveUser.email}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium", ROLE_BADGE_COLORS[liveUser.role])}>
                  {isAgentRole ? "Agent Partner" : ROLE_LABELS[liveUser.role]}
                </span>
                <span className="text-[10px] text-slate-500 truncate">
                  {liveUser.collegeName || liveUser.organizationName || "AMKA EduLink HQ"}
                </span>
              </div>
            </div>
            {(isSuperAdmin || (effectiveSet.has("settings") && !isAgentRole && !isStudentRole)) && (
              <Link
                href="/settings"
                onClick={() => { setProfileMenuAnchor(null); setMobileOpen(false); }}
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-slate-700 hover:bg-slate-100"
              >
                <Settings className="h-3.5 w-3.5 text-slate-500" />
                Settings
              </Link>
            )}
            {(liveUser.role === "SUPER_ADMIN" || liveUser.role === "COLLEGE_ADMIN") && (
              <Link
                href="/security"
                onClick={() => { setProfileMenuAnchor(null); setMobileOpen(false); }}
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Security &amp; 2FA
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setProfileMenuAnchor(null);
                setCurrentPassword("");
                setNewPassword("");
                setConfirmPassword("");
                setPwdModalOpen(true);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5 text-blue-600" />
              Change Password
            </button>
            <div className="my-1 border-t border-slate-100" />
            <button
              type="button"
              onClick={() => { setProfileMenuAnchor(null); void handleLogout(); }}
              disabled={loggingOut}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              {loggingOut ? "Signing out..." : "Sign Out"}
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => setProfileMenuAnchor((prev) => (prev === "sidebar" ? null : "sidebar"))}
          className="flex w-full items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 text-left hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            {getInitials(liveUser.fullName || user.fullName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">
              {liveUser.fullName}
            </p>
            <p className="truncate text-[11px] text-slate-500">{liveUser.email}</p>
          </div>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 w-72 max-w-[85vw]">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 sm:px-6 backdrop-blur-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {isAgentRole
                  ? `${effectiveBrandName} — Agent Partner Portal`
                  : liveUser.role === "SUPER_ADMIN"
                    ? `${effectiveBrandName} — Executive Command Center`
                    : isRentedCollege
                      ? effectiveBrandName
                      : liveUser.collegeName ?? effectiveBrandName}
              </p>
              <p className="hidden sm:block text-xs text-slate-500">
                {isAgentRole
                  ? "Central AMKA EduLink Partner Portal & Student Status"
                  : isRentedCollege && subscription?.branding?.customHeaderSubtitle
                    ? subscription.branding.customHeaderSubtitle
                    : "Multi-College Management & Admissions ERP"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Notifications"
              className="relative rounded-full border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifs > 0 && (
                <span className="absolute -top-1 -right-1 rounded-full bg-rose-600 px-1.5 text-[9px] font-bold text-white leading-4">
                  {unreadNotifs > 9 ? "9+" : unreadNotifs}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 top-11 z-40 w-80 rounded-xl border border-slate-200 bg-white shadow-xl p-3 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-bold text-slate-900">Notifications</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch("/api/v1/notifications", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ markAll: true }),
                      });
                      setUnreadNotifs(0);
                      setNotifs((prev) => prev.map((n) => ({ ...n, isRead: true })));
                    }}
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Mark All Read
                  </button>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                  {notifs.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500">No notifications yet.</p>
                  ) : (
                    notifs.map((n) => (
                      <div
                        key={n.id}
                        className={cn("py-2 text-xs space-y-0.5", !n.isRead && "bg-blue-50/40 px-1.5 rounded")}
                      >
                        <p className="font-semibold text-slate-900">{n.title}</p>
                        <p className="text-slate-600 text-[11px]">{n.message}</p>
                        {n.actionUrl && (
                          <Link
                            href={n.actionUrl}
                            onClick={() => setNotifOpen(false)}
                            className="text-[11px] font-semibold text-blue-700 hover:underline inline-block"
                          >
                            Open →
                          </Link>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
            {!isAgentRole && !isStudentRole && (
              <button
                type="button"
                onClick={() => {
                  const next = !newTabMode;
                  setNewTabMode(next);
                  if (typeof window !== "undefined") {
                    window.localStorage.setItem("amka_new_tab_mode", next ? "true" : "false");
                  }
                }}
                title="Toggle opening sidebar modules in a new browser tab"
                className={cn(
                  "hidden sm:inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                  newTabMode
                    ? "border-blue-200 bg-blue-50 text-blue-800"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                )}
              >
                New Tab: {newTabMode ? "ON" : "OFF"}
              </button>
            )}
            <div ref={topbarProfileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuAnchor((prev) => (prev === "topbar" ? null : "topbar"))}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer hover:opacity-90 transition",
                  ROLE_BADGE_COLORS[liveUser.role]
                )}
              >
                {isAgentRole ? "Agent Partner" : ROLE_LABELS[liveUser.role]}
                <ChevronDown className="h-3 w-3 opacity-70" />
              </button>
              {profileMenuAnchor === "topbar" && (
                <div className="absolute right-0 top-full mt-2 w-64 z-50 rounded-xl border border-slate-200 bg-white shadow-lg p-1.5 text-xs">
                  <div className="px-2.5 py-2 border-b border-slate-100 mb-1">
                    <p className="font-semibold text-slate-900 truncate">{liveUser.fullName}</p>
                    <p className="text-[11px] text-slate-500 truncate">{liveUser.email}</p>
                    <p className="mt-1 text-[10px] text-slate-500 truncate">
                      Scope: {liveUser.collegeName || liveUser.organizationName || "AMKA EduLink HQ"}
                    </p>
                  </div>
                  {(isSuperAdmin || (effectiveSet.has("settings") && !isAgentRole && !isStudentRole)) && (
                    <Link
                      href="/settings"
                      onClick={() => setProfileMenuAnchor(null)}
                      className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Settings className="h-3.5 w-3.5 text-slate-500" />
                      Settings
                    </Link>
                  )}
                  {(liveUser.role === "SUPER_ADMIN" || liveUser.role === "COLLEGE_ADMIN") && (
                    <Link
                      href="/security"
                      onClick={() => setProfileMenuAnchor(null)}
                      className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      Security &amp; 2FA
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuAnchor(null);
                      setCurrentPassword("");
                      setNewPassword("");
                      setConfirmPassword("");
                      setPwdModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-blue-600" />
                    Change Password
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => { setProfileMenuAnchor(null); void handleLogout(); }}
                    disabled={loggingOut}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {loggingOut ? "Signing out..." : "Sign Out"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {isOrgSuspended ? (
            <div className="mx-auto my-12 max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <Lock className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                Organization Access Suspended
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Access for <strong>{liveUser.organizationName ?? "your organization"}</strong> is currently suspended. Please contact AMKA EduLink Platform Administration.
              </p>
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  {loggingOut ? "Signing out..." : "Sign Out"}
                </button>
              </div>
            </div>
          ) : isRentedCollege && subscription?.isLocked ? (
            <div className="mx-auto my-12 max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <Lock className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                College ERP Subscription {subscription.subscriptionStatus}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {subscription.lockReason ||
                  "Access to this College ERP workspace is temporarily locked. Please contact AMKA EduLink HQ to renew or reactivate your subscription."}
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  {loggingOut ? "Signing out..." : "Sign Out"}
                </button>
              </div>
            </div>
          ) : isAgentDashboardRedirect ? (
            <div className="mx-auto my-12 max-w-md rounded-2xl border border-blue-200 bg-white p-8 text-center shadow-xs space-y-2">
              <p className="text-sm font-semibold text-slate-900">Redirecting to Agent Partner Portal...</p>
              <p className="text-xs text-slate-500">Taking you to your dedicated AMKA EduLink workspace.</p>
            </div>
          ) : isRouteBlocked ? (
            <div className="mx-auto my-12 max-w-lg rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-xs space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <Lock className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">Access Not Assigned</h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                The <strong>{MODULE_MAP[currentModuleKey ?? ""]?.label ?? pathname}</strong> module is not assigned to your account. Contact Super Admin if you need access.
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                <Link
                  href={isAgentRole ? "/agent-portal" : liveUser.firstAccessibleRoute || "/security"}
                  className="inline-flex items-center justify-center rounded-lg bg-blue-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors"
                >
                  {isAgentRole ? "Go to Agent Partner Portal" : "Go to My Assigned Workspace"}
                </Link>
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      <Modal
        open={pwdModalOpen}
        onClose={() => setPwdModalOpen(false)}
        title="Change My Password"
        description="Update your account password (min 8 chars, 1 uppercase letter, 1 number)."
        size="md"
      >
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <Label htmlFor="cp-current">Current Password *</Label>
            <Input
              id="cp-current"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>
          <div>
            <Label htmlFor="cp-new">New Password *</Label>
            <Input
              id="cp-new"
              type="password"
              minLength={8}
              placeholder="Min 8 chars, 1 uppercase, 1 number"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              autoComplete="new-password"
            />
          </div>
          <div>
            <Label htmlFor="cp-confirm">Confirm New Password *</Label>
            <Input
              id="cp-confirm"
              type="password"
              minLength={8}
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              autoComplete="new-password"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPwdModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={changingPwd}>
              {changingPwd ? "Updating..." : "Update Password"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
