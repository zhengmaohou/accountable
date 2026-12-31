import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

/** How long the changes have to pause before the pages are asked for again, as the top bar's search waits (IN20, K3). */
export const PAUSE_MS = 150;

/**
 * The pages for what's on screen, such as a draft as typed or the look as chosen. They're asked for
 * at once when they first show, and after that once the changes pause for 150ms. Each request is
 * kept under what was asked, so a reply to an older one never replaces a newer one, and the last
 * pages stay on screen until the next arrive. Asking about nothing, as while what's typed breaks a
 * rule, asks the backend nothing and keeps the last pages it could draw.
 */
export function usePreview<Asked, Pages>(name: string, asked: Asked | null, ask: (asked: Asked) => Promise<Pages>) {
  const latest = asked === null ? null : JSON.stringify(asked);
  const [wanted, setWanted] = useState(latest);
  // The first thing to ask about is asked at once. Only a change waits for a pause.
  if (wanted === null && latest !== null) setWanted(latest);

  useEffect(() => {
    if (latest === null || wanted === null || latest === wanted) return;
    const pause = setTimeout(() => setWanted(latest), PAUSE_MS);
    return () => clearTimeout(pause);
  }, [latest, wanted]);

  const pages = useQuery({
    queryKey: ["invoices", "preview", name, wanted],
    queryFn: () => ask(JSON.parse(wanted!) as Asked),
    enabled: wanted !== null,
    placeholderData: keepPreviousData,
  });

  return { paper: pages.data, failed: pages.error, retry: () => void pages.refetch() };
}
