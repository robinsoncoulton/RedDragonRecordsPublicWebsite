import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { ThemedElementProps } from "../../../Utils/Theme/types";

export const CONSENT =
  "Everyone in the room agreed to being recorded, to having their voices recognised, and to what they said (as text, not audio) being summarised by OpenAI.";

export const Form = styled.form<ThemedElementProps>`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
  gap: ${designTokens.spacing.lg};
  align-items: start;

  select {
    font: inherit;
    color: ${({ theme }) => getColors(theme).text};
    background: ${({ theme }) => getColors(theme).backgroundAccent};
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
    border-radius: ${designTokens.radius.sm};
    padding: ${designTokens.spacing.sm};
    min-width: 0;
  }
`;

export const FullRow = styled.div`
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.md};

  label {
    display: flex;
    gap: ${designTokens.spacing.sm};
    align-items: baseline;
  }
  progress {
    flex: 1 1 10rem;
    min-width: 0;
    accent-color: currentColor;
  }
`;
