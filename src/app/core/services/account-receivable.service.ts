import {Injectable} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable, of} from 'rxjs';
import {catchError, map, switchMap} from 'rxjs/operators';
import {ResponseAPI} from '../models/ResponseAPI';
import {environment} from '../../../environments/environment';
import {
  AccountReceivable,
  PaymentReceivable,
  PaymentModel,
  TotalAccounts,
   ReturnAccount
} from '../models/AccountReceivable';
import { Course } from '../models/Course';

@Injectable({
  providedIn: 'root'
})
export class AccountReceivableService {
  private apiUrl: string = environment.accountsReceivable;
  private apiCourse: string = environment.courses;
  private apiUrlTotalAccounts = environment.total_accounts
  private apiUrlPaymentReceivable = environment.payment_record;
  private apiUrlPaymentRecordAyo = environment.payment_record_ayo;
  private apiUrlReturn = environment.return;
  private apiUrlNewAccountAyo = environment.new_account_ayo;
  private apiUrlListSchool = environment.list_student_school;

  constructor(private http: HttpClient) {
  }


  getAccountById(id: string, fields?: string): Observable<ResponseAPI<AccountReceivable>> {
    const defaultFields = '*,cliente_id.*,estudiante_id.*,estudiante_id.colegio_id.*,pagos.*,pagos.responsable.*,pagos.observaciones.,curso_id.*';
    const fieldsToUse = fields || defaultFields;
    return this.http.get<ResponseAPI<any>>(`${this.apiUrl}/${id}?fields=${fieldsToUse}`).pipe(
      map(response => {
        if (!response || !response.data) {
          return { ...response, data: null as any };
        }
        return {
          ...response,
          data: this.mapToAccountReceivable(response.data)
        };
      })
    );
  }

  createAccountReceivable(accountReceivable: any): Observable<ResponseAPI<any>> {
    return this.http.post<ResponseAPI<any>>(this.apiUrl, accountReceivable);
  }

  createPaymentRecordAyo(data: any): Observable<any> {
    return this.http.post(this.apiUrlPaymentRecordAyo, data);
  }

  newAccountAyo(tipo_documento: string[], numero_documento: string[]): Observable<any> {
    return this.http.post(this.apiUrlNewAccountAyo, { tipo_documento, numero_documento });
  }

  getAllAccountsReceivable(page: number = 1, limit: number = 10, searchTerm?: string): Observable<ResponseAPI<AccountReceivable[]>> {
    let params: any = {
      page: page.toString(),
      limit: limit.toString(),
      meta: 'filter_count'
    };

    // Filtro por término de búsqueda si se proporciona
    if (searchTerm) {
      const searchTerms = searchTerm.trim().split(/\s+/);

      if (searchTerms.length === 1) {
        // Búsqueda de una sola palabra - usar OR entre campos
        const term = searchTerms[0];
        params['filter[_or][0][cliente_id][nombre][_icontains]'] = term;
        params['filter[_or][1][cliente_id][apellido][_icontains]'] = term;
        params['filter[_or][2][cliente_id][numero_documento][_icontains]'] = term;
        params['filter[_or][3][estudiante_id][nombre][_icontains]'] = term;
        params['filter[_or][4][estudiante_id][apellido][_icontains]'] = term;
      } else {
        // Búsqueda de múltiples palabras - cada palabra debe estar presente
        searchTerms.forEach((term: string, index: number) => {
          if (term.length > 0) {
            // Cada término debe aparecer en al menos uno de los campos (OR entre campos, AND entre términos)
            params[`filter[_and][${index}][_or][0][cliente_id][nombre][_icontains]`] = term;
            params[`filter[_and][${index}][_or][1][cliente_id][apellido][_icontains]`] = term;
            params[`filter[_and][${index}][_or][2][cliente_id][numero_documento][_icontains]`] = term;
            params[`filter[_and][${index}][_or][3][estudiante_id][nombre][_icontains]`] = term;
            params[`filter[_and][${index}][_or][4][estudiante_id][apellido][_icontains]`] = term;
          }
        });
      }
    }

    const queryString = new URLSearchParams(params).toString();
    const url = this.apiUrl + '?fields=*,cliente_id.*,estudiante_id.*,estudiante_id.colegio_id.*, estudiante_id.colegio_id.rector_id.*,curso_id.*,id_inscripcion.*,id_inscripcion.curso_id.*,pagos.*,pagos.responsable.*, comprobante.*&' + queryString;

    return this.http.get<ResponseAPI<AccountReceivable[]>>(url).pipe(
      map(response => ({
        ...response,
        data: response.data.map(item => this.mapToAccountReceivable(item))
      }))
    );
  }

  getAccountsByDocument(tipoDocumento: string, numeroDocumento: string): Observable<ResponseAPI<AccountReceivable[]>> {
    const params: any = {
      'filter[es_programa_ayo][_eq]': true,
      'filter[estado][_eq]': "PAGADA",
      'filter[estudiante_id][tipo_documento][_eq]': tipoDocumento,
      'filter[estudiante_id][numero_documento][_eq]': numeroDocumento,
      'filter[programa_ayo_id][_nnull]': true,
      'fields': '*,programa_ayo_id.*,programa_ayo_id.img.*,programa_ayo_id.id_nivel.*,programa_ayo_id.id_reuniones_meet.*,programa_ayo_id.id_reuniones_meet.id_docente.*,cliente_id.*,estudiante_id.*,estudiante_id.colegio_id.*,estudiante_id.colegio_id.rector_id.*,curso_id.*,pagos.*,pagos.responsable.*,comprobante.*'
    };
    return this.http.get<ResponseAPI<AccountReceivable[]>>(this.apiUrl, { params })
  }

  getFilteredAccountsReceivable(filterParams: any): Observable<ResponseAPI<AccountReceivable[]>> {
    let params: any = {
      page: filterParams.page?.toString() || '1',
      limit: filterParams.limit?.toString() || '10',
      meta: 'total_count,filter_count'
    };

    if (filterParams.sort) {
      params['sort'] = filterParams.sort;
    }

    // Filtro por búsqueda general (nombre, apellido, documento)
    let nextAndIndex = 0;
    if (filterParams.search) {
      const searchTerms = filterParams.search.trim().split(/\s+/);

      if (searchTerms.length === 1) {
        // Búsqueda de una sola palabra - usar OR entre campos
        const term = searchTerms[0];
        params['filter[_or][0][cliente_id][nombre][_icontains]'] = term;
        params['filter[_or][1][cliente_id][apellido][_icontains]'] = term;
        params['filter[_or][2][cliente_id][numero_documento][_icontains]'] = term;
        params['filter[_or][3][estudiante_id][nombre][_icontains]'] = term;
        params['filter[_or][4][estudiante_id][apellido][_icontains]'] = term;
      } else {
        // Búsqueda de múltiples palabras - cada palabra debe estar presente
        searchTerms.forEach((term: string, index: number) => {
          if (term.length > 0) {
            // Cada término debe aparecer en al menos uno de los campos (OR entre campos, AND entre términos)
            params[`filter[_and][${index}][_or][0][cliente_id][nombre][_icontains]`] = term;
            params[`filter[_and][${index}][_or][1][cliente_id][apellido][_icontains]`] = term;
            params[`filter[_and][${index}][_or][2][cliente_id][numero_documento][_icontains]`] = term;
            params[`filter[_and][${index}][_or][3][estudiante_id][nombre][_icontains]`] = term;
            params[`filter[_and][${index}][_or][4][estudiante_id][apellido][_icontains]`] = term;
            nextAndIndex = index + 1;
          }
        });
      }
    }

    // Filtro por colegio (nombre)
    if (filterParams.colegio) {
      params['filter[estudiante_id][colegio_id][nombre][_icontains]'] = filterParams.colegio;
    }

    // Filtro por colegio (ID)
    if (filterParams.colegio_id) {
      params['filter[estudiante_id][colegio_id][id][_eq]'] = filterParams.colegio_id;
    }

    // Filtro por programa (ID del curso)
    if (filterParams.programa_id) {
      params[`filter[_and][${nextAndIndex}][_or][0][curso_id][id][_eq]`] = filterParams.programa_id;
      params[`filter[_and][${nextAndIndex}][_or][1][id_inscripcion][curso_id][id][_eq]`] = filterParams.programa_id;
      nextAndIndex++;
    }

    // Filtro por edición del programa («sin-edicion» = cuentas sin edición)
    if (filterParams.edicion) {
      if (filterParams.edicion === 'sin-edicion') {
        params['filter[edicion_programa][_null]'] = 'true';
      } else {
        params['filter[edicion_programa][_eq]'] = filterParams.edicion;
      }
    }

    // Filtro por fecha de finalización
    if (filterParams.fecha_finalizacion) {
      params['filter[fecha_finalizacion][_eq]'] = filterParams.fecha_finalizacion;
    }

    const fechaCreacionDesde = filterParams.fecha_creacion_desde || filterParams.fechaCreacionDesde;
    const fechaCreacionHasta = filterParams.fecha_creacion_hasta || filterParams.fechaCreacionHasta;
    if (fechaCreacionDesde) {
      params['filter[fecha_creacion][_gte]'] = `${fechaCreacionDesde}T00:00:00`;
    }
    if (fechaCreacionHasta) {
      params['filter[fecha_creacion][_lte]'] = `${fechaCreacionHasta}T23:59:59`;
    }

    // Filtro por estado
    if (filterParams.estado) {
      if (filterParams.estado === 'ABONADO') {
        params[`filter[_and][${nextAndIndex}][saldo][_gt]`] = '0';
        nextAndIndex++;
      } else if (filterParams.estado === 'SALDO_0') {
        // Incluir saldo menor o igual a 0 y saldo nulo
        // Usamos nextAndIndex para evitar conflictos con los índices de búsqueda múltiple
        params[`filter[_and][${nextAndIndex}][_or][0][saldo][_lte]`] = '0';
        params[`filter[_and][${nextAndIndex}][_or][1][saldo][_null]`] = 'true';
        nextAndIndex++;
      } else {
        params['filter[estado][_eq]'] = filterParams.estado;
      }
    }

    // Filtro por es_programa_ayo
    if (filterParams.es_programa_ayo !== undefined) {
      params['filter[es_programa_ayo][_eq]'] = filterParams.es_programa_ayo;
    }

    const queryString = new URLSearchParams(params).toString();
    const url = this.apiUrl + '?fields=*,cliente_id.*,estudiante_id.*,estudiante_id.colegio_id.*, estudiante_id.colegio_id.rector_id.*,curso_id.*,id_inscripcion.*,id_inscripcion.curso_id.*,pagos.*,pagos.responsable.*, comprobante.*&' + queryString;

    return this.http.get<ResponseAPI<AccountReceivable[]>>(url).pipe(
      map(response => ({
        ...response,
        data: response.data?.map(item => this.mapToAccountReceivable(item)) || []
      }))
    );
  }

  getCoursesForFilter(searchTerm?: string, page: number = 1, limit: number = 200): Observable<ResponseAPI<Course[]>> {
    const params: any = {
      fields: 'id,nombre,sku',
      page: page.toString(),
      limit: limit.toString(),
      meta: 'filter_count'
    };

    const trimmed = (searchTerm || '').trim();
    if (trimmed) {
      params['filter[_or][0][nombre][_icontains]'] = trimmed;
      params['filter[_or][1][sku][_icontains]'] = trimmed;
    }

    return this.http.get<ResponseAPI<Course[]>>(this.apiCourse, { params });
  }

  searchAccountReceivable(page: number = 1, limit: number = 10, searchTerm?: string, colegioId?: string): Observable<ResponseAPI<AccountReceivable[]>> {
    let params: any = {
      page: page.toString(),
      limit: limit.toString(),
      meta: 'total_count,filter_count'
    };

    // Filtro por colegio si se proporciona
    if (colegioId) {
      params['filter[estudiante_id][colegio_id][id][_eq]'] = colegioId;
    }

    // Filtro por término de búsqueda si se proporciona
    if (searchTerm) {
      const searchTerms = searchTerm.trim().split(/\s+/);

      if (searchTerms.length === 1) {
        // Búsqueda de una sola palabra - usar OR entre campos
        const term = searchTerms[0];
        params['filter[_or][0][cliente_id][nombre][_icontains]'] = term;
        params['filter[_or][1][cliente_id][apellido][_icontains]'] = term;
        params['filter[_or][2][cliente_id][numero_documento][_icontains]'] = term;
        params['filter[_or][3][estudiante_id][nombre][_icontains]'] = term;
        params['filter[_or][4][estudiante_id][apellido][_icontains]'] = term;
      } else {
        // Búsqueda de múltiples palabras - cada palabra debe estar presente
        searchTerms.forEach((term: string, index: number) => {
          if (term.length > 0) {
            // Cada término debe aparecer en al menos uno de los campos (OR entre campos, AND entre términos)
            params[`filter[_and][${index}][_or][0][cliente_id][nombre][_icontains]`] = term;
            params[`filter[_and][${index}][_or][1][cliente_id][apellido][_icontains]`] = term;
            params[`filter[_and][${index}][_or][2][cliente_id][numero_documento][_icontains]`] = term;
            params[`filter[_and][${index}][_or][3][estudiante_id][nombre][_icontains]`] = term;
            params[`filter[_and][${index}][_or][4][estudiante_id][apellido][_icontains]`] = term;
          }
        });
      }
    }

    // Solo cuentas de curso (no inscripción)
    params['filter[es_inscripcion][_eq]'] = 'FALSE';

    const queryString = new URLSearchParams(params).toString();
    const baseFields = '*,id,monto,saldo,estado,fecha_finalizacion,fecha_creacion,es_inscripcion,id_inscripcion.*,cliente_id.*,estudiante_id.*,estudiante_id.colegio_id.*,estudiante_id.colegio_id.rector_id.*,curso_id.*,pagos.*';
    const url = this.apiUrl + `?fields=${baseFields}&` + queryString;

    return this.http.get<ResponseAPI<AccountReceivable[]>>(url).pipe(
      map(response => ({
        ...response,
        data: response.data.map(item => this.mapToAccountReceivable(item))
      }))
    );
  }

  searchAccountReceivableByStatus(status: string): Observable<ResponseAPI<AccountReceivable[]>> {
    const params = {
      'filter[estado][_eq]': status
    };

    const queryString = new URLSearchParams(params).toString();
    const url = this.apiUrl + '?fields=*,cliente_id.*,estudiante_id.*,estudiante_id.colegio_id.*,curso_id.*,pagos.*,pagos.responsable.*, comprobante.*&' + queryString;

    return this.http.get<ResponseAPI<AccountReceivable[]>>(url).pipe(
      map(response => ({
        ...response,
        data: response.data.map(item => this.mapToAccountReceivable(item))
      }))
    );
  }

  searchAccountReceivableByStatusWithPagination(
    status: string,
    page: number = 1,
    limit: number = 10,
    searchTerm?: string,
    colegioId?: string
  ): Observable<ResponseAPI<AccountReceivable[]>> {
    let params: any = {
      page: page.toString(),
      limit: limit.toString(),
      meta: 'total_count,filter_count'
    };

    // Calcular el próximo índice disponible para _and
    let nextAndIndex = 0;

    // Filtro por término de búsqueda si se proporciona (procesar esto primero para reservar índices)
    if (searchTerm) {
      const searchTerms = searchTerm.trim().split(/\s+/);

      if (searchTerms.length === 1) {
        // Búsqueda de una sola palabra - usar OR entre campos
        const term = searchTerms[0];
        params['filter[_or][0][cliente_id][nombre][_icontains]'] = term;
        params['filter[_or][1][cliente_id][apellido][_icontains]'] = term;
        params['filter[_or][2][cliente_id][numero_documento][_icontains]'] = term;
        params['filter[_or][3][estudiante_id][nombre][_icontains]'] = term;
        params['filter[_or][4][estudiante_id][apellido][_icontains]'] = term;
      } else {
        // Búsqueda de múltiples palabras - cada palabra debe estar presente
        searchTerms.forEach((term: string, index: number) => {
          if (term.length > 0) {
            // Cada término debe aparecer en al menos uno de los campos (OR entre campos, AND entre términos)
            params[`filter[_and][${index}][_or][0][cliente_id][nombre][_icontains]`] = term;
            params[`filter[_and][${index}][_or][1][cliente_id][apellido][_icontains]`] = term;
            params[`filter[_and][${index}][_or][2][cliente_id][numero_documento][_icontains]`] = term;
            params[`filter[_and][${index}][_or][3][estudiante_id][nombre][_icontains]`] = term;
            params[`filter[_and][${index}][_or][4][estudiante_id][apellido][_icontains]`] = term;
            nextAndIndex = index + 1;
          }
        });
      }
    }

    // Filtro por estado
    if (status === 'zero') {
      // Usar un índice específico para el grupo OR de saldo para no interferir con otros filtros AND/OR
      // Incluir saldo menor o igual a 0 y saldo nulo
      params[`filter[_and][${nextAndIndex}][_or][0][saldo][_lte]`] = '0';
      params[`filter[_and][${nextAndIndex}][_or][1][saldo][_null]`] = 'true';
      nextAndIndex++;
    } else {
      // Mapear los estados del frontend a los valores de la base de datos
      let dbStatus = status;
      switch (status) {
        case 'pending':
          dbStatus = 'PENDIENTE';
          break;
        case 'paid':
          dbStatus = 'PAGADA';
          break;
        case 'refund':
          dbStatus = 'DEVOLUCION';
          break;
      }
      params['filter[estado][_eq]'] = dbStatus;
    }

    // Filtro por colegio si se proporciona
    if (colegioId) {
      params['filter[estudiante_id][colegio_id][_eq]'] = colegioId;
    }

    const queryString = new URLSearchParams(params).toString();
    const url = this.apiUrl + '?fields=*,cliente_id.*,estudiante_id.*,estudiante_id.colegio_id.*, estudiante_id.colegio_id.rector_id.*,curso_id.*,pagos.*, comprobante.*&' + queryString;

    return this.http.get<ResponseAPI<AccountReceivable[]>>(url).pipe(
      map(response => ({
        ...response,
        data: response.data.map(item => this.mapToAccountReceivable(item))
      }))
    );
  }

  searchAccountReceivableByBalance(balance: number): Observable<ResponseAPI<AccountReceivable[]>> {
    const params = {
      'filter[saldo][_eq]': balance.toString()
    };

    const queryString = new URLSearchParams(params).toString();
    const url = this.apiUrl + '?fields=*,cliente_id.*,estudiante_id.*,estudiante_id.colegio_id.*,curso_id.*,pagos.*, comprobante.*&' + queryString;

    return this.http.get<ResponseAPI<AccountReceivable[]>>(url).pipe(
      map(response => ({
        ...response,
        data: response.data.map(item => this.mapToAccountReceivable(item))
      }))
    );
  }

  private mapToAccountReceivable(item: any): AccountReceivable {
    return {
      id: item.id,
      cliente_id: item.cliente_id, // Preservar el objeto completo
      estudiante_id: item.estudiante_id, // Preservar el objeto completo
      monto: item.monto,
      saldo: item.saldo,
      curso_id: item.curso_id,
      fecha_limite: item.fecha_limite,
      fecha_finalizacion: item.fecha_finalizacion, // Agregar mapeo de fecha_finalizacion
      fecha_creacion: item.fecha_creacion,
      estado: item.estado,
      pin_entregado: item.pin_entregado,
      es_inscripcion: item.es_inscripcion,
      pagos: item.pagos || [],
      descuento: item.descuento || 0, // Mapear el campo descuento
      clientName: (typeof item.cliente_id === 'object' && item.cliente_id !== null)
        ? `${item.cliente_id.nombre} ${item.cliente_id.apellido}`
        : item.clientName,
      clientEmail: (typeof item.cliente_id === 'object' && item.cliente_id !== null)
        ? item.cliente_id.email
        : item.clientEmail,
      clientPhone: (typeof item.cliente_id === 'object' && item.cliente_id !== null)
        ? item.cliente_id.celular
        : item.clientPhone,
      studentName: (typeof item.estudiante_id === 'object' && item.estudiante_id !== null)
        ? `${item.estudiante_id.nombre} ${item.estudiante_id.apellido}`
        : item.studentName,
      schoolName: (typeof item.estudiante_id === 'object' && item.estudiante_id !== null && item.estudiante_id.colegio_id)
        ? item.estudiante_id.colegio_id.nombre
        : item.schoolName,
      createdDate: item.createdDate,
      fecha_inscripcion: item.fecha_inscripcion,
      id_inscripcion: item.id_inscripcion ?? null
    };
  }

  totalAccounts(colegioId?: string): Observable<ResponseAPI<TotalAccounts>> {
    let url = this.apiUrlTotalAccounts;

    if (colegioId) {
      const params = new URLSearchParams({
        'filter[estudiante_id][colegio_id][_eq]': colegioId
      });
      url += '?' + params.toString();
    }

    return this.http.get<ResponseAPI<TotalAccounts>>(url);
  }

  updateAccountReceivable(id: string, accountReceivable: any): Observable<ResponseAPI<any>> {
    const patch$ = this.http.patch<ResponseAPI<any>>(`${this.apiUrl}/${id}`, accountReceivable);
    if (accountReceivable?.estado !== 'PAGADA') return patch$;
    // Si la cuenta quedó pagada, Directus decide si es de segundo/tercer hermano y debe quedar POR VALIDAR
    return patch$.pipe(
      switchMap(res => this.revisarValidacionHermano(id).pipe(map(estado => {
        if (estado === 'POR VALIDAR' && res?.data) res.data.estado = 'POR VALIDAR';
        return res;
      })))
    );
  }

  /** Devuelve 'POR VALIDAR' si la cuenta de hermano quedó pendiente de validación; null en cualquier otro caso. */
  revisarValidacionHermano(id: string): Observable<string | null> {
    return this.http.post<any>(environment.hermanos_decidir, { cuenta_cobrar_id: id }).pipe(
      map(r => (r?.estado === 'POR VALIDAR' ? 'POR VALIDAR' : null)),
      catchError(() => of(null))
    );
  }

  /**
   * Validación de parentesco ya registrada para este estudiante con este acudiente en la MISMA edición
   * (la más reciente). Cada edición es independiente: una validación de otra edición no se reutiliza.
   */
  getValidacionHermano(estudianteId: string, clienteId: string, edicion: string | null): Observable<any | null> {
    const ed = edicion === null || edicion === undefined ? '' : String(edicion).trim();
    const params: any = {
      'filter[estudiante_id][_eq]': estudianteId,
      'filter[cliente_id][_eq]': clienteId,
      ...(ed
        ? { 'filter[cuenta_cobrar_id][edicion_programa][_eq]': ed }
        : { 'filter[cuenta_cobrar_id][edicion_programa][_null]': 'true' }),
      fields: 'id,date_created,documento.id,documento.filename_download,documento.type,user_created.first_name,user_created.last_name,cuenta_cobrar_id',
      sort: '-date_created',
      limit: '1'
    };
    return this.http.get<ResponseAPI<any[]>>(environment.validaciones_hermanos, { params }).pipe(
      map(r => (r?.data && r.data[0]) || null),
      catchError(() => of(null))
    );
  }

  /** Guarda el documento de parentesco y deja la cuenta PAGADA (validada). */
  validarCuentaHermano(cuenta: { id: string; estudianteId: string; clienteId: string }, documentoId: string | null): Observable<any> {
    const registrar$ = documentoId
      ? this.http.post<any>(environment.validaciones_hermanos, {
          estudiante_id: cuenta.estudianteId, cliente_id: cuenta.clienteId, cuenta_cobrar_id: cuenta.id, documento: documentoId
        })
      : of(null);
    return registrar$.pipe(
      switchMap(() => this.http.patch<any>(`${this.apiUrl}/${cuenta.id}`, { estado: 'PAGADA', validacion_hermano: 'VALIDADA' })),
      // Mismo correo de confirmación que reciben las demás inscripciones al quedar pagadas
      switchMap(res => this.http.post<any>(environment.bienvenida, { id_cuenta_cobro: cuenta.id }).pipe(map(() => res), catchError(() => of(res))))
    );
  }

  deleteAccountReceivable(id: string): Observable<ResponseAPI<any>> {
    return this.http.delete<ResponseAPI<any>>(`${this.apiUrl}/${id}`);
  }

  /** Guarda en el cliente que aceptó la Política de Tratamiento de Datos Personales (fecha y versión). */
  registrarAutorizacionDatos(tipoDocumento: string, numeroDocumento: string, version: string): Observable<any> {
    return this.http.post(environment.autorizacion_datos, {
      tipo_documento: String(tipoDocumento || '').trim(),
      numero_documento: String(numeroDocumento || '').trim(),
      version,
      acepta: true
    });
  }

  createAccountRecord(paymentReceivable: PaymentReceivable): Observable<ResponseAPI<any>> {

    return this.http.post<ResponseAPI<any>>(this.apiUrlPaymentReceivable, paymentReceivable);
  }

  //Para el reporte de inscripciones
  getAccountsForReport(startDate?: string, endDate?: string): Observable<ResponseAPI<AccountReceivable[]>> {
    let params: any = {};

    if (startDate && endDate) {
      params['fecha_inicio'] = startDate;
      params['fecha_final'] = endDate;
    }

    return this.http.get<ResponseAPI<any>>(
      this.apiUrlListSchool,
      { params }
    );
  }

  returnAccount(returnAccount: ReturnAccount): Observable<ResponseAPI<any>> {
    return this.http.post<ResponseAPI<any>>(this.apiUrlReturn, returnAccount);
  }
}

/**
 * Los flows de Directus responden 200 aunque una operación falle: en ese caso el cuerpo es el error
 * (p. ej. { code: 'RECORD_NOT_UNIQUE', extensions: { collection, field, value } }) o { errors: [...] }.
 * Devuelve un mensaje para mostrar si la respuesta es un error, o null si no lo es.
 */
export function errorDeFlujo(respuesta: any): string | null {
  const candidatos = [respuesta, respuesta?.data, ...(Array.isArray(respuesta?.errors) ? respuesta.errors : []), ...(Array.isArray(respuesta) ? respuesta : [])];
  const err = candidatos.find((x) => x && typeof x === 'object' && (x.name === 'DirectusError' || (typeof x.code === 'string' && x.extensions) || x.extensions?.code));
  if (!err) return null;
  const codigo = err.code ?? err.extensions?.code;
  const ext = err.extensions ?? {};
  if (codigo === 'RECORD_NOT_UNIQUE') {
    if (ext.collection === 'estudiantes' && ext.field === 'numero_documento') {
      return `Ya existe un estudiante con el documento ${ext.value ?? ''}. Revisa el tipo de documento del estudiante: debe ser el mismo con el que se registró la primera vez.`;
    }
    if (ext.collection === 'clientes' && ext.field === 'numero_documento') {
      return `Ya existe un acudiente con el documento ${ext.value ?? ''}. Revisa el tipo de documento del acudiente: debe ser el mismo con el que se registró la primera vez.`;
    }
    return 'Ese registro ya existe. Revisa los datos e inténtalo de nuevo.';
  }
  return err.message || 'No se pudo completar el registro. Por favor, inténtalo nuevamente.';
}
