import { useQuery, type DefinedUseQueryResult, type QueryKey, type UseQueryOptions, type UseQueryResult } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * For data that the header also reads. Parts of a page wake up one after the other, so the header
 * may already have the answer while a later part still has to match what the server sent: "loading".
 */
export function useSharedQuery<T, K extends QueryKey>(options: UseQueryOptions<T, Error, T, K>): UseQueryResult<T> {
  const query = useQuery(options);
  const isAwake = useSyncExternalStore(never, () => true, () => false);
  if (isAwake) return query;
  return { ...query, data: undefined, error: null, status: "pending", fetchStatus: "fetching", isPending: true, isSuccess: false, isError: false } as Exclude<UseQueryResult<T>, DefinedUseQueryResult<T>>;
}
