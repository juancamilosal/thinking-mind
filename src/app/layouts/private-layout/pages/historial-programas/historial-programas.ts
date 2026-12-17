import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { EdicionesArchivadasService } from '../../../../core/services/ediciones-archivadas.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { DescargaExcelService } from '../../../../core/services/descarga-excel.service';
import { textoEdicion } from '../../../../core/utils/edicion';

/** Historial de programas realizados: ediciones finalizadas o archivadas por colegio y sus estudiantes. */
@Component({
  selector: 'app-historial-programas',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './historial-programas.html',
  styleUrls: ['./historial-programas.css']
})
export class HistorialProgramas implements OnInit {
  ediciones: any[] = [];
  cargando = true;
  error = false;
  busqueda = '';
  anio = '';
  mes = '';
  colegio = '';
  programa = '';
  estado: '' | 'archivada' | 'finalizada' = '';

  // Paginador de ediciones y de estudiantes archivados
  readonly Math = Math;
  readonly opcionesPorPagina = [10, 25, 50, 100];
  porPagina = 10;
  pagina = 1;
  porPaginaSueltos = 10;
  paginaSueltos = 1;

  readonly meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

  seleccionada: any = null;
  estudiantes: any[] = [];
  cargandoEstudiantes = false;
  errorEstudiantes = false;
  buscaEstudiante = '';
  descargando = false;

  vista: 'ediciones' | 'estudiantes' = 'ediciones';
  sueltos: any[] = [];
  cargandoSueltos = true;
  errorSueltos = false;
  buscaSuelto = '';
  restaurando: string | null = null;

  private static readonly COLORES = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];

  private readonly descargaExcel = inject(DescargaExcelService);

  constructor(private archivadas: EdicionesArchivadasService, private cdr: ChangeDetectorRef, private notificationService: NotificationService) {}

  ngOnInit(): void {
    // Ediciones archivadas + las que ya terminaron y siguen sin archivar
    forkJoin([
      this.archivadas.listarArchivadas(),
      this.archivadas.listarFinalizadas().pipe(catchError(() => of([])))
    ]).pipe(
      switchMap(([archivadas, finalizadas]) => this.archivadas.contarDevoluciones([...finalizadas, ...archivadas]).pipe(map(() => [archivadas, finalizadas] as [any[], any[]])))
    ).subscribe({
      next: ([archivadas, finalizadas]) => {
        // De la más reciente a la más antigua
        this.ediciones = [...finalizadas, ...archivadas].sort((a, b) => this.fechaOrden(b).localeCompare(this.fechaOrden(a)));
        this.cargando = false;
        this.cdr.detectChanges();
      },
      error: () => { this.error = true; this.cargando = false; this.cdr.detectChanges(); }
    });
    this.archivadas.estudiantesArchivados().subscribe({
      next: (r) => { this.sueltos = r; this.cargandoSueltos = false; this.cdr.detectChanges(); },
      error: () => { this.errorSueltos = true; this.cargandoSueltos = false; this.cdr.detectChanges(); }
    });
  }

  get sueltosFiltrados(): any[] {
    const q = this.normalizar(this.buscaSuelto);
    if (!q) return this.sueltos;
    return this.sueltos.filter(c => this.normalizar(`${this.nombreEstudiante(c)} ${c.estudiante_id?.numero_documento || ''} ${c.curso_id?.nombre || ''} ${this.nombreAcudiente(c)}`).includes(q));
  }

  get totalPaginasSueltos(): number { return Math.max(1, Math.ceil(this.sueltosFiltrados.length / this.porPaginaSueltos)); }

  get sueltosPagina(): any[] {
    const p = Math.min(this.paginaSueltos, this.totalPaginasSueltos);
    return this.sueltosFiltrados.slice((p - 1) * this.porPaginaSueltos, p * this.porPaginaSueltos);
  }

  /** Devuelve el estudiante a Inscripciones. */
  restaurar(c: any): void {
    if (this.restaurando) return;
    this.restaurando = c.id;
    this.cdr.detectChanges();
    this.archivadas.restaurarEstudiante(c).subscribe({
      next: () => {
        this.restaurando = null;
        this.sueltos = this.sueltos.filter(x => x.id !== c.id);
        this.notificationService.showSuccess('Estudiante restaurado', `${this.nombreEstudiante(c)} vuelve a verse en Inscripciones.`);
        this.cdr.detectChanges();
      },
      error: () => {
        this.restaurando = null;
        this.notificationService.showError('No se pudo restaurar', 'Intenta de nuevo.');
        this.cdr.detectChanges();
      }
    });
  }

  edicionDe(v: any): string { return textoEdicion(v); }

  esCompleto(e: any): boolean { return EdicionesArchivadasService.esProgramaCompleto(e); }

  /** Colegio de la edición; las archivadas para todo el programa no tienen uno. */
  nombreColegio(e: any): string {
    if (EdicionesArchivadasService.esProgramaCompleto(e)) return 'Todos los colegios';
    return e?.colegio_id?.nombre || 'Sin colegio';
  }

  get anios(): string[] {
    const s = new Set<string>();
    for (const e of this.ediciones) { const a = this.anioDe(e); if (a) s.add(a); }
    return [...s].sort().reverse();
  }

  /** Colegios y programas que aparecen en el historial, en orden alfabético. */
  get colegios(): string[] {
    return [...new Set(this.ediciones.map(e => this.nombreColegio(e)))].sort((a, b) => a.localeCompare(b, 'es'));
  }

  get programas(): { id: string; nombre: string }[] {
    const m = new Map<string, string>();
    for (const e of this.ediciones) { if (e.curso_id?.id) m.set(e.curso_id.id, e.curso_id.nombre || 'Programa'); }
    return [...m.entries()].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  get hayFiltros(): boolean {
    return !!(this.busqueda.trim() || this.anio || this.mes || this.colegio || this.programa || this.estado);
  }

  limpiarFiltros(): void {
    this.busqueda = '';
    this.anio = '';
    this.mes = '';
    this.colegio = '';
    this.programa = '';
    this.estado = '';
    this.pagina = 1;
  }

  /** Cualquier cambio de filtro vuelve a la primera página. */
  alFiltrar(): void { this.pagina = 1; }

  get filtradas(): any[] {
    const q = this.normalizar(this.busqueda);
    return this.ediciones.filter(e => {
      if (this.anio && this.anioDe(e) !== this.anio) return false;
      if (this.mes && this.mesDe(e) !== this.mes) return false;
      if (this.colegio && this.nombreColegio(e) !== this.colegio) return false;
      if (this.programa && e.curso_id?.id !== this.programa) return false;
      if (this.estado === 'archivada' && e.finalizada) return false;
      if (this.estado === 'finalizada' && !e.finalizada) return false;
      if (!q) return true;
      return this.normalizar(`${e.curso_id?.nombre || ''} ${this.nombreColegio(e)} ${e.colegio_id?.ciudad || ''} ${this.edicionTexto(e)}`).includes(q);
    });
  }

  get totalPaginas(): number { return Math.max(1, Math.ceil(this.filtradas.length / this.porPagina)); }

  get paginaActual(): number { return Math.min(this.pagina, this.totalPaginas); }

  get edicionesPagina(): any[] {
    const p = this.paginaActual;
    return this.filtradas.slice((p - 1) * this.porPagina, p * this.porPagina);
  }

  irA(p: number): void {
    this.pagina = Math.min(Math.max(1, p), this.totalPaginas);
  }

  cambiarPorPagina(v: any): void {
    this.porPagina = Number(v) || 10;
    this.pagina = 1;
  }

  /** Números de página a mostrar (con «…» cuando hay muchas). */
  paginas(actual: number, total: number): (number | string)[] {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const r: (number | string)[] = [1];
    const desde = Math.max(2, actual - 1);
    const hasta = Math.min(total - 1, actual + 1);
    if (desde > 2) r.push('…');
    for (let i = desde; i <= hasta; i++) r.push(i);
    if (hasta < total - 1) r.push('…');
    r.push(total);
    return r;
  }

  get totalEstudiantes(): number { return this.filtradas.reduce((s, e) => s + (Number(e.inscritos) || 0), 0); }
  get totalPagados(): number { return this.filtradas.reduce((s, e) => s + (Number(e.pagados) || 0), 0); }
  /** Devoluciones de las ediciones filtradas; cada cuenta se cuenta una vez aunque aparezca en varias filas. */
  get totalDevoluciones(): number {
    const ids = new Set<string>();
    for (const e of this.filtradas) for (const id of (e.devolucionesIds || [])) ids.add(id);
    return ids.size;
  }
  /** Con saldo: inscritos que no han pagado el programa completo (las devoluciones no cuentan). */
  get totalConSaldo(): number { return Math.max(0, this.totalEstudiantes - this.totalPagados - this.totalDevoluciones); }
  get totalFinalizadas(): number { return this.filtradas.filter(e => e.finalizada).length; }
  get totalProgramas(): number { return new Set(this.filtradas.map(e => e.curso_id?.id)).size; }

  edicionTexto(e: any): string {
    return textoEdicion(e?.edicion);
  }

  /** Fecha con la que se ordena y filtra: la de finalización (o la de archivo si no tiene). */
  private fechaOrden(e: any): string {
    return String(e?.fecha_finalizacion || e?.fecha_archivado || '').slice(0, 10);
  }

  anioDe(e: any): string {
    const f = this.fechaOrden(e);
    return /^\d{4}/.test(f) ? f.slice(0, 4) : '';
  }

  /** Mes de finalización como «1»…«12». */
  mesDe(e: any): string {
    const f = this.fechaOrden(e);
    return /^\d{4}-\d{2}/.test(f) ? String(Number(f.slice(5, 7))) : '';
  }

  color(i: number): string { return HistorialProgramas.COLORES[Math.abs(i) % HistorialProgramas.COLORES.length]; }

  iniciales(texto: string): string {
    return String(texto || '').trim().split(/\s+/).slice(0, 2).map(p => p.charAt(0)).join('').toUpperCase() || '?';
  }

  verEstudiantes(e: any): void {
    this.seleccionada = e;
    this.estudiantes = [];
    this.buscaEstudiante = '';
    this.errorEstudiantes = false;
    this.cargandoEstudiantes = true;
    this.cdr.detectChanges();
    this.archivadas.estudiantesDeEdicion(e).subscribe({
      next: (r) => { this.estudiantes = r; this.cargandoEstudiantes = false; this.cdr.detectChanges(); },
      error: () => { this.errorEstudiantes = true; this.cargandoEstudiantes = false; this.cdr.detectChanges(); }
    });
  }

  cerrarDetalle(): void {
    this.seleccionada = null;
    this.cdr.detectChanges();
  }

  get estudiantesFiltrados(): any[] {
    const q = this.normalizar(this.buscaEstudiante);
    if (!q) return this.estudiantes;
    return this.estudiantes.filter(c => this.normalizar(`${this.nombreEstudiante(c)} ${c.estudiante_id?.numero_documento || ''} ${this.nombreAcudiente(c)}`).includes(q));
  }

  nombreEstudiante(c: any): string { return `${c?.estudiante_id?.nombre || ''} ${c?.estudiante_id?.apellido || ''}`.trim() || 'Sin nombre'; }
  nombreAcudiente(c: any): string { return `${c?.cliente_id?.nombre || ''} ${c?.cliente_id?.apellido || ''}`.trim(); }
  /** En cuentas_cobrar, «saldo» es lo abonado; lo pendiente es monto − saldo. */
  pagado(c: any): number { return Number(c?.saldo) || 0; }
  pendiente(c: any): number { return Math.max(0, (Number(c?.monto) || 0) - this.pagado(c)); }
  estaPagada(c: any): boolean { return String(c?.estado || '').toUpperCase() === 'PAGADA'; }

  async descargarExcel(): Promise<void> {
    if (!this.seleccionada || this.descargando) return;
    const q = this.buscaEstudiante.trim();
    const alcance = await this.descargaExcel.preguntar({ que: 'los estudiantes', filtros: q ? [`Búsqueda: «${q}»`] : [] });
    if (!alcance) return;
    // Los estudiantes de la edición ya están completos en memoria; el filtro es la búsqueda.
    const lista = alcance === 'filtrado' ? this.estudiantesFiltrados : this.estudiantes;
    if (!lista.length) {
      this.notificationService.showWarning('Sin datos', 'No hay estudiantes para descargar.');
      return;
    }
    this.descargando = true;
    this.cdr.detectChanges();
    try {
      const ExcelJS: any = await import('exceljs');
      const libro = new (ExcelJS.Workbook || ExcelJS.default.Workbook)();
      const hoja = libro.addWorksheet('Estudiantes');
      const e = this.seleccionada;
      hoja.addRow([`${e.curso_id?.nombre || ''} · ${this.nombreColegio(e)} · ${this.edicionTexto(e)}`]).font = { bold: true, size: 13 };
      hoja.addRow([]);
      const cab = hoja.addRow(['Estudiante', 'Documento', 'Colegio', 'Grado', 'Acudiente', 'Celular', 'Correo', 'Valor', 'Pagado', 'Pendiente', 'Estado']);
      cab.font = { bold: true };
      for (const c of lista) {
        hoja.addRow([
          this.nombreEstudiante(c),
          `${c.estudiante_id?.tipo_documento || ''} ${c.estudiante_id?.numero_documento || ''}`.trim(),
          c.estudiante_id?.colegio_id?.nombre || '',
          c.estudiante_id?.grado || '',
          this.nombreAcudiente(c),
          c.cliente_id?.celular || '',
          c.cliente_id?.email || '',
          Number(c.monto) || 0,
          this.pagado(c),
          this.pendiente(c),
          c.estado || ''
        ]);
      }
      [28, 18, 30, 10, 26, 14, 28, 14, 14, 14, 12].forEach((w, i) => (hoja.getColumn(i + 1).width = w));
      [8, 9, 10].forEach(i => (hoja.getColumn(i).numFmt = '"$" #,##0'));
      const buffer = await libro.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `Historial ${e.curso_id?.nombre || 'programa'} - ${this.nombreColegio(e)} - ${this.edicionTexto(e)}.xlsx`.replace(/[\\/:*?"<>|]/g, '');
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      this.descargando = false;
      this.cdr.detectChanges();
    }
  }

  private normalizar(v: string): string {
    return String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }
}
