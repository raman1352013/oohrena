import { MutationCache, QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

/**
 * After any saved change, everything read before it is old: other screens read it again when they open, and the screen in
 * use a moment later (its other cards and the menu's counts too, unless the save already loaded them).
 */
export const makeQueryClient = () => {
  let refresh: ReturnType<typeof setTimeout>;
  const client: QueryClient = new QueryClient({
    mutationCache: new MutationCache({
      onSuccess: () => {
        const savedAt = Date.now();
        void client.invalidateQueries({ refetchType: "none" });
        clearTimeout(refresh);
        refresh = setTimeout(
          () =>
            void client.refetchQueries(
              { type: "active", predicate: (q) => q.state.dataUpdatedAt < savedAt },
              { cancelRefetch: false },
            ),
          300,
        );
      },
    }),
  });
  return client;
};

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = makeQueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
