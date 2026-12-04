import assert from "node:assert/strict";
import test from "node:test";
import { ENDLESS, getPlanetDifficulty, SPAWN, SPEED } from "../config/gameConfig.js";
import { PLANETS, getPlanetById } from "../data/planets.js";
import { getObstaclesForPlanet } from "../data/obstacles.js";
import { Obstacle } from "../entities/Obstacle.js";
import { Collectible } from "../entities/Collectible.js";
import { MysteryBox } from "../entities/MysteryBox.js";
import { GameEngine } from "./GameEngine.js";
import { aabbOverlaps } from "./collision.js";
import { activatePowerUp, createPowerUpState } from "../systems/powerUps.js";

function withCanvasEnvironment(run) {
  const original = {
    window: globalThis.window,
    ResizeObserver: globalThis.ResizeObserver,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    Image: globalThis.Image,
  };
  const scheduled = new Map();
  let rafId = 0;
  const observers = [];
  const strokeRects = [];
  const roundedCards = [];
  const strokeColors = [];
  const drawnImages = [];
  const drawnImageCalls = [];
  const drawnImageAlphas = [];
  const translations = [];
  const canvasListeners = new Map();
  globalThis.Image = class {
    constructor() { this.complete = true; this.naturalWidth = 128; this.naturalHeight = 128; }
    set src(value) { this._src = value; }
    get src() { return this._src; }
  };
  const ctx = new Proxy({
    createLinearGradient: () => ({ addColorStop() {} }),
    setTransform() {},
    translate(x, y) { translations.push([x, y]); },
    drawImage(...args) { drawnImages.push(args[0]); drawnImageCalls.push(args); drawnImageAlphas.push(this.globalAlpha); },
    roundRect(...args) { roundedCards.push(args); },
    stroke() { strokeColors.push(this.strokeStyle); },
    strokeRect(x, y, width, height) {
      strokeRects.push({ x, y, width, height, color: this.strokeStyle, lineWidth: this.lineWidth });
    },
  }, { get(target, key) { return key in target ? target[key] : () => {}; } });
  globalThis.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} };
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; this.disconnected = false; observers.push(this); }
    observe() {}
    disconnect() { this.disconnected = true; }
  };
  globalThis.requestAnimationFrame = (callback) => { const id = ++rafId; scheduled.set(id, callback); return id; };
  globalThis.cancelAnimationFrame = (id) => scheduled.delete(id);

  const canvas = {
    width: 0,
    height: 0,
    style: {},
    clientWidth: 320,
    parentElement: { getBoundingClientRect: () => ({ width: 320, height: 640 }) },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 640 }),
    getContext: () => ctx,
    addEventListener(name, listener) { canvasListeners.set(name, listener); },
    removeEventListener(name) { canvasListeners.delete(name); },
  };

  try {
    run({ canvas, canvasListeners, scheduled, observers, strokeRects, roundedCards, strokeColors, drawnImages, drawnImageCalls, drawnImageAlphas, translations });
  } finally {
    globalThis.window = original.window;
    globalThis.ResizeObserver = original.ResizeObserver;
    globalThis.requestAnimationFrame = original.requestAnimationFrame;
    globalThis.cancelAnimationFrame = original.cancelAnimationFrame;
    globalThis.Image = original.Image;
  }
}

function createSession(durationMs = 60_000) {
  const planet = PLANETS[0];
  return {
    planet,
    stage: { ...planet.stages[0], durationMs },
    difficulty: getPlanetDifficulty(planet.id),
    obstacles: [],
  };
}

function engineOptions(canvas, callbacks = {}, extras = {}) {
  return {
    canvas,
    session: extras.session ?? createSession(extras.durationMs),
    runId: extras.runId ?? "engine-test-run",
    rng: extras.rng ?? (() => 0.43),
    onOutcome: callbacks.onOutcome,
    onVictoryLaunchComplete: callbacks.onVictoryLaunchComplete,
    onHud: callbacks.onHud,
    onPauseRequest: callbacks.onPauseRequest,
    explosionImage: extras.explosionImage,
    bubbleImage: extras.bubbleImage,
    reducedMotion: extras.reducedMotion,
    initialQuestionDelayMs: extras.initialQuestionDelayMs ?? 0,
  };
}

test("primeira pergunta aparece três segundos após o início da fase", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas, {}, { initialQuestionDelayMs: 3000 }));
    assert.equal(engine.getSnapshot().question, null);
    assert.equal(engine.answers.length, 0);
    engine.tick(0.1);
    assert.equal(engine.getSnapshot().question, null);
    tickFor(engine, 2750);
    assert.equal(engine.getSnapshot().question, null);
    tickFor(engine, 200);
    assert.ok(engine.getSnapshot().question);
    assert.equal(engine.answers.filter((answer) => answer.alive).length, 4);
    engine.stop();
  });
});

test("bolha protetora desenha a arte iridescente envolvendo o foguete", () => {
  withCanvasEnvironment(({ canvas, drawnImageCalls }) => {
    const bubbleImage = { complete: true, naturalWidth: 1536, naturalHeight: 1024 };
    const engine = new GameEngine(engineOptions(canvas, {}, { bubbleImage }));
    engine.powerUps = activatePowerUp(createPowerUpState(), "bubble");

    engine.render();

    const bubbleDraw = drawnImageCalls.find(([image]) => image === bubbleImage);
    assert.ok(bubbleDraw, "a imagem da bolha precisa ser desenhada");
    assert.ok(bubbleDraw[3] >= engine.rocket.width * 2.7, "a bolha deve deixar folga horizontal para a nave");
    assert.ok(bubbleDraw[4] >= engine.rocket.height * 1.4, "a bolha deve deixar folga vertical para a nave");
    assert.ok(bubbleDraw[1] < engine.rocket.x, "a bolha deve envolver a nave pela esquerda");
    assert.ok(bubbleDraw[1] + bubbleDraw[3] > engine.rocket.x + engine.rocket.width, "a bolha deve envolver a nave pela direita");
    engine.stop();
  });
});

test("animação da bolha pulsa suavemente e fica estática com movimento reduzido", () => {
  withCanvasEnvironment(({ canvas, drawnImageCalls }) => {
    const bubbleImage = { complete: true, naturalWidth: 1536, naturalHeight: 1024 };
    const engine = new GameEngine(engineOptions(canvas, {}, { bubbleImage }));
    engine.powerUps = activatePowerUp(createPowerUpState(), "bubble");
    const getBubbleSize = () => drawnImageCalls.filter(([image]) => image === bubbleImage).at(-1).slice(3, 5);

    engine.elapsedMs = 0;
    engine.render();
    const firstSize = getBubbleSize();
    engine.elapsedMs = 750;
    engine.render();
    const secondSize = getBubbleSize();
    assert.notDeepEqual(secondSize, firstSize, "a escala da bolha deve pulsar durante a partida");

    engine.reducedMotion = true;
    engine.elapsedMs = 1500;
    engine.render();
    const reducedMotionSize = getBubbleSize();
    engine.elapsedMs = 2250;
    engine.render();
    assert.deepEqual(getBubbleSize(), reducedMotionSize, "movimento reduzido deve manter a bolha estática");
    engine.stop();
  });
});

function moveRocketToLane(engine, lane) {
  const laneWidth = engine.view.width / 4;
  engine.rocket.x = lane * laneWidth + laneWidth / 2 - engine.rocket.width / 2;
  engine.rocket.targetX = engine.rocket.x;
}

function tickFor(engine, durationMs) {
  for (let elapsed = 0; elapsed < durationMs; elapsed += 50) engine.tick(0.05);
}

function getSafeLaneIndexes(engine) {
  const laneWidth = engine.view.width / 4;
  const samples = [0, 0.25, 0.5, 0.75, 1, 1.25];
  return [0, 1, 2, 3].filter((lane) => {
    const candidate = { x: lane * laneWidth + laneWidth / 2 - engine.rocket.width / 2, y: engine.rocket.y,
      width: engine.rocket.width, height: engine.rocket.height };
    return engine.obstacles.every((obstacle) => {
      if (!obstacle.alive) return true;
      const collisionBox = obstacle.collisionBox;
      return samples.every((seconds) => !aabbOverlaps(candidate, {
        ...collisionBox,
        y: collisionBox.y + obstacle.speed * seconds,
      }));
    });
  });
}

test("a seleção pelo centro do foguete registra acerto e recompensa imediatamente, uma única vez", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const correct = engine.answers.find((answer) => answer.correct);
    moveRocketToLane(engine, correct.lane);
    engine.answerChoiceRemainingMs = 1;
    engine.tick(0.016);
    engine.tick(0.016);
    assert.equal(engine.correctAnswers, 1);
    assert.equal(engine.incorrectAnswers, 0);
    assert.equal(engine.score, 100);
    assert.equal(engine.speed, 154);
    assert.equal(engine.currentRound.status, "animating-correct");
    tickFor(engine, 1450);
    assert.equal(engine.currentRound.status, "feedback");
    assert.equal(engine.speed, 154);
    assert.equal(engine.columnFlashColor, "#00FF00");
    engine.stop();
  });
});

test("controles de debug ajustam velocidade e duração da fase, inclusive infinita", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));

    engine.setDebugSpeed(275);
    engine.setDebugDuration(15_000);
    assert.equal(engine.getSnapshot().speed, 275);
    assert.equal(engine.getSnapshot().stageDurationMs, 15_000);
    assert.equal(engine.getSnapshot().stageProgress, 0);

    engine.setDebugDuration(0);
    engine.progressMs = 150_000;
    assert.equal(engine.getSnapshot().stageDurationMs, Infinity);
    assert.equal(engine.getSnapshot().stageProgress, 0);
    engine.tick(0.05);
    assert.equal(engine.ended, false);
    engine.stop();
  });
});

test("GODMODE blocks collision and answer penalties", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.setDebugGodmode(true);
    const speedBeforePenalty = engine.speed;

    assert.equal(engine.protectFromPenalty("obstacle"), true);
    assert.equal(engine.protectFromPenalty("question"), true);
    assert.equal(engine.speed, speedBeforePenalty);
    assert.equal(engine.getSnapshot().godmode, true);
    engine.setDebugGodmode(false);
    assert.equal(engine.getSnapshot().godmode, false);
    engine.stop();
  });
});

test("GODMODE prevents speed-triggered defeat when speed is set to zero", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.setDebugGodmode(true);
    engine.setDebugSpeed(0);

    engine.tick(0.05);

    assert.equal(engine.ended, false);
    engine.stop();
  });
});

test("debug grants exactly the five configured powerups immediately", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    for (const power of ["turbo", "bubble", "magnet", "doubler", "freeze"]) engine.grantDebugPowerUp(power);
    assert.deepEqual(engine.getSnapshot().powerUps.map(({ id }) => id), ["turbo", "bubble", "magnet", "doubler", "freeze"]);
    assert.deepEqual([engine.powerUps.magnetMs, engine.powerUps.doublerMs, engine.powerUps.freezeMs], [7000, 7000, 7000]);
    engine.stop();
  });
});

test("tocar um laser escolhe a alternativa da faixa sem causar dano", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const correctAnswer = engine.currentRound.answers.find((candidate) => candidate.correct);
    const laser = engine.answerLasers.find((candidate) => candidate.lane === correctAnswer.lane);
    const answer = engine.currentRound.answers.find((candidate) => candidate.lane === laser.lane);
    moveRocketToLane(engine, laser.lane);
    laser.y = engine.rocket.y - laser.height;
    engine.answerChoiceRemainingMs = 2000;
    const speedBeforeTouch = engine.speed;

    engine.tick(0.05);
    engine.tick(0.05);

    assert.equal(engine.currentRound.selectedAnswer, answer);
    assert.equal(engine.currentRound.result.lane, laser.lane);
    assert.ok(engine.particles.length > 0);
    assert.ok(engine.particles.every((particle) => particle.color === laser.color));
    assert.equal(laser.alive, true, "laser remains visible while fading out");
    assert.ok(engine.answerLasers.every((answerLaser) => answerLaser.fadeOutElapsedMs === 0), "all lasers start fading on the same frame");
    assert.equal(engine.rocket.damageFeedbackRemainingMs, 0);
    assert.equal(engine.speed, speedBeforeTouch + SPEED.correctAnswerBonus);
    engine.tick(0.14);
    assert.ok(engine.answerLasers.every((answerLaser) => answerLaser.opacity > 0 && answerLaser.opacity < 1));
    assert.equal(new Set(engine.answerLasers.map((answerLaser) => answerLaser.opacity)).size, 1, "all lasers fade at the same rate");
    engine.stop();
  });
});

test("quatro lasers aparecem no topo, um por alternativa e na cor da faixa", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    assert.equal(engine.answerLasers.length, 4);
    for (const laser of engine.answerLasers) {
      assert.equal(laser.y, 0);
      assert.equal(laser.color, ["#00FFFF", "#FF00FE", "#FFFF00", "#FFFFFF"][laser.lane]);
    }
    engine.stop();
  });
});

test("toque na borda visível do laser seleciona a resposta mesmo quando o feixe se move", () => {
  withCanvasEnvironment(({ canvas, canvasListeners }) => {
    const rect = { left: 50, top: 20, width: 1080, height: 900 };
    canvas.parentElement.getBoundingClientRect = () => rect;
    canvas.getBoundingClientRect = () => rect;
    canvas.clientWidth = rect.width;
    const engine = new GameEngine(engineOptions(canvas));
    const answer = engine.answers.find((candidate) => candidate.correct);
    const laser = engine.answerLasers.find((candidate) => candidate.lane === answer.lane);
    laser.y = 170;
    laser.sheet = { complete: true, naturalWidth: 252, naturalHeight: 73 * 8 };
    const click = {
      pointerId: 1,
      pointerType: "mouse",
      clientX: rect.left + (laser.x + laser.width * 0.16) * engine.view.scale,
      clientY: rect.top + (laser.y - 12) * engine.view.scale,
    };
    canvasListeners.get("pointerdown")(click);
    assert.equal(engine.currentRound.result, null);
    laser.y += 50;
    canvasListeners.get("pointerup")(click);
    assert.equal(engine.currentRound.selectedAnswer, answer);
    assert.equal(engine.correctAnswers, 1);
    assert.ok(engine.answerLasers.every((beam) => beam.fadeOutElapsedMs === 0));
    tickFor(engine, 120);
    assert.ok(engine.answerLasers.every((beam) => beam.opacity > 0 && beam.opacity < 1));
    tickFor(engine, 200);
    assert.ok(engine.answerLasers.every((beam) => !beam.alive));
    engine.stop();
  });
});

test("o fim da contagem da pergunta também inicia o fade dos lasers", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.answerChoiceRemainingMs = 1;
    engine.tick(0.02);
    assert.ok(engine.currentRound.result);
    assert.ok(engine.answerLasers.every((beam) => beam.fadeOutElapsedMs === 0));
    engine.stop();
  });
});

test("respostas acompanham e ficam centralizadas sobre cada laser", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const laser = engine.answerLasers[0];
    const answer = engine.currentRound.answers.find((candidate) => candidate.lane === laser.lane);
    const initialY = answer.y;
    engine.tick(0.05);
    assert.equal(answer.x + answer.width / 2, laser.x + laser.width / 2);
    assert.equal(answer.y, laser.y - answer.height - 8);
    assert.ok(answer.y < initialY, "answer cards enter from above with their lasers");
    engine.stop();
  });
});

test("controles, obstáculos e progresso continuam ativos durante animação de resposta", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const correct = engine.answers.find((answer) => answer.correct);
    moveRocketToLane(engine, correct.lane);
    const speed = engine.speed;
    const beam = engine.answerLasers.find((laser) => laser.lane === correct.lane);
    assert.equal(beam.width, engine.view.width / 4);
    beam.y = engine.rocket.y;
    engine.updateQuestions(0, 0);
    assert.equal(engine.speed, speed + SPEED.correctAnswerBonus);
    assert.equal(engine.columnFlashLane, correct.lane);
    assert.equal(engine.columnFlashColor, "#00FF00");
    assert.equal(engine.getSnapshot().answerResult.correct, true);
    const initialX = engine.rocket.x;
    let inputUpdates = 0;
    engine.input.apply = (rocket) => {
      inputUpdates += 1;
      rocket.targetX = Math.min(rocket.x + 30, engine.view.width - rocket.width);
    };
    const obstacleX = engine.rocket.x < engine.view.width / 2 ? 270 : 0;
    const obstacle = new Obstacle({ id: "asteroid", x: obstacleX, y: 0, width: 30, height: 30 });
    engine.obstacles.push(obstacle);
    const initialObstacleY = obstacle.y;
    const initialProgress = engine.progressMs;

    engine.tick(0.05);

    assert.equal(inputUpdates, 1);
    assert.ok(engine.rocket.x > initialX);
    assert.ok(obstacle.y > initialObstacleY);
    assert.ok(engine.progressMs > initialProgress);
    assert.equal(engine.currentRound.status, "animating-correct");
    assert.equal(engine.correctAnswers, 1);
    engine.stop();
  });
});

test("acerto e erro consecutivos resolvem uma vez e limpam o feedback entre questões", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas, {}, { runId: "consecutive-answers-test", rng: () => 0.43 }));
    const firstRound = engine.currentRound;
    const firstCorrect = firstRound.answers.find((answer) => answer.correct);
    assert.equal(engine.resolveCurrentAnswer(firstCorrect), true);
    assert.equal(engine.resolveCurrentAnswer(firstCorrect), false);
    tickFor(engine, 2150);
    assert.equal(firstRound.status, "waiting-next-question");
    assert.deepEqual(engine.answers, []);

    engine.interQuestionRemainingMs = 1;
    engine.rocket.triggerDamageFeedback(250);
    engine.tick(0.05);
    assert.equal(engine.roundNumber, 2);
    assert.notEqual(engine.currentRound.id, firstRound.id);
    assert.equal(engine.columnFlashRemainingMs, 0);
    assert.equal(engine.rocket.damageFeedbackRemainingMs, 0, "the next question should not inherit previous damage feedback");

    const secondWrong = engine.currentRound.answers.find((answer) => !answer.correct);
    assert.equal(engine.resolveCurrentAnswer(secondWrong), true);
    let movementUpdates = 0;
    engine.input.apply = (rocket) => {
      movementUpdates += 1;
      rocket.targetX = Math.min(rocket.x + 24, engine.view.width - rocket.width);
    };
    const xBeforeErrorFeedback = engine.rocket.x;
    tickFor(engine, 700);

    assert.equal(movementUpdates, 14);
    assert.ok(engine.rocket.x > xBeforeErrorFeedback);
    assert.equal(engine.correctAnswers, 1);
    assert.equal(engine.incorrectAnswers, 1);
    assert.equal(engine.resolveCurrentAnswer(secondWrong), false);
    assert.equal(engine.currentRound.status, "waiting-next-question");
    assert.deepEqual(engine.answers, []);
    engine.stop();
  });
});

test("resposta incorreta pisca vermelho sem recompensa e acerto respeita o limite de velocidade", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const wrong = engine.answers.find((answer) => !answer.correct);
    moveRocketToLane(engine, wrong.lane);
    engine.answerChoiceRemainingMs = 1;
    engine.tick(0.016);
    engine.tick(0.016);
    assert.equal(engine.incorrectAnswers, 1);
    assert.equal(engine.speed, 82);
    assert.equal(engine.currentRound.status, "animating-incorrect");
    assert.equal(engine.columnFlashColor, "#FF3030");
    assert.ok(engine.rocket.damageFeedbackRemainingMs > 0, "an incorrect answer should damage the rocket");
    tickFor(engine, 700);
    assert.equal(engine.currentRound.status, "waiting-next-question");
    engine.stop();

    const capped = new GameEngine(engineOptions(canvas, {}, { runId: "speed-cap-test" }));
    const correct = capped.answers.find((answer) => answer.correct);
    moveRocketToLane(capped, correct.lane);
    capped.answerChoiceRemainingMs = 1;
    capped.speed = 315;
    capped.tick(0.016);
    tickFor(capped, 1450);
    assert.equal(capped.speed, 320);
    capped.stop();

    const unanswered = new GameEngine(engineOptions(canvas, {}, { runId: "unanswered-feedback-test" }));
    assert.equal(unanswered.resolveCurrentAnswer(null), true);
    assert.ok(unanswered.rocket.damageFeedbackRemainingMs > 0, "an unanswered question should damage the rocket");
    unanswered.stop();
  });
});

test("velocidade zerada causa derrota e uma fase concluída causa vitória", () => {
  withCanvasEnvironment(({ canvas }) => {
    const outcomes = [];
    const defeated = new GameEngine(engineOptions(canvas, { onOutcome: (outcome) => outcomes.push(outcome) }, { runId: "defeat-test" }));
    const wrong = defeated.answers.find((answer) => !answer.correct);
    moveRocketToLane(defeated, wrong.lane);
    defeated.answerChoiceRemainingMs = 1;
    defeated.speed = 20;
    defeated.tick(0.016);
    tickFor(defeated, 700);
    defeated.tick(0.016);
    assert.equal(defeated.ended, false, "a fatal wrong answer should finish after its damage animation");
    tickFor(defeated, 250);
    assert.equal(outcomes.filter((outcome) => outcome === "defeat").length, 1);
    assert.equal(defeated.ended, true);
    defeated.stop();

    const victory = new GameEngine(engineOptions(canvas, { onOutcome: (outcome) => outcomes.push(outcome) }, { durationMs: 10, runId: "victory-test" }));
    victory.tick(0.02);
    victory.tick(0.02);
    assert.equal(outcomes.filter((outcome) => outcome === "victory").length, 1);
    assert.equal(victory.getSnapshot().progressMs, 10);
    victory.stop();
  });
});

test("a vitória mantém o tráfego sem colisões enquanto o foguete sai pelo topo", () => {
  withCanvasEnvironment(({ canvas, scheduled, strokeRects, translations, drawnImages }) => {
    const events = [];
    const engine = new GameEngine(engineOptions(canvas, {
      onOutcome: (outcome, snapshot, presentation) => events.push([outcome, snapshot, presentation]),
      onVictoryLaunchComplete: () => events.push(["launch-complete"]),
    }, { durationMs: 10 }));
    engine.showHitboxes = true;
    const obstacle = new Obstacle({ id: "asteroid", x: engine.rocket.x, y: engine.rocket.y, width: 44, height: 44 });
    const coin = new Collectible({ x: engine.rocket.x, y: engine.rocket.y, width: 25, height: 25, speed: 60 });
    engine.obstacles.push(obstacle);
    engine.collectibles.push(coin);
    engine.collectibleAcc = 10000;
    const initialLaserY = engine.answerLasers[0].y;
    const initialAnswerY = engine.answers[0].y;
    const initialCoinY = coin.y;
    const initialObstacleY = obstacle.y;
    engine.start();
    engine.tick(0.02);

    assert.equal(events.length, 1, "o resultado da partida é registrado assim que ela termina");
    const [[outcome, snapshot, presentation]] = events;
    assert.equal(outcome, "victory");
    assert.deepEqual(presentation, { launching: true });
    assert.equal(scheduled.size, 1, "o loop continua apenas para a decolagem");
    assert.equal(snapshot.stageProgress, 1);

    translations.length = 0;
    strokeRects.length = 0;
    drawnImages.length = 0;
    const backgroundBeforeLaunch = engine.backgroundOffsetY;
    const streaksBeforeLaunch = engine.speedStreaks.map(({ y }) => y);
    tickFor(engine, 900);
    assert.ok(engine.backgroundOffsetY < backgroundBeforeLaunch, "o terreno continua rolando durante a decolagem");
    assert.notDeepEqual(engine.speedStreaks.map(({ y }) => y), streaksBeforeLaunch, "os rastros também continuam em movimento");
    assert.equal(translations.some(([x, y]) => x === 0 && y < 0), false, "o foguete carrega antes de subir");
    assert.equal(strokeRects.some(({ color }) => color === "#fb7185"), false, "a decolagem não deixa uma hitbox separada no cenário");
    assert.ok(drawnImages.some(({ src }) => src?.includes("/lasers/")), "as alternativas continuam no voo");
    assert.ok(engine.answerLasers[0].y > initialLaserY && engine.answers[0].y > initialAnswerY);
    assert.ok(coin.alive && coin.y > initialCoinY && engine.collectibles.length === 1);
    assert.ok(obstacle.alive && obstacle.y > initialObstacleY);
    assert.equal(snapshot.coins, 0);
    assert.equal(events.length, 1, "a tela de resultado espera a decolagem");

    const lastRise = () => -translations.findLast(([x]) => x === 0)[1];
    tickFor(engine, 600);
    const firstRise = lastRise();
    assert.ok(firstRise > 20, "o foguete sobe no cenário da partida");
    tickFor(engine, 600);
    assert.ok(lastRise() - firstRise > firstRise, "o foguete acelera ao subir");
    tickFor(engine, 700);
    assert.ok(lastRise() > engine.rocket.y + engine.rocket.height);
    assert.equal(events.length, 1, "o resultado espera depois que o foguete sai da tela");
    assert.deepEqual(engine.getSnapshot(), snapshot, "a decolagem não altera as estatísticas da partida");

    tickFor(engine, 350);
    assert.deepEqual(events.map(([type]) => type), ["victory", "launch-complete"]);
    assert.equal(scheduled.size, 0);
    tickFor(engine, 300);
    assert.equal(events.length, 2);
    engine.stop();
  });
});

test("a decolagem acompanha o tempo real em frames lentos", () => {
  withCanvasEnvironment(({ canvas }) => {
    let completed = 0;
    const engine = new GameEngine(engineOptions(canvas, { onVictoryLaunchComplete: () => { completed += 1; } }));
    engine.finish("victory");
    engine.tick(0.05, 0.9);
    assert.equal(engine.victoryLaunchMs, 900);
    engine.tick(0.05, 1.9);
    assert.equal(completed, 0);
    engine.tick(0.05, 0.35);
    assert.equal(completed, 1);
    engine.stop();
  });
});

test("o rastro de mel substitui o fogo adicional do turbo e da decolagem", () => {
  withCanvasEnvironment(({ canvas, drawnImages }) => {
    const engine = new GameEngine({ ...engineOptions(canvas), cosmetics: ["trail"] });
    const ctx = canvas.getContext("2d");
    let flameFills = 0;
    let emberFills = 0;
    ctx.fill = () => { flameFills += 1; };
    ctx.fillRect = () => { emberFills += 1; };
    engine.powerUps = activatePowerUp(createPowerUpState(), "turbo");
    engine.turboSpeedFactor = 2;
    engine.renderPowerUpRocketEffects();
    engine.victoryLaunchMs = 1200;
    drawnImages.length = 0;
    engine.renderVictoryLaunch();
    assert.equal(flameFills, 0);
    assert.equal(emberFills, 0);
    assert.ok(drawnImages.some(({ src }) => src?.includes("rocket-trail")));
    engine.stop();
  });
});

test("trocar de aba durante a decolagem encerra a animação uma vez", () => {
  withCanvasEnvironment(({ canvas, scheduled }) => {
    const previousDocument = globalThis.document;
    globalThis.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };
    try {
      let completed = 0;
      const engine = new GameEngine(engineOptions(canvas, { onVictoryLaunchComplete: () => { completed += 1; } }));
      engine.start();
      engine.finish("victory");
      globalThis.document.visibilityState = "hidden";
      engine.onVisibilityChange();
      engine.onVisibilityChange();
      assert.equal(completed, 1);
      assert.equal(scheduled.size, 0);
      engine.stop();
    } finally {
      globalThis.document = previousDocument;
    }
  });
});

test("modo infinito ultrapassa o tempo da fase e tem placar de sobrevivência próprio", () => {
  withCanvasEnvironment(({ canvas }) => {
    const session = { ...createSession(10), mode: "endless" };
    const outcomes = [];
    const engine = new GameEngine(engineOptions(canvas, { onOutcome: (outcome) => outcomes.push(outcome) }, { session }));
    engine.setDebugDuration(10);
    engine.correctAnswers = 2;
    engine.coins = 3;
    tickFor(engine, 1200);
    const snapshot = engine.getSnapshot();
    assert.deepEqual(outcomes, []);
    assert.equal(snapshot.stageId, null);
    assert.equal(snapshot.endlessScore, 285);
    assert.equal(snapshot.stageProgress, 0);
    engine.stop();
  });
});

test("o infinito perde um coração por erro ou impacto e termina quando perde o terceiro", () => {
  withCanvasEnvironment(({ canvas }) => {
    const session = { ...createSession(), mode: "endless" };
    const outcomes = [];
    const engine = new GameEngine(engineOptions(canvas, {
      onOutcome: (outcome, snapshot) => outcomes.push([outcome, snapshot.lives, snapshot.elapsedMs]),
    }, { session }));
    const collide = () => {
      engine.obstacles.push(new Obstacle({ id: "asteroid", x: engine.rocket.x, y: engine.rocket.y, width: 44, height: 44 }));
      engine.tick(0.016);
    };
    const initialSpeed = engine.getSnapshot().speed;
    const entitySpeed = engine.getEntitySpeed(100);
    assert.equal(engine.getSnapshot().lives, 3);

    engine.grantDebugPowerUp("bubble");
    collide();
    assert.equal(engine.getSnapshot().lives, 3, "a bolha absorve um impacto");

    const wrong = engine.answers.find((answer) => !answer.correct);
    assert.equal(engine.resolveCurrentAnswer(wrong), true);
    assert.equal(engine.resolveCurrentAnswer(wrong), false);
    assert.equal(engine.getSnapshot().lives, 2);
    assert.equal(engine.getSnapshot().speed, initialSpeed);

    collide();
    assert.equal(engine.getSnapshot().lives, 2, "um impacto imediato é ignorado");
    engine.pause();
    tickFor(engine, ENDLESS.invulnerabilityMs);
    engine.resume();
    collide();
    assert.equal(engine.getSnapshot().lives, 2, "a proteção congela na pausa");
    tickFor(engine, ENDLESS.invulnerabilityMs);
    collide();
    assert.equal(engine.getSnapshot().lives, 1);
    assert.equal(engine.getEntitySpeed(100), entitySpeed);
    tickFor(engine, ENDLESS.invulnerabilityMs);
    collide();
    assert.equal(engine.getSnapshot().lives, 0);
    const { elapsedMs } = engine.getSnapshot();
    tickFor(engine, 1000);
    assert.deepEqual(outcomes, [["defeat", 0, elapsedMs]], "a animação de derrota não conta como tempo de sobrevivência");
    engine.stop();
  });
});

test("o infinito mantém a velocidade de voo após acerto e tentativa de usar Turbo", () => {
  withCanvasEnvironment(({ canvas }) => {
    const session = { ...createSession(), mode: "endless" };
    const engine = new GameEngine(engineOptions(canvas, {}, { session }));
    const speed = engine.getSnapshot().speed;
    engine.resolveCurrentAnswer(engine.answers.find((answer) => answer.correct));
    engine.grantDebugPowerUp("turbo");
    tickFor(engine, 1500);
    assert.equal(engine.getSnapshot().speed, speed);
    assert.equal(engine.getEntitySpeed(100), 100);
    engine.stop();
  });
});

test("na campanha, a velocidade começa a cair ao atingir 50 km/h e pode levar à derrota", () => {
  withCanvasEnvironment(({ canvas }) => {
    const outcomes = [];
    const engine = new GameEngine(engineOptions(canvas, {
      onOutcome: (outcome) => outcomes.push(outcome),
    }, { initialQuestionDelayMs: 20_000 }));
    engine.setDebugSpeed(51);
    tickFor(engine, 1000);
    assert.equal(engine.getSnapshot().speed, 51);
    engine.setDebugSpeed(50);
    engine.pause();
    tickFor(engine, 1000);
    assert.equal(engine.getSnapshot().speed, 50);
    engine.resume();
    tickFor(engine, 1000);
    assert.ok(engine.getSnapshot().speed <= 32);
    tickFor(engine, 2000);
    assert.deepEqual(outcomes, ["defeat"]);
    engine.stop();
  });
});

test("rastros acima de 85 km/h ganham camadas à medida que a nave acelera", () => {
  withCanvasEnvironment(({ canvas, strokeColors }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const countStrokes = (speed) => {
      strokeColors.length = 0;
      engine.setDebugSpeed(speed);
      engine.render();
      return strokeColors.length;
    };
    const below = countStrokes(85);
    const above = countStrokes(100);
    assert.ok(above > below);
    assert.ok(countStrokes(300) > above);
    engine.reducedMotion = true;
    assert.equal(countStrokes(300), below);
    engine.stop();
  });
});

test("movimento reduzido apresenta o resultado da vitória imediatamente", () => {
  withCanvasEnvironment(({ canvas, scheduled }) => {
    const presentations = [];
    const engine = new GameEngine(engineOptions(canvas, {
      onOutcome: (_outcome, _snapshot, presentation) => presentations.push(presentation),
      onVictoryLaunchComplete: () => assert.fail("não há animação para concluir"),
    }, { durationMs: 10, reducedMotion: true }));
    engine.start();
    engine.tick(0.02);

    assert.deepEqual(presentations, [{ launching: false }]);
    assert.equal(scheduled.size, 0);
    engine.stop();
  });
});

test("pausa, retomada e reinício não deixam frames nem estado antigos ativos", () => {
  withCanvasEnvironment(({ canvas, scheduled, observers }) => {
    const first = new GameEngine(engineOptions(canvas, {}, { runId: "first-attempt" }));
    first.start();
    assert.equal(scheduled.size, 1);
    first.pause();
    first.pause();
    assert.equal(scheduled.size, 0);
    first.resume();
    first.resume();
    assert.equal(scheduled.size, 1);
    first.stop();
    first.stop();
    assert.equal(scheduled.size, 0);
    assert.equal(observers[0].disconnected, true);

    const restarted = new GameEngine(engineOptions(canvas, {}, { runId: "second-attempt" }));
    assert.equal(restarted.getSnapshot().runId, "second-attempt");
    assert.equal(restarted.speed, 120);
    assert.equal(restarted.score, 0);
    assert.equal(restarted.elapsedMs, 0);
    restarted.start();
    assert.equal(scheduled.size, 1);
    restarted.stop();
    assert.equal(scheduled.size, 0);
  });
});

test("alterar o modo de controle enquanto pausado preserva a rodada e o progresso", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const round = engine.currentRound;
    engine.score = 250;
    engine.progressMs = 2400;
    engine.pause();

    engine.setControlMode("keyboard");

    assert.equal(engine.paused, true);
    assert.equal(engine.currentRound, round);
    assert.equal(engine.score, 250);
    assert.equal(engine.progressMs, 2400);
    engine.stop();
  });
});

test("pausa congela a janela de resposta e a animação de perspectiva", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.answerChoiceRemainingMs = 20;
    engine.pause();
    engine.tick(0.05);
    assert.equal(engine.answerChoiceRemainingMs, 20);
    assert.equal(engine.currentRound.status, "awaiting-resolution");

    const correct = engine.answers.find((answer) => answer.correct);
    moveRocketToLane(engine, correct.lane);
    engine.resume();
    engine.answerChoiceRemainingMs = 1;
    engine.tick(0.016);
    assert.equal(engine.currentRound.status, "animating-correct");
    const animationTime = engine.answerAnimationElapsedMs;
    engine.pause();
    engine.tick(0.05);
    assert.equal(engine.answerAnimationElapsedMs, animationTime);
    assert.equal(engine.correctAnswers, 1);
    engine.stop();
  });
});

test("intervalo após resolução esconde opções, respeita pausa e não duplica questões", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas, {}, { runId: "question-gap-test", rng: () => 0.43 }));
    const wrong = engine.answers.find((answer) => !answer.correct);
    moveRocketToLane(engine, wrong.lane);
    engine.answerChoiceRemainingMs = 1;
    engine.tick(0.016);
    tickFor(engine, 700);
    assert.equal(engine.currentRound.status, "waiting-next-question");
    assert.equal(engine.interQuestionRemainingMs, 6580);
    assert.equal(engine.getSnapshot().question, null);
    assert.ok(engine.answers.every((answer) => !answer.alive));

    const resolvedRound = engine.roundNumber;
    engine.startNextQuestion();
    assert.equal(engine.roundNumber, resolvedRound);
    engine.interQuestionRemainingMs = 1000;
    engine.pause();
    engine.tick(0.05);
    assert.equal(engine.interQuestionRemainingMs, 1000);
    engine.resume();
    engine.tick(0.05);
    assert.equal(engine.interQuestionRemainingMs, 950);

    engine.interQuestionRemainingMs = 1;
    engine.tick(0.05);
    assert.equal(engine.roundNumber, resolvedRound + 1);
    assert.equal(engine.currentRound.status, "awaiting-resolution");
    assert.equal(engine.answers.filter((answer) => answer.alive).length, 4);
    engine.finish("defeat");
    const finishedRound = engine.roundNumber;
    assert.equal(engine.interQuestionRemainingMs, 0);
    engine.startNextQuestion();
    engine.tick(0.05);
    assert.equal(engine.roundNumber, finishedRound);
    engine.stop();

    const restarted = new GameEngine(engineOptions(canvas, {}, { runId: "question-gap-restart" }));
    assert.equal(restarted.interQuestionRemainingMs, 0);
    assert.equal(restarted.answerChoiceRemainingMs, 6500);
    restarted.stop();
  });
});

test("colisão com obstáculo ativa efeitos temporários e a pausa congela os perigos", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const hazard = new Obstacle({ id: "asteroid", x: engine.rocket.x, y: engine.rocket.y, width: 44, height: 44 });
    engine.obstacles.push(hazard);
    const initialSpeed = engine.speed;
    engine.tick(0.016);
    engine.tick(0.016);
    assert.equal(engine.speed, initialSpeed, "a colisão não altera a velocidade-base da partida");
    assert.equal(engine.getSnapshot().speed, 76, "o medidor mostra a velocidade temporariamente reduzida");
    assert.ok(engine.getSnapshot().collisionAlertRemainingMs > 1450, "o alerta permanece ativo por cerca de 1,5 segundo");
    assert.equal(engine.getSnapshot().collisionAlertSequence, 1);
    assert.equal(engine.getEntitySpeed(100), 65, "o deslocamento dos perigos também diminui temporariamente");
    assert.equal(hazard.alive, false);
    assert.ok(engine.rocket.damageFeedbackRemainingMs > 0);
    assert.equal(engine.particles.length, 24, "a collision should create one localized burst of 24 particles");

    const pausedHazard = new Obstacle({ id: "asteroid", x: 20, y: 10, width: 44, height: 44 });
    engine.obstacles.push(pausedHazard);
    engine.pause();
    const damageRemaining = engine.rocket.damageFeedbackRemainingMs;
    const y = pausedHazard.y;
    engine.tick(0.5);
    assert.equal(pausedHazard.y, y);
    assert.equal(engine.rocket.damageFeedbackRemainingMs, damageRemaining);
    assert.equal(engine.getSnapshot().collisionAlertSequence, 1, "a colisão protegida não dispara um novo alerta");
    engine.stop();
  });
});

test("a velocidade recupera o valor-base depois da janela e da recuperação do impacto", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.obstacles.push(new Obstacle({ id: "asteroid", x: engine.rocket.x, y: engine.rocket.y, width: 44, height: 44 }));
    engine.tick(0.016);

    tickFor(engine, 2600);
    assert.equal(engine.getSnapshot().collisionAlertRemainingMs, 0, "o alerta visual termina antes da recuperação completa da velocidade");
    assert.equal(engine.getSnapshot().speed, 98, "a recuperação gradual continua perceptível a meio do percurso");
    tickFor(engine, 600);
    assert.equal(engine.getSnapshot().speed, 120, "a velocidade retorna ao valor atualizado da partida");
    engine.stop();
  });
});

test("alerta de baixa velocidade entra a 60 km/h e só sai quando alcança 70 km/h", () => {
  withCanvasEnvironment(({ canvas }) => {
    const snapshots = [];
    const engine = new GameEngine(engineOptions(canvas, { onHud: (snapshot) => snapshots.push(snapshot) }));
    for (const [speed, alert] of [[65, false], [60, true], [65, true], [70, false], [65, false]]) {
      engine.setDebugSpeed(speed);
      assert.equal(snapshots.at(-1).lowSpeedAlert, alert);
    }
    engine.stop();
  });
});

test("alerta de baixa velocidade acompanha a recuperação do impacto depois do aviso de colisão", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const collide = () => {
      engine.obstacles.push(new Obstacle({ id: "asteroid", x: engine.rocket.x, y: engine.rocket.y, width: 44, height: 44 }));
      engine.tick(0.016);
    };

    collide();
    assert.ok(engine.getSnapshot().collisionAlertRemainingMs > 0);
    assert.equal(engine.getSnapshot().lowSpeedAlert, false, "um impacto acima de 60 km/h conserva o HUD normal");

    engine.setDebugSpeed(100);
    collide();
    assert.equal(engine.getSnapshot().speed, 56);
    assert.equal(engine.getSnapshot().lowSpeedAlert, true);
    tickFor(engine, 1600);
    assert.equal(engine.getSnapshot().collisionAlertRemainingMs, 0);
    assert.equal(engine.getSnapshot().lowSpeedAlert, true);
    tickFor(engine, 1600);
    assert.equal(engine.getSnapshot().speed, 100);
    assert.equal(engine.getSnapshot().lowSpeedAlert, false);
    engine.stop();
  });
});

test("uma nova colisão reinicia o alerta e a redução temporária sem acumular", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.obstacles.push(new Obstacle({ id: "asteroid", x: engine.rocket.x, y: engine.rocket.y, width: 44, height: 44 }));
    engine.tick(0.016);
    tickFor(engine, 1000);
    assert.ok(engine.getSnapshot().collisionAlertRemainingMs < 600);

    engine.obstacles.push(new Obstacle({ id: "comet", x: engine.rocket.x, y: engine.rocket.y, width: 44, height: 44 }));
    engine.tick(0.016);

    assert.equal(engine.getSnapshot().collisionAlertSequence, 2);
    assert.ok(engine.getSnapshot().collisionAlertRemainingMs > 1450);
    assert.equal(engine.speed, 120, "a velocidade-base não acumula penalidades");
    assert.equal(engine.getSnapshot().speed, 76, "a nova colisão retoma a redução pelo mesmo nível");
    engine.stop();
  });
});

test("partículas de folha não aparecem nas fases da Terra nem em outros planetas", () => {
  withCanvasEnvironment(({ canvas }) => {
    const earth = new GameEngine(engineOptions(canvas));
    assert.deepEqual(earth.leaves, []);
    earth.tick(0.05);
    assert.deepEqual(earth.leaves, []);
    earth.pause();
    earth.tick(0.5);
    assert.deepEqual(earth.leaves, []);
    earth.stop();

    const mars = PLANETS.find(({ id }) => id === "mars");
    const otherPlanet = new GameEngine(engineOptions(canvas, {}, {
      session: { planet: mars, stage: mars.stages[0], difficulty: getPlanetDifficulty(mars.id), obstacles: [] },
    }));
    assert.deepEqual(otherPlanet.leaves, []);
    otherPlanet.stop();
  });
});

test("redução temporária do impacto preserva movimento e não causa derrota", () => {
  withCanvasEnvironment(({ canvas }) => {
    const outcomes = [];
    const engine = new GameEngine(engineOptions(canvas, { onOutcome: (outcome) => outcomes.push(outcome) }));
    engine.speed = 20;
    engine.obstacles.push(new Obstacle({ id: "fatal-asteroid", x: engine.rocket.x, y: engine.rocket.y, width: 44, height: 44 }));

    engine.tick(0.016);

    assert.equal(engine.ended, false);
    assert.equal(engine.pendingOutcome, null, "a redução temporária não deve derrotar o jogador");
    assert.equal(engine.getSnapshot().speed, 6, "a velocidade segue positiva após a colisão");
    assert.equal(engine.particles.length, 24);
    assert.ok(engine.rocket.damageFeedbackRemainingMs > 0);

    tickFor(engine, 500);
    assert.equal(engine.ended, false);
    assert.deepEqual(outcomes, []);
    engine.stop();
  });
});

test("a moeda gira durante o voo e mantém a face inteira em movimento reduzido", () => {
  withCanvasEnvironment(({ canvas, drawnImageCalls }) => {
    const coin = new Collectible({ id: "coin-spin", kind: "coin", x: 0, y: 90, width: 32, height: 32 });
    const ctx = canvas.getContext("2d");
    coin.render(ctx);
    assert.equal(drawnImageCalls.at(-1)[3], 32);

    coin.update(0.675, false);
    coin.render(ctx);
    assert.ok(drawnImageCalls.at(-1)[3] < 8);
    assert.equal(drawnImageCalls.at(-1)[4], 32);

    coin.render(ctx, true);
    assert.equal(drawnImageCalls.at(-1)[3], 32);
  });
});

test("moedas coletadas atualizam o HUD uma vez por item", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.collectibles.push(new Collectible({ id: "coin", kind: "coin", x: engine.rocket.x, y: engine.rocket.y, width: 24, height: 24 }));
    engine.tick(0.016);
    engine.tick(0.016);
    assert.equal(engine.getSnapshot().coins, 1);
    assert.equal(engine.collectibles.length, 0);
    engine.stop();
  });
});

test("ímã conduz moedas até a nave e a coleta usa a contagem existente", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.session.obstacles = [];
    const coin = new Collectible({ id: "coin", kind: "coin", x: 0, y: 120, width: 24, height: 24, speed: 0 });
    engine.collectibles.push(coin);
    engine.powerUps = activatePowerUp(createPowerUpState(), "magnet");
    const startX = coin.x;
    let frames = 0;
    for (; frames < 100 && engine.coins === 0; frames += 1) engine.tick(0.05);
    assert.ok(coin.x > startX, "the coin moves toward the rocket");
    assert.equal(engine.coins, 1, "the coin is automatically collected and credited once");
    assert.equal(engine.powerUps.magnetMs, 7000 - frames * 50, "the seven second effect counts down during active play");
    engine.stop();
  });
});

test("duplicador dobra moedas normais e moedas atraídas, e expira sem alterar moedas", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.session.obstacles = [];
    engine.powerUps = activatePowerUp(createPowerUpState(), "doubler");
    engine.collectibles.push(new Collectible({ id: "coin-a", kind: "coin", x: engine.rocket.x, y: engine.rocket.y, width: 24, height: 24 }));
    engine.tick(0.016);
    assert.equal(engine.coins, 2);
    engine.powerUps.doublerMs = 1;
    engine.collectibles.push(new Collectible({ id: "coin-b", kind: "coin", x: engine.rocket.x, y: engine.rocket.y, width: 24, height: 24 }));
    engine.tick(0.016);
    assert.equal(engine.coins, 3, "a coin collected after expiration has normal value");
    engine.stop();
  });
});

test("bolha protege contra uma penalidade e é consumida no primeiro impacto", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.powerUps = activatePowerUp(createPowerUpState(), "bubble");
    const wrong = engine.answers.find((answer) => !answer.correct);
    assert.equal(engine.resolveCurrentAnswer(wrong), true);
    assert.equal(engine.speed, 120, "bubble prevents the wrong-answer speed penalty");
    assert.equal(engine.powerUps.bubble, false, "bubble absorbs that penalty");

    assert.equal(engine.protectFromPenalty("obstacle"), false, "later obstacle impacts work normally");
    engine.powerUps = activatePowerUp(engine.powerUps, "bubble");
    assert.equal(engine.protectFromPenalty("obstacle"), true, "bubble protects from a collision");
    assert.equal(engine.powerUps.bubble, false);
    engine.stop();
  });
});

test("caixa coletada inicia roleta enquanto o progresso continua", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.mysteryBox = new MysteryBox({ x: engine.rocket.x, y: engine.rocket.y, speed: 0 });
    engine.tick(0.05);
    assert.equal(engine.mysteryBox, null);
    assert.equal(engine.powerUps.rouletteMs, 1000);
    const progressAtPickup = engine.progressMs;
    tickFor(engine, 1000);
    assert.ok(engine.progressMs > progressAtPickup, "the game progresses during the roulette animation");
    assert.equal(engine.powerUps.rouletteMs, 0);
    assert.ok(engine.getSnapshot().powerUps.length > 0, "a power is revealed when the roulette ends");
    engine.stop();
  });
});

test("roleta desenha a arte do poder em um cartão quadrado com borda branca", () => {
  withCanvasEnvironment(({ canvas, drawnImageCalls, roundedCards, strokeColors }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.powerUps.rouletteMs = 500;
    engine.render();

    const cardImage = drawnImageCalls.find(([image]) => image.src?.endsWith("/assets/powerups/turbo.webp"));
    assert.ok(cardImage, "a arte do poder deve ser desenhada no canvas");
    assert.equal(cardImage[3], cardImage[4], "a área da imagem deve ser quadrada");
    assert.equal(engine.powerUpImages.turbo.src, "/assets/powerups/turbo.webp");
    assert.equal(roundedCards[0][2], roundedCards[0][3], "o cartão deve manter proporção 1:1");
    assert.equal(strokeColors.at(-1), "#fff", "o contorno do cartão deve ser branco");
    engine.stop();
  });
});

test("poder sorteado faz zoom e fade suaves e a apresentação termina", () => {
  withCanvasEnvironment(({ canvas, drawnImageCalls, drawnImageAlphas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.pendingPowerUp = "doubler";
    engine.powerUps.rouletteMs = 1;
    engine.tick(0.05);
    assert.deepEqual(engine.powerUpReveal, { id: "doubler", elapsedMs: 0 });

    const getRevealSize = () => drawnImageCalls.filter(([image]) => image.src?.endsWith("/assets/powerups/doubler.webp")).at(-1).slice(3, 5);
    engine.render();
    const initialSize = getRevealSize();
    engine.tick(0.05);
    engine.render();
    const zoomedSize = getRevealSize();
    assert.ok(zoomedSize[0] > initialSize[0], "a imagem sorteada deve aumentar de tamanho");

    for (let frame = 0; frame < 9; frame += 1) engine.tick(0.05);
    engine.render();
    const revealDrawIndex = drawnImageCalls.findLastIndex(([image]) => image.src?.endsWith("/assets/powerups/doubler.webp"));
    assert.ok(drawnImageAlphas[revealDrawIndex] < 0.6, "a imagem deve ficar translúcida durante a saída");

    for (let frame = 0; frame < 10; frame += 1) engine.tick(0.05);
    assert.equal(engine.powerUpReveal, null, "a animação deve limpar seu estado ao terminar");
    engine.stop();
  });
});

test("movimento reduzido mantém a arte do resultado estática e opaca", () => {
  withCanvasEnvironment(({ canvas, drawnImageCalls, drawnImageAlphas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.reducedMotion = true;
    engine.powerUpReveal = { id: "bubble", elapsedMs: 500 };
    engine.render();

    const revealIndex = drawnImageCalls.findLastIndex(([image]) => image.src?.endsWith("/assets/powerups/bubble.webp"));
    assert.ok(revealIndex >= 0, "a imagem do resultado deve continuar visível");
    assert.equal(drawnImageCalls[revealIndex][3], Math.min(96, Math.max(64, engine.view.width * 0.23)) * 0.76 * 0.86,
      "a arte deve usar o tamanho do espaço lógico do gameplay");
    assert.equal(drawnImageAlphas[revealIndex], 1, "a arte não deve desaparecer");
    engine.stop();
  });
});

test("os cinco poderes usam artes proporcionais dentro do cartão quadrado", () => {
  withCanvasEnvironment(({ canvas, drawnImageCalls }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const sizes = {};
    for (const power of ["turbo", "bubble", "magnet", "doubler", "freeze"]) {
      engine.grantDebugPowerUp(power);
      drawnImageCalls.length = 0;
      tickFor(engine, 300);
      const draw = drawnImageCalls.findLastIndex(([image]) => image === engine.powerUpImages[power]);
      assert.ok(draw >= 0, `a arte de ${power} aparece assim que o poder é recebido`);
      sizes[power] = drawnImageCalls[draw].slice(3, 5);
    }
    for (const [width, height] of Object.values(sizes)) assert.ok(width <= 96 && height <= 96);
    assert.notDeepEqual(sizes.magnet, sizes.doubler, "a proporção original varia conforme a ilustração");
    engine.stop();
  });
});

test("turbo acelera o scroll e desacelera suavemente quando termina", () => {
  withCanvasEnvironment(({ canvas }) => {
    const normal = new GameEngine(engineOptions(canvas));
    const engine = new GameEngine(engineOptions(canvas));
    normal.stars = [{ x: 10, y: 100, size: 1, speed: 100, alpha: 1 }];
    engine.stars = [{ x: 10, y: 100, size: 1, speed: 100, alpha: 1 }];
    normal.speedStreaks = [{ x: 10, y: 100, length: 10, thickness: 1, alpha: 1, drift: 0 }];
    engine.speedStreaks = [{ x: 10, y: 100, length: 10, thickness: 1, alpha: 1, drift: 0 }];
    engine.powerUps = activatePowerUp(createPowerUpState(), "turbo");
    const normalStarY = normal.stars[0].y;
    const turboStarY = engine.stars[0].y;
    const normalStreakY = normal.speedStreaks[0].y;
    const turboStreakY = engine.speedStreaks[0].y;
    normal.tick(0.05);
    engine.tick(0.05);
    assert.ok(engine.stars[0].y - turboStarY > normal.stars[0].y - normalStarY, "turbo accelerates the starfield");
    assert.ok(normal.speedStreaks[0].y > normalStreakY, "os rastros descem pela tela");
    assert.ok(engine.speedStreaks[0].y - turboStreakY > normal.speedStreaks[0].y - normalStreakY, "o turbo acelera a descida dos rastros");
    assert.ok(engine.progressMs > normal.progressMs, "turbo accelerates stage scroll");
    engine.powerUps.turboMs = 1;
    engine.tick(0.05);
    assert.ok(engine.turboSpeedFactor > 1, "speed does not snap to normal at expiration");
    assert.ok(engine.turboSpeedFactor < 2.5);
    normal.stop();
    engine.stop();
  });
});

test("congelamento pausa obstáculos existentes e os que surgirem, sem afetar a nave", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.session.obstacles = [{ id: "asteroid", width: 44, height: 44, color: "#777" }];
    const obstacle = new Obstacle({ id: "asteroid", x: 0, y: 10, width: 44, height: 44 });
    engine.obstacles.push(obstacle);
    engine.pendingPowerUp = "freeze";
    engine.revealPendingPowerUp();
    const obstacleY = obstacle.y;
    engine.obstacleAcc = 10_000;
    engine.tick(0.05);
    assert.equal(obstacle.y, obstacleY, "existing obstacles stop moving");
    assert.ok(engine.obstacles.length > 1, "normal spawn generation remains active while frozen");
    const frozenPositions = engine.obstacles.map(({ x, y }) => [x, y]);
    engine.tick(0.05);
    assert.deepEqual(engine.obstacles.map(({ x, y }) => [x, y]), frozenPositions, "new obstacles also remain frozen");
    engine.powerUps.freezeMs = 1;
    engine.tick(0.05);
    assert.equal(engine.powerUps.freezeMs, 0);
    assert.ok(obstacle.y > obstacleY, "obstacles resume after the effect ends");
    engine.stop();
  });
});

test("escala e largura lógica acompanham o menor lado disponível ao redimensionar", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const box = new MysteryBox({ x: 270, y: 200 });
    engine.mysteryBox = box;
    canvas.parentElement.getBoundingClientRect = () => ({ width: 200, height: 640 });
    engine.resize();
    assert.ok(Math.abs(engine.view.width - 390) < 1e-9);
    assert.equal(engine.view.scale, 200 / 390);
    assert.equal(box.x, 270);
    engine.stop();
  });
});

test("caixa adia uma tentativa bloqueada e reaparece quando existe uma posição segura", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const delay = engine.mysteryBoxDelayMs;
    engine.obstacles.push(new Obstacle({ id: "asteroid", x: 0, y: 0, width: engine.view.width, height: 60 }));
    engine.mysteryBoxAcc = delay;
    engine.tick(0.05);
    assert.equal(engine.mysteryBox, null);
    assert.ok(engine.mysteryBoxAcc >= delay, "the due spawn remains pending while all positions are blocked");
    assert.equal(engine.mysteryBoxDelayMs, delay);

    engine.obstacles = [];
    engine.tick(0.05);
    assert.ok(engine.mysteryBox, "the box appears as soon as a safe position is available");
    engine.stop();
  });
});

test("o voo prolongado com a dificuldade final de Netuno completa com acertos e colisões", () => {
  withCanvasEnvironment(({ canvas }) => {
    const planet = getPlanetById("neptune");
    const stage = planet.stages.at(-1);
    const session = {
      planet,
      stage: { ...stage, durationMs: 100_000, obstaclePenaltyMultiplier: 0.35 },
      difficulty: { ...getPlanetDifficulty(planet.id), mathTier: stage.difficulty },
      obstacles: getObstaclesForPlanet(planet.id),
    };
    const metrics = { obstacleSpawns: 0, obstacleSpawnTimes: [], collisions: 0, intervalsMs: [], questionCount: 0, maxSimultaneousObstacles: 0 };
    let rngState = 7919;
    const rng = () => {
      rngState = (rngState * 48271) % 2147483647;
      return rngState / 2147483647;
    };
    const outcomes = [];
    const engine = new GameEngine(engineOptions(canvas, { onOutcome: (outcome) => outcomes.push(outcome) }, {
      session,
      runId: "neptune-3-stress",
      rng,
    }));
    engine.speed = 300;
    const spawnParticles = engine.spawnParticles.bind(engine);
    engine.spawnParticles = (x, y, color, count) => {
      if (color === "#ff653c" && count === 24) metrics.collisions += 1;
      spawnParticles(x, y, color, count);
    };
    const spawnObstacle = engine.spawnObstacle.bind(engine);
    engine.spawnObstacle = () => {
      metrics.obstacleSpawns += 1;
      metrics.obstacleSpawnTimes.push(engine.elapsedMs);
      spawnObstacle();
    };

    let lastAnswerRound = 0;
    let nextForcedCollisionMs = 12_000;
    let forcedCollisions = 0;
    let iterations = 0;
    while (!engine.ended && iterations < 30_000) {
      const round = engine.currentRound;
      if (round?.status === "awaiting-resolution") {
        if (round.id !== lastAnswerRound) {
          metrics.questionCount += 1;
          lastAnswerRound = round.id;
          const isOccasionalError = metrics.questionCount % 5 === 0;
          let answer = round.answers.find((option) => isOccasionalError ? !option.correct : option.correct);
          const safeLanes = getSafeLaneIndexes(engine);
          if (!safeLanes.includes(answer.lane) && safeLanes.length) {
            answer = round.answers.find((option) => safeLanes.includes(option.lane) && !option.correct)
              ?? round.answers.find((option) => safeLanes.includes(option.lane));
          }
          moveRocketToLane(engine, answer.lane);
        }
      }

      if (forcedCollisions < 2 && engine.elapsedMs >= nextForcedCollisionMs && engine.currentRound?.status === "awaiting-resolution"
        && engine.answerChoiceRemainingMs > 300) {
        const hazard = new Obstacle({ id: "asteroid", x: engine.rocket.x, y: engine.rocket.y - 28, width: 40, height: 40 });
        engine.obstacles.push(hazard);
        forcedCollisions += 1;
        nextForcedCollisionMs += 12_000;
      }

      const activeBefore = engine.obstacles.filter((obstacle) => obstacle.alive);
      metrics.maxSimultaneousObstacles = Math.max(metrics.maxSimultaneousObstacles, activeBefore.length);
      const previousRoundStatus = engine.currentRound?.status;
      engine.tick(0.05);
      if (previousRoundStatus !== "waiting-next-question" && engine.currentRound?.status === "waiting-next-question") {
        metrics.intervalsMs.push(engine.interQuestionRemainingMs);
      }
      iterations += 1;
    }

    metrics.result = outcomes.at(-1) ?? null;
    metrics.elapsedSeconds = engine.elapsedMs / 1000;
    metrics.finalSpeed = engine.speed;
    metrics.correctAnswers = engine.correctAnswers;
    metrics.incorrectAnswers = engine.incorrectAnswers;
    metrics.progressMs = engine.progressMs;
    assert.equal(metrics.result, "victory", JSON.stringify(metrics));
    assert.ok(metrics.correctAnswers > metrics.incorrectAnswers, JSON.stringify(metrics));
    assert.ok(metrics.questionCount > 0, JSON.stringify(metrics));
    assert.ok(metrics.collisions >= 1, JSON.stringify(metrics));
    assert.ok(metrics.obstacleSpawns > 10, JSON.stringify(metrics));
    assert.ok(metrics.intervalsMs.every((interval) => interval >= 3000 && interval <= 10000), JSON.stringify(metrics));
    assert.ok(metrics.elapsedSeconds < 600, JSON.stringify(metrics));
    engine.stop();
  });
});

test("visualização desenha as caixas reais de colisão das entidades vivas e pode ser desligada", () => {
  withCanvasEnvironment(({ canvas, strokeRects }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const obstacle = new Obstacle({
      id: "asteroid", x: 50, y: 60, width: 20, height: 40,
      hitbox: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 },
    });
    const inactiveObstacle = new Obstacle({ id: "asteroid", x: 5, y: 10, width: 10, height: 10 });
    inactiveObstacle.alive = false;
    const coin = new Collectible({ id: "coin", kind: "coin", x: 100, y: 120, width: 18, height: 18 });
    const inactiveCoin = new Collectible({ id: "coin", kind: "coin", x: 200, y: 210, width: 16, height: 16 });
    inactiveCoin.alive = false;
    engine.obstacles = [obstacle, inactiveObstacle];
    engine.collectibles = [coin, inactiveCoin];
    engine.showHitboxes = true;

    engine.render();

    const hitboxes = strokeRects.filter(({ color }) => ["#f97316", "#facc15", "#38bdf8", "#fb7185"].includes(color));
    assert.deepEqual(hitboxes, [
      { x: 55, y: 80, width: 10, height: 10, color: "#f97316", lineWidth: 2 },
      { x: 100, y: 120, width: 18, height: 18, color: "#facc15", lineWidth: 2 },
      { x: engine.rocket.x, y: engine.rocket.y, width: engine.rocket.width, height: engine.rocket.height, color: "#fb7185", lineWidth: 2 },
    ]);

    strokeRects.length = 0;
    engine.showHitboxes = false;
    engine.render();
    assert.deepEqual(strokeRects.filter(({ color }) => ["#f97316", "#facc15", "#38bdf8", "#fb7185"].includes(color)), []);
    engine.stop();
  });
});

test("derrota mantém a fase no canvas e desenha a explosão no lugar do foguete", () => {
  withCanvasEnvironment(({ canvas, drawnImages }) => {
    const explosionImage = { complete: true, naturalWidth: 140, naturalHeight: 140 };
    const engine = new GameEngine(engineOptions(canvas, {}, { explosionImage }));
    let rocketRenderCount = 0;
    engine.rocket.render = () => { rocketRenderCount += 1; };

    engine.finish("defeat");
    engine.render();

    assert.equal(rocketRenderCount, 0);
    assert.ok(drawnImages.includes(explosionImage));
    engine.stop();
  });
});

test("faixas anunciadas e atalhos usam a mesma ordem da esquerda para a direita", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const correct = engine.answers.find((answer) => answer.correct);
    assert.equal(engine.getSnapshot().answerChoices[correct.lane], correct.value);
    assert.equal(engine.selectAnswerLane(correct.lane), false, "atalhos são opcionais");

    engine.flightAccessibility = { numberedAnswers: true };
    engine.pause();
    assert.equal(engine.selectAnswerLane(correct.lane), false);
    engine.resume();
    assert.equal(engine.selectAnswerLane(correct.lane), true);
    assert.equal(engine.getSnapshot().answerResult.correct, true);
    assert.equal(engine.selectAnswerLane(correct.lane), false, "uma escolha por rodada");
    engine.stop();
  });
});

test("gelo racha no contato e se despedaça sem dano ao foguete", () => {
  withCanvasEnvironment(({ canvas, drawnImages }) => {
    const engine = new GameEngine(engineOptions(canvas, {}, { initialQuestionDelayMs: 3000 }));
    const obstacle = new Obstacle({ id: "asteroid", x: engine.rocket.x, y: engine.rocket.y, width: 44, height: 44 });
    engine.obstacles.push(obstacle);
    obstacle.x = engine.rocket.x + engine.rocket.width + 3;
    assert.ok(!aabbOverlaps(engine.rocket, obstacle.collisionBox));
    engine.receivePowerUp("freeze");
    const speed = engine.getFlightSpeed();
    engine.tick(0.02);
    assert.ok(obstacle.shatterRemaining > 0);
    assert.ok(drawnImages.some(({ src }) => src?.endsWith("/ice-cube.webp")));
    assert.equal(engine.getFlightSpeed(), speed);
    tickFor(engine, 220);
    assert.equal(engine.obstacles.includes(obstacle), false);
    assert.ok(engine.particles.some(({ color }) => color === "#b4efff"));
    engine.stop();
  });
});

test("as bordas das faixas aparecem apenas com áreas de colisão habilitadas", () => {
  withCanvasEnvironment(({ canvas, strokeRects }) => {
    const engine = new GameEngine(engineOptions(canvas));
    const laneBorders = () => strokeRects.filter(({ height }) => height === engine.view.height - 1);
    engine.render();
    assert.equal(laneBorders().length, 0);
    engine.showHitboxes = true;
    engine.render();
    assert.equal(laneBorders().length, 4);
    engine.stop();
  });
});

test("voo vertical aguarda a alternativa entrar na tela antes de resolver por contato", () => {
  withCanvasEnvironment(({ canvas }) => {
    const engine = new GameEngine(engineOptions(canvas));
    engine.setVerticalFlight(true);
    engine.rocket.y = 0;
    engine.rocket.targetY = 0;
    engine.tick(0.02);
    assert.equal(engine.getSnapshot().answerState, "awaiting-resolution");
    engine.stop();
  });
});
