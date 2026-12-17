type Params = Record<string, string | number | boolean>;
type Goal =
  | "game_start"
  | "phase_2_reached"
  | "phase_3_reached"
  | "game_over"
  | "restart_after_loss"
  | "attempt_finished";
type Metrika = (id: number, method: "reachGoal", goal: Goal, params: Params) => void;

const COUNTER_ID = 115156191;
const GAME_VERSION = "0.5.0";

export function track(goal: Goal, params: Params = {}): void {
  const data = { ...params, game_version: GAME_VERSION };
  if (import.meta.env.DEV) console.log("[analytics]", goal, data);

  const ym = (window as Window & { ym?: Metrika }).ym;
  if (typeof ym !== "function") return;

  try {
    ym(COUNTER_ID, "reachGoal", goal, data);
  } catch (error) {
    console.warn("Analytics error", error);
  }
}
