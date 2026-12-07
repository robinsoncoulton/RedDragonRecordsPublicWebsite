import React from "react";
import { useNavigate } from "react-router-dom";
import styled, { css, keyframes } from "styled-components";
import { designTokens } from "../../DesignSystem";
import { getColors } from "../../Styles/colors";
import { useTheme } from "../../Utils/Theme";
import { ThemedElementProps } from "../../Utils/Theme/types";
import Avatar from "../../Components/Avatar";
import { accentFor } from "../../Components/BeforeAfterPlayer/styles";

export { accentFor };

const STAGGER_MS = 45;
const MAX_STAGGERED = 20;
const EXIT_MS = 380;

const fadeUp = keyframes`
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: none; }
`;

const slideIn = keyframes`
  from { opacity: 0; transform: translateX(48px); }
  to { opacity: 1; transform: none; }
`;

/** Detail pages enter from the right, where the index swept away to the left. */
export const SlideIn = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${designTokens.spacing.xl};
  animation: ${slideIn} 450ms ${designTokens.easing.out} both;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

/** Pass as navigate state so a detail page's back link returns to where it was opened from. */
export type BackState = { backTo?: string; backLabel?: string };

export const PortalTitle = styled.h1`
  margin: 0 0 ${designTokens.spacing.xl};
  font-size: ${designTokens.fontSize["3xl"]};
  overflow-wrap: anywhere;
`;

const HeadingBlock = styled.header<ThemedElementProps>`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: ${designTokens.spacing.md} ${designTokens.spacing.xl};
  margin-bottom: ${designTokens.spacing.xl};

  > div {
    min-width: 0;
    padding-left: ${designTokens.spacing.lg};
    border-left: ${designTokens.borderWidth.strong} solid ${({ theme }) => getColors(theme).primary};
  }
  h1 {
    margin: 0;
  }
`;

/** Page title with the brand-red accent rule (as on the player pages), a summary line and optional actions. */
export const PageHeading: React.FC<{ title: React.ReactNode; summary?: React.ReactNode; children?: React.ReactNode }> = ({ title, summary, children }) => {
  const { theme } = useTheme();
  return (
    <HeadingBlock theme={theme}>
      <div>
        <PortalTitle>{title}</PortalTitle>
        {summary ? <Meta theme={theme}>{summary}</Meta> : null}
      </div>
      {children}
    </HeadingBlock>
  );
};

export const SectionTitle = styled.h2`
  display: flex;
  align-items: baseline;
  gap: ${designTokens.spacing.sm};
  margin: ${designTokens.spacing.xxl} 0 ${designTokens.spacing.md};
  font-size: ${designTokens.fontSize.xl};
`;

const WIPE_EASE = "cubic-bezier(0.9, 0, 0.1, 1)";
const ICON_W = "2rem";

const WipeBase = styled.button<ThemedElementProps & { $solid?: boolean; $icon: boolean }>`
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: ${designTokens.spacing.xs};
  height: ${designTokens.size.controlSm};
  padding: 0 ${({ $icon }) => ($icon ? `calc(${ICON_W} + ${designTokens.spacing.md})` : designTokens.spacing.md)} 0 ${designTokens.spacing.md};
  border-radius: ${designTokens.radius.sm};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).primary};
  background: transparent;
  color: ${({ theme, $solid }) => ($solid ? getColors(theme).white : getColors(theme).primary)};
  font: inherit;
  font-size: ${designTokens.fontSize.xs};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.3s ${WIPE_EASE};

  /* The red fill: an icon-wide block on the right that wipes across on hover. */
  &::before {
    content: "";
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: -1;
    width: ${({ $solid, $icon }) => ($solid ? "100%" : $icon ? ICON_W : "0")};
    background: ${({ theme }) => getColors(theme).primary};
    transition: width 0.3s ${WIPE_EASE};
  }
  &:hover:not(:disabled) {
    color: ${({ theme }) => getColors(theme).white};
  }
  &:hover:not(:disabled)::before {
    width: 100%;
  }
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    &,
    &::before {
      transition: none;
    }
  }
`;

const WipeIcon = styled.span<ThemedElementProps>`
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: ${ICON_W};
  display: grid;
  place-items: center;
  color: ${({ theme }) => getColors(theme).white};
`;

/**
 * The portal's button, with the same wipe as the session Download button: outlined in brand red,
 * an optional icon in a red block on the right, and the red wiping across on hover. $solid starts filled.
 */
export const ActionButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & ThemedElementProps & { $solid?: boolean; icon?: React.ReactNode }
>(({ icon, children, theme, ...rest }, ref) => (
  <WipeBase ref={ref} theme={theme} $icon={icon !== undefined} {...rest}>
    {children}
    {icon !== undefined ? (
      <WipeIcon theme={theme} aria-hidden="true">
        {icon}
      </WipeIcon>
    ) : null}
  </WipeBase>
));
ActionButton.displayName = "ActionButton";

export const Meta = styled.span<ThemedElementProps>`
  display: block;
  color: ${({ theme }) => getColors(theme).textMuted};
  font-size: ${designTokens.fontSize.sm};
  overflow-wrap: anywhere;
`;

/** "Updated 30 Nov 2026". */
export const updatedLabel = (iso: string | undefined) =>
  iso ? `updated ${new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : "";

const cardSurface = (colour: string) => css<ThemedElementProps>`
  border-radius: ${designTokens.radius.md};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-left: ${designTokens.borderWidth.heavy} solid ${colour};
  background: ${({ theme }) => getColors(theme).surface};
`;

const CardBox = styled.div<ThemedElementProps & { $colour: string; $index: number }>`
  ${({ $colour }) => cardSurface($colour)}
  margin-bottom: ${designTokens.spacing.md};
  overflow: hidden;
  animation: ${fadeUp} 420ms ${designTokens.easing.out} both;
  animation-delay: ${({ $index }) => Math.min($index, MAX_STAGGERED) * STAGGER_MS}ms;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

/** Card header: tinted with the card colour, fading out (as behind bus names in the mixer). */
const CardHead = styled.div<{ $colour: string }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: ${designTokens.spacing.sm} ${designTokens.spacing.lg};
  padding: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  background: linear-gradient(to right, color-mix(in srgb, ${({ $colour }) => $colour} 24%, transparent), transparent 70%);

  h3 {
    display: flex;
    align-items: center;
    gap: ${designTokens.spacing.sm};
    margin: 0;
    font-size: ${designTokens.fontSize.lg};
  }
`;

const FoldSummary = styled.summary`
  cursor: pointer;
  list-style: none;

  &::-webkit-details-marker {
    display: none;
  }

  [data-chevron] {
    display: inline-block;
    font-size: ${designTokens.fontSize.xs};
    transform: rotate(-90deg);
    transition: transform ${designTokens.duration.fast} ${designTokens.easing.standard};
  }

  details[open] > & [data-chevron] {
    transform: none;
  }
`;

/** A titled card of rows in `colour`; with `collapsible` it starts closed and the header toggles it. */
export const Fold: React.FC<{
  collapsible?: boolean;
  colour: string;
  /** Position in its list, for the staggered entrance. */
  index?: number;
  header: (chevron: React.ReactNode) => React.ReactNode;
  children: React.ReactNode;
}> = ({ collapsible, colour, index = 0, header, children }) => {
  const { theme } = useTheme();
  return collapsible ? (
    <CardBox as="details" theme={theme} $colour={colour} $index={index}>
      <FoldSummary>
        <CardHead $colour={colour}>{header(<span data-chevron aria-hidden="true">▼</span>)}</CardHead>
      </FoldSummary>
      {children}
    </CardBox>
  ) : (
    <CardBox as="section" theme={theme} $colour={colour} $index={index}>
      <CardHead $colour={colour}>{header(null)}</CardHead>
      {children}
    </CardBox>
  );
};

const Toolbar = styled.div<ThemedElementProps>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.sm} ${designTokens.spacing.md};
  margin-bottom: ${designTokens.spacing.lg};
  padding: ${designTokens.spacing.sm};
  border-radius: ${designTokens.radius.md};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  background: ${({ theme }) => getColors(theme).surface};

  input,
  select {
    height: ${designTokens.size.controlSm};
    border-radius: ${designTokens.radius.sm};
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
    background: ${({ theme }) => getColors(theme).backgroundAccent};
    color: ${({ theme }) => getColors(theme).text};
    font: inherit;
    font-size: ${designTokens.fontSize.sm};
  }
  input {
    flex: 1 1 14rem;
    min-width: 0;
    padding: 0 ${designTokens.spacing.md} 0 2rem;
  }
  input:focus-visible,
  select:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 1px;
  }
  select {
    padding: 0 ${designTokens.spacing.sm};
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: ${designTokens.spacing.sm};
    color: ${({ theme }) => getColors(theme).textMuted};
    font-size: ${designTokens.fontSize.sm};
  }
`;

const SearchBox = styled.span`
  position: relative;
  display: flex;
  flex: 1 1 14rem;
  min-width: 0;

  &::before {
    content: "⌕";
    position: absolute;
    left: ${designTokens.spacing.sm};
    top: 50%;
    transform: translateY(-52%);
    opacity: 0.6;
    pointer-events: none;
  }
`;

const loadSort = (key: string, fallback: string, keys: string[]) => {
  try {
    const saved = localStorage.getItem(key);
    return saved && keys.includes(saved) ? saved : fallback;
  } catch {
    return fallback;
  }
};

/**
 * Search box and sort menu for a list page. The page does its own filtering and ordering with
 * `matches` and `sort`; the chosen order is remembered per page (`storageKey`).
 */
export const useListTools = <K extends string>(storageKey: string, sorts: { key: K; label: string }[], placeholder: string) => {
  const { theme } = useTheme();
  const [query, setQuery] = React.useState("");
  const [sort, setSortState] = React.useState<K>(() => loadSort(storageKey, sorts[0].key, sorts.map((s) => s.key)) as K);
  const setSort = (next: K) => {
    setSortState(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {}
  };
  const needle = query.trim().toLowerCase();
  const matches = (...texts: (string | null | undefined)[]) => !needle || texts.some((t) => t?.toLowerCase().includes(needle));
  const tools = (
    <Toolbar theme={theme} role="search">
      <SearchBox>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      </SearchBox>
      <label>
        Sort
        <select value={sort} onChange={(e) => setSort(e.target.value as K)}>
          {sorts.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
    </Toolbar>
  );
  return { query: query.trim(), sort, matches, tools };
};

/** Shared comparators. */
export const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
export const newestFirst = (a: string | undefined, b: string | undefined) => (b ?? "").localeCompare(a ?? "");

/** A quiet strip at the bottom of a card, e.g. staff tools. */
export const CardFooter = styled.div<ThemedElementProps>`
  padding: ${designTokens.spacing.sm} ${designTokens.spacing.lg};
  border-top: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  background: ${({ theme }) => getColors(theme).backgroundAccent};
`;

/** A plain card (no header), for forms and lists like People. */
export const Panel = styled.div<ThemedElementProps>`
  ${({ theme }) => cardSurface(getColors(theme).accentLight)}
  padding: ${designTokens.spacing.md} ${designTokens.spacing.lg};
`;

export const Sweep = styled.div<{ $leaving: boolean }>`
  transition: transform ${EXIT_MS}ms ${designTokens.easing.in},
    opacity ${EXIT_MS}ms ${designTokens.easing.in};
  ${({ $leaving }) =>
    $leaving &&
    css`
      transform: translateX(-35%);
      opacity: 0;
      pointer-events: none;
    `}
`;

/** `go(path)` sweeps the <Sweep {...sweepProps}> wrapper left and fades it out, then navigates. */
export const useSweep = () => {
  const navigate = useNavigate();
  const [target, setTarget] = React.useState<{ path: string; state?: BackState } | null>(null);
  const go = (path: string, state?: BackState) => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) navigate(path, { state });
    else setTarget({ path, state });
  };
  const sweepProps = {
    $leaving: target !== null,
    onTransitionEnd: (e: React.TransitionEvent<HTMLDivElement>) => {
      // Two properties transition; navigate once.
      if (e.target === e.currentTarget && e.propertyName === "opacity" && target) navigate(target.path, { state: target.state });
    },
  };
  return { go, sweepProps };
};

const List = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
`;

const Row = styled.li<ThemedElementProps & { $index: number }>`
  display: flex;
  align-items: center;
  border-top: ${designTokens.borderWidth.thin} solid
    ${({ theme }) => getColors(theme).border};
  animation: ${fadeUp} 420ms ${designTokens.easing.out} both;
  animation-delay: ${({ $index }) => Math.min($index, MAX_STAGGERED) * STAGGER_MS}ms;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const RowButton = styled.button<ThemedElementProps>`
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: 2.5ch 1fr auto 1ch;
  align-items: center;
  gap: ${designTokens.spacing.lg};
  padding: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  background: none;
  border: 0;
  font: inherit;
  text-align: left;
  color: ${({ theme }) => getColors(theme).text};
  cursor: pointer;
  transition: background ${designTokens.duration.fast} ${designTokens.easing.standard},
    padding-left ${designTokens.duration.fast} ${designTokens.easing.standard};

  &:hover {
    background: ${({ theme }) => getColors(theme).surfaceMuted};
    padding-left: ${designTokens.spacing.xl};
  }

  &:hover > [data-go] {
    color: ${({ theme }) => getColors(theme).primary};
    transform: translateX(2px);
  }

  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid
      ${({ theme }) => getColors(theme).accent};
    outline-offset: -2px;
  }
`;

const Letter = styled.span<ThemedElementProps>`
  color: ${({ theme }) => getColors(theme).textMuted};
  font-size: ${designTokens.fontSize.sm};
  font-variant-numeric: tabular-nums;
`;

const Name = styled.span`
  min-width: 0;
  font-size: ${designTokens.fontSize.md};
  overflow-wrap: anywhere;
`;

const Go = styled.span<ThemedElementProps>`
  color: ${({ theme }) => getColors(theme).accentLight};
  transition: color ${designTokens.duration.fast} ${designTokens.easing.standard},
    transform ${designTokens.duration.fast} ${designTokens.easing.standard};
`;

const TileGrid = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${designTokens.spacing.sm};
`;

const Tile = styled.button<ThemedElementProps & { $colour: string; $index: number }>`
  ${({ $colour }) => cardSurface($colour)}
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto 1ch;
  align-items: center;
  gap: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  padding: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  background: linear-gradient(to right, color-mix(in srgb, ${({ $colour }) => $colour} 16%, transparent), transparent 60%),
    ${({ theme }) => getColors(theme).surface};
  color: ${({ theme }) => getColors(theme).text};
  font: inherit;
  text-align: left;
  cursor: pointer;
  animation: ${fadeUp} 420ms ${designTokens.easing.out} both;
  animation-delay: ${({ $index }) => Math.min($index, MAX_STAGGERED) * STAGGER_MS}ms;
  transition: transform ${designTokens.duration.fast} ${designTokens.easing.standard},
    border-color ${designTokens.duration.fast} ${designTokens.easing.standard},
    box-shadow ${designTokens.duration.fast} ${designTokens.easing.standard};

  &:hover {
    transform: translateX(2px);
    border-color: ${({ $colour }) => $colour};
    box-shadow: ${designTokens.shadow.md};
  }
  &:hover > [data-go] {
    color: ${({ theme }) => getColors(theme).primary};
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 2px;
  }
  strong {
    display: block;
    font-size: ${designTokens.fontSize.lg};
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

/** marker replaces the A–Z initial, e.g. a track number. action sits beside the row (e.g. a download button). */
export type IndexItem = { id: string; title: string; meta?: string; aside?: string; marker?: string; action?: React.ReactNode };

const RowAction = styled.span`
  flex-shrink: 0;
  padding-right: ${designTokens.spacing.lg};
`;

/**
 * A–Z index whose rows fade in one after another. Items must already be sorted.
 * Rows sit inside a Fold card; `tiles` lays the items out as a grid of cards instead (e.g. clients).
 */
export const IndexList: React.FC<{
  items: IndexItem[] | null;
  empty: string;
  onOpen: (item: IndexItem) => void;
  tiles?: boolean;
}> = ({ items, empty, onOpen, tiles }) => {
  const { theme } = useTheme();
  if (items === null) return <Meta theme={theme}>Loading…</Meta>;
  if (items.length === 0) return <Meta theme={theme}>{empty}</Meta>;
  if (tiles)
    return (
      <TileGrid>
        {items.map((item, i) => (
          <li key={item.id}>
            <Tile theme={theme} type="button" $colour={accentFor(item.title)} $index={i} onClick={() => onOpen(item)}>
              <Avatar theme={theme} name={item.title} image={null} />
              <span style={{ minWidth: 0 }}>
                <strong>{item.title}</strong>
                {item.meta ? <Meta theme={theme}>{item.meta}</Meta> : null}
              </span>
              <Meta theme={theme} style={{ textAlign: "right" }}>
                {item.aside ?? ""}
              </Meta>
              <Go theme={theme} data-go aria-hidden="true">
                ›
              </Go>
            </Tile>
          </li>
        ))}
      </TileGrid>
    );
  return (
    <List>
      {items.map((item, i) => {
        // Show the initial only on the first item of each letter, like an index.
        const letter = item.title.charAt(0).toUpperCase();
        const showLetter = i === 0 || items[i - 1].title.charAt(0).toUpperCase() !== letter;
        return (
          <Row key={item.id} theme={theme} $index={i}>
            <RowButton theme={theme} type="button" onClick={() => onOpen(item)}>
              <Letter theme={theme} aria-hidden={item.marker === undefined}>
                {item.marker ?? (showLetter ? letter : "")}
              </Letter>
              <Name>
                {item.title}
                {item.meta ? <Meta theme={theme}>{item.meta}</Meta> : null}
              </Name>
              <Meta theme={theme}>{item.aside ?? ""}</Meta>
              <Go theme={theme} data-go aria-hidden="true">
                ›
              </Go>
            </RowButton>
            {item.action ? <RowAction>{item.action}</RowAction> : null}
          </Row>
        );
      })}
    </List>
  );
};
