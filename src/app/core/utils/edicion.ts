/**
 * Ediciones de un programa en un colegio. Desde 2026 llevan un contador por año: se guardan como
 * «AAAA-N» (2026-1, 2026-2, 2027-1…) para que no se repitan entre años. Las ediciones antiguas
 * guardadas solo con el número (1, 2, 3…) se siguen mostrando y comparando igual que antes.
 */
const ANUAL = /^(\d{4})-(\d+)$/;

/** Año actual en Colombia. */
export function anioActualColombia(): number {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date()));
}

/** Partes de una edición anual («2026-1» → {anio: 2026, numero: 1}); null si no es anual. */
export function partesEdicion(valor: unknown): { anio: number; numero: number } | null {
  const m = ANUAL.exec(String(valor ?? '').trim());
  return m ? { anio: Number(m[1]), numero: Number(m[2]) } : null;
}

/** Número para mostrar: «2026-1» → «1 · 2026»; «2» → «2». */
export function numeroEdicion(valor: unknown): string {
  const p = partesEdicion(valor);
  return p ? `${p.numero} · ${p.anio}` : String(valor ?? '').trim();
}

/** Texto completo: «Edición 1 · 2026», «Edición 2» o «Sin edición». */
export function textoEdicion(valor: unknown): string {
  const t = String(valor ?? '').trim();
  return !t || t === 'sin-edicion' ? 'Sin edición' : `Edición ${numeroEdicion(t)}`;
}

/** Valor para ordenar ediciones (las anuales después de las antiguas, por año y número). */
export function ordenEdicion(valor: unknown): number {
  const p = partesEdicion(valor);
  if (p) return p.anio * 10000 + p.numero;
  const n = parseInt(String(valor ?? ''), 10);
  return isNaN(n) ? 0 : n;
}

/** Siguiente edición del año a partir de las ya usadas: si el año no tiene ninguna, empieza en 1. */
export function siguienteEdicionDelAnio(usadas: unknown[], anio = anioActualColombia()): string {
  let mayor = 0;
  for (const u of usadas) {
    const p = partesEdicion(u);
    if (p && p.anio === anio && p.numero > mayor) mayor = p.numero;
  }
  return `${anio}-${mayor + 1}`;
}

/**
 * ¿La edición coincide con el filtro escrito? «2026-1» busca exactamente esa; un número solo («1»)
 * busca esa edición antigua y la edición 1 de cualquier año (2026-1, 2027-1…).
 */
export function coincideEdicion(valor: unknown, filtro: string): boolean {
  const v = String(valor ?? '').trim();
  const f = String(filtro ?? '').trim();
  if (!f) return true;
  if (v === f) return true;
  return /^\d+$/.test(f) && partesEdicion(v)?.numero === Number(f);
}
