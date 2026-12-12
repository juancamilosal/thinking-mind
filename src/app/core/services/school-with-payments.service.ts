import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { defer, EMPTY } from 'rxjs';
import { map } from 'rxjs/operators';
import { expand, reduce, tap } from 'rxjs/operators';
import { ResponseAPI } from '../models/ResponseAPI';
import { AccountReceivable } from '../models/AccountReceivable';
import { environment } from '../../../environments/environment';
import { EdicionesArchivadasService } from './ediciones-archivadas.service';

/**
 * Campos que usan Inscripciones y Camisetas. Se piden uno a uno en colegio, rector y acudiente:
 * con «*» Directus devolvía además las listas de todos los estudiantes y cuentas relacionados,
 * repetidas en cada cuenta, y la consulta pesaba casi el doble.
 */
const COLEGIO = ['id', 'nombre', 'ciudad', 'direccion', 'celular'];
const RECTOR = ['id', 'first_name', 'last_name', 'email'];
const ACUDIENTE = ['id', 'tipo_documento', 'nombre', 'apellido', 'celular', 'email', 'direccion', 'numero_documento'];
const con = (prefijo: string, campos: string[]) => campos.map(c => `${prefijo}.${c}`);
const bloque = (p: string) => [
  `${p}estudiante_id.*`,
  ...con(`${p}estudiante_id.colegio_id`, COLEGIO),
  ...con(`${p}estudiante_id.colegio_id.rector_id`, RECTOR),
  ...con(`${p}cliente_id`, ACUDIENTE),
  `${p}curso_id.*`,
  `${p}pagos.*`
];
const CAMPOS_CUENTAS = ['*', ...bloque(''), 'id_inscripcion.*', ...bloque('id_inscripcion.')].join(',');

@Injectable({
  providedIn: 'root'
})
export class SchoolWithPaymentsService {
  private apiUrl: string = environment.accountsReceivable;

  constructor(private http: HttpClient, private archivadas: EdicionesArchivadasService) {}

  private buildAccountsWithPaymentsParams(
    page: number,
    limit: number,
    searchTerm?: string,
    yearFilter?: string,
    sortByInscription: boolean = false,
    schoolId?: string,
    onlyWithSaldo: boolean = false,
    editionFilter?: string,
    onlyActivePrograms: boolean = false
  ): any {
    const params: any = {
      fields: CAMPOS_CUENTAS,
      page: page.toString(),
      limit: limit.toString(),
      meta: 'total_count,filter_count',
      // Filtrar solo cuentas de curso (no inscripción)
      'filter[es_inscripcion][_eq]': 'FALSE',
      // Las cuentas archivadas (estudiante o edición archivada) no se muestran en los listados activos
      'filter[fecha_archivado][_null]': 'true',
      // Las cuentas cuyos fondos se trasladaron a otra cuenta tampoco (el estudiante quedó inscrito en la cuenta destino)
      'filter[estado][_neq]': 'FONDOS TRASLADADOS'
    };

    if (schoolId && schoolId.trim()) {
      params['filter[estudiante_id][colegio_id][_eq]'] = schoolId.trim();
    }

    // Ordenamiento por fecha de inscripción (más reciente primero)
    if (sortByInscription) {
      params['sort'] = '-fecha_inscripcion';
    }

    let andIndex = 0;

    if (onlyWithSaldo) {
      params[`filter[_and][${andIndex}][_or][0][saldo][_gt]`] = '0';
      params[`filter[_and][${andIndex}][_or][1][id_inscripcion][saldo][_gt]`] = '0';
      andIndex++;
    }

    // Solo programas que no han finalizado: fecha de finalización hoy o después, o sin fecha
    if (onlyActivePrograms) {
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      params[`filter[_and][${andIndex}][_or][0][fecha_finalizacion][_gte]`] = today;
      params[`filter[_and][${andIndex}][_or][1][fecha_finalizacion][_null]`] = 'true';
      andIndex++;
    }

    // Si hay filtro por año, filtrar por fecha_inscripcion (cuenta) o fecha_inscripcion (inscripción)
    if (yearFilter && yearFilter.trim()) {
      const year = yearFilter.trim();
      params[`filter[_and][${andIndex}][_or][0][fecha_inscripcion][_gte]`] = `${year}-01-01`;
      params[`filter[_and][${andIndex}][_or][0][fecha_inscripcion][_lt]`] = `${parseInt(year) + 1}-01-01`;
      params[`filter[_and][${andIndex}][_or][1][id_inscripcion][fecha_inscripcion][_gte]`] = `${year}-01-01`;
      params[`filter[_and][${andIndex}][_or][1][id_inscripcion][fecha_inscripcion][_lt]`] = `${parseInt(year) + 1}-01-01`;
      andIndex++;
    }

    // Si hay filtro por número de edición, filtrar por edicion_programa (cuenta) o edicion_programa (inscripción)
    if (editionFilter && editionFilter.trim()) {
      const edition = editionFilter.trim();
      params[`filter[_and][${andIndex}][_or][0][edicion_programa][_eq]`] = edition;
      params[`filter[_and][${andIndex}][_or][1][id_inscripcion][edicion_programa][_eq]`] = edition;
      // Un número solo también busca esa edición en cualquier año (2026-1, 2027-1…)
      if (/^\d+$/.test(edition)) {
        params[`filter[_and][${andIndex}][_or][2][edicion_programa][_ends_with]`] = `-${edition}`;
        params[`filter[_and][${andIndex}][_or][3][id_inscripcion][edicion_programa][_ends_with]`] = `-${edition}`;
      }
      andIndex++;
    }

    // Si hay término de búsqueda, agregarlo a los parámetros
    if (searchTerm && searchTerm.trim()) {
      const term = searchTerm.trim();
      params[`filter[_and][${andIndex}][_or][0][estudiante_id][nombre][_icontains]`] = term;
      params[`filter[_and][${andIndex}][_or][1][estudiante_id][colegio_id][nombre][_icontains]`] = term;
      params[`filter[_and][${andIndex}][_or][2][cliente_id][nombre][_icontains]`] = term;
      params[`filter[_and][${andIndex}][_or][3][curso_id][nombre][_icontains]`] = term;
      params[`filter[_and][${andIndex}][_or][4][id_inscripcion][estudiante_id][nombre][_icontains]`] = term;
      params[`filter[_and][${andIndex}][_or][5][id_inscripcion][estudiante_id][colegio_id][nombre][_icontains]`] = term;
      params[`filter[_and][${andIndex}][_or][6][id_inscripcion][cliente_id][nombre][_icontains]`] = term;
      params[`filter[_and][${andIndex}][_or][7][id_inscripcion][curso_id][nombre][_icontains]`] = term;
    }

    return params;
  }

  private fetchAccountsWithPaymentsPage(
    page: number,
    limit: number,
    searchTerm?: string,
    yearFilter?: string,
    sortByInscription: boolean = false,
    schoolId?: string,
    onlyWithSaldo: boolean = false,
    editionFilter?: string,
    onlyActivePrograms: boolean = false
  ): Observable<ResponseAPI<AccountReceivable[]>> {
    const params = this.buildAccountsWithPaymentsParams(page, limit, searchTerm, yearFilter, sortByInscription, schoolId, onlyWithSaldo, editionFilter, onlyActivePrograms);
    return this.http.get<ResponseAPI<AccountReceivable[]>>(this.apiUrl, { params }).pipe(
      map(response => {
        // Los datos ya vienen filtrados desde Directus, solo necesitamos mapearlos
        return {
          ...response,
          data: response.data
        };
      })
    );
  }

  getAccountsWithPayments(
    page: number = 1,
    limit: number = 1000,
    searchTerm?: string,
    yearFilter?: string,
    sortByInscription: boolean = false,
    onlyWithSaldo: boolean = false,
    editionFilter?: string
  ): Observable<ResponseAPI<AccountReceivable[]>> {
    // Los estudiantes de ediciones archivadas no aparecen en los listados activos
    return this.fetchAccountsWithPaymentsPage(page, limit, searchTerm, yearFilter, sortByInscription, undefined, onlyWithSaldo, editionFilter).pipe(this.archivadas.sinArchivadas());
  }

  getAccountsWithPaymentsAll(
    searchTerm?: string,
    yearFilter?: string,
    sortByInscription: boolean = false,
    onlyWithSaldo: boolean = false,
    editionFilter?: string
  ): Observable<ResponseAPI<AccountReceivable[]>> {
    return this.getAccountsWithPaymentsAllCompleto(searchTerm, yearFilter, sortByInscription, onlyWithSaldo, editionFilter).pipe(this.archivadas.sinArchivadas());
  }

  private getAccountsWithPaymentsAllCompleto(
    searchTerm?: string,
    yearFilter?: string,
    sortByInscription: boolean = false,
    onlyWithSaldo: boolean = false,
    editionFilter?: string
  ): Observable<ResponseAPI<AccountReceivable[]>> {
    const pageSize = 500;
    let page = 1;
    let fetched = 0;
    let total: number | undefined;

    return defer(() => this.fetchAccountsWithPaymentsPage(page, pageSize, searchTerm, yearFilter, sortByInscription, undefined, onlyWithSaldo, editionFilter)).pipe(
      tap((resp) => {
        fetched += (resp?.data || []).length;
        const metaTotal = resp?.meta?.filter_count ?? resp?.meta?.total_count;
        if (typeof metaTotal === 'number' && Number.isFinite(metaTotal)) {
          total = metaTotal;
        }
      }),
      expand((resp) => {
        const lastLen = (resp?.data || []).length;
        const shouldContinue =
          lastLen > 0 && (typeof total !== 'number' || fetched < total);
        if (!shouldContinue) return EMPTY;
        page += 1;
        return this.fetchAccountsWithPaymentsPage(page, pageSize, searchTerm, yearFilter, sortByInscription, undefined, onlyWithSaldo, editionFilter).pipe(
          tap((nextResp) => {
            fetched += (nextResp?.data || []).length;
            const metaTotal = nextResp?.meta?.filter_count ?? nextResp?.meta?.total_count;
            if (typeof metaTotal === 'number' && Number.isFinite(metaTotal)) {
              total = metaTotal;
            }
          })
        );
      }),
      reduce(
        (acc, resp) => {
          acc.data.push(...(resp?.data || []));
          if (!acc.status && resp?.status) acc.status = resp.status;
          if (!acc.message && resp?.message) acc.message = resp.message;
          if (resp?.meta) acc.meta = resp.meta;
          return acc;
        },
        { data: [] as AccountReceivable[], status: undefined as any, message: '' as string, meta: undefined as any }
      ),
      map((acc) => ({
        status: acc.status || 'SUCCESS',
        message: acc.message || '',
        data: acc.data,
        meta: {
          total_count: total ?? acc.data.length,
          filter_count: total ?? acc.data.length
        }
      }))
    );
  }


  getAccountsWithPaymentsBySchool(
    schoolId: string,
    page: number = 1,
    limit: number = 1000,
    yearFilter?: string,
    sortByInscription: boolean = false,
    onlyWithSaldo: boolean = false,
    editionFilter?: string,
    onlyActivePrograms: boolean = false
  ): Observable<ResponseAPI<AccountReceivable[]>> {
    return this.fetchAccountsWithPaymentsPage(page, limit, undefined, yearFilter, sortByInscription, schoolId, onlyWithSaldo, editionFilter, onlyActivePrograms).pipe(this.archivadas.sinArchivadas());
  }

  getAccountsWithPaymentsBySchoolAll(
    schoolId: string,
    searchTerm?: string,
    yearFilter?: string,
    sortByInscription: boolean = false,
    onlyWithSaldo: boolean = false,
    editionFilter?: string,
    onlyActivePrograms: boolean = false
  ): Observable<ResponseAPI<AccountReceivable[]>> {
    return this.getAccountsWithPaymentsBySchoolAllCompleto(schoolId, searchTerm, yearFilter, sortByInscription, onlyWithSaldo, editionFilter, onlyActivePrograms).pipe(this.archivadas.sinArchivadas());
  }

  private getAccountsWithPaymentsBySchoolAllCompleto(
    schoolId: string,
    searchTerm?: string,
    yearFilter?: string,
    sortByInscription: boolean = false,
    onlyWithSaldo: boolean = false,
    editionFilter?: string,
    onlyActivePrograms: boolean = false
  ): Observable<ResponseAPI<AccountReceivable[]>> {
    const pageSize = 500;
    let page = 1;
    let fetched = 0;
    let total: number | undefined;

    return defer(() => this.fetchAccountsWithPaymentsPage(page, pageSize, searchTerm, yearFilter, sortByInscription, schoolId, onlyWithSaldo, editionFilter, onlyActivePrograms)).pipe(
      tap((resp) => {
        fetched += (resp?.data || []).length;
        const metaTotal = resp?.meta?.filter_count ?? resp?.meta?.total_count;
        if (typeof metaTotal === 'number' && Number.isFinite(metaTotal)) {
          total = metaTotal;
        }
      }),
      expand((resp) => {
        const lastLen = (resp?.data || []).length;
        const shouldContinue =
          lastLen > 0 && (typeof total !== 'number' || fetched < total);
        if (!shouldContinue) return EMPTY;
        page += 1;
        return this.fetchAccountsWithPaymentsPage(page, pageSize, searchTerm, yearFilter, sortByInscription, schoolId, onlyWithSaldo, editionFilter, onlyActivePrograms).pipe(
          tap((nextResp) => {
            fetched += (nextResp?.data || []).length;
            const metaTotal = nextResp?.meta?.filter_count ?? nextResp?.meta?.total_count;
            if (typeof metaTotal === 'number' && Number.isFinite(metaTotal)) {
              total = metaTotal;
            }
          })
        );
      }),
      reduce(
        (acc, resp) => {
          acc.data.push(...(resp?.data || []));
          if (!acc.status && resp?.status) acc.status = resp.status;
          if (!acc.message && resp?.message) acc.message = resp.message;
          if (resp?.meta) acc.meta = resp.meta;
          return acc;
        },
        { data: [] as AccountReceivable[], status: undefined as any, message: '' as string, meta: undefined as any }
      ),
      map((acc) => ({
        status: acc.status || 'SUCCESS',
        message: acc.message || '',
        data: acc.data,
        meta: {
          total_count: total ?? acc.data.length,
          filter_count: total ?? acc.data.length
        }
      }))
    );
  }
}
