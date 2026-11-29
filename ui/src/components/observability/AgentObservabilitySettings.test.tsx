// @vitest-environment jsdom

import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AgentObservabilitySettingsView } from "./AgentObservabilitySettings";

function setNativeInputValue(element: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("AgentObservabilitySettingsView", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    flushSync(() => root?.unmount());
    root = null;
    container.remove();
  });

  function renderView(overrides: Partial<Parameters<typeof AgentObservabilitySettingsView>[0]> = {}) {
    const onSave = vi.fn();
    flushSync(() => {
      root!.render(
        <TooltipProvider>
          <AgentObservabilitySettingsView
            companyId="company-1"
            settings={null}
            onSave={onSave}
            onTest={vi.fn()}
            onRemove={vi.fn()}
            {...overrides}
          />
        </TooltipProvider>,
      );
    });
    return { onSave: overrides.onSave ?? onSave };
  }

  it("keeps Save changes disabled when there is no saved settings and the form matches the empty default", () => {
    renderView();
    const save = Array.from(container.querySelectorAll("button")).find((el) => el.textContent === "Save changes");
    expect(save).toBeTruthy();
    expect((save as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows a Braintrust project ID message and does not call onSave for an invalid project id", async () => {
    const { onSave } = renderView();
    const project = container.querySelector("#agent-observability-project") as HTMLInputElement;
    expect(project).toBeTruthy();
    flushSync(() => setNativeInputValue(project, "not-a-uuid"));

    const save = Array.from(container.querySelectorAll("button")).find((el) => el.textContent === "Save changes");
    expect(save).toBeTruthy();
    expect((save as HTMLButtonElement).disabled).toBe(false);
    flushSync(() => save!.dispatchEvent(new MouseEvent("click", { bubbles: true })));

    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toBe("Enter a Braintrust project ID.");
    expect(onSave).not.toHaveBeenCalled();
  });
});