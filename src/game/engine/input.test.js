import assert from "node:assert/strict";
import test from "node:test";
import { createInputController } from "./input.js";
import { Rocket } from "../entities/Rocket.js";

function withInputEnvironment(run) {
  const previousWindow = globalThis.window;
  const listeners = new Map();
  globalThis.window = {
    addEventListener(name, callback) { listeners.set(name, callback); },
    removeEventListener(name) { listeners.delete(name); },
  };
  const canvasListeners = new Map();
  const captured = [];
  const target = {
    addEventListener(name, callback) { canvasListeners.set(name, callback); },
    removeEventListener(name) { canvasListeners.delete(name); },
    setPointerCapture(pointerId) { captured.push(pointerId); },
  };
  const canvas = {
    clientWidth: 320,
    getBoundingClientRect: () => ({ left: 100, top: 0, width: 320, height: 640 }),
  };
  try {
    run({ listeners, canvasListeners, captured, target, canvas });
  } finally {
    globalThis.window = previousWindow;
  }
}

test("arrastar com toque captura o ponteiro e continua atualizando a posição", () => {
  withInputEnvironment(({ canvasListeners, captured, target, canvas }) => {
    const input = createInputController(target);
    const rocket = new Rocket();
    rocket.place(320, 640);
    canvasListeners.get("pointerdown")({ clientX: 180, pointerId: 7, pointerType: "touch" });
    canvasListeners.get("pointermove")({ clientX: 300, pointerId: 7, pointerType: "touch" });
    input.apply(rocket, canvas, 0.05);
    assert.deepEqual(captured, [7]);
    assert.ok(rocket.targetX > rocket.x);
    input.destroy();
  });
});

test("converte o toque do viewport estreito para as coordenadas lógicas do jogo", () => {
  withInputEnvironment(({ canvasListeners, target, canvas }) => {
    const input = createInputController(target);
    const rocket = new Rocket();
    rocket.place(390, 640);
    canvasListeners.get("pointermove")({ clientX: 260, pointerType: "mouse" });
    input.apply(rocket, canvas, 0.05, 320 / 390);
    assert.equal(rocket.targetX, 390 / 2 - rocket.width / 2);
    input.destroy();
  });
});

test("somente um toque curto dispara a seleção, mesmo se um arrasto voltar ao ponto inicial", () => {
  withInputEnvironment(({ canvasListeners, target }) => {
    const taps = [];
    const input = createInputController(target, "pointer", (x, y) => () => taps.push([x, y]));
    const pointer = { clientX: 180, clientY: 240, pointerId: 7, pointerType: "touch" };
    canvasListeners.get("pointerdown")(pointer);
    canvasListeners.get("pointermove")({ ...pointer, clientY: 290 });
    canvasListeners.get("pointerup")(pointer);
    canvasListeners.get("pointerdown")(pointer);
    canvasListeners.get("pointercancel")(pointer);
    canvasListeners.get("pointerup")(pointer);
    assert.deepEqual(taps, []);

    canvasListeners.get("pointerdown")(pointer);
    assert.deepEqual(taps, []);
    canvasListeners.get("pointerup")(pointer);
    assert.deepEqual(taps, [[180, 240]]);
    input.destroy();
  });
});

test("teclado continua controlando o foguete no modo mouse e toque", () => {
  withInputEnvironment(({ listeners, target, canvas }) => {
    const input = createInputController(target, "pointer");
    const rocket = new Rocket();
    rocket.place(320, 640);
    listeners.get("keydown")({ key: "ArrowRight", preventDefault() {} });
    input.apply(rocket, canvas, 0.1);
    assert.ok(rocket.targetX > rocket.x);
    input.destroy();
  });
});

test("a barra de espaço fica disponível para os botões do HUD durante a partida", () => {
  withInputEnvironment(({ listeners, target }) => {
    const input = createInputController(target);
    let prevented = false;
    listeners.get("keydown")({ key: " ", preventDefault() { prevented = true; } });
    assert.equal(prevented, false);
    input.destroy();
  });
});

test("o modo de controle pode mudar sem recriar o input nem reutilizar um ponteiro antigo", () => {
  withInputEnvironment(({ canvasListeners, target, canvas }) => {
    const input = createInputController(target, "pointer");
    const rocket = new Rocket();
    rocket.place(320, 640);
    const initialX = rocket.x;

    canvasListeners.get("pointermove")({ clientX: 290, pointerType: "mouse" });
    input.apply(rocket, canvas, 0.1);
    assert.notEqual(rocket.targetX, initialX);

    input.setControlMode("keyboard");
    rocket.targetX = rocket.x;
    input.apply(rocket, canvas, 0.1);
    assert.equal(rocket.targetX, rocket.x);

    input.setControlMode("pointer");
    input.apply(rocket, canvas, 0.1);
    assert.equal(rocket.targetX, rocket.x, "switching back should wait for a fresh pointer position");

    canvasListeners.get("pointermove")({ clientX: 40, pointerType: "mouse" });
    input.apply(rocket, canvas, 0.1);
    assert.notEqual(rocket.targetX, rocket.x);
    input.destroy();
  });
});

test("desativar input do jogo deixa setas e espaço disponíveis para a interface", () => {
  withInputEnvironment(({ listeners, target, canvas }) => {
    const input = createInputController(target, "keyboard");
    const rocket = new Rocket();
    rocket.place(320, 640);
    const initialX = rocket.x;

    input.setEnabled(false);
    let preventedDefault = false;
    listeners.get("keydown")({ key: "ArrowRight", preventDefault() { preventedDefault = true; } });
    listeners.get("keydown")({ key: " ", preventDefault() { preventedDefault = true; } });
    input.apply(rocket, canvas, 0.1);

    assert.equal(preventedDefault, false);
    assert.equal(rocket.targetX, initialX);

    input.setEnabled(true);
    listeners.get("keydown")({ key: "ArrowRight", preventDefault() {} });
    input.apply(rocket, canvas, 0.1);
    assert.ok(rocket.targetX > initialX);
    input.destroy();
  });
});

test("pressionar e soltar Esc entre frames ainda solicita a pausa uma vez", () => {
  withInputEnvironment(({ listeners, target }) => {
    const input = createInputController(target);
    listeners.get("keydown")({ key: "Escape", preventDefault() {} });
    listeners.get("keyup")({ key: "Escape" });
    assert.equal(input.wantsPause(), true);
    input.consumePause();
    assert.equal(input.wantsPause(), false);
    input.destroy();
  });
});

test("atalhos de resposta enviam a faixa física e ignoram modificadores e repetições", () => {
  withInputEnvironment(({ listeners, target }) => {
    const lanes = [];
    const input = createInputController(target, "keyboard", undefined, (lane) => { lanes.push(lane); return true; });
    const keydown = listeners.get("keydown");
    const send = (key, extra) => keydown({ key, preventDefault() {}, ...extra });
    send("1");
    send("4");
    send("3", { repeat: true });
    send("2", { altKey: true });
    send("5");
    input.setEnabled(false);
    send("2");
    assert.deepEqual(lanes, [0, 3]);
    input.destroy();
  });
});

test("movimento vertical é opcional e acompanha teclado e ponteiro nas coordenadas do voo", () => {
  withInputEnvironment(({ listeners, canvasListeners, target, canvas }) => {
    const input = createInputController(target, "keyboard");
    const rocket = new Rocket();
    rocket.place(390, 780);
    const startY = rocket.y;
    listeners.get("keydown")({ key: "ArrowUp", preventDefault() {} });
    input.apply(rocket, canvas, 0.2, 320 / 390);
    rocket.update(0.2);
    assert.equal(rocket.y, startY);
    input.setVerticalFlight(true);
    input.apply(rocket, canvas, 0.2, 320 / 390);
    rocket.update(0.2, true);
    assert.ok(rocket.y < startY);
    listeners.get("keyup")({ key: "ArrowUp" });
    input.setControlMode("pointer");
    canvasListeners.get("pointermove")({ clientX: 260, clientY: 160, pointerType: "mouse" });
    input.apply(rocket, canvas, 0.1, 320 / 390);
    assert.equal(rocket.targetY, 195 - rocket.height / 2);
    rocket.targetY = -500;
    rocket.clamp(390, 780);
    assert.equal(rocket.targetY, 0);
    rocket.targetY = 9999;
    rocket.clamp(390, 780);
    assert.equal(rocket.targetY, 780 - rocket.height);
    input.destroy();
  });
});
