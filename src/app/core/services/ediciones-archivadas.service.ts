import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, MonoTypeOperatorFunction, forkJoin, of } from 'rxjs';
import { catchError, map, shareReplay, switchMap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ResponseAPI } from '../models/ResponseAPI';
import { ordenEdicion } from '../utils/edicion';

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
  /** Cuentas (programa e inscripción) que se marcan como archivadas. */
  ids?: string[];
}

/** Estudiantes de un programa agrupados por edición (para archivar el programa completo). */
export interface GrupoEdicion {
  clave: string;
  edicion: string | null;
  inscritos: number;
  pagados: number;
  pendientes: number;
  devoluciones: number;
  colegios: string[];
  fechaInicio: string | null;
  fechaFin: string | null;
  ids: string[];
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
            // Archivos de programa completo: sus cuentas quedan marcadas con fecha_archivado, no usan clave
            if (!h?.colegio_id && !h?.id_colegios_cursos) continue;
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
    if (!cuenta) return false;
    if (cuenta.fecha_archivado || cuenta.id_inscripcion?.fecha_archivado) return true;
    if (!claves.size) return false;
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
        map(r => ({ ...r, data: (r.data || []).filter(c => !this.esArchivada(claves, c)) }) as T)
      ))
    );
  }

  /** Cuentas (del programa, no de inscripción) de la edición actual de un programa en un colegio. */
  resumenEdicion(colegioCurso: any, cursoId: string): Observable<ResumenEdicion> {
    const params: any = {
      'filter[curso_id][_eq]': cursoId,
      fields: 'id,estado,saldo,monto,edicion_programa,es_inscripcion,fecha_archivado',
      limit: '-1'
    };
    if (!colegioCurso?.programa_independiente) {
      params['filter[estudiante_id][colegio_id][_eq]'] = EdicionesArchivadasService.id(colegioCurso?.colegio_id);
    }
    const clave = EdicionesArchivadasService.claveEdicion(colegioCurso?.edicion);
    return this.http.get<ResponseAPI<any[]>>(environment.accountsReceivable, { params }).pipe(
      map(r => {
        const deEdicion = (r.data || []).filter(c => EdicionesArchivadasService.claveEdicion(c.edicion_programa) === clave);
        const cuentas = deEdicion.filter(c => !EdicionesArchivadasService.esInscripcion(c));
        const pagados = cuentas.filter(c => String(c.estado || '').toUpperCase() === 'PAGADA').length;
        const ids = deEdicion.filter(c => !c.fecha_archivado).map(c => c.id);
        return { inscritos: cuentas.length, pagados, conSaldo: cuentas.length - pagados, ids };
      })
    );
  }

  /** Guarda la foto de la edición actual en historial_programas y abre la siguiente en el mismo registro. */
  archivarYAbrir(colegioCurso: any, cursoId: string, resumen: ResumenEdicion, nueva: NuevaEdicion): Observable<any> {
    const ahora = EdicionesArchivadasService.ahora();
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
      switchMap(() => this.marcar(resumen.ids || [], foto.fecha_archivado)),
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
      // Cursos no tiene img_url: se arma con la imagen (img) y la URL de assets
      fields: '*,curso_id.id,curso_id.nombre,curso_id.img,colegio_id.id,colegio_id.nombre,colegio_id.ciudad,id_colegios_cursos.programa_independiente',
      sort: '-fecha_archivado',
      limit: '-1'
    };
    return this.http.get<ResponseAPI<any[]>>(environment.historial_programas, { params }).pipe(
      map(r => (r.data || []).map(h => EdicionesArchivadasService.conImagen(h)))
    );
  }

  /** Fecha de hoy en Colombia (AAAA-MM-DD). */
  static hoyColombia(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }

  private static conImagen(h: any): any {
    const img = h?.curso_id?.img;
    if (h?.curso_id && img) h.curso_id.img_url = `${environment.assets}/${EdicionesArchivadasService.id(img)}`;
    return h;
  }

  /**
   * Ediciones que ya terminaron (fecha de finalización pasada) y aún no se han archivado.
   * Solo lee: se arman con los datos del programa en el colegio y se cuentan sus estudiantes.
   */
  listarFinalizadas(): Observable<any[]> {
    const params: any = {
      'filter[fecha_finalizacion][_lt]': EdicionesArchivadasService.hoyColombia(),
      fields: 'id,edicion,fecha_finalizacion,programa_independiente,curso_id.id,curso_id.nombre,curso_id.img,colegio_id.id,colegio_id.nombre,colegio_id.ciudad',
      sort: '-fecha_finalizacion',
      limit: '-1'
    };
    return forkJoin([
      this.http.get<ResponseAPI<any[]>>(environment.colegio_cursos, { params }).pipe(map(r => r.data || [])),
      this.obtenerClaves()
    ]).pipe(
      map(([filas, archivadas]) => {
        const vistas = new Set<string>();
        const ediciones: any[] = [];
        for (const cc of filas) {
          if (!cc?.curso_id) continue;
          const colegio = cc.programa_independiente ? '*' : EdicionesArchivadasService.id(cc.colegio_id);
          const clave = `${EdicionesArchivadasService.id(cc.curso_id)}|${colegio}|${EdicionesArchivadasService.claveEdicion(cc.edicion)}`;
          // Ya archivada (está en el historial) o repetida (mismo programa, colegio y edición)
          if (archivadas.has(clave) || vistas.has(clave)) continue;
          vistas.add(clave);
          ediciones.push(EdicionesArchivadasService.conImagen({
            id: `fin-${cc.id}`,
            finalizada: true,
            curso_id: cc.curso_id,
            colegio_id: cc.colegio_id,
            edicion: cc.edicion,
            fecha_inicio: null,
            fecha_finalizacion: cc.fecha_finalizacion,
            fecha_archivado: null,
            id_colegios_cursos: { id: cc.id, programa_independiente: !!cc.programa_independiente },
            inscritos: null,
            pagados: null
          }));
        }
        return ediciones;
      }),
      switchMap(ediciones => ediciones.length
        ? forkJoin(ediciones.map(e => this.cuentasDeEdicion(e, 'id,estado,edicion_programa,fecha_inscripcion').pipe(
            map(cuentas => {
              const validas = cuentas.filter(c => String(c.estado || '').toUpperCase() !== 'FONDOS TRASLADADOS');
              e.inscritos = validas.length;
              e.pagados = validas.filter(c => String(c.estado || '').toUpperCase() === 'PAGADA').length;
              const inicios = validas.map(c => c.fecha_inscripcion ? String(c.fecha_inscripcion).slice(0, 10) : '').filter(Boolean).sort();
              e.fecha_inicio = inicios[0] || null;
              return e;
            }),
            // Si no se pueden contar sus estudiantes, la edición se muestra igual
            catchError(() => of(e))
          )))
        : of([]))
    );
  }

  /** Cuentas del programa (no de inscripción) de una edición, archivada o finalizada. */
  private cuentasDeEdicion(h: any, fields: string): Observable<any[]> {
    const params: any = {
      'filter[curso_id][_eq]': EdicionesArchivadasService.id(h.curso_id),
      'filter[es_inscripcion][_eq]': 'FALSE',
      fields,
      sort: 'estudiante_id.apellido',
      limit: '-1'
    };
    if (EdicionesArchivadasService.esProgramaCompleto(h)) {
      // Archivo del programa completo: son exactamente las cuentas marcadas en ese momento
      const t = new Date(h.fecha_archivado).getTime();
      params['filter[fecha_archivado][_between]'] = `${new Date(t - 2000).toISOString()},${new Date(t + 2000).toISOString()}`;
      return this.http.get<ResponseAPI<any[]>>(environment.accountsReceivable, { params }).pipe(map(r => r.data || []));
    }
    if (!h?.id_colegios_cursos?.programa_independiente) {
      params['filter[estudiante_id][colegio_id][_eq]'] = EdicionesArchivadasService.id(h.colegio_id);
    }
    const clave = EdicionesArchivadasService.claveEdicion(h.edicion);
    return this.http.get<ResponseAPI<any[]>>(environment.accountsReceivable, { params }).pipe(
      map(r => (r.data || []).filter(c => EdicionesArchivadasService.claveEdicion(c.edicion_programa) === clave))
    );
  }

  /**
   * Cuenta las devoluciones (cuentas del programa en estado DEVOLUCION) de cada edición del historial.
   * Se hace con una sola consulta y se reparte con las mismas reglas que cuentasDeEdicion.
   * Deja el resultado en e.devoluciones de cada edición.
   */
  contarDevoluciones(ediciones: any[]): Observable<any[]> {
    if (!ediciones.length) return of(ediciones);
    const params: any = {
      'filter[estado][_eq]': 'DEVOLUCION',
      'filter[es_inscripcion][_eq]': 'FALSE',
      fields: 'id,curso_id,edicion_programa,fecha_archivado,estudiante_id.colegio_id',
      limit: '-1'
    };
    const id = EdicionesArchivadasService.id;
    return this.http.get<ResponseAPI<any[]>>(environment.accountsReceivable, { params }).pipe(
      map(r => {
        const devs = r.data || [];
        for (const e of ediciones) {
          const curso = id(e.curso_id);
          let deEdicion: any[];
          if (EdicionesArchivadasService.esProgramaCompleto(e)) {
            // Archivo del programa completo: las cuentas marcadas en ese momento
            const t = new Date(e.fecha_archivado).getTime();
            deEdicion = devs.filter(c => id(c.curso_id) === curso && c.fecha_archivado &&
              Math.abs(new Date(c.fecha_archivado).getTime() - t) <= 2000);
          } else {
            const clave = EdicionesArchivadasService.claveEdicion(e.edicion);
            const independiente = !!e?.id_colegios_cursos?.programa_independiente;
            const colegio = id(e.colegio_id);
            deEdicion = devs.filter(c => id(c.curso_id) === curso &&
              EdicionesArchivadasService.claveEdicion(c.edicion_programa) === clave &&
              (independiente || id(c.estudiante_id?.colegio_id) === colegio));
          }
          e.devoluciones = deEdicion.length;
          e.devolucionesIds = deEdicion.map(c => c.id);
        }
        return ediciones;
      }),
      // Si no se pueden contar, el historial se muestra igual (sin el dato)
      catchError(() => of(ediciones))
    );
  }

  /** Estudiantes (cuentas del programa) de una edición archivada o finalizada. */
  estudiantesDeEdicion(h: any): Observable<any[]> {
    return this.cuentasDeEdicion(h, EdicionesArchivadasService.CAMPOS_ESTUDIANTE);
  }

  // ---------- Archivo por cuenta (fecha_archivado en cuentas_cobrar) ----------

  static readonly CAMPOS_ESTUDIANTE = 'id,monto,saldo,estado,edicion_programa,fecha_inscripcion,fecha_archivado,id_inscripcion,curso_id.id,curso_id.nombre,estudiante_id.nombre,estudiante_id.apellido,estudiante_id.tipo_documento,estudiante_id.numero_documento,estudiante_id.grado,estudiante_id.colegio_id.nombre,cliente_id.nombre,cliente_id.apellido,cliente_id.celular,cliente_id.email';

  /** Fecha de archivo sin milisegundos (se guarda igual en el historial y en las cuentas). */
  private static ahora(): Date {
    const d = new Date();
    d.setMilliseconds(0);
    return d;
  }

  static esInscripcion(c: any): boolean {
    return String(c?.es_inscripcion ?? '').toUpperCase() === 'TRUE';
  }

  /** Registro del historial que archivó el programa en todos los colegios a la vez. */
  static esProgramaCompleto(h: any): boolean {
    return !!h && !h.colegio_id && !h.id_colegios_cursos;
  }

  /** Marca (o desmarca con null) varias cuentas como archivadas. */
  private marcar(ids: string[], fecha: string | null): Observable<any> {
    const unicos = [...new Set(ids.filter(Boolean))];
    if (!unicos.length) return of(null);
    const lotes: string[][] = [];
    for (let i = 0; i < unicos.length; i += 100) lotes.push(unicos.slice(i, i + 100));
    return lotes.reduce<Observable<any>>(
      (cadena, lote) => cadena.pipe(switchMap(() => this.http.patch(environment.accountsReceivable, { keys: lote, data: { fecha_archivado: fecha } }))),
      of(null)
    ).pipe(map(r => {
      this.invalidar();
      return r;
    }));
  }

  /** Estudiantes activos (sin archivar) de un programa en todos los colegios, agrupados por edición. */
  gruposDelPrograma(cursoId: string): Observable<GrupoEdicion[]> {
    const params: any = {
      'filter[curso_id][_eq]': cursoId,
      'filter[fecha_archivado][_null]': 'true',
      fields: 'id,estado,es_inscripcion,edicion_programa,fecha_inscripcion,fecha_finalizacion,estudiante_id.colegio_id.nombre',
      limit: '-1'
    };
    return this.http.get<ResponseAPI<any[]>>(environment.accountsReceivable, { params }).pipe(
      map(r => {
        const grupos = new Map<string, GrupoEdicion>();
        for (const c of r.data || []) {
          const clave = EdicionesArchivadasService.claveEdicion(c.edicion_programa);
          let g = grupos.get(clave);
          if (!g) {
            g = { clave, edicion: clave === 'sin-edicion' ? null : clave, inscritos: 0, pagados: 0, pendientes: 0, devoluciones: 0, colegios: [], fechaInicio: null, fechaFin: null, ids: [] };
            grupos.set(clave, g);
          }
          g.ids.push(c.id);
          if (EdicionesArchivadasService.esInscripcion(c)) continue;
          if (String(c.estado || '').toUpperCase() === 'FONDOS TRASLADADOS') continue;
          g.inscritos++;
          const estado = String(c.estado || '').toUpperCase();
          if (estado === 'PAGADA') g.pagados++;
          else if (estado === 'DEVOLUCION') g.devoluciones++;
          else g.pendientes++;
          const colegio = c.estudiante_id?.colegio_id?.nombre;
          if (colegio && !g.colegios.includes(colegio)) g.colegios.push(colegio);
          const ini = c.fecha_inscripcion ? String(c.fecha_inscripcion).slice(0, 10) : null;
          const fin = c.fecha_finalizacion ? String(c.fecha_finalizacion).slice(0, 10) : null;
          if (ini && (!g.fechaInicio || ini < g.fechaInicio)) g.fechaInicio = ini;
          if (fin && (!g.fechaFin || fin > g.fechaFin)) g.fechaFin = fin;
        }
        // Primero «Sin edición», luego por número de edición
        return [...grupos.values()].sort((a, b) => {
          if (a.edicion === null) return -1;
          if (b.edicion === null) return 1;
          return ordenEdicion(a.edicion) - ordenEdicion(b.edicion) || a.edicion.localeCompare(b.edicion);
        });
      })
    );
  }

  /** Archiva una edición del programa en todos los colegios: guarda la foto y marca sus cuentas. */
  archivarEdicionPrograma(cursoId: string, grupo: GrupoEdicion): Observable<any> {
    const fecha = EdicionesArchivadasService.ahora().toISOString();
    const foto = {
      curso_id: cursoId,
      colegio_id: null,
      id_colegios_cursos: null,
      edicion: grupo.edicion,
      fecha_inicio: grupo.fechaInicio,
      fecha_finalizacion: grupo.fechaFin,
      fecha_archivado: fecha,
      inscritos: grupo.inscritos,
      pagados: grupo.pagados
    };
    return this.http.post<ResponseAPI<any>>(environment.historial_programas, foto).pipe(
      switchMap(() => this.marcar(grupo.ids, fecha))
    );
  }

  /** Archiva un solo estudiante (su cuenta del programa y la de inscripción, si tiene). */
  archivarEstudiante(cuenta: any): Observable<any> {
    return this.marcar([cuenta?.id, EdicionesArchivadasService.id(cuenta?.id_inscripcion)], EdicionesArchivadasService.ahora().toISOString());
  }

  /** Devuelve un estudiante archivado a los listados activos. */
  restaurarEstudiante(cuenta: any): Observable<any> {
    return this.marcar([cuenta?.id, EdicionesArchivadasService.id(cuenta?.id_inscripcion)], null);
  }

  /** Estudiantes archivados uno a uno (los de ediciones completas se ven en cada edición). */
  estudiantesArchivados(): Observable<any[]> {
    const params: any = {
      'filter[es_inscripcion][_eq]': 'FALSE',
      'filter[fecha_archivado][_nnull]': 'true',
      fields: EdicionesArchivadasService.CAMPOS_ESTUDIANTE,
      sort: '-fecha_archivado',
      limit: '-1'
    };
    return forkJoin([
      this.http.get<ResponseAPI<any[]>>(environment.accountsReceivable, { params }).pipe(map(r => r.data || [])),
      this.http.get<ResponseAPI<any[]>>(environment.historial_programas, { params: { 'filter[fecha_archivado][_nnull]': 'true', fields: 'fecha_archivado', limit: '-1' } }).pipe(map(r => r.data || []), catchError(() => of([])))
    ]).pipe(
      map(([cuentas, fotos]) => {
        // Se quitan las que se archivaron junto con una edición (misma fecha que una foto del historial)
        const fechas = fotos.map(f => new Date(f.fecha_archivado).getTime());
        return cuentas.filter(c => {
          const t = new Date(c.fecha_archivado).getTime();
          return !fechas.some(f => Math.abs(f - t) <= 2000);
        });
      })
    );
  }

  /** Ediciones que tienen cuentas en un programa (para el filtro de Cuentas por cobrar). */
  edicionesDePrograma(cursoId: string): Observable<string[]> {
    const params: any = {
      'aggregate[count]': 'id',
      'groupBy[]': 'edicion_programa',
      'filter[curso_id][_eq]': cursoId,
      limit: '-1'
    };
    return this.http.get<ResponseAPI<any[]>>(environment.accountsReceivable, { params }).pipe(
      map(r => {
        const claves = [...new Set((r.data || []).map(x => EdicionesArchivadasService.claveEdicion(x.edicion_programa)))];
        return claves.sort((a, b) => a === 'sin-edicion' ? -1 : b === 'sin-edicion' ? 1 : ordenEdicion(a) - ordenEdicion(b) || a.localeCompare(b));
      }),
      catchError(() => of([]))
    );
  }

}
