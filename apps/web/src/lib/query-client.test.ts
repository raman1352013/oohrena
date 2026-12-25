import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { makeQueryClient } from "@/router";

// Found on 25 Dec 2026: right after adding a city, "Add staff" still said there are no cities (kept for 5 minutes).
describe("lists kept for minutes", () => {
  it("are read again on the next screen after a change is saved, and not before", async () => {
    const client = makeQueryClient();
    let reads = 0;
    const visit = async () => {
      const screen = new QueryObserver(client, {
        queryKey: ["my", "cities"],
        queryFn: async () => ++reads,
        staleTime: 5 * 60_000,
      });
      const leave = screen.subscribe(() => {});
      await new Promise((r) => setTimeout(r, 5));
      leave();
      return screen.getCurrentResult().data;
    };
    const save = (ok: boolean) =>
      new MutationObserver(client, {
        mutationFn: async () => {
          if (!ok) throw new Error("refused");
        },
      }).mutate();

    expect(await visit()).toBe(1);
    expect(await visit()).toBe(1);
    await save(false).catch(() => {});
    expect(await visit()).toBe(1);

    await save(true);
    expect(reads).toBe(1); // nothing is loaded for a screen nobody looks at
    expect(await visit()).toBe(2);
  });
});
