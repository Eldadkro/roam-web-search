import { cards } from "./cards.tsx";
import { Settings } from "./settings.tsx";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, DescriptionIcon } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { kind, names, messages } from "./contract.ts";
export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  cards(self);
  switchesPage(self, kind, {
    makeRow: CheckRow,
    more: Settings,
    title: messages.message("title"),
    icon: DescriptionIcon,
    switches: names,
    note: messages.message("note"),
    hiddenLine: messages.message("hidden"),
    labels: {
      web_search: { label: messages.message("web_search") },
      fetch_content: { label: messages.message("fetch_content") },
      get_search_content: { label: messages.message("get_search_content") },
      source_check: { label: messages.message("source_check") },
    },
  });
});
