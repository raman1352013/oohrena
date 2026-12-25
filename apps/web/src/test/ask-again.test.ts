import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { makeQueryClient } from "@/router";

describe("a request that failed", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const timesAsked = async (e: Error) => {
    const ask = vi.fn(() => Promise.reject(e));
    const done = makeQueryClient()
      .fetchQuery({ queryKey: ["record"], queryFn: ask })
      .catch(() => undefined);
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    return ask.mock.calls.length;
  };

  it("is asked again after a broken connection or a server fault", async () => {
    expect(await timesAsked(new ApiError(0, "NETWORK_ERROR", "No connection"))).toBe(4);
    expect(await timesAsked(new ApiError(503, "INTERNAL_ERROR", "Down"))).toBe(4);
  });

  it("is not asked again when the server has answered: the message shows at once", async () => {
    for (const status of [400, 401, 403, 404, 409, 429])
      expect(
        await timesAsked(new ApiError(status, "NOT_FOUND", "Task not found")),
        `${status}`,
      ).toBe(1);
  });
});
