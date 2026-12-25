type Hit = {
  url: string;
  title: string;
  snippet?: string;
  content?: string;
  error?: string | null;
  fetched?: boolean;
  fetch_error?: string;
};
export type Result = {
  content: ({ type: "text"; text: string } | { type: "image" })[];
  isError?: boolean;
  structuredContent?: {
    queries?: { provider?: string; providers?: string[]; results: Hit[] }[];
    urls?: Hit[];
  };
  details: {
    responseId?: string;
    searchId?: string;
    fetchId?: string | null;
    totalResults?: number;
    artifact?: {
      provider?: string;
      sources: Hit[];
      passages: {
        source_url: string;
        text: string;
        origin?: string;
        extraction_span?: object;
      }[];
    };
  };
};
type Run = (
  args: object,
  signal: AbortSignal,
  options?: ReturnType<typeof import("./accounts.ts").searchOptions>,
) => Promise<Result>;
export function createNativeCore(): {
  enabledToolNames: readonly string[];
  webSearch: Run;
  fetchContent: Run;
  getSearchContent: Run;
  sourceCheck: Run;
};
