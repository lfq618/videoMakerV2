import { anklePlugin } from "./ankle";
import { kegelPlugin } from "./kegel";
import { neckPlugin } from "./neck";
import { ExerciseId, ExercisePlugin } from "./types";

export const EXERCISE_REGISTRY: Record<ExerciseId, ExercisePlugin> = {
  ankle: anklePlugin,
  neck: neckPlugin,
  kegel: kegelPlugin,
};

export const EXERCISE_LIST: ExercisePlugin[] = [
  anklePlugin,
  neckPlugin,
  kegelPlugin,
];

export function getExercisePlugin(id: ExerciseId): ExercisePlugin {
  return EXERCISE_REGISTRY[id] ?? anklePlugin;
}
