import { useEffect, useRef, useState } from "react";
import { PLANETS } from "../game/data/planets.js";
import { getPlantForPlanet } from "../game/data/plants.js";
import { getLaboratoryPlantImage } from "./laboratoryModel.js";

const APP_BASE = import.meta.env.BASE_URL;
const SCENES = [
  {
    title: "De volta à órbita da Terra",
    text: "O RocketBloom volta de Netuno. A bordo estão as quatro espécies que você resgatou ao longo da viagem.",
    background: "assets/ui/victory/space.webp",
  },
  {
    title: "O laboratório floresceu",
    text: "Com os cuidados no laboratório, cada planta cresceu e agora pode dar origem a novas mudas.",
    background: "assets/laboratory/laboratory-background-clean.webp",
  },
  {
    title: "Missão cumprida!",
    text: "As mudas vão voltar aos seus planetas. Graças a você, essas espécies têm uma nova chance de crescer em casa.",
    background: "assets/ui/planets/earth.webp",
  },
];

export function CampaignEndingScreen({ onFinish }) {
  const [index, setIndex] = useState(0);
  const heading = useRef(null);
  const scene = SCENES[index];
  const last = index === SCENES.length - 1;

  useEffect(() => { heading.current?.focus(); }, [index]);

  return (
    <main className="campaign-ending" aria-labelledby="campaign-ending-title">
      <div key={index} className={"campaign-ending__scene campaign-ending__scene--" + index}>
        <img className="campaign-ending__background" src={APP_BASE + scene.background} alt="" />
        {index === 1 ? (
          <div className="campaign-ending__plants">
            {PLANETS.map((planet) => (
              <img key={planet.id} src={getLaboratoryPlantImage(planet.id, planet.stages.length - 1, APP_BASE)}
                alt={getPlantForPlanet(planet.id).name} />
            ))}
          </div>
        ) : (
          <img className="campaign-ending__hero"
            src={APP_BASE + (last ? "assets/ui/victory/astronaut.webp" : "assets/rocket.webp")} alt="" />
        )}
        <section className="campaign-ending__caption">
          <h1 id="campaign-ending-title" ref={heading} tabIndex={-1}>{scene.title}</h1>
          <p>{scene.text}</p>
          <div className="mission-intro__actions">
            {!last && <button className="btn btn--ghost" type="button" onClick={onFinish}>Pular cutscene</button>}
            <button className="btn" type="button" data-menu-start onClick={last ? onFinish : () => setIndex(index + 1)}>
              {last ? "Concluir missão" : "Continuar"}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
