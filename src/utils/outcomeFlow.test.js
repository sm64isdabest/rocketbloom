import assert from "node:assert/strict";
import test from "node:test";
import { SCREEN } from "./screenStates.js";
import { PLANETS } from "../game/data/planets.js";
import { canWatchCampaignEnding, getNextCampaignStage, getOutcomeReturn, shouldGuideEndless } from "./outcomeFlow.js";

test("vitória retorna à seleção de fases e destaca a fase concluída", () => {
  assert.deepEqual(getOutcomeReturn("victory", { stageId: "earth-3", firstCompletion: true }), {
    menuPage: SCREEN.PLANETS,
    completedStageId: "earth-3",
    guide: "storage",
  });
});

test("derrota de campanha retorna ao seletor sem destacar uma fase", () => {
  assert.deepEqual(getOutcomeReturn("defeat", { stageId: "earth-3" }), {
    menuPage: SCREEN.PLANETS,
    completedStageId: null,
  });
});

test("fim do modo infinito retorna ao seletor sem destacar uma fase de campanha", () => {
  assert.deepEqual(getOutcomeReturn("defeat", { mode: "endless", planetId: "earth", stageId: null }), {
    menuPage: SCREEN.PLANETS,
    completedStageId: null,
  });
});

test("o guia do Laboratório aparece só ao voltar da primeira vitória no Nível 2 da Terra", () => {
  assert.equal(getOutcomeReturn("victory", { stageId: "earth-2", firstCompletion: true }).guide, "laboratory");
  assert.equal(getOutcomeReturn("victory", { stageId: "earth-2", firstCompletion: false }).guide, undefined);
  assert.equal(getOutcomeReturn("victory", { stageId: "mars-2", firstCompletion: true }).guide, undefined);
  assert.equal(getOutcomeReturn("defeat", { stageId: "earth-2", firstCompletion: true }).guide, undefined);
});

test("a primeira vitória no Nível 3 da Terra destaca o Cofre", () => {
  assert.equal(getOutcomeReturn("victory", { stageId: "earth-3", firstCompletion: true }).guide, "storage");
  assert.equal(getOutcomeReturn("victory", { stageId: "earth-3", firstCompletion: false }).guide, undefined);
  assert.equal(getOutcomeReturn("victory", { stageId: "mars-3", firstCompletion: true }).guide, undefined);
});

test("repetir uma fase já vencida não repete o indicador de desbloqueio", () => {
  assert.equal(getOutcomeReturn("victory", { stageId: "earth-1", firstCompletion: false }).completedStageId, null);
});

test("a próxima fase segue a ordem da campanha e termina em Netuno", () => {
  assert.equal(getNextCampaignStage("earth-1"), null);
  assert.equal(getNextCampaignStage("earth-2"), null);
  assert.equal(getNextCampaignStage("earth-3"), null);
  assert.equal(getNextCampaignStage("mars-1"), null);
  assert.deepEqual(getNextCampaignStage("mars-2"), { planetId: "mars", stageId: "mars-3", label: "Próximo Nível" });
  assert.deepEqual(getNextCampaignStage("mars-3"), { planetId: "saturn", stageId: "saturn-1", label: "Próximo Planeta" });
  assert.equal(getNextCampaignStage("neptune-3"), null);
  assert.equal(getNextCampaignStage(null), null);
});

test("guia do infinito só é elegível a partir do primeiro voo concluído em Marte", () => {
  const progress = { completedStageIds: ["earth-1", "earth-2", "earth-3"], onboarding: {} };
  assert.equal(shouldGuideEndless(progress), false);
  progress.completedStageIds.push("mars-1");
  assert.equal(shouldGuideEndless(progress), true);
  progress.onboarding.earthEndlessSeen = true;
  assert.equal(shouldGuideEndless(progress), false);
});

test("final exige todas as fases e o último estágio de cada planta", () => {
  const progress = { completedStageIds: PLANETS.flatMap(({ stages }) => stages.map(({ id }) => id)),
    plantGrowthStages: Object.fromEntries(PLANETS.slice(0, -1).map(({ plantId }) => [plantId, 2])) };
  assert.equal(canWatchCampaignEnding(progress), false);
  progress.plantGrowthStages[PLANETS.at(-1).plantId] = 2;
  assert.equal(canWatchCampaignEnding(progress), true);
  progress.completedStageIds.pop();
  assert.equal(canWatchCampaignEnding(progress), false);
});
