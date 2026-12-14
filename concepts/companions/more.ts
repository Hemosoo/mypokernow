import { buildAutomatonCat, buildAutomatonDog } from './automaton';
import { buildWoodCat, buildWoodDog } from './wood';
export const MODELS = {
  automatonDog: { build: buildAutomatonDog, env: true }, automatonCat: { build: buildAutomatonCat, env: true },
  woodDog: { build: buildWoodDog }, woodCat: { build: buildWoodCat },
};
