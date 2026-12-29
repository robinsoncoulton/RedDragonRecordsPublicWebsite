import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { nearestStock } from "./parts";
import { control } from "./styles";
import { SUMS, Worked, answer, asJavaScript, filled, missing, read, show } from "./sums";

const Card = styled.div<ThemedElementProps>`
  margin: 0 0 ${designTokens.spacing.sm};
  padding: ${designTokens.spacing.sm} ${designTokens.spacing.md};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.sm};
  font-size: ${designTokens.fontSize.sm};

  h4 {
    margin: 0 0 ${designTokens.spacing.xs};
    font-size: ${designTokens.fontSize.sm};
  }
  div {
    display: flex;
    flex-wrap: wrap;
    gap: ${designTokens.spacing.sm} ${designTokens.spacing.md};
    margin: ${designTokens.spacing.sm} 0;
  }
  label {
    display: grid;
    gap: ${designTokens.spacing.xxs};
  }
  input {
    ${control}
    width: 7.5rem;
    box-sizing: border-box;
  }
  input[aria-invalid="true"] {
    border-color: ${({ theme }) => getColors(theme).danger};
  }
  span {
    font-size: ${designTokens.fontSize.sm};
  }
  small {
    font-size: ${designTokens.fontSize.xs};
    color: ${({ theme }) => getColors(theme).textMuted};
  }
  small b {
    font-size: inherit;
    color: ${({ theme }) => getColors(theme).primary};
  }
  summary {
    font-size: ${designTokens.fontSize.xs};
  }
  pre {
    margin: ${designTokens.spacing.xs} 0 0;
    padding: ${designTokens.spacing.sm};
    overflow-x: auto;
    font: ${designTokens.fontSize.xs}/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    border-radius: ${designTokens.radius.sm};
    background: ${({ theme }) => getColors(theme).textMuted}1f;
  }
  output {
    display: block;
    margin-bottom: ${designTokens.spacing.xs};
    font-size: ${designTokens.fontSize.sm};
    font-variant-numeric: tabular-nums;
  }
  p {
    margin: 0;
    font-size: ${designTokens.fontSize.xs};
    color: ${({ theme }) => getColors(theme).textMuted};
  }
`;

/** One formula, with this lesson's numbers to change. Any of its values can be the one worked out. */
export const Calculator: React.FC<{
  worked: Worked;
  /** Called with the parts the value being edited stands for, and with none when it's left. */
  onPoint?: (parts: string[]) => void;
}> = ({ worked, onPoint }) => {
  const { theme } = useTheme();
  const [editing, setEditing] = React.useState<string | null>(null);
  const pointing = editing && worked.parts?.[editing];
  React.useEffect(() => {
    if (!pointing || !onPoint) return;
    onPoint(pointing.split(" "));
    return () => onPoint([]);
  }, [pointing, onPoint]);
  /** What a value is, and which parts have it. */
  const about = (name: string) => (
    <small>
      {SUMS[worked.sum].vars[name].about}
      {worked.parts?.[name] && <>{" · "}<b>{worked.parts[name].replace(/ /g, ", ")}</b></>}
    </small>
  );
  const sum = SUMS[worked.sum];
  const names = Object.keys(sum.vars);
  const [wanted, setWanted] = React.useState(() => missing(worked));
  const [typed, setTyped] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(Object.keys(worked.with).map((name) => [name, show(worked.with[name], sum.vars[name].unit)]))
  );
  const values: Record<string, number> = {};
  const wrong = names.filter((name) => {
    if (name === wanted) return false;
    const value = read(typed[name], sum.vars[name].unit);
    if (value === null) return true;
    values[name] = value;
    return false;
  });
  const { unit } = sum.vars[wanted];
  const value = wrong.length ? NaN : sum.forms[wanted][1](values);
  const possible = Number.isFinite(value) && (unit === "dB" || value > 0);
  const buy = possible && (unit === "Ω" || unit === "F") && worked.sum !== "reactance" ? nearestStock(value) : null;

  return (
    <Card theme={theme} role="group" aria-label={sum.title}>
      <h4>{sum.title}</h4>
      <label>
        <span>
          Work out{" "}
          <select
            value={wanted}
            onFocus={() => setEditing(wanted)}
            onBlur={() => setEditing(null)}
            onChange={(e) => {
              // What was just worked out becomes a number to change.
              if (possible) setTyped({ ...typed, [wanted]: show(value, unit) });
              else setTyped({ ...typed, [wanted]: typed[wanted] ?? "" });
              setWanted(e.target.value);
              setEditing(e.target.value);
            }}
          >
            {names.map((name) => <option key={name}>{name}</option>)}
          </select>
          {` = ${sum.forms[wanted][0]}`}
        </span>
        {about(wanted)}
      </label>
      <div>
        {names.filter((name) => name !== wanted).map((name) => (
          <label key={name}>
            <span>{name} {about(name)}</span>
            <input value={typed[name]} aria-invalid={wrong.includes(name)} onFocus={() => setEditing(name)} onBlur={() => setEditing(null)} onChange={(e) => setTyped({ ...typed, [name]: e.target.value })} />
          </label>
        ))}
      </div>
      <output>
        {wrong.length ? (
          `Type ${wrong.join(" and ")} like 4.7k, 100n or 0.3.`
        ) : possible ? (
          <>
            {`= ${filled(sum, wanted, values)} = `}
            <b>{answer(value, unit)}</b>
            {buy !== null && show(buy, unit) !== show(value, unit) && ` · nearest you can buy: ${show(buy, unit)}`}
          </>
        ) : (
          "No value can do that with these numbers."
        )}
      </output>
      <p>{worked.note}</p>
      {possible && (
        <details>
          <summary>As JavaScript</summary>
          <pre tabIndex={0}>{asJavaScript(worked, wanted, values)}</pre>
        </details>
      )}
    </Card>
  );
};
