import {
  checkModuleActionAllowed,
  MODULE_MAP,
  type ModuleActionRights,
} from "@/lib/module-access";
import { TenantAccessError, type AuthContext } from "@/lib/tenant";

/**
 * Strict server-side guard enforcing per-user tick-mark assigned_modules & module_actions.
 * SUPER_ADMIN is ALWAYS allowed across every module and action.
 */
export function requireModuleAccess(
  ctx: AuthContext,
  moduleKey: string,
  action: "view" | "create" | "edit" | "delete" = "view"
): void {
  if (String(ctx.role ?? "").trim().toUpperCase() === "SUPER_ADMIN") {
    return;
  }

  const allowed = checkModuleActionAllowed({
    role: ctx.role,
    effectiveModules: ctx.effectiveModules,
    moduleActions: ctx.moduleActions as Record<string, ModuleActionRights> | null,
    moduleKey,
    action,
  });

  if (!allowed) {
    const label = MODULE_MAP[moduleKey]?.label ?? moduleKey;
    if (action === "delete") {
      throw new TenantAccessError(
        `Forbidden: Delete action on ${label} is restricted to Super Admin only.`,
        403
      );
    }
    if (ctx.effectiveModules.includes(moduleKey)) {
      throw new TenantAccessError(
        `Forbidden: Your account has View-Only access to ${label}.`,
        403
      );
    }
    throw new TenantAccessError(
      `Forbidden: This module (${label}) is not assigned to your account.`,
      403
    );
  }
}
