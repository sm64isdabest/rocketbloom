const COIN_URL = (import.meta.env?.BASE_URL ?? "/") + "assets/ui/coin.webp";
const format = new Intl.NumberFormat("pt-BR");

export function LaboratoryWallet({ total, iconRef }) {
  return (
    <div className="laboratory-wallet" aria-label={format.format(total) + " moedas de ouro"}>
      <img src={COIN_URL} ref={iconRef} alt="" />
      <span>{format.format(total)}</span>
    </div>
  );
}
