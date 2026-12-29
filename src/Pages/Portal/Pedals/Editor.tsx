import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import type { Part } from "./parts";
import { MEMORY, compile } from "./sketch";
import { EXAMPLES, STARTER } from "./sketches";
import { ActionButton } from "../IndexList";
import { Quiet, control } from "./styles";

const Box = styled.section<ThemedElementProps>`
  min-width: 0;
  margin-top: ${designTokens.spacing.lg};
  font-size: ${designTokens.fontSize.sm};

  header,
  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${designTokens.spacing.sm} ${designTokens.spacing.md};
  }
  h2 {
    margin: 0;
    font-size: ${designTokens.fontSize.md};
  }
  select {
    ${control}
  }
  textarea {
    ${control}
    display: block;
    width: 100%;
    box-sizing: border-box;
    margin: ${designTokens.spacing.sm} 0;
    resize: vertical;
    white-space: pre;
    overflow-x: auto;
    tab-size: 2;
    font: ${designTokens.fontSize.sm}/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  p {
    margin: 0;
  }
  p[data-wrong] {
    color: ${({ theme }) => getColors(theme).danger};
  }
`;

/** The program an Arduino on the board runs, to change and load again. */
const Editor: React.FC<{
  part: Part;
  /** What went wrong while it ran. */
  fault?: string;
  onUpload: (code: string) => void;
}> = ({ part, fault, onUpload }) => {
  const { theme } = useTheme();
  const loaded = part.code ?? STARTER;
  const [draft, setDraft] = React.useState(loaded);
  // The assistant, a lesson or Undo can load another.
  React.useEffect(() => setDraft(loaded), [loaded]);
  const checked = React.useMemo(() => {
    try {
      return { bytes: compile(draft).bytes };
    } catch (e) {
      return { wrong: (e as Error).message };
    }
  }, [draft]);
  const changed = draft !== loaded;
  const wrong = checked.wrong ?? (changed ? undefined : fault);
  return (
    <Box theme={theme} aria-label={`Sketch on ${part.id}`}>
      <header>
        <h2>Sketch on {part.id}</h2>
        <select value="" aria-label="Start from an example" onChange={(e) => setDraft(EXAMPLES[Number(e.target.value)][1])}>
          <option value="" disabled>Examples…</option>
          {EXAMPLES.map(([name], i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </header>
      <textarea
        aria-label={`Code for ${part.id}`}
        aria-invalid={!!wrong}
        value={draft}
        maxLength={8000}
        rows={Math.min(28, Math.max(10, draft.split("\n").length + 1))}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        onChange={(e) => setDraft(e.target.value)}
      />
      <footer>
        <ActionButton theme={theme} type="button" $solid disabled={!changed || !!checked.wrong} onClick={() => onUpload(draft)}>Upload</ActionButton>
        {changed && <Quiet theme={theme} type="button" onClick={() => setDraft(loaded)}>Cancel</Quiet>}
        <p role="status" data-wrong={wrong ? "" : undefined}>
          {wrong ?? `${changed ? "Not uploaded yet" : "Running"}. Uses ${checked.bytes!.toLocaleString()} of ${MEMORY.toLocaleString()} bytes of memory.`}
        </p>
      </footer>
    </Box>
  );
};

export default Editor;
