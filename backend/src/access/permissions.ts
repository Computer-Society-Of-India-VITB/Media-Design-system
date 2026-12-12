export type Role = "admin" | "design_team" | "media_team" | "reviewer";
export type Permission = "event:view" | "event:manage" | "task:update_own" | "design:upload" |
    "design:view_all" | "design:view_approved" | "comment:create" |
    "approval:create" | "publication:create" | "user:manage" | "task:manage" | "audit:view";

export const Role_Permissions: Record<Role, Permission[]> = {
    admin: ["event:view", "event:manage", "task:update_own", "design:upload",
        "design:view_all", "design:view_approved", "comment:create",
        "approval:create", "publication:create", "user:manage", "task:manage", "audit:view"],
    design_team: ["event:view", "task:update_own", "design:upload", "design:view_all", "comment:create"],
    media_team: ["event:view", "design:view_approved", "publication:create"],
    reviewer: ["event:view", "design:view_all", "comment:create"],
};

export function can(role: Role | undefined, permission: Permission): boolean {
    if (!role) return false;
    return Role_Permissions[role]?.includes(permission) ?? false;
}
