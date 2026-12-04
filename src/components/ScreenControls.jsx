import { createContext, useContext } from "react";
import { FullscreenButton } from "./FullscreenButton.jsx";
import { MuteButton } from "./MuteButton.jsx";

export const ScreenControlsContext = createContext(null);

export function ScreenControls({ modal = false }) {
  const controls = useContext(ScreenControlsContext);
  if (!controls) return null;

  return (
    <div className={modal ? "screen-controls screen-controls--modal" : "screen-controls screen-controls--global"}
      role="group" aria-label="Controles gerais">
      <MuteButton muted={controls.muted} onToggle={controls.toggleMute} />
      <FullscreenButton />
    </div>
  );
}
