import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { TerminalIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { ClaudeCodeProvider } from "./contract.ts";
import { messages } from "./messages.ts";
import { ClaudeCodeSettings, ClaudeCodeStatus, SETTINGS_READ, STATUS_READ } from "./settings.tsx";

export default defineFacet((_host, self) => {
  thingPage(self, ClaudeCodeProvider, {
    title: messages.message("title"),
    icon: TerminalIcon,
    views: [],
    configuration: true,
    settings: { component: ClaudeCodeSettings, read: SETTINGS_READ },
    status: { component: ClaudeCodeStatus, read: STATUS_READ },
  });
  self.contribute(Translations, messages.translations);
});
