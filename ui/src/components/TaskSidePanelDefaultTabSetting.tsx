import { DEFAULT_TASK_SIDE_PANEL_TAB_VALUES, type DefaultTaskSidePanelTab } from "@paperclipai/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/context/CompanyContext";
import { useAccountBoundMutation } from "@/hooks/useAccountBoundMutation";
import { useResolvedViewerId } from "@/hooks/useResolvedViewerId";
import { workspacePreferencesApi } from "@/api/workspacePreferences";
import { queryKeys } from "@/lib/queryKeys";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/select";

const LABELS: Record<DefaultTaskSidePanelTab, string> = {
  properties: "Properties",
  tasks: "Tasks",
  artifacts: "Artifacts",
};

export function TaskSidePanelDefaultTabSetting() {
  const { selectedCompany } = useCompany();
  const client = useQueryClient();
  const viewer = useResolvedViewerId({ enabled: true });
  const preference = useQuery({
    queryKey: queryKeys.workspacePreferences.mine(viewer.userId),
    queryFn: () => workspacePreferencesApi.get(),
    enabled: viewer.loaded && !!viewer.userId,
  });
  const mutation = useAccountBoundMutation({
    mutationFn: async ({
      companyId,
      defaultTaskSidePanelTab,
      owner,
    }: {
      companyId: string;
      defaultTaskSidePanelTab: DefaultTaskSidePanelTab;
      owner: string;
    }) => {
      const result = await workspacePreferencesApi.update(companyId, { defaultTaskSidePanelTab });
      if (result.userId !== owner) {
        throw new Error("Your account changed. Reload your workspace preference and try again.");
      }
      return result;
    },
    onSuccess: (result) => {
      client.setQueryData(queryKeys.workspacePreferences.mine(result.userId), result);
    },
  });
  const error = (preference.error ?? (mutation.variables?.owner === viewer.userId ? mutation.error : null)) instanceof Error
    ? (preference.error ?? mutation.error)?.message
    : null;
  const value = preference.data?.defaultTaskSidePanelTab ?? "properties";
  const disabled = !viewer.loaded || !viewer.userId || !selectedCompany || preference.isLoading || mutation.isPending || !!preference.error;

  return (
    <Card className="block bg-transparent p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <h3 id="default-side-panel-tab-title" className="text-sm font-medium">Default side panel tab</h3>
          <p id="default-side-panel-tab-description" className="text-sm text-muted-foreground">
            In the Coordinator workspace, opening a task side panel starts on this tab. Each task still remembers its own tabs after you change them.
          </p>
        </div>
        <NativeSelect
          className="w-full sm:w-auto sm:min-w-40"
          aria-labelledby="default-side-panel-tab-title"
          aria-describedby="default-side-panel-tab-description"
          disabled={disabled}
          value={value}
          onChange={(event) => {
            if (!selectedCompany || !viewer.userId) return;
            const next = event.target.value as DefaultTaskSidePanelTab;
            if (!DEFAULT_TASK_SIDE_PANEL_TAB_VALUES.includes(next)) return;
            void mutation.mutateAsync({
              companyId: selectedCompany.id,
              defaultTaskSidePanelTab: next,
              owner: viewer.userId,
            }).catch(() => {});
          }}
        >
          {DEFAULT_TASK_SIDE_PANEL_TAB_VALUES.map((tab) => (
            <option key={tab} value={tab}>{LABELS[tab]}</option>
          ))}
        </NativeSelect>
      </div>
      {mutation.isPending && <p role="status" className="mt-3 text-sm text-muted-foreground">Saving your preference…</p>}
      {!viewer.loaded || preference.isLoading ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">Loading your preference…</p>
      ) : null}
      {error ? (
        <div role="alert" className="mt-3 flex items-center gap-2 text-sm text-destructive">
          <span>{error}</span>
          <Button variant="ghost" size="sm" onClick={() => { void preference.refetch(); }}>Retry</Button>
        </div>
      ) : null}
    </Card>
  );
}