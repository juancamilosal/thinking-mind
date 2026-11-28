import { Injectable } from '@angular/core';
import { MissingTranslationHandler, MissingTranslationHandlerParams } from '@ngx-translate/core';

/**
 * Si falta una traducción de Will-Go es porque la app abierta tiene el diccionario de antes del último despliegue
 * (o el navegador lo guardó en caché): se vuelve a descargar sin caché una vez y las pantallas se actualizan solas.
 */
@Injectable()
export class TraduccionesAlDia implements MissingTranslationHandler {
  private ultimo = new Map<string, number>();

  handle(params: MissingTranslationHandlerParams): string {
    const t = params.translateService;
    const idioma = t.getCurrentLang() || 'es';
    if (typeof window !== 'undefined' && params.key.startsWith('wg.')) {
      const ahora = Date.now();
      if (ahora - (this.ultimo.get(idioma) ?? 0) > 60_000) {
        this.ultimo.set(idioma, ahora);
        fetch(`/assets/i18n/${idioma}.json?v=${ahora}`, { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((datos) => { if (datos) t.setTranslation(idioma, datos, false); })
          .catch(() => undefined);
      }
    }
    return params.key;
  }
}
