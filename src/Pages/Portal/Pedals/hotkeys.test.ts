import { KEYS, Spec, keyOf, nextType, taperFor, typeValue } from "./hotkeys";
import { KINDS, Kind, MODELS } from "./parts";

const type = (kind: Kind, keys: string[]) => keys.reduce<Spec | null>((spec, key) => spec && typeValue(kind, spec, key), {});
const value = (kind: Kind, text: string) => type(kind, text.split(""))?.value;

it("has a key for every part", () => {
  expect(Object.values(KEYS).sort()).toEqual(Object.keys(KINDS).sort());
  expect(keyOf("Q")).toBe("T");
});

it("takes a value as it's typed", () => {
  expect(value("R", "4k7")).toBe(4700);
  expect(value("R", "4.7k")).toBe(4700);
  expect(value("R", "470")).toBe(470);
  expect(value("R", "1m")).toBe(1e6);
  expect(value("POT", "500k")).toBe(500e3);
  expect(value("C", "22n")).toBeCloseTo(22e-9, 15);
  // Nobody has a 47 farad capacitor.
  expect(value("C", "47")).toBeCloseTo(47e-9, 15);
  expect(value("C", "2.2u")).toBeCloseTo(2.2e-6, 12);
  expect(value("L", "500")).toBeCloseTo(0.5, 12);
  expect(value("R", "0")).toBeUndefined();
  expect(type("R", ["4", "7", "Backspace", "k"])?.value).toBe(4000);
  expect(type("R", ["4", "Backspace"])?.value).toBeUndefined();
  expect(value("R", "4.7k3")).toBe(3);
});

it("leaves other keys alone", () => {
  expect(typeValue("R", {}, "r")).toBeNull();
  expect(typeValue("C", {}, "p")).toBeNull();
  expect(typeValue("R", { typed: "4k" }, "m")).toBeNull();
  expect(typeValue("R", { typed: "10" }, "c")).toBeNull();
  expect(typeValue("Q", {}, "4")).toBeNull();
  expect(typeValue("R", {}, "Backspace")).toBeNull();
});

it("goes round the types", () => {
  const caps = [1, 2, 3].reduce<Spec[]>((all) => [...all, nextType("C", all[all.length - 1], 1)], [{}]);
  expect(caps.map((c) => c.value)).toEqual([undefined, 10e-6, 100e-12, 100e-9]);
  expect(nextType("C", {}, -1).value).toBe(100e-12);
  expect(nextType("POT", { value: 5e5 }, 1)).toEqual({ value: 5e5, model: "A (audio)" });
  expect(taperFor("a")).toBe("A (audio)");
  expect(nextType("R", { value: 1 }, 1)).toEqual({ value: 1 });
  (Object.keys(MODELS) as Kind[]).forEach((kind) => {
    const seen = [KINDS[kind].model!];
    for (let m = nextType(kind, {}, 1).model!; m !== seen[0]; m = nextType(kind, { model: m }, 1).model!) {
      expect(seen).not.toContain(m);
      expect(MODELS[kind]).toContain(m);
      expect(nextType(kind, { model: m }, -1).model).toBe(seen[seen.length - 1]);
      seen.push(m);
    }
  });
});
