import { db } from "@/lib/db";
import { mapCollegeModulesToErpKeys } from "@/lib/college-modules";
import { getActiveCollegeSubscription } from "@/lib/college-subscriptions";
import { ensureMasterRegistryPhase3Schema, NON_RENTABLE_MODULE_CODES } from "@/lib/master-registry-bootstrap";
import { getModuleKeyForPath } from "@/lib/module-access";
import { SIDEBAR_GROUP_ORDER, SIDEBAR_NAV, type NavItem } from "@/lib/rbac";
import type { AuthContext } from "@/lib/tenant";

export interface ResolvedNavItem {
  label: string;
  href: string;
  icon: string;
  group: NavItem["group"];
  moduleKey: string | null;
  openInNewTab: boolean;
  sortOrder: number;
}

export interface ResolvedNavGroup {
  key: NavItem["group"];
  label: string;
  items: ResolvedNavItem[];
}

export interface NavigationPayload {
  groups: ResolvedNavGroup[];
  defaultOpenInNewTab: boolean;
  unpublishedModuleCodes: string[];
  isRentedCollege: boolean;
}

export const PLATFORM_NEW_TAB_SETTING_KEY = "default_open_modules_in_new_tab";

/**
 * Pure navigation filter used by both server resolver and isolation unit tests.
 */
export function filterNavigationFromRegistry(params: {
  role: string;
  effectiveModules: string[];
  registryModules?: Array<{
    code: string;
    status: string;
    isRentableToColleges: boolean;
    navConfigJson?: unknown;
  }>;
  isRentedCollege?: boolean;
  collegeSubscribedErpModules?: string[] | null;
}): {
  groups: ResolvedNavGroup[];
  unpublishedModuleCodes: string[];
} {
  const roleUpper = String(params.role ?? "").trim().toUpperCase();
  const isSuperAdmin = roleUpper === "SUPER_ADMIN";
  const isOrgAdmin = roleUpper === "ORG_ADMIN";
  const isRented = Boolean(params.isRentedCollege);
  const effectiveSet = new Set(params.effectiveModules ?? []);
  const subSet = params.collegeSubscribedErpModules
    ? new Set(params.collegeSubscribedErpModules)
    : null;

  const regByCode = new Map(
    (params.registryModules ?? []).map((m) => [m.code.toLowerCase(), m])
  );
  const unpublishedModuleCodes = (params.registryModules ?? [])
    .filter((m) => String(m.status).toUpperCase() !== "PUBLISHED")
    .map((m) => m.code.toLowerCase());
  const unpublishedSet = new Set(unpublishedModuleCodes);

  const allowedItems: ResolvedNavItem[] = [];
  SIDEBAR_NAV.forEach((item, idx) => {
    const modKey = getModuleKeyForPath(item.href);
    const reg = modKey ? regByCode.get(modKey) : undefined;
    const navCfg =
      reg?.navConfigJson && typeof reg.navConfigJson === "object"
        ? (reg.navConfigJson as Record<string, unknown>)
        : null;

    if (!isSuperAdmin) {
      if (!modKey) return;
      if (
        ["settings", "users", "audit_logs", "subscriptions", "organizations", "master_control"].includes(
          modKey
        )
      ) {
        return;
      }
      if ((isRented || isOrgAdmin) && modKey === "agents") return;
      if (reg && !reg.isRentableToColleges && (isRented || isOrgAdmin) && NON_RENTABLE_MODULE_CODES.has(modKey)) {
        return;
      }
      if (unpublishedSet.has(modKey)) return;
      if (subSet && !subSet.has(modKey)) return;
      if (!effectiveSet.has(modKey)) return;
    }

    const customLabel =
      typeof navCfg?.label === "string" && navCfg.label.trim() ? navCfg.label.trim() : item.label;
    const customGroup =
      typeof navCfg?.group === "string" &&
      SIDEBAR_GROUP_ORDER.some((g) => g.key === navCfg.group)
        ? (navCfg.group as NavItem["group"])
        : item.group;
    const sortOrder =
      typeof navCfg?.sortOrder === "number" ? navCfg.sortOrder : idx;
    const openInNewTab =
      typeof navCfg?.openInNewTab === "boolean"
        ? navCfg.openInNewTab
        : item.href !== "/dashboard";

    allowedItems.push({
      label: customLabel,
      href: item.href,
      icon: item.icon,
      group: customGroup,
      moduleKey: modKey,
      openInNewTab,
      sortOrder,
    });
  });

  const groups: ResolvedNavGroup[] = SIDEBAR_GROUP_ORDER.map((g) => ({
    key: g.key,
    label: g.label,
    items: allowedItems
      .filter((i) => i.group === g.key)
      .sort((a, b) => a.sortOrder - b.sortOrder),
  })).filter((g) => g.items.length > 0);

  return { groups, unpublishedModuleCodes };
}

/**
 * DB-backed navigation resolver combining ModuleRegistry, CollegeSubscription,
 * effectiveModules, and SiteSetting default_open_modules_in_new_tab.
 */
export async function resolveUserNavigation(user: AuthContext): Promise<NavigationPayload> {
  await ensureMasterRegistryPhase3Schema();

  const [registryModules, newTabSetting] = await Promise.all([
    db.moduleRegistry.findMany({
      select: {
        code: true,
        status: true,
        isRentableToColleges: true,
        navConfigJson: true,
      },
    }),
    db.siteSetting.findUnique({
      where: { key: PLATFORM_NEW_TAB_SETTING_KEY },
      select: { value: true },
    }),
  ]);

  let isRentedCollege = false;
  let subErpModules: string[] | null = null;
  const roleUpper = String(user.role).toUpperCase();
  if (roleUpper !== "SUPER_ADMIN" && roleUpper !== "AGENT" && user.collegeId) {
    const sub = await getActiveCollegeSubscription(user.collegeId);
    if (sub?.hasSubscription) {
      isRentedCollege = true;
      subErpModules = mapCollegeModulesToErpKeys(sub.enabledCollegeModules);
    }
  }

  const { groups, unpublishedModuleCodes } = filterNavigationFromRegistry({
    role: user.role,
    effectiveModules: user.effectiveModules ?? [],
    registryModules,
    isRentedCollege,
    collegeSubscribedErpModules: subErpModules,
  });

  const defaultOpenInNewTab = newTabSetting ? newTabSetting.value !== "false" : true;

  return {
    groups,
    defaultOpenInNewTab,
    unpublishedModuleCodes,
    isRentedCollege,
  };
}
