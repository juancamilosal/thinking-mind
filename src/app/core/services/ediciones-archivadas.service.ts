import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, MonoTypeOperatorFunction, of } from 'rxjs';
import { catchError, map, shareReplay, switchMap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ResponseAPI } from '../models/ResponseAPI';

/** Datos de la nueva edición que se abre al archivar la actual. */
export interface NuevaEdicion {
  edicion: string;
  fecha_finalizacion: string;
  precio_curso: number | null;
  precio_inscripcion: number | null;
}

/** Resumen de la edición que se archiva (se guarda como foto en historial_programas). */
export interface ResumenEdicion {
  inscritos: number;
  pagados: number;
  conSaldo: number;
}

/**
 * Ediciones de programas archivadas (por colegio). Una edición archivada queda guardada en
 * historial_programas con su fecha_archivado; sus estudiantes dejan de verse en los listados activos,
 * pero las cuentas no se borran (siguen en Cuentas por cobrar y se pueden pagar).
 */
@Injectable({ providedIn: 'root' })
export class EdicionesArchivadasService {
  private claves$?: Observable<Set<string>>;

  constructor(private http: HttpClient) {}

  /** Clave de edición igual a la de los listados: vacío = «sin-edicion». */
  static claveEdicion(valor: any): string {
    return valor === null || valor === undefined || String(valor).trim() === '' ? 'sin-edicion' : String(valor).trim();
  }

  private static id(valor: any): string {
    return (valor && typeof valor === 'object' ? valor.id : valor) || '';
  }

  /** Claves «curso|colegio|edición» archivadas (colegio «*» en programas independientes). */
  obtenerClaves(): Observable<Set<string>> {
    if (!this.claves$) {
      const params: any = {
        'filter[fecha_archivado][_nnull]': 'true',
        fields: 'curso_id,colegio_id,edicion,id_colegios_cursos.programa_independiente',
        limit: '-1'
      };
      this.claves$ = this.http.get<ResponseAPI<any[]>>(environment.historial_programas, { params }).pipe(
        map(r => {
          const claves = new Set<string>();
          for (const h of r.data || []) {
            const independiente = !!h?.id_colegios_cursos?.programa_independiente;
            const colegio = independiente ? '*' : EdicionesArchivadasService.id(h.colegio_id);
            claves.add(`${EdicionesArchivadasService.id(h.curso_id)}|${colegio}|${EdicionesArchivadasService.claveEdicion(h.edicion)}`);
          }
          return claves;
        }),
        // Si no se puede consultar el historial, no se oculta nada
        catchError(() => of(new Set<string>())),
        shareReplay(1)
      );
    }
    return this.claves$;
  }

  invalidar(): void {
    this.claves$ = undefined;
  }

  esArchivada(claves: Set<string>, cuenta: any): boolean {
    if (!claves.size || !cuenta) return false;
    const curso = EdicionesArchivadasService.id(cuenta.curso_id) || EdicionesArchivadasService.id(cuenta.id_inscripcion?.curso_id);
    const estudiante = cuenta.estudiante_id || cuenta.id_inscripcion?.estudiante_id;
    const colegio = EdicionesArchivadasService.id(estudiante?.colegio_id);
    const edicion = EdicionesArchivadasService.claveEdicion(cuenta.edicion_programa ?? cuenta.id_inscripcion?.edicion_programa);
    return claves.has(`${curso}|${colegio}|${edicion}`) || claves.has(`${curso}|*|${edicion}`);
  }

  /** Quita de una respuesta las cuentas que pertenecen a ediciones archivadas. */
  sinArchivadas<T extends ResponseAPI<any[]>>(): MonoTypeOperatorFunction<T> {
    return (fuente: Observable<T>) => this.obtenerClaves().pipe(
      switchMap(claves => fuente.pipe(
        map(r => (claves.size ? { ...r, data: (r.data || []).filter(c => !this.esArchivada(claves, c)) } : r) as T)
      ))
    );
  }

  /** Cuentas (del programa, no de inscripción) de la edición actual de un programa en un colegio. */
  resumenEdicion(colegioCurso: any, cursoId: string): Observable<ResumenEdicion> {
    const params: any = {
      'filter[curso_id][_eq]': cursoId,
      'filter[es_inscripcion][_eq]': 'FALSE',
      fields: 'id,estado,saldo,monto,edicion_programa',
      limit: '-1'
    };
    if (!colegioCurso?.programa_independiente) {
      params['filter[estudiante_id][colegio_id][_eq]'] = EdicionesArchivadasService.id(colegioCurso?.colegio_id);
    }
    const clave = EdicionesArchivadasService.claveEdicion(colegioCurso?.edicion);
    return this.http.get<ResponseAPI<any[]>>(environment.accountsReceivable, { params }).pipe(
      map(r => {
        const cuentas = (r.data || []).filter(c => EdicionesArchivadasService.claveEdicion(c.edicion_programa) === clave);
        const pagados = cuentas.filter(c => String(c.estado || '').toUpperCase() === 'PAGADA').length;
        return { inscritos: cuentas.length, pagados, conSaldo: cuentas.length - pagados };
      })
    );
  }

  /** Guarda la foto de la edición actual en historial_programas y abre la siguiente en el mismo registro. */
  archivarYAbrir(colegioCurso: any, cursoId: string, resumen: ResumenEdicion, nueva: NuevaEdicion): Observable<any> {
    const ahora = new Date();
    const hoy = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
    const foto = {
      curso_id: cursoId,
      colegio_id: EdicionesArchivadasService.id(colegioCurso.colegio_id) || null,
      id_colegios_cursos: colegioCurso.id,
      edicion: colegioCurso.edicion ?? null,
      fecha_inicio: colegioCurso.fecha_creacion || null,
      fecha_finalizacion: colegioCurso.fecha_finalizacion || null,
      fecha_archivado: ahora.toISOString(),
      precio_curso: colegioCurso.precio_curso ?? null,
      precio_inscripcion: colegioCurso.precio_inscripcion ?? null,
      moneda: colegioCurso.moneda ?? null,
      tiene_precio_especial: colegioCurso.tiene_precio_especial ?? null,
      precio_especial: colegioCurso.precio_especial ?? null,
      inscritos: resumen.inscritos,
      pagados: resumen.pagados
    };
    const cambios = {
      edicion: nueva.edicion,
      fecha_creacion: hoy,
      fecha_finalizacion: nueva.fecha_finalizacion,
      precio_curso: nueva.precio_curso,
      precio_inscripcion: nueva.precio_inscripcion
    };
    return this.http.post<ResponseAPI<any>>(environment.historial_programas, foto).pipe(
      switchMap(() => this.http.patch<ResponseAPI<any>>(`${environment.colegio_cursos}/${colegioCurso.id}`, cambios)),
      map(r => {
        this.invalidar();
        return r;
      })
    );
  }

  /** Ediciones archivadas (más recientes primero) para el Historial de programas. */
  listarArchivadas(): Observable<any[]> {
    const params: any = {
      'filter[fecha_archivado][_nnull]': 'true',
      fields: '*,curso_id.id,curso_id.nombre,curso_id.img_url,colegio_id.id,colegio_id.nombre,colegio_id.ciudad,id_colegios_cursos.programa_independiente',
      sort: '-fecha_archivado',
      limit: '-1'
    };
    return this.http.get<ResponseAPI<any[]>>(environment.historial_programas, { params }).pipe(map(r => r.data || []));
  }

  /** Estudiantes (cuentas del programa) de una edición archivada. */
  estudiantesDeEdicion(h: any): Observable<any[]> {
    const params: any = {
      'filter[curso_id][_eq]': EdicionesArchivadasService.id(h.curso_id),
      'filter[es_inscripcion][_eq]': 'FALSE',
      fields: 'id,monto,saldo,estado,edicion_programa,fecha_inscripcion,estudiante_id.nombre,estudiante_id.apellido,estudiante_id.tipo_documento,estudiante_id.numero_documento,estudiante_id.grado,estudiante_id.colegio_id.nombre,cliente_id.nombre,cliente_id.apellido,cliente_id.celular,cliente_id.email',
      sort: 'estudiante_id.apellido',
      limit: '-1'
    };
    if (!h?.id_colegios_cursos?.programa_independiente) {
      params['filter[estudiante_id][colegio_id][_eq]'] = EdicionesArchivadasService.id(h.colegio_id);
    }
    const clave = EdicionesArchivadasService.claveEdicion(h.edicion);
    return this.http.get<ResponseAPI<any[]>>(environment.accountsReceivable, { params }).pipe(
      map(r => (r.data || []).filter(c => EdicionesArchivadasService.claveEdicion(c.edicion_programa) === clave))
    );
  }

  /** Siguiente número de edición: «Sin edición» cuenta como la 1. */
  static siguienteEdicion(actual: any): string {
    const n = parseInt(String(actual ?? '').trim(), 10);
    return String((isNaN(n) ? 1 : n) + 1);
  }
}
