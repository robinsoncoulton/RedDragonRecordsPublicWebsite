import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { Meta } from "../IndexList";
import { isFree, parseHole } from "./netlist";
import type { Problem } from "./check";
import type { Section } from "./sections";
import { SHEETS } from "./library";
import { Circuit, KINDS, MODELS, Part, aboutModel, formatValue, groupOf, parseValue, pinInfo, pinOrder, stockSteps, stockValue } from "./parts";
import { Quiet, control } from "./styles";

/** `sweeping`: one of many small changes from a drag, undone together. */
type Change = (id: string, patch: Partial<Part>, sweeping?: boolean) => void;

const Fields = styled.div<ThemedElementProps>`
  display: grid;
  gap: ${designTokens.spacing.sm};
  font-size: ${designTokens.fontSize.sm};

  details,
  summary {
    font-size: ${designTokens.fontSize.sm};
  }
  summary {
    cursor: pointer;
  }
  details > div {
    margin-top: ${designTokens.spacing.sm};
  }
  nav {
    display: flex;
    gap: ${designTokens.spacing.sm};
  }

  h2 {
    margin: 0;
    font-size: ${designTokens.fontSize.md};
  }
  label {
    display: grid;
    grid-template-columns: 5.5rem minmax(0, 1fr);
    align-items: center;
    gap: ${designTokens.spacing.sm};
  }
  input:not([type="range"]),
  select {
    ${control}
    width: 100%;
    box-sizing: border-box;
  }
  input[aria-invalid="true"] {
    border-color: ${({ theme }) => getColors(theme).danger};
  }
  ul {
    display: grid;
    gap: ${designTokens.spacing.xs};
    margin: ${designTokens.spacing.xs} 0 0;
    padding: 0;
    list-style: none;
  }
  > p {
    margin: 0;
  }
  div > p {
    margin: ${designTokens.spacing.xxs} 0 0;
    font-size: ${designTokens.fontSize.xs};
    color: ${({ theme }) => getColors(theme).textMuted};
  }
  p strong {
    font-size: inherit;
    color: ${({ theme }) => getColors(theme).text};
  }
  li button {
    width: 100%;
    padding: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
    font: inherit;
    font-size: ${designTokens.fontSize.xs};
    text-align: left;
    color: inherit;
    background: none;
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).danger};
    border-radius: ${designTokens.radius.sm};
  }
  li button:enabled {
    cursor: pointer;
  }
  input[type="range"] {
    width: 100%;
    accent-color: ${({ theme }) => getColors(theme).primary};
  }
`;

/** A text box that only passes on what `parse` accepts; anything else is marked and put back on leaving. */
function Checked<T>({ text, parse, onAccept, label, title }: { title?: string; text: string; parse: (t: string) => T | null; onAccept: (value: T) => void; label: string }) {
  const [draft, setDraft] = React.useState(text);
  React.useEffect(() => setDraft(text), [text]);
  const commit = () => {
    const value = parse(draft);
    if (value === null || draft === text) setDraft(text);
    else onAccept(value);
  };
  return (
    <label>
      {label}
      <input
        value={draft}
        title={title}
        aria-invalid={parse(draft) === null}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
    </label>
  );
}

const SwitchSelect: React.FC<{ part: Part; onChange: Change }> = ({ part, onChange }) => (
  <select value={part.pos ? 1 : 0} onChange={(e) => onChange(part.id, { pos: Number(e.target.value) })}>
    <option value={0}>1 – common</option>
    <option value={1}>common – 3</option>
  </select>
);

const Turn: React.FC<{ part: Part; onChange: Change }> = ({ part, onChange }) => (
  <input type="range" min={0} max={1} step={0.01} value={part.pos ?? 0.5} onChange={(e) => onChange(part.id, { pos: Number(e.target.value) })} />
);

const Scale = styled.div<ThemedElementProps>`
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  font-variant-numeric: tabular-nums;

  input {
    grid-column: 1 / -1;
  }
  span,
  button {
    font-size: ${designTokens.fontSize.xs};
    color: ${({ theme }) => getColors(theme).textMuted};
  }
  span:last-child {
    text-align: right;
  }
  button {
    padding: ${designTokens.spacing.xxs} ${designTokens.spacing.sm};
    font-family: inherit;
    background: none;
    border: ${designTokens.borderWidth.thin} solid transparent;
    border-radius: ${designTokens.radius.sm};
  }
  button:enabled {
    color: ${({ theme }) => getColors(theme).primary};
    border-color: currentColor;
    cursor: pointer;
  }
`;
/** Two decades each way: a hundredth to a hundred times the original. */
const REACH = 24;

/** Sweeps a part through the values shops stock, with the one it started from in the middle. */
const Sweep: React.FC<{ part: Part; original: number; label: string; onChange: Change }> = ({ part, original, label, onChange }) => {
  const { theme } = useTheme();
  const { unit } = KINDS[part.kind];
  const value = part.value ?? original;
  return (
    <Scale theme={theme}>
      <input
        type="range"
        aria-label={`Sweep ${label.toLowerCase()}`}
        aria-valuetext={formatValue(value, unit)}
        min={-REACH}
        max={REACH}
        value={stockSteps(original, value)}
        onChange={(e) => onChange(part.id, { value: stockValue(original, Number(e.target.value)) }, true)}
      />
      <span>{formatValue(stockValue(original, -REACH), unit)}</span>
      <button type="button" disabled={value === original} aria-label={`Back to ${formatValue(original, unit)}`} onClick={() => onChange(part.id, { value: original })}>
        {value === original ? formatValue(original, unit) : `↺ ${formatValue(original, unit)}`}
      </button>
      <span>{formatValue(stockValue(original, REACH), unit)}</span>
    </Scale>
  );
};

/** The pedal's front panel: every knob and switch in the circuit. */
export const Knobs: React.FC<{ title?: string; parts: Part[]; onChange: Change }> = ({ title = "Knobs", parts, onChange }) => {
  const { theme } = useTheme();
  const controls = parts.filter((p) => p.kind === "POT" || p.kind === "SW");
  if (!controls.length) return null;
  return (
    <Fields theme={theme}>
      <h2>{title}</h2>
      {controls.map((p) => (
        <label key={p.id}>
          {p.name || p.id}
          {p.kind === "POT" ? <Turn part={p} onChange={onChange} /> : <SwitchSelect part={p} onChange={onChange} />}
        </label>
      ))}
    </Fields>
  );
};

/** The stages the pedal is made of. Pointing at one shows it by itself; clicking keeps it that way. */
export const Sections: React.FC<{ sections: Section[]; shown: Section | undefined; pinned: string | null; onPoint: (name: string | null) => void; onPin: (name: string | null) => void }> = ({ sections, shown, pinned, onPoint, onPin }) => {
  const { theme } = useTheme();
  return (
    <Fields theme={theme}>
      <h2>Sections</h2>
      <div style={{ display: "flex", flexWrap: "wrap", gap: designTokens.spacing.xs }} onPointerLeave={() => onPoint(null)}>
        {sections.map(({ name }) => (
          <Quiet key={name} theme={theme} type="button" aria-pressed={pinned === name} onPointerEnter={() => onPoint(name)} onFocus={() => onPoint(name)} onBlur={() => onPoint(null)} onClick={() => onPin(pinned === name ? null : name)}>
            {name}
          </Quiet>
        ))}
      </div>
      {/* Room for the longest, so nothing below moves. */}
      <Meta theme={theme} style={{ minHeight: "6em" }}>
        {shown ? `${shown.about} ${shown.parts.length > 12 ? `${shown.parts.length} parts.` : `${shown.parts.join(", ")}.`}` : "Point at a section to see its parts on their own. Click to keep it."}
      </Meta>
    </Fields>
  );
};

/** What looks wrong with the wiring, each a button that picks out the part. */
export const Checks: React.FC<{ problems: Problem[]; onSelect: (id: string) => void }> = ({ problems, onSelect }) => {
  const { theme } = useTheme();
  return (
    <Fields theme={theme}>
      {problems.length > 0 && <h2>Circuit check</h2>}
      {problems.length ? (
        <ul>
          {problems.map(({ text, part }) => (
            <li key={text}>
              <button type="button" disabled={!part} onClick={() => onSelect(part!)}>{text}</button>
            </li>
          ))}
        </ul>
      ) : (
        <Meta theme={theme}>✓ No wiring mistakes found</Meta>
      )}
    </Fields>
  );
};

/** Models under their headings, in the order the library lists them. */
const ModelOptions: React.FC<{ part: Part }> = ({ part }) => {
  const models = MODELS[part.kind]!;
  const groups = Array.from(new Set(models.map((m) => groupOf(part.kind, m))));
  const options = (group: string) => models.filter((m) => groupOf(part.kind, m) === group).map((m) => <option key={m}>{m}</option>);
  return groups.length === 1 ? <>{options(groups[0])}</> : <>{groups.map((g) => <optgroup key={g} label={g}>{options(g)}</optgroup>)}</>;
};

const VALUE_LABEL: Record<string, string> = { Ω: "Resistance", F: "Capacitance", H: "Inductance", V: "Voltage" };

export const Inspector: React.FC<{
  circuit: Circuit;
  /** The pedal as it was opened, to go back to. */
  opened: Circuit;
  selected: string | null;
  /** What the selected part is doing in this circuit, if that's recognised. */
  job: string | null;
  onSelect: (id: string | null) => void;
  onChange: Change;
  onModel: (id: string, model: string) => void;
  onRemove: (id: string) => void;
}> = ({ circuit, opened, selected, job, onSelect, onChange, onModel, onRemove }) => {
  const { theme } = useTheme();
  const part = circuit.parts.find((p) => p.id === selected);
  const info = part && KINDS[part.kind];
  const original = part && (opened.parts.find((p) => p.id === part.id && p.kind === part.kind)?.value ?? info?.value);
  const order = part ? pinOrder(part) : [];
  const pins = part ? pinInfo(part) : [];
  return (
    <Fields theme={theme}>
      <h2>Part</h2>
      <select aria-label="Selected part" value={selected ?? ""} onChange={(e) => onSelect(e.target.value || null)}>
        <option value="">Choose a part</option>
        {circuit.parts.map((p) => (
          <option key={p.id} value={p.id}>{`${p.id} ${p.name ?? KINDS[p.kind].label}`}</option>
        ))}
      </select>
      {!part && <Meta theme={theme}>Click a part to see what it does here and change it.</Meta>}
      {part && info && (
        <>
          {info.unit && part.value !== undefined && (
            <Checked
              key={`${part.id}:value`}
              label={part.kind === "IN" ? "Pickup" : part.kind === "OUT" || part.kind === "SEND" ? "Load" : part.kind === "RET" ? "Source" : VALUE_LABEL[info.unit]}
              text={formatValue(part.value)}
              title="Type a value like 4.7k or 100n and press Enter"
              parse={parseValue}
              onAccept={(value) => onChange(part.id, { value })}
            />
          )}
          {original !== undefined && ["R", "C", "L", "POT"].includes(part.kind) && (
            <Sweep part={part} original={original} label={VALUE_LABEL[info.unit!]} onChange={onChange} />
          )}
          {MODELS[part.kind] && (
            <label>
              {part.kind === "POT" ? "Taper" : "Type"}
              <select value={part.model} onChange={(e) => onModel(part.id, e.target.value)}>
                <ModelOptions part={part} />
              </select>
            </label>
          )}
          {part.kind !== "WIRE" && job && (
            <p>
              <strong>Here:</strong> {job}
            </p>
          )}
          {aboutModel(part) && <Meta theme={theme}>{aboutModel(part)}</Meta>}
          <Meta theme={theme}>{info.about}</Meta>
          {(part.kind === "POT" || part.kind === "SW") && (
            <>
              <Checked
                key={`${part.id}:name`}
                label="Name"
                text={part.name ?? ""}
                parse={(t: string) => t.trim().slice(0, 30)}
                onAccept={(name) => onChange(part.id, { name })}
              />
              <label>
                Position
                {part.kind === "POT" ? <Turn part={part} onChange={onChange} /> : <SwitchSelect part={part} onChange={onChange} />}
              </label>
            </>
          )}
          {["Q", "J", "M", "U"].includes(part.kind) && (
            <Meta theme={theme}>
              {SHEETS[part.model!] ? (
                <>Pin order checked against <a href={SHEETS[part.model!]} target="_blank" rel="noreferrer">this datasheet</a>. Other makers' can differ.</>
              ) : (
                "Pin order not checked against a datasheet. Look yours up before you solder."
              )}
            </Meta>
          )}
          <details>
          <summary>{part.kind === "U" ? "Pins" : "Legs"} and holes</summary>
          {part.at.map((hole, i) => {
            const { name, about } = pins[order[i]];
            const plain = name === "a" || name === "b";
            return (
              <div key={`${part.id}:${i}`}>
                <Checked
                  label={plain ? `End ${i + 1}` : part.kind === "U" ? `Pin ${i + 1}` : part.kind === "POT" && order[i] !== 1 ? `Lug ${name}` : name}
                  text={hole}
                  parse={(t: string) => {
                    const next = part.at.map((h, j) => (j === i ? t.trim().toLowerCase() : h));
                    return parseHole(next[i]) && isFree(circuit, next, part.id) ? next : null;
                  }}
                  onAccept={(at) => onChange(part.id, { at })}
                />
                {!plain && <p>{part.kind === "U" ? <><strong>{name}</strong> · {about}</> : about}</p>}
              </div>
            );
          })}
          </details>
          <nav aria-label={part.id}>
            {part.at.length > 1 && part.kind !== "WIRE" && part.kind !== "U" && (
              <Quiet theme={theme} type="button" onClick={() => onChange(part.id, { at: [...part.at].reverse() })}>Turn round</Quiet>
            )}
            <Quiet theme={theme} type="button" onClick={() => onRemove(part.id)}>Remove</Quiet>
          </nav>
        </>
      )}
    </Fields>
  );
};
