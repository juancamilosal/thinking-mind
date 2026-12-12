import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { EdicionesArchivadasService, GrupoEdicion } from '../../../../../core/services/ediciones-archivadas.service';
import { textoEdicion } from '../../../../../core/utils/edicion';

/**
 * Archiva los estudiantes de una edición de un programa en todos los colegios a la vez
 * (pensado para Winter Camp, Summer Camp, Grow Camp… que tienen varias ediciones en el año).
 * Las cuentas no se borran: quedan marcadas con fecha_archivado y pasan al Historial de programas.
 */
@Component({
  selector: 'app-archivar-programa',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './archivar-programa.html',
  styleUrls: ['../archivar-edicion/archivar-edicion.css', './archivar-programa.css']
})
export class ArchivarProgramaComponent implements OnInit {
  @Input() course: any;
  @Output() cerrar = new EventEmitter<void>();
  @Output() archivado = new EventEmitter<{ edicion: string; estudiantes: number }>();

  grupos: GrupoEdicion[] = [];
  elegido: GrupoEdicion | null = null;
  cargando = true;
  errorCarga = false;
  guardando = false;
  error = '';

  constructor(private archivadas: EdicionesArchivadasService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.archivadas.gruposDelPrograma(this.course?.id).subscribe({
      next: g => {
        this.grupos = g.filter(x => x.inscritos > 0);
        // Por defecto la edición más antigua (la primera de la lista)
        this.elegido = this.grupos[0] || null;
        this.cargando = false;
        this.cdr.detectChanges();
      },
      error: () => { this.errorCarga = true; this.cargando = false; this.cdr.detectChanges(); }
    });
  }

  texto(g: GrupoEdicion | null): string {
    return !g ? '' : textoEdicion(g.edicion);
  }

  colegios(g: GrupoEdicion): string {
    if (!g.colegios.length) return 'Sin colegio';
    return g.colegios.length <= 2 ? g.colegios.join(' · ') : `${g.colegios.slice(0, 2).join(' · ')} y ${g.colegios.length - 2} más`;
  }

  elegir(g: GrupoEdicion): void {
    if (this.guardando) return;
    this.elegido = g;
    this.cdr.detectChanges();
  }

  confirmar(): void {
    if (!this.elegido || this.guardando) return;
    const g = this.elegido;
    this.guardando = true;
    this.error = '';
    this.cdr.detectChanges();
    this.archivadas.archivarEdicionPrograma(this.course?.id, g).subscribe({
      next: () => { this.guardando = false; this.archivado.emit({ edicion: this.texto(g), estudiantes: g.inscritos }); },
      error: (e) => {
        this.guardando = false;
        this.error = e?.error?.errors?.[0]?.message || 'No se pudo archivar. Intenta de nuevo.';
        this.cdr.detectChanges();
      }
    });
  }
}
