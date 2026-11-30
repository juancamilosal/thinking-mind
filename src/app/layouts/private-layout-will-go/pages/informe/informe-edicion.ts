import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  DatosCaja, DatosPantallaTv, Edicion, Participante, PaisResumen, ResumenFinal, WillGoService,
} from '../../../../core/services/will-go.service';
import { formatearNumero } from '../../numero-miles.directive';
import { GraficaTvComponent, SerieTv } from '../pantalla-tv/grafica-tv.component';
import { SelectorIdiomaComponent } from '../../selector-idioma.component';
import { IdiomaWillGoService } from '../../../../core/services/idioma-will-go.service';

type Criterio = 'uso_lengua' | 'iniciativa' | 'nivel_reto' | 'colaboracion';
const CRITERIOS: Criterio[] = ['uso_lengua', 'iniciativa', 'nivel_reto', 'colaboracion'];
const COLORES_FONDOS = ['#2563EB', '#F97316', '#10B981', '#E11D48', '#8B5CF6'];

interface Hallazgo { texto: string; params?: Record<string, unknown> }
interface DocenteTotal { nombre: string; paises: string[]; efectivo: number; virtual: number; repartido: number; estudiantes: number; calificaciones: number; monedas: string[] }

/**
 * Informe de la economía (resumen y análisis) para imprimir o guardar en PDF.
 * Sirve con la edición abierta (parcial) y se abre solo al cerrarla (informe final).
 */
@Component({
  selector: 'app-informe-edicion',
  standalone: true,
  imports: [TranslatePipe, GraficaTvComponent, SelectorIdiomaComponent],
  template: `
    <div class="barra no-imprimir">
      <a [href]="'/private-will-go/ediciones/' + id" class="text-sm font-semibold text-gray-600 hover:text-gray-900">← {{ 'wg.informe.volver' | translate }}</a>
      <div class="flex items-center gap-3">
        <wg-selector-idioma />
        <button type="button" (click)="imprimir()" [disabled]="!listo" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-40">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
          {{ 'wg.informe.descargarPdf' | translate }}
        </button>
      </div>
    </div>

    @if (cargando) {
      <p class="py-20 text-center text-gray-500">{{ 'wg.informe.cargando' | translate }}</p>
    } @else if (error) {
      <p class="m-8 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-red-700" role="alert">{{ error }}</p>
    } @else if (resumen && edicion) {
      <main class="informe">
        <!-- Portada -->
        <section class="hoja portada">
          <div class="flex items-center justify-between gap-6">
            <img src="assets/images/will-go-economy-logo.png" alt="Will-Go Economy" class="h-16 w-auto">
            <span class="etiqueta" [class.final]="final">{{ (final ? 'wg.informe.final' : 'wg.informe.parcial') | translate }}</span>
          </div>
          <div class="linea-marca"></div>
          <p class="sobre">{{ 'wg.informe.titulo' | translate }}</p>
          <h1>{{ edicion.nombre }}</h1>
          <p class="sub">{{ edicion.colegio_nombre }} · {{ edicion.programa_nombre }}{{ edicion.edicion_programa ? ' · ' + ('wg.admin.edicionN' | translate: { n: edicion.edicion_programa }) : '' }}</p>
          <p class="sub">{{ fecha(edicion.fecha_inicio) }} – {{ fecha(edicion.fecha_fin) }} · {{ 'wg.informe.generado' | translate: { fecha: hoy } }}</p>

          <div class="kpis">
            <div class="kpi"><p class="v">{{ jugaron }}</p><p class="e">{{ 'wg.informe.kpiJugaron' | translate: { n: inscritos } }}</p></div>
            <div class="kpi"><p class="v">{{ docentesTotal.length }}</p><p class="e">{{ 'wg.informe.kpiDocentes' | translate }}</p></div>
            <div class="kpi"><p class="v">{{ br75Real ?? '—' }}%</p><p class="e">{{ 'wg.informe.kpiBr75' | translate: { pen: br75Pen ?? '—' } }}</p></div>
            <div class="kpi"><p class="v">{{ resumen.rondas }}</p><p class="e">{{ 'wg.informe.kpiRondas' | translate }}</p></div>
            <div class="kpi"><p class="v">{{ totalVentas }}</p><p class="e">{{ 'wg.informe.kpiVentas' | translate }}</p></div>
            <div class="kpi"><p class="v">{{ calificacionesTotal }}</p><p class="e">{{ 'wg.informe.kpiCalificaciones' | translate }}</p></div>
          </div>

          <h2>{{ 'wg.informe.hallazgos' | translate }}</h2>
          <ul class="hallazgos">
            @for (h of hallazgos; track $index) { <li>{{ h.texto | translate: h.params }}</li> }
          </ul>
        </section>

        <!-- Países y tasa de cambio -->
        <section class="hoja">
          <h2>{{ 'wg.informe.paises' | translate }}</h2>
          <table>
            <thead><tr>
              <th>{{ 'wg.informe.pais' | translate }}</th><th class="n">{{ 'wg.informe.estudiantes' | translate }}</th>
              <th class="n">{{ 'wg.informe.tasa' | translate }}</th><th class="n">{{ 'wg.informe.dineroEstudiantes' | translate }}</th>
              <th class="n">{{ 'wg.informe.promedio' | translate }}</th><th class="n">{{ 'wg.informe.banco' | translate }}</th>
              <th class="n">{{ 'wg.informe.ventas' | translate }}</th><th class="n">BR75</th>
            </tr></thead>
            <tbody>
              @for (p of resumen.paises; track p.id) {
                <tr>
                  <td class="sin-corte"><span class="punto" [style.background]="p.color || '#64748b'"></span><b>{{ p.nombre }}</b>&nbsp;<span class="gris">{{ p.codigo_moneda }}</span></td>
                  <td class="n">{{ p.estudiantes.length }}</td>
                  <td class="n">{{ miles(tasaInicial) }} → <b>{{ miles(p.tasa_actual ?? tasaInicial) }}</b> <span [class]="cambioTasa(p) < 0 ? 'rojo' : 'verde'">({{ pct(cambioTasa(p)) }})</span></td>
                  <td class="n">{{ miles(p.total_estudiantes) }}</td>
                  <td class="n">{{ miles(promedioPais(p)) }}</td>
                  <td class="n">{{ miles(p.saldo_banco + (p.saldo_virtual ?? 0)) }}</td>
                  <td class="n">{{ p.ventas }} · {{ miles(p.total_ventas) }}</td>
                  <td class="n">{{ br75Pais(p.id)?.total_real ?? '—' }}% <span class="gris">/ {{ br75Pais(p.id)?.total ?? '—' }}%</span></td>
                </tr>
              }
            </tbody>
          </table>
          <p class="nota">{{ 'wg.informe.notaPaises' | translate }}</p>

          @if (seriesTasa.length) {
            <h3>{{ 'wg.informe.evolucionTasa' | translate }}</h3>
            <div class="grafica"><wg-grafica-tv [claro]="true" [tamTexto]="20" [series]="seriesTasa" [etiquetas]="etiquetasTasa" [referencia]="tasaInicial" [rellenar]="false" [titulo]="'wg.informe.evolucionTasa' | translate" /></div>
            <div class="leyenda">@for (s of seriesTasa; track s.nombre) { <span><i [style.background]="s.color"></i>{{ s.nombre }}</span> }</div>
          }
        </section>

        <!-- Rúbrica BR75 -->
        <section class="hoja">
          <h2>{{ 'wg.informe.rubrica' | translate }}</h2>
          <p class="parrafo">{{ 'wg.informe.rubricaIntro' | translate: { meta: 75, min: intervalo } }}</p>
          <div class="kpis tres">
            <div class="kpi"><p class="v">{{ br75Real ?? '—' }}%</p><p class="e">{{ 'wg.informe.br75Real' | translate }}</p></div>
            <div class="kpi"><p class="v">{{ br75Pen ?? '—' }}%</p><p class="e">{{ 'wg.informe.br75Penalizado' | translate }}</p></div>
            <div class="kpi"><p class="v">{{ enMetaReal }} / {{ jugaron }}</p><p class="e">{{ 'wg.informe.enMeta' | translate }}</p></div>
          </div>
          <h3>{{ 'wg.informe.porCriterio' | translate }}</h3>
          @for (c of criterios; track c) {
            <div class="barra-criterio">
              <span class="nombre">{{ 'wg.operacion.rubrica.criterios.' + c + '.titulo' | translate }}</span>
              <span class="pista"><i [style.width.%]="criterioReal(c) ?? 0" [class.ok]="(criterioReal(c) ?? 0) >= 75"></i><b class="meta"></b></span>
              <span class="valor">{{ criterioReal(c) ?? '—' }}%</span>
            </div>
          }
          <p class="nota">{{ 'wg.informe.notaCriterios' | translate }}</p>
          @if (pantalla?.br75; as b) {
            <h3>{{ 'wg.informe.cobertura' | translate }}</h3>
            <p class="parrafo">{{ 'wg.informe.coberturaTexto' | translate: { sin: miles(b.bloques_sin_calificar ?? 0), pct: pctBloques } }}</p>
            <table>
              <thead><tr><th>{{ 'wg.informe.pais' | translate }}</th><th class="n">{{ 'wg.informe.br75Real' | translate }}</th><th class="n">{{ 'wg.informe.br75Penalizado' | translate }}</th><th class="n">{{ 'wg.informe.bloquesSin' | translate }}</th><th class="n">{{ 'wg.informe.enMeta' | translate }}</th></tr></thead>
              <tbody>
                @for (x of b.paises; track x.pais_id) {
                  <tr><td class="sin-corte"><span class="punto" [style.background]="x.color || '#64748b'"></span><b>{{ x.nombre }}</b></td><td class="n">{{ x.total_real ?? '—' }}%</td><td class="n">{{ x.total ?? '—' }}%</td><td class="n">{{ miles(x.bloques_sin_calificar ?? 0) }}</td><td class="n">{{ enMetaPais(x.pais_id) }} / {{ x.estudiantes }}</td></tr>
                }
              </tbody>
            </table>
          }
        </section>

        <!-- Docentes -->
        <section class="hoja">
          <h2>{{ 'wg.informe.docentes' | translate }}</h2>
          <p class="parrafo">{{ 'wg.informe.docentesIntro' | translate }}</p>
          <table>
            <thead><tr><th>#</th><th>{{ 'wg.informe.docente' | translate }}</th><th>{{ 'wg.informe.paisesCol' | translate }}</th><th class="n">{{ 'wg.informe.efectivo' | translate }}</th><th class="n">{{ 'wg.informe.virtual' | translate }}</th><th class="n">{{ 'wg.informe.repartido' | translate }}</th><th class="n">{{ 'wg.informe.estudiantesCol' | translate }}</th><th class="n">{{ 'wg.informe.calificaciones' | translate }}</th></tr></thead>
            <tbody>
              @for (d of docentesTotal; track d.nombre; let i = $index) {
                <tr [class.destacado]="i < 3"><td>{{ i + 1 }}</td><td><b>{{ d.nombre }}</b></td><td class="gris">{{ d.paises.join(', ') }}</td><td class="n">{{ miles(d.efectivo) }}</td><td class="n">{{ miles(d.virtual) }}</td><td class="n"><b>{{ miles(d.repartido) }}</b></td><td class="n">{{ d.estudiantes }}</td><td class="n">{{ d.calificaciones }}</td></tr>
              }
            </tbody>
          </table>
          <p class="nota">{{ 'wg.informe.notaDocentes' | translate }}</p>
        </section>

        <!-- W-Funds y GO•STORE -->
        <section class="hoja">
          <h2>W-Funds</h2>
          <p class="parrafo">{{ 'wg.informe.wfundsIntro' | translate: { n: resumen.rondas, ganancia: miles(gananciaFondos), inversores: inversores } }}</p>
          <table>
            <thead><tr><th>{{ 'wg.informe.empresa' | translate }}</th><th class="n">{{ 'wg.informe.acumulado' | translate }}</th><th class="n">{{ 'wg.informe.mejorRonda' | translate }}</th><th class="n">{{ 'wg.informe.peorRonda' | translate }}</th></tr></thead>
            <tbody>
              @for (e of resumen.empresas; track e.fondo_id) {
                <tr><td><b>{{ e.nombre }}</b></td><td class="n" [class]="e.acumulado >= 0 ? 'verde' : 'rojo'"><b>{{ pct(e.acumulado * 100) }}</b></td><td class="n">{{ e.mejor === null ? '—' : pct(e.mejor * 100) }}</td><td class="n">{{ e.peor === null ? '—' : pct(e.peor * 100) }}</td></tr>
              }
            </tbody>
          </table>
          @if (seriesFondos.length) {
            <div class="grafica baja"><wg-grafica-tv [claro]="true" [tamTexto]="20" [series]="seriesFondos" [etiquetas]="etiquetasFondos" [referencia]="100" [rellenar]="false" titulo="W-Funds" /></div>
            <div class="leyenda">@for (s of seriesFondos; track s.nombre) { <span><i [style.background]="s.color"></i>{{ s.nombre }}</span> }</div>
            <p class="nota">{{ 'wg.informe.notaFondos' | translate }}</p>
          }

          <h2 class="mt">GO•STORE</h2>
          <p class="parrafo">{{ 'wg.informe.tiendaIntro' | translate: { ventas: totalVentas, compradores: compradores, pct: pctCompradores } }}</p>
          @if (caja?.productos?.length) {
            <table>
              <thead><tr><th>{{ 'wg.informe.producto' | translate }}</th><th class="n">{{ 'wg.informe.unidades' | translate }}</th><th class="n">{{ 'wg.informe.precio' | translate }}</th><th class="n">{{ 'wg.informe.quedan' | translate }}</th></tr></thead>
              <tbody>
                @for (p of productosOrdenados; track p.id) {
                  <tr><td><b>{{ p.nombre }}</b></td><td class="n"><b>{{ p.vendidos }}</b></td><td class="n">$ {{ miles(p.precio_cop) }}</td><td class="n">{{ miles(p.stock) }}</td></tr>
                }
              </tbody>
            </table>
          }
        </section>

        <!-- Todos los estudiantes, por país -->
        @for (p of resumen.paises; track p.id) {
          <section class="hoja">
            <h2><span class="punto grande" [style.background]="p.color || '#64748b'"></span>{{ 'wg.informe.estudiantesDe' | translate: { pais: p.nombre } }}</h2>
            <p class="parrafo">{{ 'wg.informe.estudiantesIntro' | translate: { n: p.estudiantes.length, moneda: p.codigo_moneda } }}</p>
            <table class="compacta">
              <thead><tr><th>#</th><th>{{ 'wg.informe.estudiante' | translate }}</th><th class="n">{{ 'wg.informe.efectivo' | translate }}</th><th class="n">{{ 'wg.informe.cuenta' | translate }}</th><th class="n">{{ 'wg.informe.invertido' | translate }}</th><th class="n">{{ 'wg.informe.total' | translate }}</th><th class="n">{{ 'wg.informe.gananciaFondos' | translate }}</th><th class="n">{{ 'wg.informe.tienda' | translate }}</th><th class="n">BR75</th><th class="n">{{ 'wg.informe.calif' | translate }}</th></tr></thead>
              <tbody>
                @for (e of p.estudiantes; track e.id; let i = $index) {
                  <tr [class.destacado]="i < 3"><td>{{ i + 1 }}</td><td><b>{{ e.nombre }} {{ e.apellido }}</b></td><td class="n">{{ miles(e.saldo) }}</td><td class="n">{{ miles(e.cuenta ?? 0) }}</td><td class="n">{{ miles(e.invertido) }}</td><td class="n"><b>{{ miles(e.total) }}</b></td>
                    <td class="n" [class]="e.ganancia_fondos > 0 ? 'verde' : e.ganancia_fondos < 0 ? 'rojo' : ''">{{ e.ganancia_fondos ? (e.ganancia_fondos > 0 ? '+' : '') + miles(e.ganancia_fondos) : '—' }}</td>
                    <td class="n">{{ e.gastado_tienda ? miles(e.gastado_tienda) : '—' }}</td><td class="n">{{ br75Estudiante(e.id) ?? '—' }}{{ br75Estudiante(e.id) !== null ? '%' : '' }}</td><td class="n">{{ e.rubrica?.n ?? 0 }}</td></tr>
                }
              </tbody>
            </table>
          </section>
        }

        <!-- Conclusiones -->
        <section class="hoja">
          <h2>{{ 'wg.informe.conclusiones' | translate }}</h2>
          <ul class="hallazgos">
            @for (h of recomendaciones; track $index) { <li>{{ h.texto | translate: h.params }}</li> }
          </ul>
          @if (kids) { <p class="nota">{{ 'wg.informe.notaKids' | translate: { n: kids } }}</p> }
          <p class="pie">Will-Go Economy · Thinking Mind · {{ hoy }}</p>
        </section>
      </main>
    }
  `,
  styles: [`
    :host { display: block; background: #eef1f6; min-height: 100vh; font-family: 'Poppins', system-ui, sans-serif; color: #0f172a; }
    .barra { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .75rem 1.25rem; background: #fff; border-bottom: 1px solid #e2e8f0; }
    .informe { max-width: 210mm; margin: 1.5rem auto 3rem; display: flex; flex-direction: column; gap: 1.25rem; }
    .hoja { background: #fff; border-radius: 14px; padding: 14mm 14mm; box-shadow: 0 4px 18px -10px rgba(15,23,42,.25); }
    .linea-marca { height: 5px; border-radius: 9px; margin: 14px 0 22px; background: linear-gradient(90deg,#16A34A,#F97316 45%,#1E3A8A); }
    .etiqueta { font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 999px; background: #FEF3C7; color: #92400E; text-transform: uppercase; letter-spacing: .06em; }
    .etiqueta.final { background: #DCFCE7; color: #166534; }
    .sobre { font-size: 13px; letter-spacing: .14em; text-transform: uppercase; color: #F97316; font-weight: 700; }
    h1 { font-size: 30px; font-weight: 800; line-height: 1.15; margin: 4px 0 6px; }
    h2 { font-size: 19px; font-weight: 800; margin: 0 0 10px; display: flex; align-items: center; gap: 8px; }
    h2.mt { margin-top: 26px; }
    h3 { font-size: 14px; font-weight: 700; margin: 18px 0 8px; color: #334155; }
    .sub { color: #64748b; font-size: 13px; }
    .parrafo { font-size: 12.5px; color: #334155; margin-bottom: 10px; line-height: 1.55; }
    .nota { font-size: 11px; color: #64748b; margin-top: 6px; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 22px 0 18px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; }
    .kpi .v { font-size: 22px; font-weight: 800; }
    .kpi .e { font-size: 11px; color: #64748b; }
    .hallazgos { margin: 0; padding-left: 18px; list-style: disc; font-size: 12.5px; line-height: 1.6; color: #1e293b; }
    .hallazgos li { margin-bottom: 5px; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: .05em; color: #64748b; padding: 6px 6px; border-bottom: 2px solid #e2e8f0; background: #f8fafc; }
    td { padding: 6px 6px; border-bottom: 1px solid #eef2f7; vertical-align: middle; }
    td.sin-corte { white-space: nowrap; }
    .compacta td { padding: 4px 6px; font-size: 10.5px; }
    .n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .gris { color: #94a3b8; font-weight: 500; }
    .verde { color: #047857; } .rojo { color: #B91C1C; }
    tr.destacado td { background: #FFF7ED; }
    .punto { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
    .punto.grande { width: 14px; height: 14px; margin: 0; }
    .grafica { height: 250px; margin-top: 6px; } .grafica.baja { height: 210px; margin-top: 14px; }
    .leyenda { display: flex; flex-wrap: wrap; gap: 14px; font-size: 11.5px; margin-top: 6px; }
    .leyenda i { display: inline-block; width: 12px; height: 4px; border-radius: 3px; margin-right: 6px; vertical-align: middle; }
    .barra-criterio { display: grid; grid-template-columns: 150px 1fr 48px; align-items: center; gap: 10px; margin: 6px 0; font-size: 12.5px; }
    .pista { position: relative; height: 12px; border-radius: 9px; background: #eef2f7; overflow: hidden; }
    .pista i { position: absolute; inset: 0 auto 0 0; background: #F97316; border-radius: 9px; }
    .pista i.ok { background: #16A34A; }
    .pista .meta { position: absolute; top: -2px; bottom: -2px; left: 75%; width: 2px; background: #0f172a; }
    .valor { text-align: right; font-weight: 700; }
    .pie { margin-top: 30px; text-align: center; font-size: 11px; color: #94a3b8; }
    @media print {
      @page { size: A4; margin: 10mm; }
      :host { background: #fff; }
      .no-imprimir { display: none !important; }
      .informe { margin: 0; max-width: none; gap: 0; }
      .hoja { box-shadow: none; border-radius: 0; padding: 0; break-after: page; }
      .hoja:last-child { break-after: auto; }
      tr { break-inside: avoid; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  `],
})
export class InformeEdicionWillGo implements OnInit {
  private willGo = inject(WillGoService);
  private route = inject(ActivatedRoute);
  private t = inject(TranslateService);
  private idioma = inject(IdiomaWillGoService);
  readonly miles = (v: unknown) => formatearNumero(Math.round(Number(v) || 0));
  readonly criterios = CRITERIOS;

  id = '';
  cargando = true;
  error = '';
  listo = false;
  edicion: Edicion | null = null;
  resumen: (ResumenFinal & { paises: PaisResumen[] }) | null = null;
  pantalla: DatosPantallaTv | null = null;
  participantes: Participante[] = [];
  caja: DatosCaja | null = null;
  get hoy(): string { return new Date().toLocaleDateString(this.idioma.locale, { day: 'numeric', month: 'long', year: 'numeric' }); }

  // Cálculos (se hacen una vez al cargar)
  docentesTotal: DocenteTotal[] = [];
  hallazgos: Hallazgo[] = [];
  recomendaciones: Hallazgo[] = [];
  seriesTasa: SerieTv[] = []; etiquetasTasa: string[] = [];
  seriesFondos: SerieTv[] = []; etiquetasFondos: string[] = [];
  private br75PorEstudiante = new Map<string, number | null>();

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    forkJoin({
      edicion: this.willGo.edicion(this.id),
      resumen: this.willGo.resumenFinal(this.id),
      pantalla: this.willGo.pantallaTv(this.id).pipe(catchError(() => of(null))),
      participantes: this.willGo.participantes(this.id).pipe(catchError(() => of([] as Participante[]))),
      caja: this.willGo.caja(this.id).pipe(catchError(() => of(null))),
    }).subscribe({
      next: (d) => {
        this.edicion = d.edicion; this.resumen = d.resumen; this.pantalla = d.pantalla; this.participantes = d.participantes; this.caja = d.caja;
        this.calcular();
        this.t.onLangChange.subscribe(() => this.calcular());
        this.cargando = false;
        this.listo = true;
        // ?imprimir=1 (al cerrar la edición): abre de una vez el cuadro para guardar el PDF
        if (this.route.snapshot.queryParamMap.get('imprimir') === '1') setTimeout(() => this.imprimir(), 900);
      },
      error: (e) => { this.error = WillGoService.mensajeDeError(e); this.cargando = false; },
    });
  }

  imprimir(): void {
    const t = document.title;
    document.title = `Informe ${this.edicion?.nombre ?? ''}`.trim();
    window.print();
    setTimeout(() => (document.title = t), 1000);
  }

  get final(): boolean { return this.edicion?.estado === 'cerrada'; }
  get tasaInicial(): number { return Number(this.edicion?.tasa_inicial ?? 1000); }
  get intervalo(): number { return Number(this.pantalla?.intervalo_minutos ?? 20); }
  get inscritos(): number { return this.participantes.filter((p) => !p.retirado).length; }
  get jugaron(): number { return (this.resumen?.paises ?? []).reduce((t, p) => t + p.estudiantes.length, 0); }
  get kids(): number { return this.participantes.filter((p) => !p.retirado && !p.pais_id).length; }
  get totalVentas(): number { return (this.resumen?.paises ?? []).reduce((t, p) => t + p.ventas, 0); }
  get calificacionesTotal(): number { return (this.resumen?.paises ?? []).reduce((t, p) => t + p.estudiantes.reduce((a, e) => a + (e.rubrica?.n ?? 0), 0), 0); }
  get compradores(): number { return (this.resumen?.paises ?? []).reduce((t, p) => t + p.estudiantes.filter((e) => e.gastado_tienda > 0).length, 0); }
  get pctCompradores(): number { return this.jugaron ? Math.round((this.compradores / this.jugaron) * 100) : 0; }
  get gananciaFondos(): number { return (this.resumen?.paises ?? []).reduce((t, p) => t + p.estudiantes.reduce((a, e) => a + e.ganancia_fondos, 0), 0); }
  get inversores(): number { return (this.resumen?.paises ?? []).reduce((t, p) => t + p.estudiantes.filter((e) => e.ganancia_fondos !== 0 || e.invertido > 0).length, 0); }
  get br75Real(): number | null { return this.pantalla?.br75?.total_real ?? null; }
  get br75Pen(): number | null { return this.pantalla?.br75?.total ?? null; }
  get pctBloques(): number {
    const b = this.pantalla?.br75; const historial = this.pantalla?.paises?.[0]?.historial.length ?? 0;
    const posibles = historial * (b?.estudiantes ?? 0);
    return posibles ? Math.round(((b?.bloques_sin_calificar ?? 0) / posibles) * 100) : 0;
  }
  get enMetaReal(): number { return [...this.br75PorEstudiante.values()].filter((v) => v !== null && v >= 75).length; }
  get productosOrdenados() { return [...(this.caja?.productos ?? [])].sort((a, b) => Number(b.vendidos ?? 0) - Number(a.vendidos ?? 0)); }

  enMetaPais(paisId: string): number { return this.participantes.filter((p) => p.pais_id === paisId && (p.br75_real?.total ?? -1) >= 75).length; }
  br75Pais(paisId: string) { return this.pantalla?.br75?.paises.find((x) => x.pais_id === paisId) ?? null; }
  br75Estudiante(id: string): number | null { return this.br75PorEstudiante.get(id) ?? null; }
  criterioReal(c: Criterio): number | null {
    const v = this.participantes.map((p) => p.br75_real?.criterios?.[c]).filter((x): x is number => x !== null && x !== undefined);
    return v.length ? Math.round(v.reduce((t, x) => t + x, 0) / v.length) : null;
  }
  cambioTasa(p: PaisResumen): number { return ((Number(p.tasa_actual ?? this.tasaInicial) - this.tasaInicial) / this.tasaInicial) * 100; }
  promedioPais(p: PaisResumen): number { return p.estudiantes.length ? p.total_estudiantes / p.estudiantes.length : 0; }
  pct(v: number): string { const r = Math.round(v * 10) / 10; return `${r > 0 ? '+' : ''}${r.toLocaleString(this.idioma.locale)} %`; }
  fecha(v: string | null | undefined): string { return v ? new Date(v.slice(0, 10) + 'T12:00:00').toLocaleDateString(this.idioma.locale, { day: 'numeric', month: 'long', year: 'numeric' }) : '—'; }

  private calcular(): void {
    const r = this.resumen!;
    for (const p of this.participantes) this.br75PorEstudiante.set(p.id, p.br75_real?.total ?? null);

    // Docentes de todos los países (un docente puede estar en varios)
    const docentes = new Map<string, DocenteTotal>();
    for (const p of r.paises) for (const d of p.docentes ?? []) {
      const nombre = `${d.nombre} ${d.apellido}`.trim();
      const x = docentes.get(nombre) ?? { nombre, paises: [], efectivo: 0, virtual: 0, repartido: 0, estudiantes: 0, calificaciones: 0, monedas: [] };
      x.paises.push(p.nombre); x.efectivo += d.efectivo; x.virtual += d.virtual; x.repartido += d.repartido; x.estudiantes += d.estudiantes; x.calificaciones += d.calificaciones;
      docentes.set(nombre, x);
    }
    this.docentesTotal = [...docentes.values()].sort((a, b) => b.repartido - a.repartido || b.calificaciones - a.calificaciones);

    // Gráficas: tasa de cambio por país y valor de 100 invertidos en cada empresa
    const paisesTv = this.pantalla?.paises ?? [];
    const largo = Math.max(0, ...paisesTv.map((p) => p.historial.length));
    this.seriesTasa = paisesTv.map((p) => ({ nombre: p.nombre, color: p.color || '#64748b', valores: [this.tasaInicial, ...p.historial.map((h) => h.tasa)] }));
    this.etiquetasTasa = Array.from({ length: largo + 1 }, (_, i) => (i === 0 ? '' : (i % Math.max(1, Math.ceil(largo / 8)) === 0 ? new Date(paisesTv[0].historial[i - 1].ventana).toLocaleString(this.idioma.locale, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '')));
    const fondos = this.pantalla?.fondos ?? [];
    this.seriesFondos = fondos.map((f, k) => ({ nombre: f.nombre, color: COLORES_FONDOS[k % COLORES_FONDOS.length], valores: f.puntos.map((x) => x.valor) }));
    const n = Math.max(0, ...fondos.map((f) => f.puntos.length));
    this.etiquetasFondos = Array.from({ length: n }, (_, i) => (i === 0 ? '' : i % Math.max(1, Math.ceil(n / 9)) === 0 ? 'R' + i : ''));

    // Hallazgos clave
    const h: Hallazgo[] = [];
    h.push({ texto: 'wg.informe.h.participacion', params: { jugaron: this.jugaron, inscritos: this.inscritos, kids: this.kids, docentes: this.docentesTotal.length } });
    for (const p of r.paises) {
      const fin = Number(p.tasa_actual ?? this.tasaInicial);
      h.push({ texto: fin <= Math.round(this.tasaInicial * 0.7) + 1 ? 'wg.informe.h.tasaPiso' : 'wg.informe.h.tasa', params: { pais: p.nombre, ini: this.miles(this.tasaInicial), fin: this.miles(fin), pct: this.pct(this.cambioTasa(p)) } });
    }
    if (this.br75Real !== null) h.push({ texto: 'wg.informe.h.rubrica', params: { real: this.br75Real, pen: this.br75Pen, pct: this.pctBloques, meta: this.enMetaReal, total: this.jugaron } });
    const crits = CRITERIOS.map((c) => ({ c, v: this.criterioReal(c) })).filter((x) => x.v !== null).sort((a, b) => (b.v ?? 0) - (a.v ?? 0));
    if (crits.length > 1) h.push({ texto: 'wg.informe.h.criterios', params: { alto: this.t.instant(`wg.operacion.rubrica.criterios.${crits[0].c}.titulo`), va: crits[0].v, bajo: this.t.instant(`wg.operacion.rubrica.criterios.${crits[crits.length - 1].c}.titulo`), vb: crits[crits.length - 1].v } });
    if (this.docentesTotal[0]) h.push({ texto: 'wg.informe.h.docente', params: { nombre: this.docentesTotal[0].nombre, monto: this.miles(this.docentesTotal[0].repartido), n: this.docentesTotal[0].estudiantes } });
    const ricos = r.paises.map((p) => ({ p, e: p.estudiantes[0] })).filter((x) => x.e);
    for (const x of ricos) h.push({ texto: 'wg.informe.h.rico', params: { pais: x.p.nombre, nombre: `${x.e.nombre} ${x.e.apellido}`.trim(), total: this.miles(x.e.total), moneda: x.p.codigo_moneda } });
    if (r.empresas.length) {
      const mejor = r.empresas[0], peor = r.empresas[r.empresas.length - 1];
      h.push({ texto: 'wg.informe.h.fondos', params: { n: r.rondas, mejor: mejor.nombre, pm: this.pct(mejor.acumulado * 100), peor: peor.nombre, pp: this.pct(peor.acumulado * 100) } });
    }
    const top = this.productosOrdenados[0];
    if (this.totalVentas) h.push({ texto: 'wg.informe.h.tienda', params: { n: this.totalVentas, producto: top?.nombre ?? '—', u: top?.vendidos ?? 0, pct: this.pctCompradores } });
    this.hallazgos = h;

    // Conclusiones y recomendaciones
    const rec: Hallazgo[] = [];
    if (this.pctBloques >= 40) rec.push({ texto: 'wg.informe.r.calificar', params: { pct: this.pctBloques, min: this.intervalo } });
    if (r.paises.some((p) => Number(p.tasa_actual ?? this.tasaInicial) <= Math.round(this.tasaInicial * 0.7) + 1)) rec.push({ texto: 'wg.informe.r.tasa' });
    if (this.br75Real !== null && this.br75Real >= 75) rec.push({ texto: 'wg.informe.r.metaOk', params: { real: this.br75Real } });
    else if (this.br75Real !== null) rec.push({ texto: 'wg.informe.r.metaNo', params: { real: this.br75Real } });
    const sinRepartir = r.paises.reduce((t, p) => t + p.estudiantes.filter((e) => e.total === 0).length, 0);
    if (sinRepartir) rec.push({ texto: 'wg.informe.r.sinDinero', params: { n: sinRepartir } });
    if (this.pctCompradores < 60) rec.push({ texto: 'wg.informe.r.tienda', params: { pct: this.pctCompradores } });
    if (this.inversores < this.jugaron / 2) rec.push({ texto: 'wg.informe.r.wfunds', params: { n: this.inversores, total: this.jugaron } });
    rec.push({ texto: 'wg.informe.r.cierre' });
    this.recomendaciones = rec;
  }
}
