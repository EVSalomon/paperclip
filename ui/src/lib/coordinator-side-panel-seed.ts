import {
  DEFAULT_TASK_SIDE_PANEL_TAB,
  type DefaultTaskSidePanelTab,
} from "@paperclipai/shared";
import type { SidePanelTabRecord } from "@/components/side-panel";
import {
  taskPanelAgentTasksTab,
  taskPanelArtifactsTab,
  taskPanelPropertiesTab,
  taskPanelSubtasksTab,
  type TaskSidePanelTabPayload,
} from "./task-side-panel-state";

export type CoordinatorSidePanelSeedKind = "properties" | "subtasks" | "agent-tasks" | "artifacts";

export function resolveCoordinatorSidePanelSeedKind(input: {
  preference?: DefaultTaskSidePanelTab;
  conversationAgentId: string | null;
  subtasksAvailable: boolean;
  subtasksLoading: boolean;
  userInteracted: boolean;
  pendingDeepLink: boolean;
}): CoordinatorSidePanelSeedKind | null {
  if (input.userInteracted || input.pendingDeepLink) return null;
  const preference = input.preference ?? DEFAULT_TASK_SIDE_PANEL_TAB;
  if (preference === "properties") return "properties";
  if (preference === "artifacts") return "artifacts";
  if (input.conversationAgentId) return "agent-tasks";
  if (input.subtasksLoading) return null;
  if (input.subtasksAvailable) return "subtasks";
  return "properties";
}

export function coordinatorSeedTabRecord(
  kind: CoordinatorSidePanelSeedKind,
): SidePanelTabRecord<TaskSidePanelTabPayload> {
  switch (kind) {
    case "properties":
      return taskPanelPropertiesTab();
    case "subtasks":
      return taskPanelSubtasksTab();
    case "agent-tasks":
      return taskPanelAgentTasksTab();
    case "artifacts":
      return taskPanelArtifactsTab();
  }
}