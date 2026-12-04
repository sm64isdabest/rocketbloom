const COIN_URL = (import.meta.env?.BASE_URL ?? "/") + "assets/ui/coin.webp";
const format = new Intl.NumberFormat("pt-BR");

export function LaboratoryWallet({ total, iconRef }) {
  return (
    <div className="laboratory-wallet hud__stat hud__stat--coins" role="img" aria-label={format.format(total) + " moedas de ouro"}>
      <img src={COIN_URL} ref={iconRef} className="hud__resource-icon hud__resource-icon--coin" alt="" />
      <b>{format.format(total).padStart(2, "0")}</b>
    </div>
  );
}
