import styled, { css } from "styled-components";
import { designTokens } from "../../DesignSystem";
import { getColors } from "../../Styles/colors";
import { ThemedElementProps } from "../../Utils/Theme/types";

export const Shell = styled.div<ThemedElementProps>`
  display: grid;
  gap: ${designTokens.spacing.lg};
  width: 100%;
  padding: ${designTokens.spacing.lg} ${designTokens.spacing.xl} ${designTokens.spacing.xl};
  box-sizing: border-box;
  border-radius: ${designTokens.radius.lg};
  color: ${({ theme }) => getColors(theme).text};
  background: color-mix(
    in srgb,
    ${({ theme }) => getColors(theme).surface}
      calc(100% - var(--energy, 0) * 16%),
    ${({ theme }) => getColors(theme).primary}
  );
  border: ${designTokens.borderWidth.thin} solid
    color-mix(
      in srgb,
      ${({ theme }) => getColors(theme).border} calc(100% - var(--pulse, 0) * 32%),
      ${({ theme }) => getColors(theme).primary}
    );
  box-shadow: 0 0 calc(0.2rem + var(--pulse, 0) * 1.15rem)
    color-mix(
      in srgb,
      ${({ theme }) => getColors(theme).primary} calc(var(--pulse, 0) * 28%),
      transparent
    );
`;

export const Row = styled.div`
  display: flex;
  align-items: center;
  gap: ${designTokens.spacing.md};
  flex-wrap: wrap;
`;

/* Shared with MultitrackPlayer and the portal lists so they read as one system. */

/** Muted, distinguishable colours that sit on the dark studio background (buses, albums, clients). */
export const ACCENT_COLOURS = ["#c8463c", "#d9893b", "#c9b458", "#6f9b5a", "#3f8f8b", "#4f78a8", "#7d62a8", "#a85a86"];

/** A stable colour per name, so an album or client keeps its colour as lists change. */
export const accentFor = (key: string) => {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return ACCENT_COLOURS[Math.abs(h) % ACCENT_COLOURS.length];
};

/** Round transport button with the brand-red ring. */
export const RoundPlay = styled.button<ThemedElementProps>`
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  width: ${designTokens.size.controlLg};
  height: ${designTokens.size.controlLg};
  padding: 0;
  border-radius: ${designTokens.radius.round};
  border: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
  background: radial-gradient(circle at 50% 35%, ${({ theme }) => getColors(theme).surfaceMuted}, ${({ theme }) =>
      getColors(theme).backgroundAccent});
  color: ${({ theme }) => getColors(theme).text};
  font-size: ${designTokens.fontSize.md};
  cursor: pointer;
  box-shadow: 0 0 0.75rem color-mix(in srgb, ${({ theme }) => getColors(theme).primary} 35%, transparent);
  transition: box-shadow ${designTokens.duration.fast} ${designTokens.easing.standard};

  &:hover:not(:disabled) {
    box-shadow: 0 0 1.25rem color-mix(in srgb, ${({ theme }) => getColors(theme).primary} 60%, transparent);
  }
  &:disabled {
    opacity: 0.5;
    cursor: progress;
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).text};
    outline-offset: 2px;
  }
`;

/** Thin vertical rule between transport groups. */
export const Divider = styled.span<ThemedElementProps>`
  align-self: stretch;
  width: 1px;
  margin: ${designTokens.spacing.xs} 0;
  background: ${({ theme }) => getColors(theme).border};

  @media (max-width: 640px) {
    display: none;
  }
`;

/**
 * Slim fader: filled track up to the thumb, light round thumb.
 * The element sets --fill (0–100%) from its value.
 */
export const rangeStyles = (colour: string, track: string) => css`
  appearance: none;
  height: 1rem;
  background: none;
  cursor: pointer;
  --track: linear-gradient(to right, ${colour} 0 var(--fill, 50%), ${track} var(--fill, 50%) 100%);

  &::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: ${designTokens.radius.pill};
    background: var(--track);
  }
  &::-moz-range-track {
    height: 4px;
    border-radius: ${designTokens.radius.pill};
    background: var(--track);
  }
  &::-webkit-slider-thumb {
    appearance: none;
    width: 0.9rem;
    height: 0.9rem;
    margin-top: calc(2px - 0.45rem);
    border-radius: 50%;
    border: 0;
    background: radial-gradient(circle at 40% 35%, #ffffff, #b9b9be);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.6);
  }
  &::-moz-range-thumb {
    width: 0.9rem;
    height: 0.9rem;
    border-radius: 50%;
    border: 0;
    background: radial-gradient(circle at 40% 35%, #ffffff, #b9b9be);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.6);
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${colour};
    outline-offset: 2px;
    border-radius: ${designTokens.radius.sm};
  }
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`;

/** Level meter gradient: green → highlight → red. */
export const meterGradient = (colours: { success: string; brandHighlight: string; primary: string }) =>
  `linear-gradient(90deg, ${colours.success} 0%, ${colours.brandHighlight} 68%, ${colours.primary} 100%)`;

export const ControlButton = styled.button<ThemedElementProps & { $active?: boolean }>`
  appearance: none;
  border: ${designTokens.borderWidth.thin} solid
    ${({ theme, $active }) =>
      $active ? getColors(theme).primary : getColors(theme).primary};
  background: ${({ theme, $active }) =>
    $active ? getColors(theme).primary : "transparent"};
  color: ${({ theme, $active }) =>
    $active ? getColors(theme).background : getColors(theme).primary};
  min-width: 4.5rem;
  height: ${designTokens.size.controlSm};
  padding: 0 ${designTokens.spacing.md};
  border-radius: ${designTokens.radius.sm};
  font-family: var(--font-body);
  font-size: ${designTokens.fontSize.xs};
  letter-spacing: 0.06em;
  text-transform: uppercase;
  cursor: pointer;
  transition: background ${designTokens.duration.fast} ${designTokens.easing.standard},
    color ${designTokens.duration.fast} ${designTokens.easing.standard};

  &:hover {
    background: ${({ theme }) => getColors(theme).primary};
    color: ${({ theme }) => getColors(theme).background};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

export const SideToggle = styled.div<ThemedElementProps>`
  display: inline-flex;
  justify-self: start;
  gap: 2px;
  max-width: 100%;
  overflow-x: auto;
  padding: 3px;
  border-radius: ${designTokens.radius.md};
  background: ${({ theme }) => getColors(theme).backgroundAccent};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
`;

export const SideButton = styled.button<ThemedElementProps & { $active?: boolean }>`
  appearance: none;
  border: 0;
  margin: 0;
  min-width: 4rem;
  height: ${designTokens.size.controlSm};
  padding: 0 ${designTokens.spacing.md};
  border-radius: ${designTokens.radius.sm};
  font-family: var(--font-body);
  font-size: ${designTokens.fontSize.xs};
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
  color: ${({ theme, $active }) =>
    $active ? getColors(theme).background : getColors(theme).text};
  background: ${({ theme, $active }) =>
    $active ? getColors(theme).primary : "transparent"};
  transition: background ${designTokens.duration.fast} ${designTokens.easing.standard},
    color ${designTokens.duration.fast} ${designTokens.easing.standard};
`;

export const CarouselNav = styled.div`
  display: flex;
  align-items: center;
  gap: ${designTokens.spacing.sm};
  width: 100%;
  min-width: 0;

  ${SideToggle} {
    flex: 1;
    min-width: 0;
  }
`;

export const NavButton = styled.button<ThemedElementProps>`
  appearance: none;
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).primary};
  background: transparent;
  color: ${({ theme }) => getColors(theme).primary};
  min-width: 3.5rem;
  height: ${designTokens.size.controlSm};
  padding: 0 ${designTokens.spacing.sm};
  border-radius: ${designTokens.radius.sm};
  font-family: var(--font-body);
  font-size: ${designTokens.fontSize.sm};
  letter-spacing: 0.06em;
  text-transform: uppercase;
  cursor: pointer;
  flex-shrink: 0;
  transition: background ${designTokens.duration.fast} ${designTokens.easing.standard},
    color ${designTokens.duration.fast} ${designTokens.easing.standard};

  &:hover:not(:disabled) {
    background: ${({ theme }) => getColors(theme).primary};
    color: ${({ theme }) => getColors(theme).background};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

export const StepDots = styled.div`
  display: flex;
  flex: 1;
  justify-content: center;
  gap: ${designTokens.spacing.xs};
  flex-wrap: wrap;
`;

export const StepDot = styled.button<ThemedElementProps & { $active?: boolean }>`
  appearance: none;
  border: 0;
  margin: 0;
  width: 0.55rem;
  height: 0.55rem;
  padding: 0;
  border-radius: ${designTokens.radius.pill};
  cursor: pointer;
  background: ${({ theme, $active }) =>
    $active ? getColors(theme).primary : getColors(theme).accentLight};
`;

export const ActiveLabel = styled.span`
  display: block;
  width: 100%;
  text-align: center;
  font-size: ${designTokens.fontSize.sm};
  letter-spacing: 0.08em;
  text-transform: uppercase;
`;

export const VolumeRow = styled.label`
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: ${designTokens.spacing.sm};
  width: 100%;
`;

export const VolumeLabel = styled.span`
  font-size: ${designTokens.fontSize.xs};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
`;

export const VolumeValue = styled.span`
  font-size: ${designTokens.fontSize.xs};
  letter-spacing: 0.04em;
  min-width: 2.75rem;
  text-align: right;
`;

export const VolumeSlider = styled.input<ThemedElementProps>`
  width: 100%;
  min-width: 0;
  ${({ theme }) => rangeStyles(getColors(theme).primary, getColors(theme).accent)}
`;

/** Compact volume control at the end of the transport row. */
export const TransportVolume = styled.label`
  display: grid;
  grid-template-columns: auto minmax(5rem, 9rem) 2.75rem;
  align-items: center;
  gap: ${designTokens.spacing.sm};
  margin-left: auto;
`;

export const WaveformStack = styled.div<ThemedElementProps>`
  position: relative;
  width: 100%;
  overflow: hidden;
  cursor: pointer;
  border-radius: ${designTokens.radius.md};
  background: ${({ theme }) => getColors(theme).backgroundAccent};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  touch-action: none;
`;

export const WaveformArea = styled.div`
  position: relative;
`;

export const WaveformOverlay = styled.div`
  position: absolute;
  inset: 0;
  pointer-events: none;
`;

export const WaveformCanvas = styled.canvas`
  display: block;
  width: 100%;
  vertical-align: top;
`;

export const WaveformLabels = styled.div<{ $rows: number }>`
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-rows: repeat(${({ $rows }) => $rows}, 1fr);
  pointer-events: none;
`;

export const WaveformLabel = styled.span<ThemedElementProps & { $active?: boolean }>`
  display: flex;
  align-items: flex-start;
  padding: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
  font-size: ${designTokens.fontSize.xs};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme, $active }) =>
    $active ? getColors(theme).primary : getColors(theme).textMuted};
`;

export const MeterStack = styled.div`
  display: grid;
  gap: ${designTokens.spacing.xs};
  width: 100%;
`;

export const MeterRow = styled.div`
  display: grid;
  grid-template-columns: 0.9rem 1fr;
  align-items: center;
  gap: ${designTokens.spacing.sm};
`;

export const MeterLabel = styled.span`
  font-size: ${designTokens.fontSize.xs};
  letter-spacing: 0.08em;
  text-transform: uppercase;
`;

export const MeterTrack = styled.div<ThemedElementProps>`
  position: relative;
  height: 0.55rem;
  overflow: hidden;
  border-radius: ${designTokens.radius.pill};
  background: ${({ theme }) => getColors(theme).backgroundAccent};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
`;

export const MeterFill = styled.span<ThemedElementProps>`
  display: block;
  width: 100%;
  height: 100%;
  transform: scaleX(0);
  transform-origin: left center;
  background: ${({ theme }) => meterGradient(getColors(theme))};
`;

export const MeterHold = styled.span<ThemedElementProps>`
  position: absolute;
  top: 0;
  left: 0;
  width: 0.125rem;
  height: 100%;
  margin-left: -0.0625rem;
  background: ${({ theme }) => getColors(theme).text};
`;
