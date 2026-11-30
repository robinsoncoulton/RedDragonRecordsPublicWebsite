import React from "react";
import { useTheme } from "../../Utils/Theme";
import { LinkButton } from "../Login/styles";

/** One AudioContext for a page's players, plus a button that swaps in a fresh one. */
export const useAudioEngine = () => {
  const { theme } = useTheme();
  const [ctx, setCtx] = React.useState(() => new AudioContext());
  React.useEffect(() => () => void ctx.close(), [ctx]);
  // A fresh context picks up the current output route (e.g. Bluetooth headphones connected later).
  const relaunch = (
    <LinkButton theme={theme} type="button" onClick={() => setCtx(new AudioContext())}>
      Audio not working over Bluetooth? Relaunch audio engine
    </LinkButton>
  );
  return [ctx, relaunch] as const;
};
