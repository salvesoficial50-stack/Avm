import { useEffect } from "react";
import { Nav } from "./Nav";
import { Panel } from "./Panel";
import { PlayerBar } from "./PlayerBar";
import { Screen } from "./Screen";
import { Stage } from "../scene/Stage";
import { isDesktop } from "../platform/backend";
import { library } from "../app/library";
import { playback } from "../app/playback";
import { account } from "../app/account";

export function App() {
  useEffect(() => {
    if (!isDesktop()) return;
    (async () => {
      await library.reload(true);
      await playback.init();
      await account.init();
    })().catch((e) => console.error("inicialização", e));
  }, []);
  return (
    <div className="app">
      <Stage />
      <Nav />
      <Panel />
      <Screen />
      <PlayerBar />
    </div>
  );
}
