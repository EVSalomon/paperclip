import { describe, expect, it } from "vitest";
import {
  coordinatorSeedTabRecord,
  resolveCoordinatorSidePanelSeedKind,
} from "./coordinator-side-panel-seed";

describe("resolveCoordinatorSidePanelSeedKind", () => {
  const base = {
    conversationAgentId: null as string | null,
    subtasksAvailable: false,
    subtasksLoading: false,
    userInteracted: false,
    pendingDeepLink: false,
  };

  it("returns null when the task already has panel history", () => {
    expect(resolveCoordinatorSidePanelSeedKind({ ...base, userInteracted: true, preference: "properties" })).toBeNull();
  });

  it("returns null when a deep link will open its own tab", () => {
    expect(resolveCoordinatorSidePanelSeedKind({ ...base, pendingDeepLink: true, preference: "properties" })).toBeNull();
  });

  it("seeds properties and artifacts directly", () => {
    expect(resolveCoordinatorSidePanelSeedKind({ ...base, preference: "properties" })).toBe("properties");
    expect(resolveCoordinatorSidePanelSeedKind({ ...base, preference: "artifacts" })).toBe("artifacts");
  });

  it("uses agent tasks on conversation chats", () => {
    expect(resolveCoordinatorSidePanelSeedKind({
      ...base,
      preference: "tasks",
      conversationAgentId: "agent-1",
    })).toBe("agent-tasks");
  });

  it("waits for subtasks while loading when tasks is the default", () => {
    expect(resolveCoordinatorSidePanelSeedKind({
      ...base,
      preference: "tasks",
      subtasksLoading: true,
    })).toBeNull();
  });

  it("opens subtasks when available and falls back to properties", () => {
    expect(resolveCoordinatorSidePanelSeedKind({
      ...base,
      preference: "tasks",
      subtasksAvailable: true,
    })).toBe("subtasks");
    expect(resolveCoordinatorSidePanelSeedKind({ ...base, preference: "tasks" })).toBe("properties");
  });

  it("builds a single tab record", () => {
    expect(coordinatorSeedTabRecord("properties").id).toBe("properties");
    expect(coordinatorSeedTabRecord("subtasks").payload).toEqual({ kind: "subtasks" });
  });
});