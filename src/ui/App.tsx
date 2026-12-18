import { Nav } from "./Nav";
import { Panel } from "./Panel";
import { PlayerBar } from "./PlayerBar";
import { Stage } from "../scene/Stage";

export function App() {
  return (
    <div className="app">
      <Stage />
      <Nav />
      <Panel />
      <PlayerBar />
    </div>
  );
}
