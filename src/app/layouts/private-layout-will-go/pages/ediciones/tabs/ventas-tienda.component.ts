import { Component, Input, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { DatosCaja, VentaCaja, WillGoService } from '../../../../../core/services/will-go.service';
import { FechaWillGoPipe } from '../../../fecha.pipe';
import { formatearNumero } from '../../../numero-miles.directive';

/** Todas las ventas de GO•STORE de la edición (para el administrativo): buscador, filtro por país y totales. */
@Component({
  selector: 'wg-ventas-tienda',
  standalone: true,
  imports: [FormsModule, TranslatePipe, FechaWillGoPipe],
  template: `
    @if (cargando) {
      <div class="bg-white rounded-2xl border border-gray-200 p-10 text-center text-gray-500">{{ 'wg.pestanas.tienda.cargando' | translate }}</div>
    } @else if (error) {
      <p class="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{{ error }}</p>
    } @else if (datos) {
      @if (!datos.ventas.length) {
        <div class="bg-white rounded-2xl border border-dashed border-gray-300 p-10 text-center text-gray-600">{{ 'wg.operacion.caja.sinVentas' | translate }}</div>
      } @else {
        <input type="search" [(ngModel)]="buscar" (ngModelChange)="ver = 50" [placeholder]="'wg.operacion.caja.buscarVenta' | translate" [attr.aria-label]="'wg.operacion.caja.buscarVenta' | translate"
               class="w-full px-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-300">
        <div class="mt-2 flex flex-wrap gap-2">
          <button type="button" (click)="paisId = ''; ver = 50" class="px-3 py-1.5 rounded-full text-sm font-semibold border-2" [class]="!paisId ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-gray-700 border-gray-200'">{{ 'wg.operacion.caja.todosPaises' | translate }}</button>
          @for (p of datos.paises; track p.id) {
            <button type="button" (click)="paisId = p.id; ver = 50" class="px-3 py-1.5 rounded-full text-sm font-semibold border-2"
                    [style.background]="paisId === p.id ? (p.color || '#1e293b') : '#fff'" [style.border-color]="p.color || '#cbd5e1'" [style.color]="paisId === p.id ? '#fff' : '#334155'">{{ p.nombre }}</button>
          }
        </div>
        <div class="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
          @for (r of resumen; track r.pais_id) {
            <div class="rounded-xl bg-white border border-gray-200 px-3 py-2">
              <p class="text-xs font-semibold text-gray-500">{{ pais(r.pais_id)?.nombre }}</p>
              <p class="text-lg font-extrabold text-gray-900">{{ miles(r.total) }} <span class="text-xs font-semibold text-gray-500">{{ pais(r.pais_id)?.codigo_moneda }}</span></p>
              <p class="text-xs text-gray-500">{{ 'wg.operacion.caja.nVentas' | translate: { n: r.n } }}</p>
            </div>
          }
        </div>
        <p class="mt-2 text-xs text-gray-500">{{ 'wg.operacion.caja.mostrandoVentas' | translate: { n: filtradas.length, total: datos.ventas.length } }}</p>
        @if (!filtradas.length) {
          <p class="mt-4 text-sm text-gray-500">{{ 'wg.operacion.caja.nadieVentas' | translate }}</p>
        } @else {
          <ul class="mt-3 bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
            @for (v of filtradas.slice(0, ver); track v.id) {
              <li class="px-4 py-3">
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <p class="font-semibold text-gray-800 truncate">{{ v.nombre }} {{ v.apellido }}</p>
                    <p class="text-xs text-gray-500">{{ pais(v.pais_id)?.nombre }} · {{ v.numero_recibo }} · {{ v.date_created | wgFecha:'d MMM, h:mm a' }}@if (v.cajero) { · {{ 'wg.operacion.caja.cobro' | translate: { nombre: v.cajero } }} }</p>
                  </div>
                  <p class="font-extrabold whitespace-nowrap text-gray-800">{{ miles(v.total_billetes) }} <span class="text-xs font-semibold text-gray-500">{{ pais(v.pais_id)?.codigo_moneda }}</span></p>
                </div>
                <p class="text-sm text-gray-600 mt-1">{{ items(v) }}</p>
                <p class="text-xs mt-0.5">
                  @if (v.metodo_pago === 'tarjeta') { <span class="rounded-md bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">💳 {{ 'wg.tarjeta.pagadoTarjeta' | translate }}</span> }
                  @else { <span class="rounded-md bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">💵 {{ 'wg.tarjeta.efectivo' | translate }}</span> }
                </p>
              </li>
            }
          </ul>
          @if (filtradas.length > ver) {
            <button type="button" (click)="ver = ver + 100" class="mt-3 w-full py-3 rounded-xl border-2 border-gray-200 bg-white font-semibold text-gray-700 hover:bg-gray-50">{{ 'wg.operacion.caja.verMasVentas' | translate: { n: filtradas.length - ver } }}</button>
          }
        }
      }
    }
  `,
})
export class VentasTiendaComponent implements OnInit {
  @Input({ required: true }) edicionId!: string;
  private willGo = inject(WillGoService);
  readonly miles = (v: unknown) => formatearNumero((v as number) ?? 0);
  datos: DatosCaja | null = null;
  cargando = true;
  error = '';
  buscar = '';
  paisId = '';
  ver = 50;

  ngOnInit(): void {
    this.willGo.caja(this.edicionId).subscribe({
      next: (d) => { this.datos = d; this.cargando = false; },
      error: (e) => { this.error = WillGoService.mensajeDeError(e); this.cargando = false; },
    });
  }

  pais(id: string) { return this.datos?.paises.find((p) => p.id === id) ?? null; }
  items(v: VentaCaja): string { return v.items.map((i) => `${i.cantidad} × ${i.nombre}`).join(', '); }
  private normal(t: string): string { return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  get filtradas(): VentaCaja[] {
    const q = this.normal(this.buscar.trim());
    return (this.datos?.ventas ?? []).filter((v) => (!this.paisId || v.pais_id === this.paisId)
      && (!q || this.normal(`${v.nombre} ${v.apellido} ${v.numero_recibo ?? ''} ${v.cajero ?? ''} ${this.items(v)}`).includes(q)));
  }
  get resumen(): { pais_id: string; n: number; total: number }[] {
    const m = new Map<string, { pais_id: string; n: number; total: number }>();
    for (const p of this.datos?.paises ?? []) if (!this.paisId || p.id === this.paisId) m.set(p.id, { pais_id: p.id, n: 0, total: 0 });
    for (const v of this.filtradas) { const r = m.get(v.pais_id); if (r) { r.n++; r.total += Number(v.total_billetes) || 0; } }
    return [...m.values()];
  }
}
