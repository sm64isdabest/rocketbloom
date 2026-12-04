import { useEffect, useRef } from "react";
import { getHudAssetUrl } from "../components/hudModel.js";

const APP_BASE = import.meta.env.BASE_URL;
const numberFormat = new Intl.NumberFormat("pt-BR");

function formatFlightTime(elapsedMs) {
  const totalSeconds = Math.floor(elapsedMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function VictoryScreen({ planet, stage, snapshot, bestScore, defeated = false, onContinue, onRetry, nextLabel, onNext, endingLocked }) {
  const titleRef = useRef(null);

  useEffect(() => { titleRef.current?.focus(); }, []);

  const endless = snapshot?.mode === "endless";
  const flightEnded = defeated || endless;
  const title = flightEnded ? "Fim do voo" : "Nível Concluído!";
  const flightTime = ["Tempo de voo", formatFlightTime(snapshot?.elapsedMs ?? 0), "victory/time.webp"];
  const stats = endless ? [
    ["Pontuação", numberFormat.format(snapshot.endlessScore), "victory/score.webp"],
    ["Recorde do planeta", numberFormat.format(bestScore), "victory/record.webp"],
    flightTime,
  ] : defeated ? [flightTime] : snapshot ? [
    flightTime,
    ["Respostas certas", numberFormat.format(snapshot.correctAnswers), "victory/correct.webp"],
    ["Respostas erradas", numberFormat.format(snapshot.incorrectAnswers), "victory/incorrect.webp"],
    ["Moedas coletadas", numberFormat.format(snapshot.coins), "coin.webp"],
  ] : [];
  const astronaut = flightEnded ? "astronaut-tired.webp" : "astronaut.webp";

  return (
    <main className={`screen victory-screen${flightEnded ? " victory-screen--defeat" : ""}`} aria-labelledby="victory-title"
      style={{ "--victory-background": `url("${getHudAssetUrl("victory/space.webp", APP_BASE)}")` }}>
      <section className="victory-screen__panel">
        <img className="victory-screen__astronaut" src={getHudAssetUrl(`victory/${astronaut}`, APP_BASE)} alt="" />
        {planet && stage ? <p className="eyebrow victory-screen__stage">{planet.name} · {stage.name}</p> : null}
        <div className="victory-screen__heading">
          <h1 id="victory-title" ref={titleRef} tabIndex={-1} aria-label={title}>
            {flightEnded ? <><span>Fim</span>{" "}<span>do voo</span></> : <><span>Nível</span>{" "}<span>Concluído!</span></>}
          </h1>
        </div>
        {(!defeated || endless) && (
          <p className="victory-screen__greeting">
            {endless ? "O foguete ficou sem vidas." : <><img src={`${APP_BASE}assets/rocket.webp`} alt="" /> Boa jornada, viajante!</>}
          </p>
        )}
        {stats.length ? (
          <dl className={`victory-screen__stats${stats.length === 1 ? " victory-screen__stats--single" : ""}`}
            style={{ "--result-columns": endless ? 3 : defeated ? 1 : 2 }}>
            {stats.map(([label, value, icon], index) => (
              <div key={label} style={{ "--stat-index": index }}>
                <dt>{label}</dt>
                <dd>
                  <img className="victory-screen__stat-icon" src={getHudAssetUrl(icon, APP_BASE)} alt="" />
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        {endingLocked && <p className="victory-screen__ending-hint">Conclua os cuidados das plantas no Laboratório para liberar o final da missão.</p>}
        <div className="victory-screen__actions">
          {onNext ? <button className="btn" type="button" data-menu-start onClick={onNext}>{nextLabel}</button> : null}
          {onRetry ? <button className="btn" type="button" onClick={onRetry}>Voar novamente</button> : null}
          <button className={onRetry || onNext ? "btn btn--ghost" : "btn"} type="button" data-menu-start={!onNext || undefined} onClick={onContinue}>
            <img className="victory-screen__return-icon" src={getHudAssetUrl("victory/return.webp", APP_BASE)} alt="" />
            Voltar à seleção de fases
          </button>
        </div>
      </section>
    </main>
  );
}
