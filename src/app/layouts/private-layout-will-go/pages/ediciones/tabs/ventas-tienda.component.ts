import { Component, Input, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { DatosCaja, VentaCaja, WillGoService } from '../../../../../core/services/will-go.service';
import { FechaWillGoPipe } from '../../../fecha.pipe';
import { formatearNumero } from '../../../numero-miles.directive';
import { DescargaExcelService } from '../../../../../core/services/descarga-excel.service';

/** Excel guarda las fechas sin zona horaria: se pasa la hora local para que no salga en UTC. */
const horaLocal = (iso: string) => { const d = new Date(iso); return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds())); };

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
        <div class="mb-3 flex justify-end">
          <button type="button" (click)="descargarExcel()" [disabled]="generando"
                  class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-white bg-emerald-600 hover:bg-emerald-700 shadow disabled:opacity-50">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
            {{ (generando ? 'wg.pestanas.tienda.generandoExcel' : 'wg.pestanas.tienda.descargarExcel') | translate }}
          </button>
        </div>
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

  private t = inject(TranslateService);
  private descargaExcel = inject(DescargaExcelService);
  generando = false;

  /**
   * Informe en Excel de las ventas de la edición: resumen por país, productos y detalle.
   * Pregunta si se descarga solo lo filtrado (buscador y país) o todas las ventas de la edición.
   */
  async descargarExcel(): Promise<void> {
    if (!this.datos || this.generando) return;
    const alcance = await this.descargaExcel.preguntar({ que: 'las ventas de esta edición', filtros: this.filtrosParaExcel() });
    if (!alcance || !this.datos) return;
    const filtrado = alcance === 'filtrado';
    this.generando = true;
    try {
      const ExcelJS: any = await import('exceljs');
      const Libro = ExcelJS.Workbook ?? ExcelJS.default?.Workbook;
      const libro = new Libro();
      const tr = (k: string) => this.t.instant('wg.pestanas.tienda.xls.' + k);
      // Las ventas de la edición ya están completas en memoria: el filtro se resuelve aquí.
      const ventas = filtrado ? this.filtradas : this.datos.ventas;
      const paises = this.datos.paises.filter((p) => !filtrado || !this.paisId || p.id === this.paisId);
      const encabezado = (hoja: any) => {
        const fila = hoja.getRow(1);
        fila.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        fila.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEA580C' } };
        hoja.views = [{ state: 'frozen', ySplit: 1 }];
        hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: hoja.columnCount } };
      };

      // Resumen por país
      const r = libro.addWorksheet(tr('resumen'));
      r.columns = [
        { header: tr('pais'), key: 'pais', width: 18 }, { header: tr('moneda'), key: 'moneda', width: 10 },
        { header: tr('ventas'), key: 'ventas', width: 10 }, { header: tr('estudiantes'), key: 'est', width: 12 },
        { header: tr('unidades'), key: 'uni', width: 11 }, { header: tr('total'), key: 'total', width: 14 },
        { header: tr('tarjeta'), key: 'tarjeta', width: 12 }, { header: tr('efectivo'), key: 'efectivo', width: 12 },
      ];
      for (const p of paises) {
        const vs = ventas.filter((v) => v.pais_id === p.id);
        r.addRow({
          pais: p.nombre, moneda: p.codigo_moneda ?? '', ventas: vs.length, est: new Set(vs.map((v) => `${v.nombre} ${v.apellido}`)).size,
          uni: vs.reduce((t, v) => t + v.items.reduce((a, i) => a + Number(i.cantidad), 0), 0),
          total: vs.reduce((t, v) => t + Number(v.total_billetes), 0),
          tarjeta: vs.filter((v) => v.metodo_pago === 'tarjeta').length, efectivo: vs.filter((v) => v.metodo_pago !== 'tarjeta').length,
        });
      }
      encabezado(r);

      // Productos: unidades y total vendido en cada país
      const pr = libro.addWorksheet(tr('productos'));
      pr.columns = [
        { header: tr('producto'), key: 'producto', width: 28 }, { header: tr('unidades'), key: 'uni', width: 11 },
        ...paises.flatMap((p) => [
          { header: `${p.nombre} · ${tr('unidades')}`, key: 'u_' + p.id, width: 18 },
          { header: `${p.nombre} · ${tr('total')} (${p.codigo_moneda ?? ''})`, key: 't_' + p.id, width: 20 },
        ]),
      ];
      const porProducto = new Map<string, Record<string, number | string>>();
      for (const v of ventas) for (const i of v.items) {
        const f = porProducto.get(i.nombre) ?? { producto: i.nombre, uni: 0 };
        f['uni'] = Number(f['uni']) + Number(i.cantidad);
        f['u_' + v.pais_id] = Number(f['u_' + v.pais_id] ?? 0) + Number(i.cantidad);
        f['t_' + v.pais_id] = Number(f['t_' + v.pais_id] ?? 0) + Number(i.cantidad) * Number(i.precio_billetes);
        porProducto.set(i.nombre, f);
      }
      for (const f of [...porProducto.values()].sort((a, b) => Number(b['uni']) - Number(a['uni']))) pr.addRow(f);
      encabezado(pr);

      // Detalle: una fila por venta
      const d = libro.addWorksheet(tr('detalle'));
      d.columns = [
        { header: tr('fecha'), key: 'fecha', width: 18 }, { header: tr('recibo'), key: 'recibo', width: 12 },
        { header: tr('pais'), key: 'pais', width: 14 }, { header: tr('estudiante'), key: 'est', width: 30 },
        { header: tr('productos'), key: 'prod', width: 40 }, { header: tr('unidades'), key: 'uni', width: 10 },
        { header: tr('total'), key: 'total', width: 10 }, { header: tr('moneda'), key: 'moneda', width: 9 },
        { header: tr('pago'), key: 'pago', width: 11 }, { header: tr('cajero'), key: 'cajero', width: 24 },
      ];
      for (const v of ventas) {
        const p = this.pais(v.pais_id);
        d.addRow({
          fecha: horaLocal(v.date_created), recibo: v.numero_recibo ?? '', pais: p?.nombre ?? '', est: `${v.nombre} ${v.apellido}`.trim(),
          prod: this.items(v), uni: v.items.reduce((a, i) => a + Number(i.cantidad), 0), total: Number(v.total_billetes), moneda: p?.codigo_moneda ?? '',
          pago: v.metodo_pago === 'tarjeta' ? tr('tarjeta') : tr('efectivo'), cajero: v.cajero ?? '',
        });
      }
      d.getColumn('fecha').numFmt = 'dd/mm/yyyy hh:mm';
      encabezado(d);

      const datos = await libro.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([datos], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      const pais = filtrado && this.paisId ? ' - ' + (this.pais(this.paisId)?.nombre ?? '') : '';
      a.href = url;
      a.download = `GO-STORE ${this.datos.edicion.nombre}${pais} - ${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      this.error = WillGoService.mensajeDeError(e);
    } finally {
      this.generando = false;
    }
  }

  /** Filtros aplicados, para mostrarlos en la ventana de descarga del Excel. */
  private filtrosParaExcel(): string[] {
    const f: string[] = [];
    if (this.buscar.trim()) f.push(`Búsqueda: «${this.buscar.trim()}»`);
    if (this.paisId) f.push(`País: ${this.pais(this.paisId)?.nombre ?? ''}`);
    return f;
  }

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
