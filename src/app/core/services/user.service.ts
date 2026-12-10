import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { ResponseAPI } from '../models/ResponseAPI';
import {User} from '../models/User';
import {environment} from '../../../environments/environment';
import { switchMap } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class UserService {
  apiUrl = environment.users;

  constructor(private http: HttpClient) {}

  getUsersByRole(roleId: string, searchTerm?: string, page?: number, limit?: number): Observable<ResponseAPI<User[]>> {
    let params: any = {
      'filter[role][_eq]': roleId,
      'fields': 'id,first_name,last_name,email,role,celular,colegio_id.*,creditos,nivel_id,programa_ayo_id'
    };

    if (searchTerm) {
      params['search'] = searchTerm;
    }

    if (page && limit) {
      params['page'] = page.toString();
      params['limit'] = limit.toString();
      params['meta'] = 'filter_count';
    }

    return this.http.get<ResponseAPI<User[]>>(this.apiUrl, { params });
  }

  getUsersCountByRole(roleId: string): Observable<ResponseAPI<User[]>> {
    const params: any = {
      'filter[role][_eq]': roleId,
      'fields': 'id',
      'limit': '1',
      'meta': 'total_count,filter_count'
    };
    return this.http.get<ResponseAPI<User[]>>(this.apiUrl, { params });
  }

  getStudentsWithoutProgramaAyo(idioma?: string): Observable<ResponseAPI<User[]>> {
    const roleId = 'ca8ffc29-c040-439f-8017-0dcb141f0fd3';
    const params: any = {
      'filter[role][_eq]': roleId,
      'filter[programa_ayo_id][_null]': true,
      'fields': 'id,first_name,last_name,email,role,celular,colegio_id.*,nivel_id.*,asistencia_id.*,programa_ayo_id'
    };

    if (idioma) {
      params['filter[nivel_id][idioma][_eq]'] = idioma;
    }

    return this.http.get<ResponseAPI<User[]>>(this.apiUrl, { params });
  }

  getStudentsWithoutProgramaAyoCount(idioma?: string): Observable<ResponseAPI<User[]>> {
    const roleId = 'ca8ffc29-c040-439f-8017-0dcb141f0fd3';
    const params: any = {
      'filter[role][_eq]': roleId,
      'filter[programa_ayo_id][_null]': true,
      'fields': 'id',
      'limit': '1',
      'meta': 'filter_count'
    };

    if (idioma) {
      params['filter[nivel_id][idioma][_eq]'] = idioma;
    }

    return this.http.get<ResponseAPI<User[]>>(this.apiUrl, { params });
  }

  getStudentsWithAttendance(filters: { search?: string, level?: string, subcategory?: string, idioma?: string } = {}): Observable<ResponseAPI<User[]>> {
    let params: any = {
      'filter[role][_eq]': 'ca8ffc29-c040-439f-8017-0dcb141f0fd3', // Roles.STUDENT
      'fields': '*,asistencia_id.*,nivel_id.*,creditos'
    };

    if (filters.search) {
      params['search'] = filters.search;
    }

    if (filters.level) {
      params['filter[nivel_id][nivel][_eq]'] = filters.level;
    }

    if (filters.subcategory) {
      params['filter[nivel_id][subcategoria][_eq]'] = filters.subcategory;
    }

    if (filters.idioma) {
      params['filter[nivel_id][idioma][_eq]'] = filters.idioma;
    }

    return this.http.get<ResponseAPI<User[]>>(this.apiUrl, { params });
  }

  createUser(user: Partial<User>): Observable<ResponseAPI<User>> {
    return this.http.post<ResponseAPI<User>>(this.apiUrl, user);
  }

  updateUser(id: string, user: Partial<User>): Observable<ResponseAPI<User>> {
    return this.http.patch<ResponseAPI<User>>(`${this.apiUrl}/${id}`, user);
  }

  updateUsers(users: Partial<User>[]): Observable<ResponseAPI<User[]>> {
    return this.http.patch<ResponseAPI<User[]>>(this.apiUrl, users);
  }

  deleteUser(id: string): Observable<ResponseAPI<any>> {
    return this.http.delete<ResponseAPI<any>>(`${this.apiUrl}/${id}`);
  }

  getAllUsers(): Observable<ResponseAPI<User[]>> {
    const params = {
      'fields': 'id,first_name,last_name,email,role,celular,colegio_id.*'
    };
    return this.http.get<ResponseAPI<User[]>>(this.apiUrl, { params });
  }

  getUsersByDocument(tipoDocumento: string, numeroDocumento: string): Observable<ResponseAPI<User[]>> {
    const params = {
      'filter[tipo_documento][_eq]': tipoDocumento,
      'filter[numero_documento][_eq]': numeroDocumento,
      'fields': '*'
    };
    return this.http.get<ResponseAPI<User[]>>(this.apiUrl, { params });
  }

  updateUserByDocument(tipoDocumento: string, numeroDocumento: string, user: Partial<User> & Record<string, any>): Observable<ResponseAPI<User>> {
    return this.getUsersByDocument(tipoDocumento, numeroDocumento).pipe(
      switchMap((response) => {
        const found = response?.data?.[0] as any;
        const id = found?.id;
        if (!id) {
          return throwError(() => new Error('No se encontró el usuario con ese tipo y número de documento.'));
        }
        return this.updateUser(id, user);
      })
    );
  }

  getUsersByMultipleDocuments(documents: {tipo: string, numero: string}[]): Observable<ResponseAPI<User[]>> {
    let params: any = {
      'fields': '*,asistencia_id.*',
      'limit': '-1'
    };

    documents.forEach((doc, index) => {
      params[`filter[_or][${index}][_and][0][tipo_documento][_eq]`] = doc.tipo;
      params[`filter[_or][${index}][_and][1][numero_documento][_eq]`] = doc.numero;
    });

    return this.http.get<ResponseAPI<User[]>>(this.apiUrl, { params });
  }

  getUserById(id: string, fields: string = '*'): Observable<ResponseAPI<User>> {
    const params: any = { fields };
    return this.http.get<ResponseAPI<User>>(`${this.apiUrl}/${id}`, { params });
  }

  /** Campos de la cuenta bancaria de los colaboradores de AYO (en directus_users). */
  static readonly CAMPOS_BANCARIOS = 'id,banco,tipo_cuenta_bancaria,numero_cuenta_bancaria';

  /**
   * Cuenta bancaria de uno o varios usuarios. Va en una consulta aparte porque no todos los
   * roles pueden leer estos campos: si se pidieran junto al resto, Directus rechazaría toda la consulta.
   */
  getDatosBancarios(ids: string[]): Observable<ResponseAPI<User[]>> {
    const params: any = {
      'filter[id][_in]': ids.join(','),
      'fields': UserService.CAMPOS_BANCARIOS,
      'limit': -1
    };
    return this.http.get<ResponseAPI<User[]>>(this.apiUrl, { params });
  }
}
