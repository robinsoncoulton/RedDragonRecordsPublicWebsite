import React from "react";
import styled from "styled-components";
import type { SavedPedal } from "../../../Api/portal";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { Chassis } from "./Chassis";
import { Menu } from "./Menu";
import type { Part, Plugged } from "./parts";
import { EFFECTS } from "./presets";
import { FindPedal, cannotPlug, returnOf, turned } from "./rig";
import { Quiet, control } from "./styles";

/** The server's limit. */
const MOST = 8;

const Rows = styled.section<ThemedElementProps>`
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.sm} ${designTokens.spacing.xl};
  margin-bottom: ${designTokens.spacing.md};
  font-size: ${designTokens.fontSize.sm};

  > div,
  ol {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${designTokens.spacing.sm};
    margin: 0;
    padding: 0;
    list-style: none;
  }
  span {
    color: ${({ theme }) => getColors(theme).textMuted};
  }
  strong {
    padding: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
    font-size: ${designTokens.fontSize.sm};
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).primary};
    border-radius: ${designTokens.radius.sm};
  }
  nav {
    display: flex;
    gap: ${designTokens.spacing.xs};
  }
`;

/** Its list drops down at full width, but it only takes the room of a small button. */
const Add = styled.select<ThemedElementProps>`
  ${control}
  width: 6rem;
  color: ${({ theme }) => getColors(theme).textMuted};
  border-style: dashed;
  cursor: pointer;
`;

/** The example pedals by effect, for a list to choose from. */
export const EXAMPLES = EFFECTS.map(([effect, names]) => (
  <optgroup key={effect} label={effect}>
    {names.map((name) => (
      <option key={name} value={`preset:${name}`}>{name}</option>
    ))}
  </optgroup>
));

const Chain: React.FC<{
  from: string;
  to: string;
  pedals: Plugged[];
  saved: SavedPedal[];
  find: FindPedal;
  onChange: (pedals: Plugged[], sweeping?: boolean) => void;
}> = ({ from, to, pedals, saved, find, onChange }) => {
  const { theme } = useTheme();
  const swapped = (i: number) => pedals.map((p, j) => (j === i ? pedals[i + 1] : j === i + 1 ? pedals[i] : p));
  return (
    <>
      <ol aria-label={`Pedals from ${from} to ${to}`}>
        {pedals.map((plugged, i) => {
          const pedal = find(plugged.from);
          const problem = cannotPlug(pedal);
          const name = pedal?.name ?? "Missing pedal";
          return (
            <li key={i}>
              <Menu label={problem ? `⚠ ${name}` : name}>
                {problem && <p>{problem} It's being skipped.</p>}
                {pedal && (
                  <Chassis
                    title={name}
                    parts={turned(pedal, plugged).parts}
                    onChange={(id, { pos }) => onChange(pedals.map((p, j) => (j === i ? { ...p, knobs: { ...p.knobs, [id]: pos! } } : p)), true)}
                  />
                )}
                <nav aria-label={name}>
                  <Quiet theme={theme} type="button" aria-label={`Move ${name} earlier`} disabled={i === 0} onClick={() => onChange(swapped(i - 1))}>←</Quiet>
                  <Quiet theme={theme} type="button" aria-label={`Move ${name} later`} disabled={i === pedals.length - 1} onClick={() => onChange(swapped(i))}>→</Quiet>
                  <Quiet theme={theme} type="button" aria-label={`Unplug ${name}`} onClick={() => onChange(pedals.filter((_, j) => j !== i))}>Unplug</Quiet>
                </nav>
              </Menu>
            </li>
          );
        })}
      </ol>
      {pedals.length < MOST && (
        <Add theme={theme} aria-label={`Add a pedal between ${from} and ${to}`} value="" onChange={(e) => onChange([...pedals, { from: e.target.value }])}>
          <option value="">+ Pedal</option>
          {saved.length > 0 && (
            <optgroup label="Saved">
              {saved.map((s) => (
                <option key={s.id} value={`saved:${s.id}`}>{s.name}</option>
              ))}
            </optgroup>
          )}
          {EXAMPLES}
        </Add>
      )}
    </>
  );
};

/** The other pedals: before and after the one on the board, and between its sends and returns. */
export const Pedalboard: React.FC<{
  parts: Part[];
  saved: SavedPedal[];
  find: FindPedal;
  onChange: (id: string, patch: Partial<Part>, sweeping?: boolean) => void;
}> = ({ parts, saved, find, onChange }) => {
  const { theme } = useTheme();
  const input = parts.find((p) => p.kind === "IN");
  const output = parts.find((p) => p.kind === "OUT");
  const chain = (jack: Part, from: string, to: string) => (
    <Chain key={jack.id} from={from} to={to} pedals={jack.pedals ?? []} saved={saved} find={find} onChange={(pedals, sweeping) => onChange(jack.id, { pedals }, sweeping)} />
  );
  return (
    <Rows theme={theme} aria-label="Signal chain">
      <div>
        <span>Guitar →</span>
        {input && chain(input, "Guitar", "this pedal")}
        <span>→</span>
        <strong>This pedal</strong>
        <span>→</span>
        {output && chain(output, "This pedal", "amp")}
        <span>→ Amp</span>
      </div>
      {parts.filter((p) => p.kind === "SEND").map((p) => (
        <div key={p.id}>
          <span>{p.id} →</span>
          {parts.some((r) => r.id === returnOf(p)) ? <>{chain(p, p.id, returnOf(p))}<span>→ {returnOf(p)}</span></> : <span>needs a Return: add one to the board.</span>}
        </div>
      ))}
    </Rows>
  );
};
