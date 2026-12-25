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

  // Found on 25 Dec 2026: "Verify" on one card left the next card and the menu's count as they were.
  it("are read once more on the screen in use, also when the save itself read them", async () => {
    const client = makeQueryClient();
    const reads = { count: 0, list: 0 };
    const open = (key: "count" | "list") =>
      new QueryObserver(client, {
        queryKey: [key],
        queryFn: async () => ++reads[key],
        staleTime: 5 * 60_000,
      }).subscribe(() => {});
    const leave = [open("count"), open("list")];
    await new Promise((r) => setTimeout(r, 5));
    await new MutationObserver(client, {
      mutationFn: async () => {},
      onSuccess: () => client.invalidateQueries({ queryKey: ["list"] }),
    }).mutate();
    await new Promise((r) => setTimeout(r, 350));
    expect(reads).toEqual({ count: 2, list: 2 });
    leave.forEach((l) => l());
  });
});
