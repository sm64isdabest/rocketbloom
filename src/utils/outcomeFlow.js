import { PLANETS } from "../game/data/planets.js";
import { getLaboratoryGrowthIndex } from "./laboratoryProgress.js";
import { SCREEN } from "./screenStates.js";

export function getOutcomeReturn(outcome, snapshot) {
  const completedStageId = outcome === "victory" && snapshot?.firstCompletion ? snapshot.stageId ?? null : null;
  const guide = { "earth-2": "laboratory", "earth-3": "storage" }[completedStageId];

  return {
    menuPage: SCREEN.PLANETS,
    completedStageId,
    ...(guide ? { guide } : {}),
  };
}

export function getNextCampaignStage(stageId) {
  const planetIndex = PLANETS.findIndex(({ stages }) => stages.some(({ id }) => id === stageId));
  if (planetIndex < 1) return null;
  const planet = PLANETS[planetIndex];
  const stageIndex = planet.stages.findIndex(({ id }) => id === stageId);
  if (planet.id === "mars" && stageIndex === 0) return null;
  const nextStage = planet.stages[stageIndex + 1];
  if (nextStage) return { planetId: planet.id, stageId: nextStage.id, label: "Próximo Nível" };
  const nextPlanet = PLANETS[planetIndex + 1];
  return nextPlanet ? { planetId: nextPlanet.id, stageId: nextPlanet.stages[0].id, label: "Próximo Planeta" } : null;
}

export function shouldGuideEndless(progress) {
  return !progress.onboarding?.earthEndlessSeen && progress.completedStageIds.includes(PLANETS[1].stages[0].id)
    && PLANETS[0].stages.every(({ id }) => progress.completedStageIds.includes(id));
}

export const FINAL_CAMPAIGN_STAGE = PLANETS.at(-1).stages.at(-1).id;

export function canWatchCampaignEnding(progress) {
  return PLANETS.every((planet) => planet.stages.every(({ id }) => progress.completedStageIds.includes(id))
    && getLaboratoryGrowthIndex(planet, progress) === planet.stages.length - 1);
}
