import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { Circuit, Line, shoppingList, toCsv } from "./parts";
import { Quiet } from "./styles";

/** `what` goes after the pedal's name: "parts.csv". */
export function saveFile(circuit: Pick<Circuit, "name">, what: string, blob: Blob) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = `${circuit.name.replace(/[\\/:*?"<>|]/g, "-").trim() || "Pedal"} ${what}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

// The byte order mark makes Excel read Ω and µ properly.
export const csvBlob = (text: string) => new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" });
const download = (circuit: Circuit, lines: Line[]) => saveFile(circuit, "parts.csv", csvBlob(toCsv(lines)));

const Box = styled.section<ThemedElementProps>`
  min-width: 0;
  font-size: ${designTokens.fontSize.sm};

  header {
    display: flex;
    align-items: center;
    gap: ${designTokens.spacing.lg};
    margin-bottom: ${designTokens.spacing.sm};
  }
  h2 {
    margin: 0;
    font-size: ${designTokens.fontSize.md};
  }
  div {
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    padding: ${designTokens.spacing.xs} ${designTokens.spacing.md} ${designTokens.spacing.xs} 0;
    text-align: left;
    font-size: ${designTokens.fontSize.sm};
    border-bottom: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  }
  td button {
    padding: ${designTokens.spacing.xxs} ${designTokens.spacing.sm};
    margin: 0 ${designTokens.spacing.xs} 0 0;
    font: inherit;
    font-size: ${designTokens.fontSize.sm};
    color: inherit;
    background: none;
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
    border-radius: ${designTokens.radius.sm};
    cursor: pointer;

    &:hover,
    &[aria-pressed="true"] {
      color: ${({ theme }) => getColors(theme).primary};
      border-color: currentColor;
    }
  }
  th {
    color: ${({ theme }) => getColors(theme).textMuted};
  }
`;

export const PartsList: React.FC<{ circuit: Circuit; selected: string | null; onSelect: (id: string) => void }> = React.memo(({ circuit, selected, onSelect }) => {
  const { theme } = useTheme();
  const lines = shoppingList(circuit);
  return (
    <Box theme={theme} aria-label="Parts list">
      <header>
        <h2>Parts list</h2>
        <Quiet theme={theme} type="button" disabled={!lines.length} onClick={() => download(circuit, lines)}>Download CSV</Quiet>
      </header>
      <div>
        <table>
          <thead>
            <tr>
              <th>Quantity</th>
              <th>Part</th>
              <th>Value</th>
              <th>Used for</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={`${l.part} ${l.value}`}>
                <td>{l.quantity}</td>
                <td>{l.part}</td>
                <td>{l.value}</td>
                <td>
                  {l.used &&
                    l.parts.map((p) => (
                      <button key={p.id} type="button" aria-pressed={p.id === selected} title="Show on the board and schematic" onClick={() => onSelect(p.id)}>
                        {p.name ? `${p.id} (${p.name})` : p.id}
                      </button>
                    ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Box>
  );
});
