import { describe, expect, it } from "vitest";
import { renderPdf, type PdfBlock } from "../src/lib/pdf.js";
import { pdfLines } from "./fixtures.js";

/** Until 25 Dec 2026 a text after amounts started in the right half and ran off the page, and every page had an empty one behind it for its footer. */
const print = async (blocks: PdfBlock[]) => pdfLines(await renderPdf("Title", "Subtitle", blocks));
const LEFT = 48;

describe("PDF layout", () => {
  it("headings and text start at the left margin, whatever stands above them", async () => {
    const lines = await print([
      { kind: "kv", rows: [["Total", "Rs. 1,000"]] },
      { kind: "heading", text: "After rows" },
      { kind: "kv", rows: [["GST", "Rs. 180"]] },
      { kind: "text", text: `Terms ${"that have to be read to the end ".repeat(12)}last word` },
      { kind: "table", head: ["Site", "Price"], rows: [["Gwalior", 10]] },
      { kind: "heading", text: "After a table" },
    ]);
    const body = lines.filter((l) => /^(After|Terms|that|have|to|be|read|the|end|.*last word)/.test(l.text));
    expect(body.length).toBeGreaterThan(4);
    expect(body.map((l) => l.x)).toEqual(body.map(() => LEFT));
  });

  it("the footer stands on its own page and adds none", async () => {
    const one = await print([{ kind: "text", text: "Short" }]);
    expect(Math.max(...one.map((l) => l.page))).toBe(1);
    expect(one.at(-1)).toMatchObject({ page: 1, text: expect.stringContaining("page 1 of 1") });

    const two = await print([{ kind: "table", head: ["Row"], rows: Array.from({ length: 60 }, (_, i) => [`Row ${i}`]) }]);
    expect(Math.max(...two.map((l) => l.page))).toBe(2);
    expect(two.filter((l) => / of 2 /.test(l.text)).map((l) => [l.page, /page \d of 2/.exec(l.text)![0]])).toEqual([[1, "page 1 of 2"], [2, "page 2 of 2"]]);
  });

  it("a row is never split over two pages, and a long one doesn't run into the next", async () => {
    const long = "a remark that takes more than one line in its column ".repeat(3).trim();
    const rows = Array.from({ length: 70 }, (_, i) => i);
    const pairs = await print([{ kind: "kv", rows: rows.map((i) => [`Key ${i} ${i % 5 ? "" : long}`, `Value ${i}`]) }]);
    const table = await print([{ kind: "table", head: ["A", "B"], rows: rows.map((i) => [`Key ${i} ${i % 5 ? "" : long}`, `Value ${i}`]) }]);
    for (const lines of [pairs, table]) {
      expect(Math.max(...lines.map((l) => l.page))).toBeGreaterThan(1);
      const at = (word: string) => lines.find((l) => l.text === word || l.text.startsWith(`${word} `))!;
      for (const i of rows) expect([i, at(`Key ${i}`).page, at(`Key ${i}`).y]).toEqual([i, at(`Value ${i}`).page, at(`Value ${i}`).y]);
      // Read from the top of page 1 to the end of the last page, every line of the left column stands under the one before.
      const left = lines.filter((l) => l.x < 60 && !l.text.startsWith("Generated"));
      left.slice(1).forEach((l, n) => expect(l.page > left[n]!.page || l.y < left[n]!.y - 8, l.text).toBe(true));
    }
  });
});
