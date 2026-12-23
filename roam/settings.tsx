// The provider's Settings: Claude Code's login with the next step when it is not ready, its models, and prompt caching.
import { Stack, Text } from "@earendil-works/elanor-react";
import {
  ErrorLine,
  RowList,
  type ThingSettingsProps,
  useAction,
  useMessages,
  useMessageText,
  ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { ModelsRefreshedRow, ModelsRow, PromptCacheSettings } from "@earendil-works/pi-roam/v1/web/providers";
import type { ClaudeCodeProvider, Login } from "./contract.ts";
import { messages } from "./messages.ts";

export const STATUS_READ = ["login"] as const;
export const SETTINGS_READ = ["login", "info", "models", "modelsRefreshedAt", "promptCache"] as const;

function useLoginText(login: Login): { state: string; help?: string } {
  const { t } = useMessages(messages);
  switch (login.kind) {
    case "checking":
      return { state: t("checking") };
    case "ready":
      return { state: t("ready", login.plan) };
    default:
      return { state: t(login.kind), help: t(`${login.kind}Help`) };
  }
}

export function ClaudeCodeStatus({ held }: ThingSettingsProps<typeof ClaudeCodeProvider, typeof STATUS_READ>) {
  return <Text data-claude-code-status={held.data.login.kind}>{useLoginText(held.data.login).state}</Text>;
}

export function ClaudeCodeSettings({
  thing,
  held,
  readOnly,
}: ThingSettingsProps<typeof ClaudeCodeProvider, typeof SETTINGS_READ>) {
  const { login, info, models, modelsRefreshedAt, promptCache } = held.data;
  const { t } = useMessages(messages);
  const text = useMessageText();
  const { state, help } = useLoginText(login);
  const manage = readOnly ? undefined : held.can.manage;
  const refreshing = useAction(held.can.manage);
  return (
    <Stack align="stretch" gap="small">
      <RowList>
        <ValueRow data={{ "data-claude-code-login": login.kind }} description={help} label={t("login")} value={state} />
        <ModelsRow models={models.rows} providerName={info.providerName} />
        <ModelsRefreshedRow
          refresh={
            manage && {
              run: () => void refreshing.run((ctx) => manage.refreshModels({}, ctx)),
              pending: refreshing.pending,
            }
          }
          refreshedAt={modelsRefreshedAt}
        />
      </RowList>
      <ErrorLine text={refreshing.error ?? (info.catalog.kind === "failed" ? text(info.catalog.message) : undefined)} />
      <Text>{t("ownerOnly")}</Text>
      <PromptCacheSettings promptCache={promptCache} provider={thing} set={manage?.setPromptCache} />
    </Stack>
  );
}
