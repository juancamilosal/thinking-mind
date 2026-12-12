import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EdicionesArchivadasService, ResumenEdicion } from '../../../../../core/services/ediciones-archivadas.service';
import { ColegioCursosService } from '../../../../../core/services/colegio-cursos.service';
import { textoEdicion } from '../../../../../core/utils/edicion';

/**
 * Ventana para cerrar la edición actual de un programa en un colegio y abrir la siguiente.
 * La edición actual queda como foto en historial_programas y su lista de estudiantes sale de los listados activos.
 */
@Component({
  selector: 'app-archivar-edicion',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './archivar-edicion.html',
  styleUrls: ['./archivar-edicion.css']
})
export class ArchivarEdicionComponent implements OnInit {
  @Input() colegioCurso: any;
  @Input() course: any;
  @Output() cerrar = new EventEmitter<void>();
  @Output() archivado = new EventEmitter<string>();

  resumen: ResumenEdicion | null = null;
  cargando = true;
  errorResumen = false;
  guardando = false;
  error = '';

  nuevaEdicion = '';
  nuevaFecha = '';
  nuevoPrecio: number | null = null;
  nuevoPrecioInscripcion: number | null = null;
  readonly hoy = this.fechaLocal(new Date());

  constructor(private archivadas: EdicionesArchivadasService, private colegioCursos: ColegioCursosService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    // La nueva edición sigue el contador del año del programa en el colegio (2026-1, 2026-2…)
    const idDe = (v: any) => (v && typeof v === 'object' ? v.id : v) ?? null;
    this.colegioCursos.siguienteEdicion(idDe(this.colegioCurso?.curso_id) || this.course?.id, idDe(this.colegioCurso?.colegio_id)).then(e => {
      if (!this.nuevaEdicion) { this.nuevaEdicion = e; this.cdr.detectChanges(); }
    });
    this.nuevoPrecio = this.colegioCurso?.precio_curso ?? null;
    this.nuevoPrecioInscripcion = this.colegioCurso?.precio_inscripcion ?? null;
    this.archivadas.resumenEdicion(this.colegioCurso, this.course?.id).subscribe({
      next: r => { this.resumen = r; this.cargando = false; this.cdr.detectChanges(); },
      error: () => { this.errorResumen = true; this.cargando = false; this.cdr.detectChanges(); }
    });
  }

  get edicionActual(): string {
    const e = this.colegioCurso?.edicion;
    return textoEdicion(e);
  }

  get nuevaEdicionTexto(): string {
    return this.nuevaEdicion.trim() ? textoEdicion(this.nuevaEdicion) : 'Edición —';
  }

  get tieneInscripcion(): boolean {
    return !!this.colegioCurso?.programa_con_inscripcion || (this.colegioCurso?.precio_inscripcion ?? null) !== null;
  }

  get puedeGuardar(): boolean {
    return !this.cargando && !this.errorResumen && !this.guardando
      && /^(\d{4}-)?\d+$/.test(this.nuevaEdicion.trim()) && !!this.nuevaFecha && this.nuevaFecha >= this.hoy
      && this.nuevaEdicion.trim() !== String(this.colegioCurso?.edicion ?? '').trim();
  }

  async confirmar(): Promise<void> {
    if (!this.puedeGuardar || !this.resumen) return;
    this.guardando = true;
    this.error = '';
    this.cdr.detectChanges();
    // La nueva edición no puede repetirse en el programa y colegio
    const idDe = (v: any) => (v && typeof v === 'object' ? v.id : v) ?? null;
    const errorEdicion = await this.colegioCursos.validarEdicion({
      colegioId: idDe(this.colegioCurso?.colegio_id),
      cursoId: idDe(this.colegioCurso?.curso_id) || this.course?.id,
      edicion: this.nuevaEdicion.trim(),
      colegioCursoId: this.colegioCurso?.id,
    }).catch(() => null);
    if (errorEdicion) {
      this.guardando = false;
      this.error = errorEdicion;
      this.cdr.detectChanges();
      return;
    }
    this.archivadas.archivarYAbrir(this.colegioCurso, this.course?.id, this.resumen, {
      edicion: this.nuevaEdicion.trim(),
      fecha_finalizacion: this.nuevaFecha,
      precio_curso: this.numero(this.nuevoPrecio),
      precio_inscripcion: this.numero(this.nuevoPrecioInscripcion)
    }).subscribe({
      next: () => { this.guardando = false; this.archivado.emit(this.nuevaEdicion.trim()); },
      error: (e) => {
        this.guardando = false;
        this.error = e?.error?.errors?.[0]?.message || 'No se pudo archivar la edición. Intenta de nuevo.';
        this.cdr.detectChanges();
      }
    });
  }

  private numero(v: any): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return isFinite(n) ? Math.round(n) : null;
  }

  private fechaLocal(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}
