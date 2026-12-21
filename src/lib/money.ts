const peso = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
});

/** Centavos ang bayad; micro-PHP ang gastos sa provider. */
export function phpFromCentavos(centavos: number): string {
  return peso.format(centavos / 100);
}

export function phpFromMicros(micros: number): string {
  return peso.format(micros / 1_000_000);
}

export function marginPercent(revenueCentavos: number, spendMicros: number): number | null {
  if (revenueCentavos <= 0) return null;
  const revenueMicros = revenueCentavos * 10_000;
  return Math.round(((revenueMicros - spendMicros) / revenueMicros) * 1000) / 10;
}
