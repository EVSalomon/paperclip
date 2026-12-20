// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { AgentTaskHierarchyDepthField } from "./CompanySettings";

describe("AgentTaskHierarchyDepthField", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;
  let client: QueryClient;

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    flushSync(() => root?.unmount());
    root = null;
    container.remove();
    client.clear();
  });

  it("calls save with the selected depth on change", async () => {
    const save = vi.fn().mockResolvedValue({});
    flushSync(() => {
      root!.render(
        <QueryClientProvider client={client}>
          <TooltipProvider>
            <AgentTaskHierarchyDepthField savedDepth={2} save={save} />
          </TooltipProvider>
        </QueryClientProvider>,
      );
    });

    const select = container.querySelector(
      '[data-testid="company-settings-agent-task-hierarchy-depth"]',
    ) as HTMLSelectElement;
    expect(select.value).toBe("2");
    await act(async () => {
      select.value = "6";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(save.mock.calls[0]?.[0]).toBe(6);
  });

  it("keeps the chosen depth after save when the parent savedDepth has not caught up yet", async () => {
    const save = vi.fn().mockResolvedValue({ agentTaskHierarchyDepth: 6 });
    flushSync(() => {
      root!.render(
        <QueryClientProvider client={client}>
          <TooltipProvider>
            <AgentTaskHierarchyDepthField savedDepth={2} save={save} />
          </TooltipProvider>
        </QueryClientProvider>,
      );
    });

    const select = container.querySelector(
      '[data-testid="company-settings-agent-task-hierarchy-depth"]',
    ) as HTMLSelectElement;
    await act(async () => {
      select.value = "6";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await vi.waitFor(() => {
      expect(container.textContent).toContain("Saved");
      expect(select.value).toBe("6");
    });
  });
});