import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import { ResponseAPI } from '../models/ResponseAPI';
import { environment } from '../../../environments/environment';
import { ColegioCurso } from '../models/Course';
import { partesEdicion, siguienteEdicionDelAnio, textoEdicion } from '../utils/edicion';

@Injectable({
  providedIn: 'root'
})
export class ColegioCursosService {
  private apiUrl: string = environment.colegio_cursos;

  constructor(private http: HttpClient) {}

  createColegioCurso(colegioCurso: ColegioCurso): Observable<ResponseAPI<ColegioCurso>> {
    return this.http.post<ResponseAPI<ColegioCurso>>(this.apiUrl, colegioCurso);
  }

  getColegioCursos(): Observable<ResponseAPI<ColegioCurso[]>> {
    return this.http.get<ResponseAPI<ColegioCurso[]>>(this.apiUrl);
  }

  getIndependentColegioCursos(): Observable<ResponseAPI<ColegioCurso[]>> {
    const params = {
      'fields': '*,curso_id.*,colegio_id.*',
      'filter[programa_independiente][_eq]': 'true'
    };
    return this.http.get<ResponseAPI<ColegioCurso[]>>(this.apiUrl, { params });
  }

  getColegioCursoById(id: number): Observable<ResponseAPI<ColegioCurso>> {
    return this.http.get<ResponseAPI<ColegioCurso>>(`${this.apiUrl}/${id}`);
  }

  updateColegioCurso(id: number, colegioCurso: Partial<ColegioCurso>): Observable<ResponseAPI<ColegioCurso>> {
    return this.http.patch<ResponseAPI<ColegioCurso>>(`${this.apiUrl}/${id}`, colegioCurso);
  }

  /**
   * Ediciones ya usadas por un programa en un colegio: los registros del programa en el colegio,
   * las ediciones archivadas en el historial y las inscripciones (cuentas por cobrar) de ese colegio.
   */
  private async edicionesUsadas(cursoId: string, colegioId: string | null, excluirId?: string | number | null): Promise<string[]> {
    const registros: any = { 'filter[curso_id][_eq]': cursoId, fields: 'id,edicion', limit: '-1' };
    const historial: any = { 'filter[curso_id][_eq]': cursoId, fields: 'edicion', limit: '-1' };
    if (colegioId) {
      registros['filter[colegio_id][_eq]'] = colegioId;
      historial['filter[colegio_id][_eq]'] = colegioId;
    } else {
      registros['filter[colegio_id][_null]'] = 'true';
      historial['filter[colegio_id][_null]'] = 'true';
    }
    const [regs, hist, cuentas] = await Promise.all([
      firstValueFrom(this.http.get<ResponseAPI<any[]>>(this.apiUrl, { params: registros })),
      firstValueFrom(this.http.get<ResponseAPI<any[]>>(environment.historial_programas, { params: historial })).catch(() => ({ data: [] } as any)),
      colegioId
        ? firstValueFrom(this.http.get<ResponseAPI<any[]>>(environment.accountsReceivable, { params: {
            'filter[curso_id][_eq]': cursoId, 'filter[estudiante_id][colegio_id][_eq]': colegioId,
            'filter[edicion_programa][_nnull]': 'true', 'groupBy[]': 'edicion_programa', 'aggregate[count]': 'id',
          } }))
        : Promise.resolve({ data: [] } as any),
    ]);
    const usadas: string[] = [];
    for (const r of regs.data ?? []) if (String(r.id) !== String(excluirId ?? '') && r.edicion != null) usadas.push(String(r.edicion).trim());
    for (const h of hist.data ?? []) if (h.edicion != null) usadas.push(String(h.edicion).trim());
    for (const c of cuentas.data ?? []) if (c.edicion_programa != null) usadas.push(String(c.edicion_programa).trim());
    return usadas.filter(Boolean);
  }

  /**
   * Siguiente edición del año para un programa en un colegio (contador por año: 2026-1, 2026-2… y
   * 2027-1 al cambiar de año). Si no se puede consultar, empieza en la 1 del año actual.
   */
  async siguienteEdicion(cursoId: string, colegioId: string | null, excluirId?: string | number | null): Promise<string> {
    if (!cursoId) return siguienteEdicionDelAnio([]);
    const usadas = await this.edicionesUsadas(cursoId, colegioId, excluirId).catch(() => [] as string[]);
    return siguienteEdicionDelAnio(usadas);
  }

  /**
   * La edición se cuenta por colegio y programa, y por año: se guarda como «AAAA-N» (2026-1) y no se
   * puede repetir; dentro del mismo año la nueva debe ser mayor a la última. Las ediciones antiguas
   * (solo número) siguen la regla anterior: no repetirse y no bajar.
   * Devuelve el mensaje de error, o null si la edición es válida.
   */
  async validarEdicion(datos: {
    colegioId: string | null; cursoId: string; edicion: unknown; colegioCursoId?: string | number | null; edicionActual?: unknown;
  }): Promise<string | null> {
    if (!datos.cursoId) return null; // sin programa no hay con qué comparar
    const texto = datos.edicion === null || datos.edicion === undefined ? '' : String(datos.edicion).trim();
    if (!texto) return 'La edición es obligatoria.';
    const anual = partesEdicion(texto);
    if (!anual && !/^\d+$/.test(texto)) return 'La edición debe tener la forma año-número, por ejemplo 2026-1.';
    if (anual ? anual.numero < 1 : Number(texto) < 1) return 'El número de la edición debe ser desde 1.';
    const actual = datos.edicionActual === null || datos.edicionActual === undefined ? '' : String(datos.edicionActual).trim();
    if (actual && texto === actual) return null; // no cambió

    const usadas = await this.edicionesUsadas(datos.cursoId, datos.colegioId, datos.colegioCursoId);
    if (actual) usadas.push(actual);
    if (usadas.includes(texto)) {
      const sugerida = anual ? siguienteEdicionDelAnio(usadas, anual.anio) : null;
      return `Este colegio ya tuvo la ${textoEdicion(texto)} de este programa.` + (sugerida ? ` Usa la ${textoEdicion(sugerida)}.` : '');
    }
    if (anual) {
      const delAnio = usadas.map(u => partesEdicion(u)).filter(p => p && p.anio === anual.anio).map(p => p!.numero);
      const mayor = delAnio.length ? Math.max(...delAnio) : 0;
      if (anual.numero <= mayor) return `En ${anual.anio} este colegio ya llegó a la edición ${mayor} de este programa. La nueva debe ser la ${textoEdicion(`${anual.anio}-${mayor + 1}`)}.`;
      return null;
    }
    const numeros = usadas.filter(u => /^\d+$/.test(u)).map(Number);
    if (!numeros.length) return null;
    const mayor = Math.max(...numeros);
    if (Number(texto) < mayor) return `Este colegio ya llegó a la edición ${mayor} de este programa. La nueva debe ser la ${mayor + 1} o mayor.`;
    return null;
  }

  deleteColegioCurso(id: number): Observable<ResponseAPI<any>> {
    return this.http.delete<ResponseAPI<any>>(`${this.apiUrl}/${id}`);
  }
}
