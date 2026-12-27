import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { ActionButton, Meta } from "../IndexList";
import type { Step } from "./steps";

const Panel = styled.section<ThemedElementProps>`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: ${designTokens.spacing.sm} ${designTokens.spacing.xl};
  align-items: start;
  margin-bottom: ${designTokens.spacing.lg};
  padding: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  /* Same height for every step, so the board below stays put. */
  min-height: 9.5rem;
  box-sizing: border-box;
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).primary};
  border-radius: ${designTokens.radius.md};
  background: ${({ theme }) => getColors(theme).surface};

  h2 {
    margin: 0 0 ${designTokens.spacing.xs};
    font-size: ${designTokens.fontSize.lg};
  }
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: ${designTokens.spacing.xxs} ${designTokens.spacing.lg};
    margin: 0 0 ${designTokens.spacing.xs};
    padding: 0;
    list-style: none;
  }
  li {
    font-size: ${designTokens.fontSize.sm};
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: ${designTokens.spacing.sm};
  }
  input {
    grid-column: 1 / -1;
    width: 100%;
    accent-color: ${({ theme }) => getColors(theme).primary};
  }
  @media (max-width: 768px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

export const Guide: React.FC<{ steps: Step[]; at: number; onStep: (at: number) => void; onClose: () => void }> = ({ steps, at, onStep, onClose }) => {
  const { theme } = useTheme();
  const step = steps[at];
  const last = at === steps.length - 1;
  return (
    <Panel theme={theme} aria-label="Build guide">
      <div aria-live="polite">
        <Meta theme={theme}>{`Step ${at + 1} of ${steps.length}`}</Meta>
        <h2>{step.title}</h2>
        <ul>
          {step.leads.map((l, i) => (
            <li key={i}>{l.name} → <strong>{l.hole}</strong></li>
          ))}
        </ul>
        {step.note && <Meta theme={theme}>{step.note}</Meta>}
      </div>
      <nav aria-label="Steps">
        <ActionButton theme={theme} type="button" disabled={at === 0} onClick={() => onStep(at - 1)}>Back</ActionButton>
        <ActionButton theme={theme} type="button" $solid onClick={() => (last ? onClose() : onStep(at + 1))}>{last ? "Done" : "Next"}</ActionButton>
        {!last && <ActionButton theme={theme} type="button" onClick={onClose}>Close guide</ActionButton>}
      </nav>
      <input type="range" aria-label="Jump to step" min={0} max={steps.length - 1} value={at} onChange={(e) => onStep(Number(e.target.value))} />
    </Panel>
  );
};
