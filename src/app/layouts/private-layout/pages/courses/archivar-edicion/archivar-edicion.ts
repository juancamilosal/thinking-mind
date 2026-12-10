import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EdicionesArchivadasService, ResumenEdicion } from '../../../../../core/services/ediciones-archivadas.service';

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

  constructor(private archivadas: EdicionesArchivadasService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.nuevaEdicion = EdicionesArchivadasService.siguienteEdicion(this.colegioCurso?.edicion);
    this.nuevoPrecio = this.colegioCurso?.precio_curso ?? null;
    this.nuevoPrecioInscripcion = this.colegioCurso?.precio_inscripcion ?? null;
    this.archivadas.resumenEdicion(this.colegioCurso, this.course?.id).subscribe({
      next: r => { this.resumen = r; this.cargando = false; this.cdr.detectChanges(); },
      error: () => { this.errorResumen = true; this.cargando = false; this.cdr.detectChanges(); }
    });
  }

  get edicionActual(): string {
    const e = this.colegioCurso?.edicion;
    return e === null || e === undefined || String(e).trim() === '' ? 'Sin edición' : `Edición ${String(e).trim()}`;
  }

  get tieneInscripcion(): boolean {
    return !!this.colegioCurso?.programa_con_inscripcion || (this.colegioCurso?.precio_inscripcion ?? null) !== null;
  }

  get puedeGuardar(): boolean {
    return !this.cargando && !this.errorResumen && !this.guardando
      && !!this.nuevaEdicion.trim() && !!this.nuevaFecha && this.nuevaFecha >= this.hoy
      && this.nuevaEdicion.trim() !== String(this.colegioCurso?.edicion ?? '').trim();
  }

  confirmar(): void {
    if (!this.puedeGuardar || !this.resumen) return;
    this.guardando = true;
    this.error = '';
    this.cdr.detectChanges();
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
