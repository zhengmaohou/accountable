import { hashKey, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";

import { useToday } from "./useToday";

/** What was read last for this same thing on an earlier day, if it's still held. */
function lastRead<T>(client: QueryClient, key: QueryKey): T | undefined {
  const same = client
    .getQueryCache()
    .findAll({ queryKey: key })
    .filter(({ queryKey, state }) => state.data !== undefined && hashKey(queryKey.slice(0, -1)) === hashKey(key));
  const [latest] = same.sort((one, other) => other.state.dataUpdatedAt - one.state.dataUpdatedAt);
  return latest?.state.data as T | undefined;
}

/**
 * The options of a read that follows today. It's keyed by the day, so a page left open
 * overnight reads again on its own. The new day's read starts from what was read before, as
 * out of date, so that stays on screen until the new reply, and if the read fails (N6).
 * Only the same thing's reply stands in, never another invoice's or list's. `T` is the reply
 * as it's held, before any `select`.
 */
export function useDaily<T>(key: QueryKey) {
  const today = useToday();
  const client = useQueryClient();
  return {
    queryKey: [...key, today],
    initialData: () => lastRead<T>(client, key),
    initialDataUpdatedAt: 0,
  };
}
