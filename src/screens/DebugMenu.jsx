import { ScreenControls } from "../components/ScreenControls.jsx";
import { useId, useRef, useState } from "react";
import { AUDIO } from "../game/config/gameConfig.js";
import { PLANETS } from "../game/data/planets.js";
import { SCREEN } from "../utils/screenStates.js";
import { getNextGoldGoal } from "../game/systems/goalSystem.js";
import { getFlightPowerUps } from "../game/systems/powerUps.js";
import { getMenuAssetUrl } from "./menuModel.js";

const APP_BASE = import.meta.env.BASE_URL;

const TABS = [
  { id: "settings", label: "Configurações" },
  { id: "progress", label: "Progresso" },
  { id: "gold", label: "Ouro" },
  { id: "stages", label: "Fases" },
  { id: "session", label: "Sessão" },
  { id: "screens", label: "Telas" },
];

const POWER_UPS = [
  { id: "turbo", label: "Turbo" },
  { id: "bubble", label: "Bolha" },
  { id: "magnet", label: "Ímã" },
  { id: "doubler", label: "Moedas x2" },
  { id: "freeze", label: "Congelamento" },
];

const DEBUG_SCREENS = [
  { id: "menu", label: "Menu principal" },
  { id: "planets", label: "Seleção de fases" },
  { id: "command", label: "Laboratório" },
  { id: SCREEN.STORAGE, label: "Cofre de Moedas" },
  { id: "settings", label: "Configurações" },
  { id: "playing", label: "Fase (jogando)" },
  { id: "paused", label: "Fase (pausada)" },
  { id: "victory", label: "Vitória" },
  { id: "defeat", label: "Derrota" },
];

export function DebugMenu({ progress, run, controls, canGrantRunCoins, onClose, onChange, onGrantCoins, onGrantRunCoins, onGrantGold,
  onGrantNextGoldGoal, onUnlockAll, onCompleteStage, onUncompleteStage, onStartStage,
  onSetSpeed, onSetGodmode, onSetDuration, onGrantPowerUp, onNavigate }) {
  const ids = useId();
  const [activeTab, setActiveTab] = useState("settings");
  const [planetId, setPlanetId] = useState(run?.planetId ?? "earth");
  const [stageId, setStageId] = useState(run?.stageId ?? "earth-1");
  const [powerUp, setPowerUp] = useState(POWER_UPS[0].id);
  const [destination, setDestination] = useState(DEBUG_SCREENS[0].id);
  const tabRefs = useRef([]);
  const planet = PLANETS.find(({ id }) => id === planetId) ?? PLANETS[0];
  const stage = planet.stages.find(({ id }) => id === stageId) ?? planet.stages[0];
  const endlessRun = run?.mode === "endless";
  const availablePowers = getFlightPowerUps(endlessRun);
  const selectedPower = availablePowers.includes(powerUp) ? powerUp : availablePowers[0];
  const nextGoldGoal = activeTab === "gold" ? getNextGoldGoal(progress.gold.total) : null;
  const setting = (key, value, label) => (
    <label className="debug-menu__setting" key={key}>
      <span>{label}</span>
      <input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange({ [key]: event.currentTarget.checked })} />
    </label>
  );

  const selectPlanet = (value) => {
    const nextPlanet = PLANETS.find(({ id }) => id === value) ?? PLANETS[0];
    setPlanetId(nextPlanet.id);
    setStageId(nextPlanet.stages[0].id);
  };

  const handleTabKeyDown = (event, index) => {
    const key = event.key.toLowerCase();
    let nextIndex;
    if (key === "arrowright" || key === "d") nextIndex = (index + 1) % TABS.length;
    else if (key === "arrowleft" || key === "a") nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (key === "home") nextIndex = 0;
    else if (key === "end") nextIndex = TABS.length - 1;
    else return;
    event.preventDefault();
    setActiveTab(TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="debug-menu__overlay" role="dialog" aria-modal="true" aria-labelledby={ids + "-title"} onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="debug-menu">
        <header className="debug-menu__header">
          <div><p className="debug-menu__eyebrow">ROCKETBLOOM · FERRAMENTAS INTERNAS</p><h1 id={`${ids}-title`}>Menu de debug</h1></div>
          <button type="button" className="debug-menu__close" onClick={onClose} autoFocus aria-label="Fechar menu de debug">
            <img src={getMenuAssetUrl("close.webp", APP_BASE)} alt="" />
          </button>
        </header>
        <div className="debug-menu__tabs" role="tablist" aria-label="Seções do menu de debug">
          {TABS.map((tab, index) => (
            <button key={tab.id} ref={(element) => { tabRefs.current[index] = element; }} id={`${ids}-tab-${tab.id}`} type="button" role="tab"
              aria-selected={activeTab === tab.id} aria-controls={`${ids}-panel`} tabIndex={activeTab === tab.id ? 0 : -1}
              className={activeTab === tab.id ? "is-active" : ""} onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}>{tab.label}</button>
          ))}
        </div>
        <div id={`${ids}-panel`} className="debug-menu__body" role="tabpanel" aria-labelledby={`${ids}-tab-${activeTab}`}>
          {activeTab === "settings" && <div className="debug-menu__section">
            <h2>Configurações do jogo</h2>
            <p className="debug-menu__hint">Alterações salvas no perfil atual.</p>
            <label className="debug-menu__setting"><span>Música</span><input type="checkbox" checked={Boolean(progress.settings.music)} onChange={(event) => { const enabled = event.currentTarget.checked; onChange({ music: enabled, musicVolume: enabled ? (progress.settings.musicVolume || AUDIO.defaultMusicVolume) : 0 }); }} /></label>
            <label className="debug-menu__setting debug-menu__setting--range"><span>Volume da música <b>{progress.settings.musicVolume}%</b></span>
              <input type="range" min={AUDIO.minVolume} max={AUDIO.maxVolume} value={progress.settings.musicVolume} onChange={(event) => onChange({ musicVolume: Number(event.currentTarget.value), music: Number(event.currentTarget.value) > 0 })} />
            </label>
            <label className="debug-menu__setting"><span>Efeitos sonoros</span><input type="checkbox" checked={Boolean(progress.settings.soundEffects)} onChange={(event) => { const enabled = event.currentTarget.checked; onChange({ soundEffects: enabled, soundEffectsVolume: enabled ? (progress.settings.soundEffectsVolume || AUDIO.defaultSoundEffectsVolume) : 0 }); }} /></label>
            <label className="debug-menu__setting debug-menu__setting--range"><span>Volume dos efeitos <b>{progress.settings.soundEffectsVolume}%</b></span>
              <input type="range" min={AUDIO.minVolume} max={AUDIO.maxVolume} value={progress.settings.soundEffectsVolume} onChange={(event) => onChange({ soundEffectsVolume: Number(event.currentTarget.value), soundEffects: Number(event.currentTarget.value) > 0 })} />
            </label>
            <label className="debug-menu__setting"><span>Controle principal</span><select value={progress.settings.controlMode} onChange={(event) => onChange({ controlMode: event.currentTarget.value })}><option value="pointer">Toque e mouse</option><option value="keyboard">Teclado</option></select></label>
            {setting("reducedMotion", progress.settings.reducedMotion, "Reduzir animações")}
            {setting("showHitboxes", progress.settings.showHitboxes, "Mostrar áreas de colisão")}
          </div>}

          {activeTab === "progress" && <div className="debug-menu__section">
            <h2>Progresso e recursos</h2>
            <div className="debug-menu__stats">
              <div><span>Moedas</span><b>{progress.coins}</b></div>
              <div><span>Fases concluídas</span><b>{progress.completedStageIds.length}/{PLANETS.reduce((sum, item) => sum + item.stages.length, 0)}</b></div>
              <div><span>Planetas liberados</span><b>{progress.unlockedPlanetIds.length}/{PLANETS.length}</b></div>
            </div>
            <div className="debug-menu__grant-grid">
              <div className="debug-menu__grant">
                <span>Moedas</span>
                <button type="button" onClick={() => onGrantCoins(100)}>+100</button>
                <button type="button" onClick={() => onGrantCoins(1000)}>+1.000</button>
              </div>
            </div>
            <button type="button" className="debug-menu__button" onClick={onUnlockAll}>Desbloquear todos os planetas</button>
          </div>}

          {activeTab === "gold" && <div className="debug-menu__section">
            <h2>Cofre de Moedas</h2>
            <p className="debug-menu__hint">Saldo {progress.gold.total} · {progress.gold.total - progress.gold.seenTotal} a animar</p>
            <div className="debug-menu__grant-grid">
              <div className="debug-menu__grant">
                <span>Moedas no HUD da partida</span>
                <button type="button" disabled={!canGrantRunCoins} onClick={() => onGrantRunCoins(1)}>+1</button>
                <button type="button" disabled={!canGrantRunCoins} onClick={() => onGrantRunCoins(25)}>+25</button>
              </div>
              <div className="debug-menu__grant">
                <span>Ouro de teste</span>
                <button type="button" onClick={() => onGrantGold(100)}>+100</button>
                <button type="button" onClick={() => onGrantGold(1000)}>+1.000</button>
              </div>
            </div>
            <div className="debug-menu__actions">
              <button type="button" className="debug-menu__button" onClick={onGrantNextGoldGoal} disabled={!nextGoldGoal}>
                {nextGoldGoal ? `Creditar até ${nextGoldGoal.amount.toLocaleString("pt-BR")} ouro` : "Todas as metas atingidas"}
              </button>
              <button type="button" className="debug-menu__button debug-menu__button--primary"
                onClick={() => onNavigate(SCREEN.STORAGE)}>Abrir cofre</button>
            </div>
          </div>}

          {activeTab === "stages" && <div className="debug-menu__section">
            <h2>Ferramentas de fase</h2>
            <p className="debug-menu__hint">Inicie qualquer fase direto ou marque uma fase como concluída.</p>
            <label className="debug-menu__field">Planeta<select value={planet.id} onChange={(event) => selectPlanet(event.currentTarget.value)}>{PLANETS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="debug-menu__field">Fase<select value={stage.id} onChange={(event) => setStageId(event.currentTarget.value)}>{planet.stages.map((item, index) => <option key={item.id} value={item.id}>Fase {index + 1}{progress.completedStageIds.includes(item.id) ? " · concluída" : ""}</option>)}</select></label>
            <div className="debug-menu__actions"><button type="button" className="debug-menu__button debug-menu__button--primary" onClick={() => onStartStage(planet.id, stage.id)}>Iniciar esta fase</button><button type="button" className="debug-menu__button" onClick={() => onCompleteStage(planet.id, stage.id)}>Marcar fase como concluída</button><button type="button" className="debug-menu__button" disabled={!progress.completedStageIds.includes(stage.id)} onClick={() => onUncompleteStage(planet.id, stage.id)}>Desconcluir fase</button></div>
            <p className="debug-menu__hint">Fase atual: {run ? `${run.planetId} / ${run.stageId}` : "nenhuma"}</p>
          </div>}

          {activeTab === "session" && <div className="debug-menu__section">
            <h2>Controles da fase atual</h2>
            <p className="debug-menu__hint">Ajustes temporários da partida. Inicie uma fase para habilitar estes controles.</p>
            <label className="debug-menu__setting debug-menu__setting--range"><span>Velocidade do foguete <b>{controls.speed} km/h</b></span>
              <input type="range" min="0" max="320" step="1" value={controls.speed} disabled={!run || endlessRun} onChange={(event) => onSetSpeed(Number(event.currentTarget.value))} />
            </label>
            <label className="debug-menu__setting"><span>GODMODE</span><input type="checkbox" checked={controls.godmode} disabled={!run} onChange={(event) => onSetGodmode(event.currentTarget.checked)} /></label>
            <label className="debug-menu__field">Duração da fase (segundos)<input type="number" min="0" max="3600" step="1" value={controls.stageDurationMs === null ? 0 : Number.isFinite(controls.stageDurationMs) ? controls.stageDurationMs / 1000 : 0} disabled={!run || run.mode === "endless"}
              onChange={(event) => { const seconds = Number(event.currentTarget.value); if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 3600) onSetDuration(seconds === 0 ? 0 : seconds * 1000); }} /></label>
            <p className="debug-menu__hint">{run?.mode === "endless" ? "O modo infinito não tem limite de tempo." : "Use 0 para deixar a fase infinita."}</p>
            <label className="debug-menu__field">Powerup<select value={selectedPower} onChange={(event) => setPowerUp(event.currentTarget.value)}>{POWER_UPS.filter(({ id }) => availablePowers.includes(id)).map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select></label>
            <button type="button" className="debug-menu__button debug-menu__button--primary" disabled={!run} onClick={() => onGrantPowerUp(selectedPower)}>Aplicar powerup</button>
          </div>}

          {activeTab === "screens" && <div className="debug-menu__section">
            <h2>Navegação de telas</h2>
            <p className="debug-menu__hint">Abra qualquer área do jogo para conferir o estado da interface.</p>
            <label className="debug-menu__field">Tela<select value={destination} onChange={(event) => setDestination(event.currentTarget.value)}>{DEBUG_SCREENS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select></label>
            <button type="button" className="debug-menu__button debug-menu__button--primary" onClick={() => onNavigate(destination)}>Abrir tela</button>
          </div>}
        </div>
        <footer className="debug-menu__footer"><span>Atalho: <kbd>Q</kbd> + <kbd>P</kbd></span><span>Fechar: <kbd>Esc</kbd></span></footer>
      </section>
      <ScreenControls modal />
    </div>
  );
}
