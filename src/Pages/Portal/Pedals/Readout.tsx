import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import type { Hover } from "./Board";
import { Motion, SLOWED, motionAt } from "./heat";
import { Probe, Reading, Readings, Sim } from "./engine";
import { NetPart, Netlist, plusRails } from "./netlist";
import { pinName } from "./check";
import { KINDS, aboutModel, formatValue, taper, isJack, isChip } from "./parts";
import type { FromWorker } from "./render.worker";

export interface Measured extends Readings {
  probes: Probe[];
  drops: Probe[];
  /** Resistance from each net to ground, at rest. */
  ohms: number[];
  live: boolean;
  /** Only while something plays, and only for those who don't mind movement. */
  motion?: Motion;
}

/** Latest averages, with the bounds stretched over all the reports so they hold still long enough to read. */
export function overLast(readings: Readings[]): Readings {
  const last = readings[readings.length - 1];
  const stretch = (key: "nets" | "currents" | "across") =>
    last[key].map((r, i) => {
      const seen = readings.map((x) => x[key][i]).filter(Boolean);
      return { ...r, lo: Math.min(...seen.map((x) => x.lo)), hi: Math.max(...seen.map((x) => x.hi)) };
    });
  return { nets: stretch("nets"), currents: stretch("currents"), across: stretch("across") };
}

/** The circuit with nothing playing. */
export const useResting = (netlist: Netlist): Measured =>
  React.useMemo(() => {
    const sim = new Sim(netlist, 48000);
    return { ...sim.resting(), probes: sim.probes, drops: sim.drops, live: false };
  }, [netlist]);

/** At rest until something is playing, then measured by the worker over about the last second. */
export function useReadings(rest: Measured, reports: FromWorker[]): Measured {
  /** What's being shown in slow motion, and since when. */
  const film = React.useRef<{ of: NonNullable<Readings["film"]>; from: number } | null>(null);
  const still = React.useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  // For a moment after an edit the worker still reports the old circuit, whose nets may be numbered differently.
  return React.useMemo(() => {
    const fits = reports
      .map((r) => r.readings)
      .filter((r) => r.nets.length === rest.nets.length && r.currents.length === rest.currents.length && r.across.length === rest.across.length);
    if (!fits.length) {
      film.current = null;
      return rest;
    }
    const held = { ...rest, ...overLast(fits), live: true };
    const next = fits[fits.length - 1].film;
    if (still || !next) return held;
    const now = performance.now() / 1000;
    if (!film.current || film.current.of.nets.length !== next.nets.length || film.current.of.currents.length !== next.currents.length || now - film.current.from > next.seconds * SLOWED) film.current = { of: next, from: now };
    return { ...held, motion: motionAt(film.current.of, (now - film.current.from) / (next.seconds * SLOWED), fits) };
  }, [rest, reports, still]);
}

type Row = [string, string];

const tiny = (v: number, floor: number) => (Math.abs(v) < floor ? 0 : v);
const volts = (v: number) => formatValue(tiny(v, 1e-6), "V");
const amps = (i: number) => formatValue(tiny(i, 1e-10), "A");
/** One row, or while it is moving: the average, how big the signal is, and its lower and upper bounds. */
const ranging = (label: string, r: Reading, show: (v: number) => string, floor: number): Row[] => {
  const [lo, hi] = [show(r.lo), show(r.hi)];
  if (r.hi - r.lo <= floor || lo === hi) return [[label, show(r.dc)]];
  return [
    [label, `${show(r.dc)}, signal ${show(r.rms)}`],
    ["Low to high", `${lo} to ${hi}`],
  ];
};

/** Everything worth knowing about one part, as label–value rows. */
export function measurePart(part: NetPart, m: Measured): Row[] {
  const rows: Row[] = [];
  const drops = m.drops.map((p, i) => ({ ...p, reading: m.across[i] })).filter((p) => p.partId === part.id);
  if (part.kind === "R" || isJack(part.kind)) rows.push(["Resistance", formatValue(part.value ?? 0, "Ω")]);
  if (part.kind === "POT") {
    const share = taper(part.model, part.pos ?? 0.5);
    rows.push(["Resistance", `${formatValue((part.value ?? 0) * share, "Ω")} + ${formatValue((part.value ?? 0) * (1 - share), "Ω")}`], ["Each side can be", `${formatValue(0, "Ω")} to ${formatValue(part.value ?? 0, "Ω")}`]);
  }
  drops.forEach((d) => rows.push(...ranging(d.label, d.reading, volts, 1e-5)));
  const currents = m.probes.map((p, i) => ({ ...p, reading: m.currents[i] })).filter((p) => p.partId === part.id);
  currents.forEach((p) => rows.push(...ranging(p.label ? `Current, ${p.label}` : "Current", p.reading, amps, 1e-9)));
  const main = currents[0]?.reading;
  if (main && Math.abs(main.dc) > 1e-8) {
    // Curved parts have no fixed resistance; this is what they amount to right now.
    const acts = ["D", "Q", "J", "M"].includes(part.kind) ? drops[drops.length - 1].reading.dc / main.dc : 0;
    if (acts > 0) rows.push(["Acts like", formatValue(acts, "Ω")]);
  }
  if (part.kind === "R" && main) rows.push(["Heat", formatValue(tiny((main.dc ** 2 + main.rms ** 2) * (part.value ?? 0), 1e-9), "W")]);
  return rows;
}

export function measureNet(net: number, netlist: Netlist, m: Measured): { title: string; rows: Row[] } {
  const battery = netlist.parts.find((p) => p.kind === "BAT");
  const pins = netlist.parts.flatMap((p) =>
    p.nets.map((n, i) => ({ n, text: KINDS[p.kind].pins[i].length > 1 ? `${p.id} ${KINDS[p.kind].pins[i]}` : isChip(p.kind) ? `${p.id} ${pinName(p, i)}` : p.id })).filter((x) => x.n === net).map((x) => x.text)
  );
  const rows: Row[] = ranging("Voltage", m.nets[net], volts, 1e-5);
  // Negative means the circuit pushes back, as an oscillator does: not a resistance you could measure.
  if (net !== 0 && m.ohms[net] > 0) rows.push(["Resistance to ground", m.ohms[net] > 1e8 ? "open" : formatValue(m.ohms[net], "Ω")]);
  rows.push(["Joins", pins.length > 8 ? `${pins.slice(0, 8).join(", ")} and ${pins.length - 8} more` : pins.join(", ")]);
  return { title: net === 0 ? "Ground" : battery?.nets[0] === net ? "Supply" : plusRails(netlist).includes(net) ? "Supply, filtered" : `Connection ${net}`, rows };
}

const Card = styled.div<ThemedElementProps>`
  position: fixed;
  z-index: 2000;
  width: 26rem;
  box-sizing: border-box;
  padding: ${designTokens.spacing.md};
  pointer-events: none;
  font-family: var(--font-body);
  font-size: ${designTokens.fontSize.xs};
  color: ${({ theme }) => getColors(theme).text};
  background: ${({ theme }) => getColors(theme).surface};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.md};
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);

  strong {
    display: block;
    margin-bottom: ${designTokens.spacing.xs};
    font-size: ${designTokens.fontSize.sm};
  }
  p {
    margin: 0 0 ${designTokens.spacing.sm};
    font-size: ${designTokens.fontSize.xs};
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: ${designTokens.spacing.xxs} ${designTokens.spacing.md};
    margin: 0;
  }
  dt {
    color: ${({ theme }) => getColors(theme).textMuted};
  }
  dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
`;

/** The multimeter that follows the pointer. */
export const Readout: React.FC<{ hover: Hover; at: { x: number; y: number }; netlist: Netlist; readings: Measured }> = ({ hover, at, netlist, readings }) => {
  const { theme } = useTheme();
  if (!hover) return null;
  let title: string;
  let rows: Row[];
  let about: string | undefined;
  if ("part" in hover) {
    const part = netlist.parts.find((p) => p.id === hover.part);
    if (!part) return null; // a wire: its hole's net says more
    title = [part.id, part.name ?? KINDS[part.kind].label, part.model ?? (part.value !== undefined ? formatValue(part.value, KINDS[part.kind].unit) : "")].filter(Boolean).join(" · ");
    rows = measurePart(part, readings);
    about = aboutModel(part) ?? KINDS[part.kind].about;
  } else {
    if (hover.net >= netlist.nets) return null;
    ({ title, rows } = measureNet(hover.net, netlist, readings));
  }
  return (
    <Card
      theme={theme}
      role="status"
      style={{ left: Math.min(at.x + 16, document.getElementById("root")!.clientWidth - 436), top: at.y + 16, transform: at.y > window.innerHeight * 0.6 ? "translateY(calc(-100% - 32px))" : undefined }}
    >
      <strong>{title}</strong>
      {about && <p>{about}</p>}
      <dl>
        {rows.map(([label, value], i) => (
          <React.Fragment key={i}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </React.Fragment>
        ))}
      </dl>
    </Card>
  );
};
