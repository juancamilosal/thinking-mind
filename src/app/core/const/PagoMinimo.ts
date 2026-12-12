/** Valor mínimo de un pago en línea. Si el saldo es menor, el mínimo es el saldo completo. */
export const PAGO_MINIMO = 100000;

export function minimoDePago(saldo: number): number {
  const s = Math.max(0, Math.floor(Number(saldo) || 0));
  return Math.min(PAGO_MINIMO, s);
}
