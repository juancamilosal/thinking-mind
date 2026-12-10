import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Course } from '../../../../../core/models/Course';

export type EstadoPrograma = 'activo' | 'finalizado' | 'sin-colegios';

/** Activo si algún colegio lo tiene sin fecha de cierre o con cierre hoy o más adelante. */
export function estadoPrograma(course: Course | null | undefined): EstadoPrograma {
  const lista: any[] = course?.colegios_cursos || [];
  if (!lista.length) return 'sin-colegios';
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const activo = lista.some(cc => {
    if (!cc?.fecha_finalizacion) return true;
    const f = new Date(cc.fecha_finalizacion);
    return isNaN(f.getTime()) || f >= hoy;
  });
  return activo ? 'activo' : 'finalizado';
}

/**
 * Tarjeta de un programa (rediseño): franja de color degradado arriba, precio,
 * cifras reales (inscritos, colegios, ediciones) y los colegios que lo tienen.
 * Repite el comportamiento de components/course-card sin modificar ese componente.
 */
@Component({
  selector: 'app-programa-tarjeta',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './programa-tarjeta.html',
  styleUrls: ['../programas.css']
})
export class ProgramaTarjetaComponent {
  @Input() course!: Course;
  @Input() indice = 0;

  @Output() editCourse = new EventEmitter<void>();
  @Output() deleteCourse = new EventEmitter<void>();
  @Output() addColegio = new EventEmitter<void>();
  @Output() editColegioCurso = new EventEmitter<any>();
  @Output() deleteColegioCurso = new EventEmitter<any>();
  @Output() archivarColegioCurso = new EventEmitter<any>();
  @Output() archivarPrograma = new EventEmitter<void>();

  showColegiosModal = false;
  imagenFallo = false;
  /** Imagen del programa en grande. */
  verImagen = false;

  readonly anio = new Date().getFullYear();

  private static readonly DEGRADADOS: [string, string][] = [
    ['#0D9488', '#2563EB'], ['#2563EB', '#7C3AED'], ['#7C3AED', '#DB2777'], ['#DB2777', '#EA580C'],
    ['#EA580C', '#0891B2'], ['#0891B2', '#4F46E5'], ['#4F46E5', '#059669'], ['#059669', '#0D9488']
  ];

  get degradado(): string {
    const lista = ProgramaTarjetaComponent.DEGRADADOS;
    const [a, b] = lista[Math.abs(this.indice) % lista.length];
    return `linear-gradient(135deg, ${a}, ${b})`;
  }

  get colegiosCursos(): any[] {
    return this.course?.colegios_cursos || [];
  }

  /** Igual que course-card: si existe el campo 'visible', se respeta; si no, se muestran todos. Ordenados por nombre. */
  get visibleSortedColegiosCursos(): any[] {
    const items = this.colegiosCursos;
    const hasVisibleField = items.some(cc => cc && cc.hasOwnProperty('visible'));
    const filteredByVisible = hasVisibleField ? items.filter(cc => this.isTruthyFlag(cc?.visible)) : items;
    const filtered = (hasVisibleField && filteredByVisible.length > 0) ? filteredByVisible : items;

    return [...filtered].sort((a: any, b: any) => {
      const nameA = (a?.colegio_id?.nombre ?? '').toString().trim();
      const nameB = (b?.colegio_id?.nombre ?? '').toString().trim();
      if (!nameA && !nameB) return 0;
      if (!nameA) return 1;
      if (!nameB) return -1;
      return nameA.localeCompare(nameB, 'es', { sensitivity: 'base' });
    });
  }

  get displayedColegios(): any[] {
    return this.visibleSortedColegiosCursos.slice(0, 2);
  }

  get hasMoreColegios(): boolean {
    return this.visibleSortedColegiosCursos.length > 2;
  }

  /** Inscritos: cuentas por cobrar del programa, solo si el servidor las trae. */
  get inscritos(): number | null {
    const cuentas = this.course?.cuentas_cobrar;
    return Array.isArray(cuentas) ? cuentas.length : null;
  }

  /** Colegios distintos que tienen el programa. */
  get totalColegios(): number {
    const ids = new Set<any>();
    for (const cc of this.colegiosCursos) {
      const id = cc?.colegio_id?.id ?? cc?.colegio_id;
      if (id !== null && id !== undefined) ids.add(id);
    }
    return ids.size;
  }

  /** Ediciones distintas registradas en los colegios del programa (null si ninguna la tiene). */
  get ediciones(): number | null {
    const eds = new Set<string>();
    for (const cc of this.colegiosCursos) {
      if (cc?.edicion !== null && cc?.edicion !== undefined && cc?.edicion !== '') eds.add(String(cc.edicion));
    }
    return eds.size ? eds.size : null;
  }

  get estado(): { texto: string; clase: string } {
    const e = estadoPrograma(this.course);
    if (e === 'activo') return { texto: 'Activo', clase: 'tm-ok' };
    if (e === 'finalizado') return { texto: 'Finalizado', clase: 'tm-neu' };
    return { texto: 'Sin colegios', clase: 'tm-neu' };
  }

  get precioNumero(): number | null {
    const p = this.course?.precio;
    if (p === null || p === undefined || p === '') return null;
    const n = Number(p);
    return isFinite(n) ? n : null;
  }

  onImageError(): void {
    this.imagenFallo = true;
  }

  onEdit() { this.editCourse.emit(); }
  onDelete() { this.deleteCourse.emit(); }
  onAddColegio() { this.addColegio.emit(); }
  onEditColegioCurso(colegioCurso: any) { this.editColegioCurso.emit(colegioCurso); }
  onDeleteColegioCurso(colegioCurso: any) { this.deleteColegioCurso.emit(colegioCurso); }
  onArchivarColegioCurso(colegioCurso: any) { this.archivarColegioCurso.emit(colegioCurso); }

  textoEdicion(edicion: any): string {
    return edicion === null || edicion === undefined || String(edicion).trim() === '' ? 'Sin edición' : `Edición ${String(edicion).trim()}`;
  }

  openColegiosModal() { this.showColegiosModal = true; }
  closeColegiosModal() { this.showColegiosModal = false; }

  isTruthyFlag(value: any): boolean {
    if (typeof value === 'string') return value.trim().toUpperCase() === 'TRUE';
    if (typeof value === 'boolean') return value === true;
    if (typeof value === 'number') return value === 1;
    return false;
  }
}
