/**
 * Datos personales protegidos: las consultas públicas devuelven los datos ya registrados
 * ocultos con *** (solo las primeras letras). Estas ayudas evitan enviarlos como si fueran reales.
 */

/** true si el valor viene oculto con ***. */
export function esOculto(valor: unknown): boolean {
  return typeof valor === 'string' && valor.includes('*');
}

/** Datos del pagador para el widget de Wompi, sin los campos ocultos ni vacíos. */
export function datosClienteWompi(d: { email?: string; fullName?: string; phoneNumber?: string; legalId?: string; legalIdType?: string }): Record<string, string> {
  const r: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) {
    const t = typeof v === 'string' ? v.trim() : '';
    if (t && !esOculto(t)) r[k] = t;
  }
  if (r['phoneNumber']) r['phoneNumberPrefix'] = '+57';
  return r;
}
