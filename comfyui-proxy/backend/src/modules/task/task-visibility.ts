// Who can see and order a task:
//   hidden - nobody; the task is being prepared. Orders already placed still run.
//   test   - admins only, so the owner can use a task as a real user before release.
//   live   - every user.
export const TASK_VISIBILITIES = ["hidden", "test", "live"] as const;
export type TaskVisibility = (typeof TASK_VISIBILITIES)[number];

export const isTaskVisibility = (value: unknown): value is TaskVisibility =>
    (TASK_VISIBILITIES as readonly unknown[]).includes(value);

// `role` comes from the login token. Anything that is not exactly "admin" counts as a
// normal user, so a missing or unexpected role can only ever see live tasks.
export function visibleTo(visibility: TaskVisibility, role: unknown): boolean {
    return visibility === "live" || (visibility === "test" && role === "admin");
}

export function visibilitiesFor(role: unknown): TaskVisibility[] {
    return TASK_VISIBILITIES.filter((visibility) => visibleTo(visibility, role));
}
