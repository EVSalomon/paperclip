import { z } from "zod";

export const DEFAULT_TASK_SIDE_PANEL_TAB_VALUES = ["properties", "tasks", "artifacts"] as const;
export type DefaultTaskSidePanelTab = (typeof DEFAULT_TASK_SIDE_PANEL_TAB_VALUES)[number];
export const DEFAULT_TASK_SIDE_PANEL_TAB: DefaultTaskSidePanelTab = "properties";

/** Instance-personal presentation preference. Never changes company capabilities. */
export interface WorkspacePreference {
  userId: string;
  coordinatorWorkspaceEnabled: boolean;
  defaultTaskSidePanelTab: DefaultTaskSidePanelTab;
  /** IANA time zone reported by the person's browser, or null when unknown. */
  timeZone: string | null;
  updatedAt: string | null;
}

export const WORKSPACE_PREFERENCE_TIME_ZONE_MAX_LENGTH = 64;

/** True when the runtime recognizes the value as an IANA time zone name. */
export function isValidIanaTimeZone(value: string): boolean {
  if (!value || value.length > WORKSPACE_PREFERENCE_TIME_ZONE_MAX_LENGTH) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const defaultTaskSidePanelTabSchema = z.enum(DEFAULT_TASK_SIDE_PANEL_TAB_VALUES);

export const updateWorkspacePreferenceSchema = z.object({
  coordinatorWorkspaceEnabled: z.boolean().optional(),
  defaultTaskSidePanelTab: defaultTaskSidePanelTabSchema.optional(),
  timeZone: z.string().trim().min(1).max(WORKSPACE_PREFERENCE_TIME_ZONE_MAX_LENGTH)
    .refine(isValidIanaTimeZone, { message: "Use an IANA time zone such as America/Chicago" })
    .optional(),
}).strict().refine(
  value => value.coordinatorWorkspaceEnabled !== undefined
    || value.defaultTaskSidePanelTab !== undefined
    || value.timeZone !== undefined,
  { message: "Provide coordinatorWorkspaceEnabled, defaultTaskSidePanelTab, or timeZone" },
);

export type UpdateWorkspacePreference = z.infer<typeof updateWorkspacePreferenceSchema>;