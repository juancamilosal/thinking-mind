import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ConfigRecompensaRubrica, CriterioRubrica, Edicion, Pais, WillGoService, conUnDecimal, valorCriterioRubrica } from '../../../../../core/services/will-go.service';
import { NumeroMilesDirective, formatearNumero } from '../../../numero-miles.directive';
import { ESTILOS_CAMPOS } from './estilos-tabs';

const CRITERIOS: CriterioRubrica[] = ['uso_lengua', 'iniciativa', 'nivel_reto', 'colaboracion'];

/** Recompensa de la rúbrica: cuánto se paga por una rúbrica perfecta y cuánto pesa cada criterio. */
@Component({
  selector: 'app-tab-recompensa',
  standalone: true,
  imports: [FormsModule, NumeroMilesDirective, TranslatePipe],
  template: `
    <section class="tarjeta max-w-2xl space-y-5">
      <div>
        <h3 class="text-lg font-bold text-gray-800">{{ 'wg.admin.rec.titulo' | translate }}</h3>
        <p class="text-sm text-gray-500 mt-1">{{ 'wg.admin.rec.intro' | translate }}</p>
      </div>
      <div>
        <label for="rec-max" class="etiqueta">{{ 'wg.admin.rec.maximo' | translate }}</label>
        <input id="rec-max" wgNumero [(ngModel)]="maximo" class="campo" placeholder="0">
        <p class="ayuda">{{ (monedas ? 'wg.admin.rec.ayudaMaximoMonedas' : 'wg.admin.rec.ayudaMaximo') | translate: { monedas: monedas } }}</p>
      </div>
      <div>
        <span class="etiqueta">{{ 'wg.admin.rec.pesos' | translate }}</span>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          @for (c of criterios; track c) {
            <div class="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2">
              <label [for]="'rec-' + c" class="flex-1 text-sm font-semibold text-gray-700">{{ 'wg.operacion.rubrica.criterios.' + clave(c) + '.titulo' | translate }}</label>
              <input [id]="'rec-' + c" type="number" min="0" max="100" [(ngModel)]="pesos[c]" class="w-20 px-2 py-1.5 border-2 border-gray-200 rounded-lg text-right font-semibold focus:outline-none focus:ring-2 focus:ring-orange-300">
              <span class="text-sm text-gray-500">%</span>
            </div>
          }
        </div>
        <p class="mt-2 text-sm font-semibold" [class]="sumaOk ? 'text-emerald-700' : 'text-red-600'">{{ 'wg.admin.rec.suma' | translate: { n: suma } }}</p>
      </div>

      @if (config; as cfg) {
        <div>
          <span class="etiqueta">{{ 'wg.admin.rec.tabla' | translate }}</span>
          <div class="overflow-x-auto rounded-xl border border-gray-200">
            <table class="w-full text-sm">
              <thead class="bg-gray-50 text-gray-500 text-xs uppercase">
                <tr><th class="text-left px-3 py-2">{{ 'wg.admin.rec.criterio' | translate }}</th><th class="px-2 py-2">%</th>
                  @for (n of [3, 2, 1]; track n) { <th class="px-2 py-2">{{ 'wg.admin.rec.nivel' | translate: { n: n } }}</th> }
                  <th class="px-2 py-2">{{ 'wg.admin.rec.nivel' | translate: { n: 0 } }}</th></tr>
              </thead>
              <tbody>
                @for (c of criterios; track c) {
                  <tr class="border-t border-gray-100">
                    <td class="px-3 py-2 font-semibold text-gray-700">{{ 'wg.operacion.rubrica.criterios.' + clave(c) + '.titulo' | translate }}</td>
                    <td class="px-2 py-2 text-center text-gray-500">{{ pesos[c] }}</td>
                    @for (n of [3, 2, 1]; track n) { <td class="px-2 py-2 text-center font-bold text-gray-800">{{ valor(cfg, c, n) }}</td> }
                    <td class="px-2 py-2 text-center text-gray-400">0</td>
                  </tr>
                }
                <tr class="border-t-2 border-gray-200 bg-amber-50">
                  <td class="px-3 py-2 font-bold text-amber-800" colspan="2">{{ 'wg.admin.rec.total' | translate }}</td>
                  <td class="px-2 py-2 text-center font-extrabold text-amber-800">{{ miles(cfg.maximo) }}</td><td colspan="3"></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="ayuda">{{ 'wg.admin.rec.ejemplo' | translate: { n: ejemplo(cfg) } }}</p>
        </div>
      } @else {
        <p class="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">{{ 'wg.admin.rec.sinConfigurar' | translate }}</p>
      }

      <div class="flex flex-col sm:flex-row sm:items-center gap-3">
        @if (error) { <p class="text-sm text-red-700 sm:mr-auto" role="alert">{{ error }}</p> }
        @if (guardado) { <p class="text-sm text-emerald-700 sm:mr-auto" role="status">{{ 'wg.admin.guardado' | translate }}</p> }
        <button type="button" (click)="guardar()" [disabled]="guardando || !sumaOk" class="boton-guardar sm:ml-auto">{{ (guardando ? 'wg.admin.guardando' : 'wg.admin.guardar') | translate }}</button>
      </div>
    </section>
  `,
  styles: [ESTILOS_CAMPOS],
})
export class TabRecompensa implements OnInit {
  @Input({ required: true }) edicion!: Edicion;
  @Output() guardada = new EventEmitter<Edicion>();
  private willGo = inject(WillGoService);
  readonly miles = (v: unknown) => formatearNumero(v as number);
  readonly criterios = CRITERIOS;
  maximo: number | null = null;
  pesos: Record<CriterioRubrica, number> = { uso_lengua: 25, iniciativa: 25, nivel_reto: 25, colaboracion: 25 };
  monedas = '';
  guardando = false;
  guardado = false;
  error = '';

  ngOnInit(): void {
    const r = this.parametros()['rubrica'] as Partial<ConfigRecompensaRubrica> | undefined;
    if (r?.maximo) this.maximo = Number(r.maximo);
    if (r?.pesos) for (const c of CRITERIOS) this.pesos[c] = Number(r.pesos[c] ?? 25);
    this.willGo.seccion<Pais>(this.edicion.id, 'paises').subscribe({
      next: (l) => (this.monedas = l.map((p) => p.codigo_moneda).filter(Boolean).join(', ')),
      error: () => undefined,
    });
  }

  private parametros(): Record<string, unknown> {
    const p = this.edicion.parametros_fx;
    try { return (typeof p === 'string' ? JSON.parse(p) : p) ?? {}; } catch { return {}; }
  }

  /** Clave de traducción del criterio. */
  clave(c: CriterioRubrica): string { return c; }
  get suma(): number { return CRITERIOS.reduce((t, c) => t + (Number(this.pesos[c]) || 0), 0); }
  get sumaOk(): boolean { return Math.abs(this.suma - 100) < 0.01; }
  get config(): ConfigRecompensaRubrica | null {
    const m = Number(this.maximo) || 0;
    return m > 0 && this.sumaOk ? { maximo: m, pesos: { ...this.pesos } } : null;
  }
  /** Lo que vale un criterio en un nivel, con un decimal (el total de cada calificación se redondea). */
  valor(cfg: ConfigRecompensaRubrica, c: CriterioRubrica, n: number): string {
    return conUnDecimal(valorCriterioRubrica(cfg, c, n));
  }
  /** Ejemplo: 2, 3, 1 y 2 en los cuatro criterios. */
  ejemplo(cfg: ConfigRecompensaRubrica): number {
    const niveles = [2, 3, 1, 2];
    return Math.round(CRITERIOS.reduce((t, c, i) => t + valorCriterioRubrica(cfg, c, niveles[i]), 0));
  }

  guardar(): void {
    if (!this.sumaOk) return;
    this.error = '';
    this.guardado = false;
    this.guardando = true;
    const rubrica = { maximo: Number(this.maximo) || 0, pesos: { ...this.pesos } };
    this.willGo.actualizarEdicion(this.edicion.id, { parametros_fx: { ...this.parametros(), rubrica } }).subscribe({
      next: (e) => { this.guardando = false; this.guardado = true; this.guardada.emit(e); },
      error: (err) => { this.guardando = false; this.error = WillGoService.mensajeDeError(err); },
    });
  }
}
