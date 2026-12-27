import styled, { css } from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { ThemedElementProps } from "../../../Utils/Theme/types";

/** Compact boxed inputs, selects and buttons for the bench. */
export const control = css<ThemedElementProps>`
  font: inherit;
  font-size: ${designTokens.fontSize.sm};
  min-width: 0;
  padding: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
  color: ${({ theme }) => getColors(theme).text};
  background: ${({ theme }) => getColors(theme).surface};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.sm};

  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 1px;
  }
`;

/** An everyday button; the site's red ones are for the main action. */
export const Quiet = styled.button<ThemedElementProps>`
  ${control}
  white-space: nowrap;

  &:enabled {
    cursor: pointer;
  }
  &:enabled:hover,
  &[aria-pressed="true"] {
    color: ${({ theme }) => getColors(theme).primary};
    border-color: currentColor;
  }
  &:disabled {
    opacity: 0.45;
  }
`;
