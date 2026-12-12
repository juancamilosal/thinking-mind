import { ApplicationRef, Component, ComponentRef, EnvironmentInjector, Injectable, createComponent, inject, signal } from '@angular/core';
import { DOCUMENT, DecimalPipe } from '@angular/common';
import { Observable, firstValueFrom } from 'rxjs';

/** Qué quiere descargar la persona: solo lo filtrado, todo, o nada (cerró la ventana). */
export type AlcanceExcel = 'filtrado' | 'todo' | null;

export interface PreguntaExcel {
  /** Qué se va a descargar, p. ej. «cuentas por cobrar». */
  que?: string;
  /** Resumen de los filtros que están aplicados (se muestra en la ventana). */
  filtros?: string[];
}

/** Página de datos tal como la devuelve Directus. */
export interface PaginaExcel<T> {
  data?: T[];
  meta?: { filter_count?: number; total_count?: number };
}

/** Registros que se piden por consulta al armar un Excel. */
export const LOTE_EXCEL = 200;
/** Tope de seguridad para no tumbar el navegador ni el servidor. */
export const MAXIMO_EXCEL = 20000;

@Component({
  selector: 'app-descarga-excel-dialogo',
  standalone: true,
  template: `
    <div class="dx-fondo" (click)="cerrar()">
      <div class="dx-caja" role="dialog" aria-modal="true" aria-labelledby="dx-titulo" (click)="$event.stopPropagation()">
        @if (modo() === 'pregunta') {
          <button type="button" class="dx-x" aria-label="Cerrar" (click)="cerrar()">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
          <div class="dx-icono">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13l3 4M11 13l-3 4M14 13h3M14 17h3"/></svg>
          </div>
          <h3 id="dx-titulo">¿Quiere descargar la información filtrada?</h3>
          <p>Si elige <b>Sí</b>, el Excel solo trae {{ que() }} que coinciden con los filtros. Si elige <b>No</b>, se descarga todo.</p>
          @if (filtros().length) {
            <div class="dx-filtros">
              <span class="dx-eti">Filtros aplicados</span>
              @for (f of filtros(); track f) { <span class="tm-chip">{{ f }}</span> }
            </div>
          } @else {
            <div class="dx-filtros dx-sin"><span class="dx-eti">No hay filtros aplicados: las dos opciones descargan lo mismo.</span></div>
          }
          <div class="dx-botones">
            <button type="button" class="tm-btn" (click)="responder('todo')">No, descargar todo</button>
            <button type="button" class="tm-btn tm-btn-prim" (click)="responder('filtrado')">Sí, solo lo filtrado</button>
          </div>
        } @else {
          <div class="dx-girando" aria-hidden="true"></div>
          <h3 id="dx-titulo">Preparando el Excel…</h3>
          <p>{{ cargados() | number }}{{ total() ? ' de ' + (total() | number) : '' }} registros</p>
          <div class="dx-barra"><span [style.width.%]="porcentaje()"></span></div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host { position: fixed; inset: 0; z-index: 2000; font-family: 'Poppins', sans-serif; }
    .dx-fondo { position: absolute; inset: 0; background: rgba(15, 23, 42, .55); display: flex; align-items: center; justify-content: center; padding: 16px; }
    .dx-caja { position: relative; background: #fff; border-radius: 20px; width: 100%; max-width: 460px; padding: 28px 26px 22px; box-shadow: 0 30px 60px -20px rgba(15,23,42,.45); text-align: center; }
    .dx-x { position: absolute; top: 12px; right: 12px; border: 0; background: transparent; color: #64748B; padding: 6px; border-radius: 10px; cursor: pointer; display: flex; }
    .dx-x:hover { background: #F1F5F9; color: #0F172A; }
    .dx-icono { width: 52px; height: 52px; margin: 0 auto 14px; border-radius: 16px; background: #ECFDF5; color: #059669; display: flex; align-items: center; justify-content: center; }
    h3 { margin: 0 0 8px; font-size: 18px; font-weight: 700; color: #0F172A; }
    p { margin: 0 0 16px; font-size: 14px; color: #475569; line-height: 1.5; }
    .dx-filtros { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; align-items: center; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 14px; padding: 10px 12px; margin-bottom: 20px; }
    .dx-eti { font-size: 12px; color: #64748B; width: 100%; }
    .dx-sin .dx-eti { width: auto; }
    .dx-botones { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
    .dx-botones .tm-btn { flex: 1 1 170px; }
    .dx-girando { width: 40px; height: 40px; margin: 4px auto 16px; border-radius: 50%; border: 4px solid #DBEAFE; border-top-color: #2563EB; animation: dx-g 0.8s linear infinite; }
    @keyframes dx-g { to { transform: rotate(360deg); } }
    .dx-barra { height: 8px; border-radius: 99px; background: #EEF2F7; overflow: hidden; }
    .dx-barra span { display: block; height: 100%; background: #2563EB; border-radius: 99px; transition: width .2s; }
  `],
  imports: [DecimalPipe],
  host: { '(document:keydown.escape)': 'cerrar()' },
})
export class DescargaExcelDialogo {
  readonly modo = signal<'pregunta' | 'progreso'>('pregunta');
  readonly que = signal('los registros');
  readonly filtros = signal<string[]>([]);
  readonly cargados = signal(0);
  readonly total = signal(0);
  alResponder: (a: AlcanceExcel) => void = () => {};

  porcentaje(): number {
    const t = this.total();
    return t > 0 ? Math.min(100, Math.round((this.cargados() / t) * 100)) : 15;
  }
  responder(a: AlcanceExcel): void { this.alResponder(a); }
  cerrar(): void { if (this.modo() === 'pregunta') this.alResponder(null); }
}

/**
 * Descargas de Excel: pregunta si se descarga lo filtrado o todo, y trae los
 * registros del servidor por lotes (con barra de progreso) para no tumbar el sistema.
 */
@Injectable({ providedIn: 'root' })
export class DescargaExcelService {
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly documento = inject(DOCUMENT);
  private ventana: ComponentRef<DescargaExcelDialogo> | null = null;

  /** Abre la ventana y responde 'filtrado', 'todo' o null si la cierra. */
  preguntar(pregunta: PreguntaExcel = {}): Promise<AlcanceExcel> {
    this.cerrarVentana();
    const v = this.abrirVentana();
    v.instance.que.set(pregunta.que || 'los registros');
    v.instance.filtros.set((pregunta.filtros || []).filter(f => !!f && `${f}`.trim()));
    return new Promise<AlcanceExcel>((resolver) => {
      v.instance.alResponder = (a) => { this.cerrarVentana(); resolver(a); };
      v.changeDetectorRef.detectChanges();
    });
  }

  /**
   * Trae todas las páginas de una consulta, de LOTE_EXCEL en LOTE_EXCEL,
   * mostrando el progreso. `pedirPagina(pagina, limite)` debe devolver la respuesta de Directus.
   */
  async traerTodo<T = any>(pedirPagina: (pagina: number, limite: number) => Observable<PaginaExcel<T>>): Promise<T[]> {
    this.cerrarVentana();
    const v = this.abrirVentana();
    v.instance.modo.set('progreso');
    v.changeDetectorRef.detectChanges();
    const todos: T[] = [];
    try {
      for (let pagina = 1; todos.length < MAXIMO_EXCEL; pagina++) {
        const r = await firstValueFrom(pedirPagina(pagina, LOTE_EXCEL));
        const datos = r?.data || [];
        todos.push(...datos);
        const total = Number(r?.meta?.filter_count ?? r?.meta?.total_count) || 0;
        v.instance.total.set(Math.min(total, MAXIMO_EXCEL));
        v.instance.cargados.set(todos.length);
        v.changeDetectorRef.detectChanges();
        if (datos.length < LOTE_EXCEL || (total > 0 && todos.length >= total)) break;
      }
      return todos;
    } finally {
      this.cerrarVentana();
    }
  }

  private abrirVentana(): ComponentRef<DescargaExcelDialogo> {
    const v = createComponent(DescargaExcelDialogo, { environmentInjector: this.injector });
    this.appRef.attachView(v.hostView);
    this.documento.body.appendChild(v.location.nativeElement);
    this.ventana = v;
    return v;
  }

  private cerrarVentana(): void {
    if (!this.ventana) return;
    this.appRef.detachView(this.ventana.hostView);
    this.ventana.destroy();
    this.ventana = null;
  }
}
