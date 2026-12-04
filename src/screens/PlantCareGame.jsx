import { ScreenControls } from "../components/ScreenControls.jsx";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { playGameSound } from "../game/audio/audioManager.js";
import { getProjectImage } from "../utils/preloadImages.js";
import { LaboratoryWallet } from "./LaboratoryWallet.jsx";
import { createDepositTimeline, drawDepositFrame, getDepositFrame } from "./storageAnimation.js";
import { GameIcon } from "../components/GameIcon.jsx";
import "../styles/plant-care.css";

const assetBase = import.meta.env.BASE_URL;
const labAssets = `${assetBase}assets/laboratory/`;
const careAssets = `${labAssets}care/`;
const slots = [0, 1, 2];
const waterGoal = 100;
const cleaningGoal = 3;

const games = {
  water: {
    title: "Irrigação das raízes",
    instructions: "Segure sobre cada raiz até encher de água.",
    backdrop: "irrigation.webp",
    play: WaterCare,
  },
  bees: {
    title: "Polinização assistida",
    instructions: "Arraste uma abelha até cada flor.",
    backdrop: "pollination.webp",
    play: BeeCare,
  },
  clean: {
    title: "Limpeza do vaso",
    instructions: "Esfregue as manchas do vaso até elas desaparecerem.",
    backdrop: "cleaning.webp",
    play: CleanCare,
  },
};

const rootPositions = ["28%", "50%", "72%"];
const flowerPositions = [["24%", "46%"], ["50%", "23%"], ["76%", "46%"]];
const patchPositions = [["40%", "69%"], ["60%", "69%"], ["50%", "83%"]];

function addCare(amounts, index, increment, goal) {
  if (amounts[index] >= goal) return amounts;
  return amounts.map((amount, slot) => slot === index ? Math.min(goal, amount + increment) : amount);
}

function position(x, y) {
  return { "--care-x": x, "--care-y": y };
}

function CareScene({ backdrop, plantImage, plantName, children, ...interaction }) {
  return (
    <div className="plant-care__scene" {...interaction}>
      <img className="plant-care__backdrop" src={`${careAssets}${backdrop}`} alt="" draggable="false" />
      <div className="plant-care__workbench">
        <img className="plant-care__pot" src={`${careAssets}pot.webp`} alt="" draggable="false" />
        <img className="plant-care__plant" src={plantImage} alt={plantName} draggable="false" />
        {children}
      </div>
    </div>
  );
}

function CareControls({ count, progressLabel, onFinish, children }) {
  useEffect(() => {
    if (count === slots.length) onFinish();
  }, [count, onFinish]);

  return (
    <div className="plant-care__controls" data-has-tools={Boolean(children)}>
      <div className="plant-care__status" role="status" aria-atomic="true">
        <span className="plant-care__status-meter" aria-hidden="true">
          {slots.map((index) => <span key={index} data-done={index < count} />)}
        </span>
        <span>{count} de {slots.length} {progressLabel}</span>
      </div>
      {children && <div className="plant-care__tools">{children}</div>}
    </div>
  );
}

function WaterCare({ onFinish, ...scene }) {
  const [water, setWater] = useState([0, 0, 0]);
  const [root, setRoot] = useState(0);
  const [pouring, setPouring] = useState(false);
  const watering = pouring && water[root] < waterGoal;
  const count = water.filter((amount) => amount === waterGoal).length;

  useEffect(() => {
    if (!watering) return undefined;
    const interval = window.setInterval(() => {
      setWater((amounts) => addCare(amounts, root, 10, waterGoal));
    }, 65);
    return () => window.clearInterval(interval);
  }, [root, watering]);

  function startWater(index) {
    if (water[index] === waterGoal) return;
    setRoot(index);
    setWater((amounts) => addCare(amounts, index, 16, waterGoal));
    setPouring(true);
  }

  const stopWater = () => setPouring(false);

  return (
    <>
      <CareScene {...scene}>
        <div className="plant-care__pour" data-pouring={watering} data-facing-left={root === 2} style={position(rootPositions[root], "65%")} aria-hidden="true">
          <img src={careAssets + "can.webp"} alt="" draggable="false" />
          <span className="plant-care__water-stream"><i /><i /><i /></span>
        </div>
        {rootPositions.map((x, index) => {
          const done = water[index] === waterGoal;
          return (
            <button key={x} type="button" className="plant-care__target plant-care__root"
              style={{ ...position(x, "73%"), "--root-fill": water[index] + "%" }}
              aria-label={"Raiz " + (index + 1) + ", " + (done ? "regada" : water[index] + "% de água")}
              aria-disabled={done} data-done={done}
              data-menu-start={index === 0 || undefined}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0 || done) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                startWater(index);
              }}
              onPointerUp={stopWater} onPointerCancel={stopWater} onLostPointerCapture={stopWater} onBlur={stopWater}
              onKeyDown={(event) => {
                if (event.key !== " " && event.key !== "Enter") return;
                event.preventDefault();
                if (!event.repeat) startWater(index);
              }}
              onKeyUp={(event) => {
                if (event.key !== " " && event.key !== "Enter") return;
                event.preventDefault();
                stopWater();
              }}
              onClick={(event) => {
                if (event.detail === 0) setWater((amounts) => addCare(amounts, index, 20, waterGoal));
              }}>
              {done ? <GameIcon name="check" className="plant-care__root-check" /> : <span aria-hidden="true">{water[index]}%</span>}
            </button>
          );
        })}
      </CareScene>
      <CareControls count={count} progressLabel="raízes regadas" onFinish={onFinish} />
    </>
  );
}

function BeeCare({ onFinish, ...scene }) {
  const [assignments, setAssignments] = useState([null, null, null]);
  const [selected, setSelected] = useState(null);
  const [drag, setDrag] = useState(null);
  const beeButtons = useRef([]);
  const flowerButtons = useRef([]);
  const count = assignments.filter((bee) => bee !== null).length;

  function chooseBee(bee, keyboard) {
    setSelected(bee);
    if (keyboard) flowerButtons.current[assignments.indexOf(null)]?.focus();
  }

  function placeBee(bee, flower, keyboard) {
    if (!slots.includes(bee) || assignments.includes(bee) || assignments[flower] !== null) return;
    setAssignments((previous) => {
      if (previous.includes(bee) || previous[flower] !== null) return previous;
      return previous.map((occupant, index) => index === flower ? bee : occupant);
    });
    setSelected(null);
    if (keyboard) {
      const nextBee = slots.find((index) => index !== bee && !assignments.includes(index));
      beeButtons.current[nextBee]?.focus();
    }
  }

  function dropBee(event, bee) {
    if (drag?.pointerId !== event.pointerId) return;
    setDrag(null);
    const flower = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-care-flower]");
    if (flower) placeBee(bee, Number(flower.dataset.careFlower), false);
  }

  return (
    <>
      <CareScene {...scene}>
        {flowerPositions.map(([x, y], index) => {
          const bee = assignments[index];
          const occupied = bee !== null;

          return (
            <button
              key={x}
              className="plant-care__target plant-care__flower"
              type="button"
              ref={(element) => { flowerButtons.current[index] = element; }}
              style={position(x, y)}
              aria-label={`Flor ${index + 1}, ${occupied ? "polinizada" : "livre"}`}
              aria-disabled={occupied}
              data-available={!occupied && selected !== null}
              data-care-flower={index}
              data-done={occupied}
              onClick={(event) => placeBee(selected, index, event.detail === 0)}
            >
              <span className="plant-care__flower-head" aria-hidden="true">
                <img src={`${careAssets}flower.webp`} alt="" draggable="false" />
              </span>
              {occupied && <img className="plant-care__flower-bee" src={`${careAssets}bee.webp`} alt="" draggable="false" />}
              {occupied && <GameIcon name="check" className="plant-care__target-check" />}
            </button>
          );
        })}
      </CareScene>
      {drag && <img className="plant-care__bee-drag" src={careAssets + "bee.webp"}
        style={{ left: drag.x, top: drag.y }} alt="" draggable="false" />}
      <CareControls count={count} progressLabel="flores polinizadas" onFinish={onFinish}>
        <div className="plant-care__bee-tray" role="group" aria-label="Bandeja de abelhas">
          {slots.map((bee) => {
            const placed = assignments.includes(bee);

            return (
              <button
                key={bee}
                className="plant-care__bee"
                type="button"
                ref={(element) => { beeButtons.current[bee] = element; }}
                aria-label={`Abelha ${bee + 1}${placed ? ", na flor" : ""}`}
                aria-pressed={selected === bee}
                disabled={placed}
                data-menu-start={!placed && selected === null ? true : undefined}
                data-attention={!placed && selected === null}
                data-dragging={drag?.bee === bee}
                onClick={(event) => { if (!assignments.includes(bee)) chooseBee(bee, event.detail === 0); }}
                onPointerDown={(event) => {
                  if (!event.isPrimary || event.button !== 0) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  chooseBee(bee, false);
                  setDrag({ bee, pointerId: event.pointerId, x: event.clientX, y: event.clientY });
                }}
                onPointerMove={(event) => {
                  if (drag?.pointerId === event.pointerId) {
                    setDrag({ ...drag, x: event.clientX, y: event.clientY });
                  }
                }}
                onPointerUp={(event) => dropBee(event, bee)}
                onPointerCancel={() => setDrag(null)}
                onLostPointerCapture={() => setDrag(null)}
              >
                <img src={`${careAssets}bee.webp`} alt="" draggable="false" />
                {placed && <GameIcon name="check" className="plant-care__bee-check" />}
              </button>
            );
          })}
        </div>
      </CareControls>
    </>
  );
}

function CleanCare({ onFinish, ...scene }) {
  const [strokes, setStrokes] = useState([0, 0, 0]);
  const [brushPosition, setBrushPosition] = useState(["75%", "56%"]);
  const drag = useRef(null);
  const count = strokes.filter((amount) => amount === cleaningGoal).length;


  function scrub(index) {
    setStrokes((amounts) => addCare(amounts, index, 1, cleaningGoal));
  }

  function startScrub(event) {
    const patch = event.target.closest("[data-care-patch]");
    if (!event.isPrimary || event.button !== 0 || !patch) return;
    if (patch.getAttribute("aria-disabled") === "true") return;
    patch.setPointerCapture(event.pointerId);
    const workbench = patch.closest(".plant-care__workbench");
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, workbench };
    moveBrush(event, workbench);
  }

  function moveBrush(event, workbench) {
    const bounds = workbench.getBoundingClientRect();
    const x = Math.max(0, Math.min(bounds.width, event.clientX - bounds.left));
    const y = Math.max(0, Math.min(bounds.height, event.clientY - bounds.top));
    setBrushPosition([x + "px", y + "px"]);
  }

  function moveScrub(event) {
    const movement = drag.current;
    if (movement?.id !== event.pointerId) return;
    moveBrush(event, movement.workbench);
    const distance = Math.hypot(event.clientX - movement.x, event.clientY - movement.y);
    if (distance < 15) return;
    const patch = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-care-patch]");
    if (!patch || !event.currentTarget.contains(patch)) return;
    drag.current = { ...movement, x: event.clientX, y: event.clientY };
    scrub(Number(patch.dataset.carePatch));
  }

  function endScrub(event) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }

  return (
    <>
      <CareScene
        {...scene}
        onPointerDown={startScrub}
        onPointerMove={moveScrub}
        onPointerUp={endScrub}
        onPointerCancel={endScrub}
        onLostPointerCapture={endScrub}
      >
        <img
          className="plant-care__brush"
          src={`${careAssets}brush.webp`}
          style={position(...brushPosition)}
          alt=""
          draggable="false"
        />
        {patchPositions.map(([x, y], index) => {
          const remaining = cleaningGoal - strokes[index];
          const clean = remaining === 0;
          const patchStatus = remaining === 1 ? "1 passada restante" : `${remaining} passadas restantes`;

          return (
            <button
              key={x}
              className="plant-care__target plant-care__patch"
              type="button"
              style={{ ...position(x, y), "--care-dirt": remaining / cleaningGoal }}
              aria-label={`Mancha ${index + 1}, ${clean ? "limpa" : patchStatus}`}
              aria-disabled={clean}
              data-care-patch={index}
              data-done={clean}
              onClick={(event) => {
                if (!clean && event.detail === 0) {
                  setBrushPosition(patchPositions[index]);
                  scrub(index);
                }
              }}
            >
              <img src={`${careAssets}dirt.webp`} alt="" draggable="false" />
              {clean && <GameIcon name="check" className="plant-care__target-check" />}
            </button>
          );
        })}
      </CareScene>
      <CareControls count={count} progressLabel="manchas removidas" onFinish={onFinish} />
    </>
  );
}

export function PlantCareGame({ gameId, planetName, plantName, currentPlantImage, nextPlantImage, targetStage,
  totalGold, reducedMotion, onComplete, onRewardFinished, onClose }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const walletIcon = useRef(null);
  const rewardCanvas = useRef(null);
  const rewardCallback = useRef(onRewardFinished);
  const committed = useRef(false);
  const [reward, setReward] = useState(null);
  const [animatedTotal, setAnimatedTotal] = useState(null);
  const titleId = useId();
  const detailId = useId();
  const game = games[gameId];

  useLayoutEffect(() => {
    rewardCallback.current = onRewardFinished;
  }, [onRewardFinished]);

  useLayoutEffect(() => {
    const modal = dialog.current;
    if (!modal) return undefined;
    modal.showModal();
    return () => { if (modal.open) modal.close(); };
  }, []);

  useLayoutEffect(() => { heading.current?.focus(); }, [reward]);

  useEffect(() => {
    if (!reward) return undefined;
    if (reducedMotion) {
      const timer = window.setTimeout(() => rewardCallback.current(reward.nextStageId), 800);
      return () => window.clearTimeout(timer);
    }
    const canvas = rewardCanvas.current;
    const ctx = canvas?.getContext("2d");
    const coin = getProjectImage(assetBase + "assets/ui/coin.webp");
    const timeline = createDepositTimeline(reward.from, reward.to);
    let animation;
    let start;
    let arrived = 0;
    const draw = (now) => {
      start ??= now;
      const elapsed = now - start;
      const bounds = canvas?.getBoundingClientRect();
      const target = walletIcon.current?.getBoundingClientRect();
      if (ctx && bounds && target) {
        const { width, height } = bounds;
        const ratio = window.devicePixelRatio || 1;
        const imageWidth = Math.round(width * ratio);
        const imageHeight = Math.round(height * ratio);
        if (canvas.width !== imageWidth || canvas.height !== imageHeight) {
          canvas.width = imageWidth;
          canvas.height = imageHeight;
        }
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, width, height);
        drawDepositFrame(ctx, timeline, elapsed, { width, height }, {
          x: target.left - bounds.left + target.width / 2,
          y: target.top - bounds.top + target.height / 2,
        }, coin);
      }
      const frame = getDepositFrame(timeline, elapsed);
      setAnimatedTotal(frame.total);
      if (frame.arrived > arrived) playGameSound("goldDeposit");
      arrived = frame.arrived;
      if (elapsed >= timeline.duration) rewardCallback.current(reward.nextStageId);
      else animation = window.requestAnimationFrame(draw);
    };
    animation = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(animation);
  }, [reducedMotion, reward]);

  function finish() {
    if (committed.current) return;
    committed.current = true;
    const result = onComplete();
    if (result?.deposit) {
      setAnimatedTotal(result.deposit.from);
      setReward({ ...result.deposit, nextStageId: result.nextStageId });
    } else onRewardFinished(result?.nextStageId);
  }

  const dismiss = () => reward ? onRewardFinished(reward.nextStageId) : onClose();
  if (!game) return null;
  const Play = game.play;
  return (
    <dialog ref={dialog} className={"plant-care plant-care--" + gameId} aria-labelledby={titleId} aria-describedby={detailId}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}>
      <header className="plant-care__header">
        <div>
          <p className="plant-care__context">{planetName} <span aria-hidden="true">·</span> Estágio {targetStage}</p>
          <h2 id={titleId} ref={heading} tabIndex={-1}>{reward ? "Planta cresceu!" : game.title}</h2>
          <p className="plant-care__instructions" id={detailId}>
            {reward ? plantName + " chegou ao estágio " + targetStage + ". +" + (reward.to - reward.from) + " moedas." : game.instructions}
          </p>
        </div>
        <div className="plant-care__resources">
          <LaboratoryWallet total={!reducedMotion && reward ? animatedTotal : totalGold} iconRef={walletIcon} />
          {!reward && (
            <button type="button" className="plant-care__close" onClick={onClose} aria-label="Fechar atividade">
              <img src={assetBase + "assets/menu/close.webp"} alt="" />
            </button>
          )}
        </div>
      </header>
      {reward ? (
        <>
          <div className="plant-care__success">
            <CareScene backdrop={game.backdrop} plantImage={nextPlantImage} plantName={plantName} />
          </div>
          {!reducedMotion && <canvas ref={rewardCanvas} className="plant-care__reward" aria-hidden="true" />}
        </>
      ) : <Play plantImage={currentPlantImage} plantName={plantName} backdrop={game.backdrop} onFinish={finish} />}
      <ScreenControls modal />
    </dialog>
  );
}
