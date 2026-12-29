import React from "react";
import styled from "styled-components";
import Selector from "../../../Components/Selector";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { pinName } from "./check";
import { FREQUENCIES, Point, QUIET, Specs, band, decibels } from "./measure";
import type { Job, Result } from "./measure.worker";
import { Netlist, plusRails } from "./netlist";
import { KINDS, formatValue, firstHalf, isChip } from "./parts";
import { csvBlob, saveFile } from "./PartsList";
import { PedalPlayer, SAMPLE_RATE } from "./player";
import { Quiet, control } from "./styles";

const VIEWS: [string, ...string[]] = ["Scope", "Clipping curve", "Spectrum", "Frequency response"];
/** Guitar, output and probe, or the lines of a graph. Checked for colour-blind readers on both backgrounds. */
const COLOURS = { light: ["#257de0", "#f47230", "#00b894"], dark: ["#338ced", "#e76624", "#00a888"] };
const NAMES = ["Guitar", "Output", "Probe"];
/** Trace kept: enough for the slowest sweep, twice over. */
const KEPT = SAMPLE_RATE / 2;
const DIVISIONS = 10;
const TOP_HZ = 20000;

const Box = styled.section<ThemedElementProps>`
  min-width: 0;
  margin-top: ${designTokens.spacing.lg};
  font-size: ${designTokens.fontSize.sm};

  h2 {
    margin: 0;
    font-size: ${designTokens.fontSize.md};
  }
  header,
  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${designTokens.spacing.sm} ${designTokens.spacing.md};
    margin: ${designTokens.spacing.sm} 0;
  }
  select {
    ${control}
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: ${designTokens.spacing.xs};
  }
  input {
    accent-color: ${({ theme }) => getColors(theme).primary};
  }
  canvas,
  svg {
    display: block;
    width: 100%;
    box-sizing: border-box;
    background: ${({ theme }) => getColors(theme).surface};
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
    border-radius: ${designTokens.radius.md};
  }
  canvas {
    height: 20rem;
  }
  p,
  span,
  dt,
  dd {
    margin: 0;
    font-size: ${designTokens.fontSize.sm};
    font-variant-numeric: tabular-nums;
  }
  p,
  dt {
    color: ${({ theme }) => getColors(theme).textMuted};
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: ${designTokens.spacing.sm} ${designTokens.spacing.xl};
    margin: ${designTokens.spacing.md} 0;
  }
  i {
    display: inline-block;
    width: 0.8em;
    height: 0.8em;
    margin-right: ${designTokens.spacing.xs};
    border-radius: 2px;
  }
`;

/** 1, 2, 5, 10, 20…: the first that's at least `least`. */
const roundUp = (least: number) => {
  const ten = Math.pow(10, Math.floor(Math.log10(least)));
  return ten * [1, 2, 5, 10].find((m) => m * ten >= least * 0.999)!;
};
const along = (hz: number) => Math.log(hz / 20) / Math.log(TOP_HZ / 20);
const HZ_MARKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const hertz = (hz: number) => (hz >= 1000 ? `${Number((hz / 1000).toPrecision(3))} kHz` : `${Number(hz.toPrecision(3))} Hz`);

interface Level {
  dc: number;
  rms: number;
  swing: number;
}
const measure = (trace: Float32Array): Level => {
  let [sum, squares, lo, hi] = [0, 0, Infinity, -Infinity];
  trace.forEach((v) => {
    sum += v;
    squares += v * v;
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  });
  const dc = sum / trace.length;
  return { dc, rms: Math.sqrt(Math.max(0, squares / trace.length - dc * dc)), swing: hi - lo };
};

/** Scope, clipping curve and spectrum: whatever is playing, drawn as it's heard. */
const Live: React.FC<{ view: string; player: PedalPlayer | null; playing: boolean; idling: boolean; netlist: Netlist; selected: string | null }> = ({ view, player, playing, idling, netlist, selected }) => {
  const { theme } = useTheme();
  const colors = getColors(theme);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const kept = React.useRef([0, 1, 2].map(() => new Float32Array(KEPT)));
  const scales = React.useRef([0, 0, 0]);
  const [millis, setMillis] = React.useState(20);
  const [frozen, setFrozen] = React.useState(false);
  const [together, setTogether] = React.useState(false);
  const [shown, setShown] = React.useState([true, true, true]);
  const [levels, setLevels] = React.useState<Level[]>([]);
  const [probe, setProbe] = React.useState<{ part: string; pin: number }>({ part: "", pin: 0 });

  const running = playing || idling;
  const parts = netlist.parts;
  const part = parts.find((p) => p.id === probe.part);
  const net = part?.nets[probe.pin] ?? -1;
  // The probe goes to whatever part is clicked, on the first of its pins that isn't power.
  React.useEffect(() => {
    const picked = netlist.parts.find((p) => p.id === selected);
    if (!picked) return;
    const steady = [0, ...plusRails(netlist)];
    setProbe((was) => (was.part === picked.id ? was : { part: picked.id, pin: Math.max(0, picked.nets.findIndex((n) => !steady.includes(n))) }));
  }, [selected, netlist]);
  React.useEffect(() => {
    if (player) player.probe = net;
    kept.current[2].fill(0);
    scales.current[2] = 0;
  }, [player, net]);

  const draw = React.useRef(() => {});
  draw.current = () => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [el.clientWidth, el.clientHeight];
    if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) [el.width, el.height] = [Math.round(w * ratio), Math.round(h * ratio)];
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = "12px sans-serif";
    g.lineJoin = "round";
    const line = (points: [number, number][], colour: string, width: number) => {
      g.beginPath();
      points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.stroke();
    };
    const label = (text: string, x: number, y: number, align: CanvasTextAlign = "left") => {
      g.fillStyle = colors.textMuted;
      g.textAlign = align;
      g.fillText(text, x, y);
    };
    if (view === "Spectrum") {
      const [top, bottom] = [20, -100];
      const y = (db: number) => ((top - Math.max(bottom, Math.min(top, db))) / (top - bottom)) * (h - 20);
      HZ_MARKS.forEach((hz) => {
        line([[along(hz) * w, 0], [along(hz) * w, h - 20]], colors.border, 1);
        label(hertz(hz), Math.max(2, Math.min(w - 2, along(hz) * w)), h - 6, hz === 20 ? "left" : hz === TOP_HZ ? "right" : "center");
      });
      for (let db = top - 20; db > bottom; db -= 20) {
        line([[0, y(db)], [w, y(db)]], colors.border, 1);
        label(`${db} dBV`, 4, y(db) - 4);
      }
      if (!playing) return;
      player?.spectra.forEach((analyser, i) => {
        if (!shown[i]) return;
        const bins = new Float32Array(analyser.frequencyBinCount);
        analyser.getFloatFrequencyData(bins);
        const wide = SAMPLE_RATE / analyser.fftSize;
        const points: [number, number][] = [];
        for (let x = 0; x < w; x++) {
          const [from, to] = [x, x + 1].map((at) => (20 * Math.pow(TOP_HZ / 20, at / w)) / wide);
          let most = bins[Math.round(from)];
          for (let b = Math.ceil(from); b < to; b++) most = Math.max(most, bins[b]);
          points.push([x, y(Number.isFinite(most) ? most : bottom)]);
        }
        line(points, COLOURS[theme][i], 1.5);
      });
      return;
    }

    // Eight divisions tall. Scales grow at once but shrink reluctantly, so the picture holds still.
    kept.current.forEach((trace, i) => {
      const { dc } = measure(trace);
      const peak = trace.reduce((most, v) => Math.max(most, Math.abs(v - dc)), 1e-6);
      const scale = scales.current[i];
      if (peak > scale * 4 || peak < scale * 1.2) scales.current[i] = roundUp(peak / 3.8);
    });
    const visible = [0, 1, 2].filter((i) => shown[i] && (i < 2 || net >= 0));
    const largest = Math.max(...visible.map((i) => scales.current[i]));
    const scale = (i: number) => (together && view === VIEWS[0] ? largest : scales.current[i]);
    for (let d = 1; d < 8; d++) line([[0, (d * h) / 8], [w, (d * h) / 8]], colors.border, d === 4 ? 2 : 1);
    const across = view === VIEWS[0] ? DIVISIONS : 8;
    for (let d = 1; d < across; d++) line([[(d * w) / across, 0], [(d * w) / across, h]], colors.border, d === across / 2 ? 2 : 1);
    const mean = kept.current.map((trace) => measure(trace).dc);
    const y = (i: number, v: number) => h / 2 - ((v - mean[i]) / scale(i)) * (h / 8);

    if (view === VIEWS[1]) {
      const [guitar, output] = kept.current;
      const points: [number, number][] = [];
      for (let k = KEPT - SAMPLE_RATE / 20; k < KEPT; k++) points.push([w / 2 + ((guitar[k] - mean[0]) / scale(0)) * (w / 8), y(1, output[k])]);
      line(points, COLOURS[theme][1], 1.2);
      label(`Guitar in, ${formatValue(scale(0), "V")} a square →`, w - 6, h / 2 + 16, "right");
      label(`↑ Output, ${formatValue(scale(1), "V")} a square`, w / 2 + 6, 14);
      return;
    }
    // Start each sweep where the guitar rises past a third of its height, so a steady note stands still.
    const long = Math.round((SAMPLE_RATE * millis) / 1000);
    const [guitar] = kept.current;
    const rise = guitar.reduce((most, v) => Math.max(most, v), 0) / 3;
    let start = KEPT - long;
    for (let k = start; k > 1; k--) {
      if (guitar[k] >= rise && guitar[k - 1] < rise) {
        start = k;
        break;
      }
    }
    visible.forEach((i) => {
      const trace = kept.current[i];
      line(Array.from({ length: long }, (_, k) => [(k * w) / (long - 1), y(i, trace[start + k])]), COLOURS[theme][i], 1.8);
    });
    label(`${formatValue(millis / 1000 / DIVISIONS, "s")} a square`, w - 6, h - 6, "right");
  };

  React.useEffect(() => {
    if (!player || !running || frozen) return;
    let tick = 0;
    player.onTraces = (traces) => {
      traces.forEach((trace, i) => {
        kept.current[i].copyWithin(0, trace.length);
        kept.current[i].set(trace, KEPT - trace.length);
      });
      draw.current();
      // The numbers a few times a second, or they can't be read.
      if (tick++ % 6 === 0) setLevels(kept.current.map((t) => measure(t.subarray(KEPT / 2))));
    };
    return () => {
      player.onTraces = () => {};
    };
  }, [player, running, frozen]);
  React.useEffect(() => draw.current());
  React.useEffect(() => {
    const redraw = () => draw.current();
    window.addEventListener("resize", redraw);
    return () => window.removeEventListener("resize", redraw);
  }, []);

  const gain = levels.length && levels[0].rms > 1e-6 ? 20 * Math.log10(Math.max(1e-6, levels[1].rms) / levels[0].rms) : null;
  const lines = view === VIEWS[1] ? [] : view === "Spectrum" ? [0, 1] : [0, 1, 2];
  return (
    <>
      <canvas ref={canvas} role="img" aria-label={`${view} of the guitar and the output`} />
      <footer>
        {lines.map((i) => (
          <label key={i}>
            <input type="checkbox" checked={shown[i]} onChange={(e) => setShown(shown.map((s, k) => (k === i ? e.target.checked : s)))} />
            <i style={{ background: COLOURS[theme][i] }} />
            {NAMES[i]}
            {view === VIEWS[0] && running && levels[i] && (i < 2 || net >= 0) && (
              <span>
                {formatValue(levels[i].swing, "V")} top to bottom, {formatValue(scales.current[i] || 1, "V")} a square{i === 2 && `, sitting at ${formatValue(Math.abs(levels[i].dc) < 1e-4 ? 0 : levels[i].dc, "V")}`}
              </span>
            )}
          </label>
        ))}
        {playing && gain !== null && <span>Output is {Math.abs(gain) < 0.5 ? "as loud as" : `${Math.abs(gain).toFixed(1)} dB ${gain > 0 ? "louder" : "quieter"} than`} the guitar</span>}
      </footer>
      <footer>
        {view === VIEWS[0] && (
          <>
            <label>
              Probe on
              <select value={part ? probe.part : ""} onChange={(e) => setProbe({ part: e.target.value, pin: 0 })}>
                <option value="">Nothing</option>
                {parts.map((p) => (
                  <option key={p.id} value={p.id}>{p.name ? `${p.id} (${p.name})` : p.id}</option>
                ))}
              </select>
            </label>
            {part && (
              <select aria-label="Pin to probe" value={probe.pin} onChange={(e) => setProbe({ ...probe, pin: Number(e.target.value) })}>
                {part.nets.map((_, pin) => (
                  <option key={pin} value={pin}>{isChip(part.kind) ? pinName(part, pin) : KINDS[part.kind].pins[pin]}</option>
                ))}
              </select>
            )}
            <label>
              Across
              <select value={millis} onChange={(e) => setMillis(Number(e.target.value))}>
                {[5, 10, 20, 50, 100, 200].map((ms) => (
                  <option key={ms} value={ms}>{ms} ms</option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} />
              Same scale
            </label>
          </>
        )}
        {view !== "Spectrum" && <Quiet theme={theme} type="button" aria-pressed={frozen} onClick={() => setFrozen(!frozen)}>Freeze</Quiet>}
        <p>
          {idling && view === VIEWS[0]
            ? "Running with no guitar. Click a part to see it on the probe, or press Play to add the guitar."
            : !playing
            ? "Press Play to see the signal. A test tone, in the guitar menu, gives the clearest picture."
            : view === VIEWS[0]
            ? "Click a part on the board to move the probe to it."
            : view === VIEWS[1]
            ? "What comes out for each voltage going in. A straight line is clean, flat ends are clipping, and a loop is a filter's delay."
            : "What's in the sound, low to high. Orange above blue is what the pedal adds."}
        </p>
      </footer>
    </>
  );
};

interface Curve {
  name: string;
  points: Point[];
}
const [WIDE, TALL, SMALL, LEFT, GAP] = [1000, 340, 110, 52, 42];

/** Runs jobs a few at a time. Call what it returns to stop. */
function runJobs(jobs: Job[], onResult: (result: Result, job: number) => void, onError: () => void): () => void {
  let next = 0;
  const workers = Array.from({ length: Math.min(jobs.length, 4, Math.max(1, (navigator.hardwareConcurrency || 2) - 2)) }, () => new Worker(new URL("./measure.worker.ts", import.meta.url)));
  workers.forEach((worker) => {
    let mine = -1;
    const take = () => {
      mine = next++;
      if (mine < jobs.length) worker.postMessage(jobs[mine]);
      else worker.terminate();
    };
    worker.onmessage = (e: MessageEvent<Result>) => {
      onResult(e.data, mine);
      take();
    };
    worker.onerror = onError;
    take();
  });
  return () => workers.forEach((w) => w.terminate());
}

/** The graph for the box: measured with steady tones on this pedal alone, again after every change. */
const Response: React.FC<{ name: string; netlist: Netlist; level: number; moves: boolean; amps: number | null }> = ({ name, netlist, level, moves, amps }) => {
  const { theme } = useTheme();
  const colors = getColors(theme);
  const svg = React.useRef<SVGSVGElement>(null);
  const [knob, setKnob] = React.useState("");
  const [curves, setCurves] = React.useState<Curve[]>([]);
  const [specs, setSpecs] = React.useState<Specs | null>(null);
  const [state, setState] = React.useState<"busy" | "done" | "failed">("busy");
  const [at, setAt] = React.useState<number | null>(null);
  const knobs = netlist.parts.filter((p) => p.kind === "POT" && !firstHalf(p, netlist.parts));
  const turning = knobs.find((p) => p.id === knob);
  const complete = netlist.parts.some((p) => p.kind === "IN") && netlist.parts.some((p) => p.kind === "OUT");

  React.useEffect(() => {
    if (!complete) return;
    let stop = () => {};
    setState("busy");
    // Wait for a knob to stop turning.
    const wait = setTimeout(() => {
      const turned = (pos: number): Netlist => ({ ...netlist, parts: netlist.parts.map((p) => (p.id === knob || firstHalf(p, netlist.parts)?.id === knob ? { ...p, pos } : p)) });
      const label = netlist.parts.find((p) => p.id === knob)?.name || knob;
      const lines = knob
        ? [["fully down", 0], ["halfway", 0.5], ["fully up", 1]].map(([text, pos]) => ({ name: `${label} ${text}`, netlist: turned(Number(pos)), volts: QUIET }))
        : [{ name: "Quiet, nothing clipping", netlist, volts: QUIET }, { name: `As played, ${formatValue(level, "V")}`, netlist, volts: level }];
      const halves = [FREQUENCIES.filter((hz) => hz < 300), FREQUENCIES.filter((hz) => hz >= 300)];
      const jobs: Job[] = [...lines.flatMap((l) => halves.map((half) => ({ netlist: l.netlist, tones: half.map((hz) => ({ hz, volts: l.volts })) }))), { netlist }];
      const results: Result[] = [];
      stop = runJobs(jobs, (result, j) => {
        results[j] = result;
        if (Object.keys(results).length < jobs.length) return;
        setCurves(lines.map((l, i) => ({ name: l.name, points: [...results[2 * i].points!, ...results[2 * i + 1].points!] })));
        setSpecs(results[jobs.length - 1].specs!);
        setState("done");
      }, () => setState("failed"));
    }, 400);
    return () => {
      clearTimeout(wait);
      stop();
    };
  }, [netlist, knob, level, complete]);

  if (!complete) return <p>A frequency response needs an input and an output jack on the board.</p>;
  const all = curves.flatMap((c) => c.points.map(decibels));
  const top = Math.ceil((Math.max(...all, -60) + 1) / 10) * 10;
  const bottom = Math.max(top - 80, Math.min(top - 30, Math.floor(Math.min(...all, 100) / 10) * 10));
  const x = (hz: number) => LEFT + along(hz) * (WIDE - LEFT - 14);
  const y = (db: number) => GAP + ((top - Math.max(bottom, Math.min(top, db))) / (top - bottom)) * TALL;
  const loud = knob ? undefined : curves[1];
  const most = loud ? Math.max(0.1, ...loud.points.map((p) => p.added ?? 0)) : 1;
  const ceiling = roundUp(most);
  const under = GAP + TALL + 46;
  const percent = (share: number) => under + SMALL * (1 - Math.min(1, share / ceiling));
  const height = (loud ? under + SMALL : GAP + TALL) + 26;
  const path = (points: Point[], to: (p: Point) => number) => points.map((p, i) => `${i ? "L" : "M"}${x(p.hz).toFixed(1)} ${to(p).toFixed(1)}`).join("");
  const Text: React.FC<{ x: number; y: number; anchor?: "start" | "middle" | "end"; strong?: boolean; children: React.ReactNode }> = ({ x: tx, y: ty, anchor = "start", strong, children }) => (
    <text x={tx} y={ty} textAnchor={anchor} fill={strong ? colors.text : colors.textMuted} style={{ fontFamily: "sans-serif", fontSize: 13 }}>{children}</text>
  );
  const summary = curves.length ? band(curves[0].points) : null;
  const found: [string, string][] = [
    ...(summary && !knob
      ? ([
          ["Loudest at", `${hertz(summary.peak.hz)}, ${decibels(summary.peak).toFixed(1)} dB`],
          ["Within 3 dB of that", `${hertz(summary.low)} to ${hertz(summary.high)}`],
        ] as [string, string][])
      : []),
    ...(specs?.input ? [["Input impedance", specs.input > 2e7 ? "over 20 MΩ" : formatValue(Number(specs.input.toPrecision(2)), "Ω")] as [string, string]] : []),
    ...(specs?.output ? [["Output impedance", formatValue(Number(specs.output.toPrecision(2)), "Ω")] as [string, string]] : []),
    ...(specs ? [["Starts to distort (1%)", specs.distorts ? `${formatValue(Number(specs.distorts.toPrecision(2)), "V")} of guitar` : "Not below 3 V"] as [string, string]] : []),
    ...(amps ? [[netlist.parts.some((p) => isChip(p.kind)) ? "Current draw, plus what the chips use" : "Current draw", formatValue(amps, "A")] as [string, string]] : []),
  ];

  const picture = () => {
    const el = svg.current!;
    const image = new Image();
    image.onload = () => {
      const sheet = document.createElement("canvas");
      [sheet.width, sheet.height] = [WIDE * 2, height * 2];
      sheet.getContext("2d")!.drawImage(image, 0, 0, WIDE * 2, height * 2);
      sheet.toBlob((blob) => blob && saveFile({ name }, "frequency response.png", blob));
    };
    const copy = el.cloneNode(true) as SVGSVGElement;
    copy.setAttribute("width", String(WIDE * 2));
    copy.setAttribute("height", String(height * 2));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  };
  const table = () => {
    const rows = [["Frequency (Hz)", ...curves.map((c) => `${c.name} (dB)`), ...(loud ? ["Harmonics as played (%)"] : [])]];
    curves[0].points.forEach((p, i) => rows.push([p.hz.toFixed(1), ...curves.map((c) => decibels(c.points[i]).toFixed(2)), ...(loud ? [loud.points[i].added === null ? "" : (loud.points[i].added! * 100).toFixed(2)] : [])]));
    saveFile({ name }, "frequency response.csv", csvBlob(rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\r\n")));
  };
  const near = at === null || !curves.length ? null : curves[0].points.reduce((best, p, i) => (Math.abs(x(p.hz) - at) < Math.abs(x(curves[0].points[best].hz) - at) ? i : best), 0);

  return (
    <>
      <header>
        <label>
          Compare
          <select value={turning ? knob : ""} onChange={(e) => setKnob(e.target.value)}>
            <option value="">Quiet and as played</option>
            {knobs.map((p) => (
              <option key={p.id} value={p.id}>{p.name || p.id}: down, halfway, up</option>
            ))}
          </select>
        </label>
        <Quiet theme={theme} type="button" disabled={state !== "done"} onClick={picture}>Download picture</Quiet>
        <Quiet theme={theme} type="button" disabled={state !== "done"} onClick={table}>Download CSV</Quiet>
        <p role="status">{state === "busy" ? "Measuring…" : state === "failed" ? "The measurement failed. Change something to try again." : ""}</p>
      </header>
      {curves.length > 0 && (
        <svg
          ref={svg}
          viewBox={`0 0 ${WIDE} ${height}`}
          role="img"
          aria-label={`Frequency response of ${name}`}
          opacity={state === "done" ? 1 : 0.5}
          onPointerMove={(e) => setAt(((e.clientX - svg.current!.getBoundingClientRect().left) / svg.current!.clientWidth) * WIDE)}
          onPointerLeave={() => setAt(null)}
        >
          <rect width={WIDE} height={height} fill={colors.surface} />
          <Text x={LEFT} y={20} strong>{name} (simulated)</Text>
          {curves.map((c, i) => (
            <g key={c.name}>
              <rect x={WIDE - 14 - (curves.length - i) * 225} y={10} width={12} height={12} rx={2} fill={COLOURS[theme][i]} />
              <Text x={WIDE + 4 - (curves.length - i) * 225} y={20} strong>{near === null ? c.name : `${decibels(c.points[near]).toFixed(1)} dB at ${hertz(c.points[near].hz)}`}</Text>
            </g>
          ))}
          {HZ_MARKS.map((hz) => (
            <g key={hz}>
              <line x1={x(hz)} x2={x(hz)} y1={GAP} y2={GAP + TALL} stroke={colors.border} />
              {loud && <line x1={x(hz)} x2={x(hz)} y1={under} y2={under + SMALL} stroke={colors.border} />}
              <Text x={x(hz)} y={height - 8} anchor={hz === TOP_HZ ? "end" : "middle"}>{hertz(hz)}</Text>
            </g>
          ))}
          {Array.from({ length: (top - bottom) / 10 + 1 }, (_, i) => top - i * 10).map((db) => (
            <g key={db}>
              <line x1={LEFT} x2={WIDE - 14} y1={y(db)} y2={y(db)} stroke={colors.border} strokeWidth={db === 0 ? 2 : 1} />
              <Text x={LEFT - 6} y={y(db) + 4} anchor="end">{db} dB</Text>
            </g>
          ))}
          {curves.map((c, i) => <path key={c.name} d={path(c.points, (p) => y(decibels(p)))} fill="none" stroke={COLOURS[theme][i]} strokeWidth={2} strokeLinejoin="round" />)}
          {loud && (
            <>
              <Text x={LEFT} y={under - 8} strong>Harmonics added, as played{near !== null && loud.points[near].added !== null ? `: ${(loud.points[near].added! * 100).toFixed(1)}%` : ""}</Text>
              {[0, 0.5, 1].map((s) => (
                <g key={s}>
                  <line x1={LEFT} x2={WIDE - 14} y1={percent(s * ceiling)} y2={percent(s * ceiling)} stroke={colors.border} />
                  <Text x={LEFT - 6} y={percent(s * ceiling) + 4} anchor="end">{Number((s * ceiling * 100).toPrecision(2))}%</Text>
                </g>
              ))}
              <path d={path(loud.points.filter((p) => p.added !== null), (p) => percent(p.added!))} fill="none" stroke={COLOURS[theme][1]} strokeWidth={2} strokeLinejoin="round" />
            </>
          )}
          {near !== null && <line x1={x(curves[0].points[near].hz)} x2={x(curves[0].points[near].hz)} y1={GAP} y2={height - 26} stroke={colors.textMuted} />}
        </svg>
      )}
      {found.length > 0 && (
        <dl style={{ opacity: state === "done" ? 1 : 0.5 }}>
          {found.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p>
        {moves && "This effect moves, so the curve is smeared by its sweep: read it as a rough guide. "}
        Estimated from the simulation, for this pedal alone and without the amp speaker. 0 dB is as loud as the guitar. Real parts vary by a few percent, so measure a built one before publishing figures.
      </p>
    </>
  );
};

export const Monitor: React.FC<{ player: PedalPlayer | null; playing: boolean; idling: boolean; name: string; netlist: Netlist; selected: string | null; level: number; moves: boolean; amps: number | null }> = ({ player, playing, idling, name, netlist, selected, level, moves, amps }) => {
  const { theme } = useTheme();
  const [view, setView] = React.useState(VIEWS[0]);
  return (
    <Box theme={theme} aria-label="Monitor">
      <header>
        <h2>Monitor</h2>
        <Selector theme={theme} options={VIEWS} selectedOption={view} onSelect={setView} />
      </header>
      {view === VIEWS[3] ? <Response name={name} netlist={netlist} level={level} moves={moves} amps={amps} /> : <Live view={view} player={player} playing={playing} idling={idling} netlist={netlist} selected={selected} />}
    </Box>
  );
};
