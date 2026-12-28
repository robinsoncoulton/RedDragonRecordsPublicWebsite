import { blocksOf } from "./Prose";

it("splits a reply into paragraphs and lists", () => {
  expect(blocksOf("Raise C6.\nIt helps.\n\nOther ideas:\n- **Tight:** C7\n  to 10 nF\n\n- Smooth\n\nDone")).toEqual([
    { list: false, lines: ["Raise C6. It helps."] },
    { list: false, lines: ["Other ideas:"] },
    { list: true, lines: ["**Tight:** C7 to 10 nF", "Smooth"] },
    { list: false, lines: ["Done"] },
  ]);
  expect(blocksOf("")).toEqual([]);
  expect(blocksOf("−3 dB is not a list")[0].list).toBe(false);
});
