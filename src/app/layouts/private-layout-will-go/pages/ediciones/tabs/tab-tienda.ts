import { VentasTiendaComponent } from './ventas-tienda.component';
import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NumeroMilesDirective, formatearNumero } from '../../../numero-miles.directive';
import { DecimalPipe } from '@angular/common';
import { Edicion, MiembroEquipo, Pais, Producto, WillGoService } from '../../../../../core/services/will-go.service';
import { precioEnBilletes, reducirFoto } from '../estado-edicion';
import { ConfirmacionService } from '../../../../../core/services/confirmacion.service';

type Borrador = Partial<Producto> & { fotoVista?: string | null };

@Component({
  selector: 'app-tab-tienda',
  standalone: true,
  imports: [FormsModule, NumeroMilesDirective, DecimalPipe, TranslatePipe, VentasTiendaComponent],
  template: `
    <!-- Logo de la tienda -->
    <div class="mb-5 bg-white rounded-2xl border border-gray-200 shadow-sm px-4 py-3 flex items-center justify-center sm:justify-start">
      <img src="assets/images/will-go/gostore-logo.png" alt="GO.STORE · Earn · Shop · Take Home" class="h-14 sm:h-16 w-auto max-w-full">
    </div>

    <!-- Productos o ventas de la tienda -->
    <div class="mb-5 inline-flex gap-1 bg-white border border-gray-200 rounded-xl p-1" role="tablist">
      <button type="button" role="tab" [attr.aria-selected]="vista === 'productos'" (click)="vista = 'productos'" class="px-4 py-2 rounded-lg text-sm font-semibold" [class]="vista === 'productos' ? 'bg-orange-100 text-orange-800' : 'text-gray-500 hover:bg-gray-100'">{{ 'wg.pestanas.tienda.vistaProductos' | translate }}</button>
      <button type="button" role="tab" [attr.aria-selected]="vista === 'ventas'" (click)="vista = 'ventas'" class="px-4 py-2 rounded-lg text-sm font-semibold" [class]="vista === 'ventas' ? 'bg-orange-100 text-orange-800' : 'text-gray-500 hover:bg-gray-100'">{{ 'wg.pestanas.tienda.vistaVentas' | translate }}</button>
    </div>

    @if (vista === 'ventas') {
      <wg-ventas-tienda [edicionId]="edicion.id" />
    } @else {
    <!-- Cajeros: todos los del equipo venden; cada uno con su caja, los productos son de todos -->
    <section class="mb-5 bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
      <p class="text-sm font-semibold text-gray-700">{{ 'wg.pestanas.tienda.cajerosEdicion' | translate }}</p>
      <p class="text-xs text-gray-500 mt-0.5">{{ 'wg.pestanas.tienda.cajerosAyuda' | translate }}</p>
      @if (cajeros.length) {
        <div class="mt-3 flex flex-wrap gap-2">
          @for (c of cajeros; track c.id) {
            <span class="inline-flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-amber-50 ring-1 ring-amber-200 text-sm font-semibold text-amber-900">
              <span class="w-7 h-7 rounded-full bg-amber-500 text-white text-xs font-bold flex items-center justify-center">{{ (c.nombre[0] || '') + (c.apellido[0] || '') }}</span>
              {{ c.nombre }} {{ c.apellido }}
            </span>
          }
        </div>
      } @else {
        <p class="mt-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{{ 'wg.pestanas.tienda.sinCajerosEquipo' | translate }}</p>
      }
    </section>

    <div class="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
      <p class="text-sm text-gray-500" [innerHTML]="'wg.pestanas.tienda.precioPesos' | translate"></p>
      <button type="button" (click)="nuevo()" class="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-semibold text-white bg-gradient-to-r from-orange-500 to-orange-600 shadow hover:brightness-110">
        {{ 'wg.pestanas.tienda.nuevoProducto' | translate }}
      </button>
    </div>

    @if (cargando) {
      <div class="mt-4 bg-white rounded-2xl border border-gray-200 p-10 text-center text-gray-500">{{ 'wg.pestanas.tienda.cargando' | translate }}</div>
    } @else if (!productos.length) {
      <div class="mt-4 bg-white rounded-2xl border border-dashed border-gray-300 p-12 text-center">
        <p class="font-semibold text-gray-700">{{ 'wg.pestanas.tienda.vacia' | translate }}</p>
        <p class="text-sm text-gray-500 mt-1">{{ 'wg.pestanas.tienda.vaciaAyuda' | translate }}</p>
      </div>
    } @else {
      <div class="mt-4 grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        @for (p of productos; track p.id) {
          <article class="min-w-0 bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex flex-col" [class.opacity-60]="!p.activo">
            <!-- Computador: foto grande arriba -->
            <div class="hidden sm:flex aspect-[4/3] bg-orange-50 items-center justify-center">
              @if (p.foto) { <img [src]="urlFoto(p.foto)" [alt]="p.nombre" class="w-full h-full object-cover" loading="lazy"> }
              @else { <span class="text-5xl" aria-hidden="true">🛍️</span> }
            </div>
            <div class="p-4 flex-1 min-w-0 flex flex-col">
              <!-- Celular: foto pequeña al lado del nombre -->
              <div class="flex items-start gap-3">
                <div class="sm:hidden w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-orange-50 flex items-center justify-center">
                  @if (p.foto) { <img [src]="urlFoto(p.foto)" [alt]="p.nombre" class="w-full h-full object-cover" loading="lazy"> }
                  @else { <span class="text-3xl" aria-hidden="true">🛍️</span> }
                </div>
                <div class="min-w-0 flex-1">
                  <p class="font-semibold text-gray-800 leading-tight">{{ p.nombre }}</p>
                  <p class="text-sm text-gray-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                    <span [class.line-through]="p.descuento">{{ 'wg.pestanas.tienda.pesos' | translate: { n: (p.precio_cop | number) } }}</span>
                    @if (p.descuento) { <span class="text-xs font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">-{{ p.descuento }}%</span> }
                  </p>
                  <p class="text-xs mt-1" [class]="p.stock > 0 ? 'text-gray-500' : 'text-red-600 font-semibold'">
                    {{ p.stock > 0 ? ('wg.pestanas.tienda.disponibles' | translate: { n: (p.stock | number) }) : ('wg.pestanas.tienda.agotado' | translate) }}{{ p.maximo_por_estudiante ? ' · ' + ('wg.pestanas.tienda.maxPorEstudiante' | translate: { n: p.maximo_por_estudiante }) : '' }}
                  </p>
                  @if (!p.activo) { <p class="text-xs font-semibold text-gray-500 mt-1">{{ 'wg.pestanas.tienda.ocultoCaja' | translate }}</p> }
                </div>
              </div>
              <!-- Precio en la moneda de cada país -->
              <div class="mt-3 grid grid-cols-3 gap-1.5">
                @for (pa of paises; track pa.id) {
                  <span class="text-xs font-bold px-2 py-1 rounded-lg text-white text-center whitespace-nowrap" [style.background]="pa.color">{{ billetes(p, pa) | number }} {{ pa.codigo_moneda }}</span>
                }
              </div>
              <button type="button" (click)="editar(p)" class="mt-3 sm:mt-auto sm:pt-3 w-full sm:w-auto py-2 sm:py-0 rounded-xl sm:rounded-none border border-orange-200 sm:border-0 text-sm font-semibold text-orange-700 hover:bg-orange-50 sm:hover:bg-transparent sm:hover:underline sm:text-left">{{ 'wg.pestanas.comun.editar' | translate }}</button>
            </div>
          </article>
        }
      </div>
    }

    }

    @if (borrador) {
      <div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4" (click)="borrador = null">
        <div class="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] overflow-y-auto" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
          <div class="px-6 pt-6 pb-2 flex items-start justify-between">
            <h2 class="text-xl font-bold text-gray-800">{{ (borrador.id ? 'wg.pestanas.tienda.tituloEditar' : 'wg.pestanas.tienda.tituloNuevo') | translate }}</h2>
            <button type="button" (click)="borrador = null" class="p-1 text-gray-400 hover:text-gray-600" [attr.aria-label]="'wg.pestanas.comun.cerrar' | translate">✕</button>
          </div>
          <div class="px-6 pb-6 space-y-4">
            <div class="flex items-center gap-4">
              <div class="w-24 h-24 shrink-0 rounded-2xl bg-orange-50 overflow-hidden flex items-center justify-center border border-orange-100">
                @if (borrador.fotoVista) { <img [src]="borrador.fotoVista" alt="" class="w-full h-full object-cover"> } @else { <span class="text-4xl">🛍️</span> }
              </div>
              <label class="cursor-pointer px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50">
                {{ (subiendo ? 'wg.pestanas.tienda.subiendo' : (borrador.foto ? 'wg.pestanas.tienda.cambiarFoto' : 'wg.pestanas.tienda.subirFoto')) | translate }}
                <input type="file" accept="image/*" class="sr-only" (change)="elegirFoto($event)" [disabled]="subiendo">
              </label>
            </div>
            <div>
              <label for="p-nombre" class="block text-sm font-semibold text-gray-700 mb-1">{{ 'wg.pestanas.comun.nombre' | translate }}</label>
              <input id="p-nombre" [(ngModel)]="borrador.nombre" class="campo" [placeholder]="'wg.pestanas.tienda.ejemploNombre' | translate">
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-3">
              <div>
                <label for="p-precio" class="block text-sm font-semibold text-gray-700 mb-1">{{ 'wg.pestanas.tienda.precio' | translate }}</label>
                <input id="p-precio" wgNumero [(ngModel)]="borrador.precio_cop" class="campo">
              </div>
              <div>
                <label for="p-stock" class="block text-sm font-semibold text-gray-700 mb-1">{{ 'wg.pestanas.tienda.unidades' | translate }}</label>
                <input id="p-stock" wgNumero [(ngModel)]="borrador.stock" class="campo">
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-3">
              <div>
                <label for="p-descuento" class="block text-sm font-semibold text-gray-700 mb-1">{{ 'wg.pestanas.tienda.descuento' | translate }}</label>
                <div class="relative">
                  <input id="p-descuento" type="number" inputmode="numeric" min="0" max="100" step="1" [(ngModel)]="borrador.descuento" placeholder="0" class="campo pr-9">
                  <span class="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 font-semibold pointer-events-none">%</span>
                </div>
              </div>
              <div>
                <label for="p-max" class="block text-sm font-semibold text-gray-700 mb-1 truncate">{{ 'wg.pestanas.tienda.maximo' | translate }}</label>
                <input id="p-max" wgNumero [(ngModel)]="borrador.maximo_por_estudiante" class="campo" [placeholder]="'wg.pestanas.tienda.sinLimiteCorto' | translate">
              </div>
            </div>
            @if (borrador.precio_cop) {
              <p class="text-sm text-gray-600 bg-gray-50 rounded-xl px-4 py-3">{{ 'wg.pestanas.tienda.hoyCostaria' | translate }}
                @for (pa of paises; track pa.id) { <b class="ml-1">{{ billetes($any(borrador), pa) | number }} {{ pa.codigo_moneda }}</b> }
              </p>
            }
            <label class="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" [(ngModel)]="borrador.activo"> {{ 'wg.pestanas.tienda.visibleCaja' | translate }}
            </label>
            @if (error) { <p class="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{{ error }}</p> }
            <!-- Celular: un botón por línea (Guardar arriba). Computador: en fila -->
            <div class="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 pt-2">
              @if (borrador.id) {
                <button type="button" (click)="borrar()" [disabled]="guardando" class="w-full sm:w-auto px-4 py-3 rounded-xl border border-red-200 font-semibold text-red-700 hover:bg-red-50">{{ 'wg.pestanas.comun.eliminar' | translate }}</button>
              }
              <button type="button" (click)="borrador = null" class="w-full sm:w-auto sm:flex-1 py-3 rounded-xl border border-gray-200 font-semibold text-gray-700 hover:bg-gray-50">{{ 'wg.pestanas.comun.cancelar' | translate }}</button>
              <button type="button" (click)="guardar()" [disabled]="guardando || subiendo" class="w-full sm:w-auto sm:flex-1 py-3 rounded-xl font-semibold text-white bg-gradient-to-r from-orange-500 to-orange-600 hover:brightness-110 disabled:opacity-60">
                {{ (guardando ? 'wg.pestanas.comun.guardando' : 'wg.pestanas.comun.guardar') | translate }}
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .campo { width: 100%; padding: 0.625rem 1rem; background: #f9fafb; border: 2px solid #e5e7eb; border-radius: 0.75rem; }
    .campo:focus { outline: none; border-color: #fb923c; box-shadow: 0 0 0 3px rgba(251, 146, 60, 0.2); }
  `],
})
export class TabTienda implements OnInit {
  @Input({ required: true }) edicion!: Edicion;
  /** Productos de la tienda o todas sus ventas. */
  vista: 'productos' | 'ventas' = 'productos';
  @Output() guardada = new EventEmitter<Edicion>();
  private willGo = inject(WillGoService);
  private t = inject(TranslateService);
  private confirmacion = inject(ConfirmacionService);

  /** Cajeros del equipo de la edición (todos pueden vender). */
  cajeros: MiembroEquipo[] = [];

  productos: Producto[] = [];
  paises: Pais[] = [];
  cargando = true;
  borrador: Borrador | null = null;
  guardando = false;
  subiendo = false;
  error = '';

  ngOnInit(): void {
    this.willGo.equipo(this.edicion.id).subscribe({
      next: (l) => (this.cajeros = l.filter((m) => (m.roles ?? (m.rol ? [m.rol] : [])).includes('cajero') && m.estado === 'active')
        .sort((a, b) => `${a.nombre} ${a.apellido}`.localeCompare(`${b.nombre} ${b.apellido}`))),
    });
    this.willGo.seccion<Pais>(this.edicion.id, 'paises').subscribe({ next: (p) => (this.paises = p) });
    this.willGo.seccion<Producto>(this.edicion.id, 'productos').subscribe({
      next: (l) => { this.productos = l; this.cargando = false; },
      error: (e) => { this.error = WillGoService.mensajeDeError(e); this.cargando = false; },
    });
  }

  urlFoto(id: string): string {
    return this.willGo.urlFoto(id);
  }

  billetes(p: Partial<Producto>, pais: Pais): number {
    return precioEnBilletes(Number(p.precio_cop) || 0, Number(pais.tasa_actual || this.edicion.tasa_inicial), Number(p.descuento) || 0);
  }

  nuevo(): void {
    this.error = '';
    this.borrador = { nombre: '', precio_cop: undefined, descuento: null, stock: 0, maximo_por_estudiante: null, activo: true, foto: null, fotoVista: null };
  }

  editar(p: Producto): void {
    this.error = '';
    this.borrador = { ...p, fotoVista: p.foto ? this.urlFoto(p.foto) : null };
  }

  async elegirFoto(evento: Event): Promise<void> {
    const archivo = (evento.target as HTMLInputElement).files?.[0];
    if (!archivo || !this.borrador) return;
    this.subiendo = true;
    this.error = '';
    try {
      const { base64, tipo } = await reducirFoto(archivo);
      this.borrador.fotoVista = `data:${tipo};base64,${base64}`;
      this.willGo.subirFoto(archivo.name.replace(/\.[^.]+$/, '') + '.jpg', tipo, base64).subscribe({
        next: ({ id }) => { if (this.borrador) this.borrador.foto = id; this.subiendo = false; },
        error: (e) => { this.subiendo = false; this.error = WillGoService.mensajeDeError(e); },
      });
    } catch (e) {
      this.subiendo = false;
      this.error = this.t.instant((e as Error).message);
    }
  }

  guardar(): void {
    const b = this.borrador;
    if (!b) return;
    if (!b.nombre?.trim() || b.precio_cop == null || Number(b.precio_cop) < 0) {
      this.error = this.t.instant('wg.pestanas.tienda.faltanDatos');
      return;
    }
    const descuento = b.descuento === null || b.descuento === undefined || String(b.descuento) === '' ? 0 : Number(b.descuento);
    if (!Number.isInteger(descuento) || descuento < 0 || descuento > 100) {
      this.error = this.t.instant('wg.pestanas.tienda.descuentoInvalido');
      return;
    }
    const datos: Partial<Producto> = {
      nombre: b.nombre.trim(), precio_cop: Number(b.precio_cop), descuento, stock: Number(b.stock) || 0,
      maximo_por_estudiante: b.maximo_por_estudiante ? Number(b.maximo_por_estudiante) : null,
      activo: !!b.activo, foto: b.foto ?? null,
    };
    this.guardando = true;
    const peticion = b.id
      ? this.willGo.actualizarEnSeccion<Producto>('productos', b.id, datos)
      : this.willGo.crearEnSeccion<Producto>(this.edicion.id, 'productos', datos);
    peticion.subscribe({
      next: (p) => {
        this.productos = b.id ? this.productos.map((x) => (x.id === p.id ? p : x)) : [...this.productos, p].sort((a, c) => a.nombre.localeCompare(c.nombre));
        this.guardando = false;
        this.borrador = null;
      },
      error: (e) => { this.guardando = false; this.error = WillGoService.mensajeDeError(e); },
    });
  }

  async borrar(): Promise<void> {
    const b = this.borrador;
    if (!b?.id) return;
    const ok = await this.confirmacion.pedir({
      titulo: this.t.instant('wg.pestanas.tienda.confirmarEliminar', { nombre: b.nombre }),
      aceptar: this.t.instant('wg.pestanas.comun.eliminar'), peligro: true,
    });
    if (!ok) return;
    this.guardando = true;
    this.willGo.borrarProducto(b.id).subscribe({
      next: (r) => {
        this.productos = r.borrado ? this.productos.filter((x) => x.id !== b.id) : this.productos.map((x) => (x.id === b.id ? { ...x, activo: false } : x));
        this.guardando = false;
        this.borrador = null;
      },
      error: (e) => { this.guardando = false; this.error = WillGoService.mensajeDeError(e); },
    });
  }
}
