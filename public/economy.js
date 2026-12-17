export const reserve = "DebXYMH8qdcLXpjAAx9Gna2pbTGDNAaEB9mg8UbxgnDy",
  mint = "UTeNEHXhncRaZJ1kkrD92UZYAekEiTx1twSRKWiecpu";
export function split(price) {
  if (!Number.isSafeInteger(price) || price <= 0 || price > 1e9 || price % 20)
    throw Error("Price must be a multiple of 20 lamports");
  const unit = price / 20;
  return {
    publisher: unit * 14,
    buyback: unit * 3,
    storage: unit * 2,
    treasury: unit,
  };
}
export function terms(id, price, owner) {
  split(price);
  return `Mnemonic Network\nPublish ${id}\nPrice ${price} lamports\nPublisher ${owner} 70%\nMNEMO buyback 15%, storage 10%, treasury 5% to ${reserve}`;
}
export function payouts(i) {
  if (i.plan === undefined) return [[i.owner, i.price]];
  if (i.plan !== 1) throw Error("Unknown payment plan");
  const a = split(i.price);
  return [
    [i.owner, a.publisher],
    [reserve, a.buyback],
    [reserve, a.storage],
    [reserve, a.treasury],
  ];
}
