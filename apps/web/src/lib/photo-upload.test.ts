import { afterEach, describe, expect, it, vi } from "vitest";
import { sendPhotos } from "./inventory-api";

const photo = (name: string, lastModified: number) =>
  new File([name], name, { type: "image/jpeg", lastModified });

describe("listing photos go up one by one", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Answers every upload with a listing that has one photo more; refuses the ones in `bad`. */
  function server(bad: string[] = []) {
    const got: { name: string; count: number; capturedAt: string | null }[] = [];
    let saved = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const form = init.body as FormData;
        const files = form.getAll("photos") as File[];
        const capturedAt = form.get("capturedAt") as string | null;
        got.push({ name: files[0]!.name, count: files.length, capturedAt });
        if (bad.includes(files[0]!.name))
          return new Response(JSON.stringify({ error: { code: "X", message: "Not a photo" } }), {
            status: 400,
          });
        saved++;
        return new Response(JSON.stringify({ data: { photos: Array(saved).fill({}) } }), {
          status: 201,
        });
      }),
    );
    return got;
  }

  it("sends each photo in its own request with its own capture time, and shows each one as it lands", async () => {
    const got = server();
    const seen: number[] = [];
    const day = Date.UTC(2026, 11, 25, 6);
    await sendPhotos("INV-HRD-000001", [photo("a.jpg", day), photo("b.jpg", day + 60_000)], (l) =>
      seen.push(l.photos.length),
    );
    expect(got).toEqual([
      { name: "a.jpg", count: 1, capturedAt: "2026-12-25T06:00:00.000Z" },
      { name: "b.jpg", count: 1, capturedAt: "2026-12-25T06:01:00.000Z" },
    ]);
    expect(seen).toEqual([1, 2]);
  });

  it("keeps the photos before a failure and says which one failed", async () => {
    server(["b.jpg"]);
    const seen: number[] = [];
    const files = [photo("a.jpg", 1), photo("b.jpg", 1), photo("c.jpg", 1)];
    await expect(
      sendPhotos("INV-HRD-000001", files, (l) => seen.push(l.photos.length)),
    ).rejects.toThrow("b.jpg: Not a photo (1 of 3 photos added)");
    expect(seen).toEqual([1]);
  });
});
