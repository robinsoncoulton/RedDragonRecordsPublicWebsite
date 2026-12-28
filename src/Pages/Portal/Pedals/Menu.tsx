import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { control } from "./styles";

const Box = styled.details<ThemedElementProps>`
  position: relative;

  > summary {
    ${control}
    max-width: 22rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    list-style: none;
    cursor: pointer;
    user-select: none;

    &::-webkit-details-marker {
      display: none;
    }
    &::after {
      content: " ▾";
    }
    &:hover {
      border-color: ${({ theme }) => getColors(theme).primary};
    }
  }
  /* Closed, a browser may still count it in the page's width. */
  &:not([open]) > div {
    display: none;
  }
  &[open] > summary {
    border-color: ${({ theme }) => getColors(theme).primary};
  }
  > div {
    position: absolute;
    z-index: 20;
    top: calc(100% + ${designTokens.spacing.xs});
    left: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: ${designTokens.spacing.md};
    width: 17rem;
    box-sizing: border-box;
    padding: ${designTokens.spacing.md};
    background: ${({ theme }) => getColors(theme).surface};
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
    border-radius: ${designTokens.radius.md};
    box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.45);
  }
  > div > label {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: ${designTokens.spacing.xs};
  }
  > div select,
  > div input[type="text"] {
    width: 100%;
    max-width: none;
    box-sizing: border-box;
  }
  /* On a phone the panel spans the row it's in, so it can't run off the edge. */
  @media (max-width: 768px) {
    position: static;

    > div {
      top: auto;
      right: 0;
      width: auto;
      margin-top: ${designTokens.spacing.xs};
    }
  }
`;

/** A button that drops down a panel; a click elsewhere or Escape closes it. */
export const Menu: React.FC<{ label: React.ReactNode; children: React.ReactNode }> = ({ label, children }) => {
  const { theme } = useTheme();
  const box = React.useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = React.useState(false);
  React.useLayoutEffect(() => {
    const panel = box.current?.lastElementChild as HTMLElement | null;
    if (!panel) return;
    panel.style.transform = "";
    // Clear of the page's own border too.
    const over = panel.getBoundingClientRect().right - (document.documentElement.clientWidth - 24);
    if (open && over > 0) panel.style.transform = `translateX(${-over}px)`;
  }, [open]);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <Box theme={theme} ref={box} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{label}</summary>
      <div>{children}</div>
    </Box>
  );
};
