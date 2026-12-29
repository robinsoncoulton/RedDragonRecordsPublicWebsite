import { clocksOf } from "./clocks";
import { NetPart, buildNetlist } from "./netlist";
import { PRESETS } from "./presets";

const net = (name: string, change: (p: NetPart) => void = () => undefined) => {
  const built = buildNetlist(PRESETS.find((p) => p.name === name)!);
  built.parts.forEach(change);
  return built;
};
const clocked = (built: ReturnType<typeof net>, id: string, pin: number) => clocksOf(built)[built.parts.find((p) => p.id === id)!.nets[pin]];

it("follows a clock through a divider and inverters to the delay chips", () => {
  const built = net("EHX Echoflanger");
  [2, 7, 9, 13].forEach((pin) => expect(clocked(built, "U3", pin)).toMatchObject({ from: { id: "U10" }, slower: 2 }));
  expect(clocked(net("Boss CE-2"), "U2", 1)).toMatchObject({ slower: 1 });
});

it("has no clock without the ramp's diode, or with the flip-flop held", () => {
  expect(clocked(net("EHX Echoflanger", (p) => p.id === "D6" && p.nets.reverse()), "U3", 2)).toBeUndefined();
  expect(clocked(net("EHX Echoflanger", (p) => p.id === "U11" && (p.nets[9] = 0)), "U3", 2)).toBeUndefined();
});
