import {Injectable} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable} from 'rxjs';
import {ResponseAPI} from '../models/ResponseAPI';
import {Client} from '../models/Clients';
import {environment} from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class ClientService {

  apiCliente: string = environment.clients;
  // Consulta protegida: nombre, celular, correo y dirección llegan ocultos con ***
  apiSearchClientPayment: string = environment.search_cliente_protegido;

  constructor(private http: HttpClient) {
  }

  getAllClients(page: number = 1, limit: number = 15): Observable<ResponseAPI<Client[]>> {
    const params = {
      fields: '*,estudiantes.*,estudiantes.colegio_id.*',
      page: page.toString(),
      limit: limit.toString(),
      meta: 'total_count,filter_count'
    };
    return this.http.get<ResponseAPI<Client[]>>(this.apiCliente, { params });
  }

  getClientById(id: number | string): Observable<ResponseAPI<Client>> {
    const params = { fields: '*,estudiantes.*,estudiantes.colegio_id.*' };
    return this.http.get<ResponseAPI<Client>>(`${this.apiCliente}/${id}`, { params });
  }

  searchClient(searchTerm?: string, page: number = 1, limit: number = 15): Observable<ResponseAPI<Client[]>> {
    if (!searchTerm) {
      return this.getAllClients(page, limit);
    }

    const params: any = {
      fields: '*,estudiantes.*,estudiantes.colegio_id.*',
      'filter[_or][0][nombre][_icontains]': searchTerm,
      'filter[_or][1][apellido][_icontains]': searchTerm,
      'filter[_or][2][numero_documento][_icontains]': searchTerm,
      page: page.toString(),
      limit: limit.toString(),
      meta: 'total_count,filter_count'
    };

    return this.http.get<ResponseAPI<Client[]>>(this.apiCliente, { params });
  }

  searchClientByDocument(documentType: string, documentNumber: string): Observable<ResponseAPI<Client[]>> {
    const params = {
      'filter[tipo_documento][_eq]': documentType,
      'filter[numero_documento][_eq]': documentNumber
    };
    return this.http.get<ResponseAPI<Client[]>>(this.apiCliente, { params });
  }

  /** Clientes con ese número de documento (cualquier tipo), para detectar duplicados al editar. */
  buscarPorNumeroDocumento(numeroDocumento: string): Observable<ResponseAPI<Client[]>> {
    const params = {
      'filter[numero_documento][_eq]': numeroDocumento,
      'fields': 'id,tipo_documento,numero_documento,nombre,apellido',
      'limit': '5'
    };
    return this.http.get<ResponseAPI<Client[]>>(this.apiCliente, { params });
  }

  getClientByStudent(tipoDocumento: string, numeroDocumento: string): Observable<ResponseAPI<Client[]>> {
    const params = {
      tipo_documento: tipoDocumento,
      numero_documento: numeroDocumento
    };
    return this.http.get<ResponseAPI<Client[]>>(environment.getClientByStudent, { params });
  }

  createClient(client: Client): Observable<ResponseAPI<Client>> {
    return this.http.post<ResponseAPI<Client>>(this.apiCliente, client);
  }

  updateClient(id: number, client: Client): Observable<ResponseAPI<Client>> {
    return this.http.patch<ResponseAPI<Client>>(`${this.apiCliente}/${id}`, client);
  }

  deleteClient(id: number | undefined): Observable<ResponseAPI<Client>> {
    return this.http.delete<ResponseAPI<Client>>(`${this.apiCliente}/${id}`);
  }

  searchClientPayment(documentType: string, documentNumber: string, es_programa_ayo?: boolean): Observable<ResponseAPI<Client[]>>{
    const params = {
      'tipo_documento': documentType,
      'numero_documento': documentNumber,
      'es_programa_ayo': es_programa_ayo,
    };
    return this.http.get<ResponseAPI<Client[]>>(this.apiSearchClientPayment , { params });
  }
}
