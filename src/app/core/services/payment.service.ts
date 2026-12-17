import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ResponseAPI } from '../models/ResponseAPI';
import { PaymentModel } from '../models/AccountReceivable';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class PaymentService {
  private apiUrl: string = environment.payment;
  private manualPayment: string = environment.manual_payment;
  private total: string =  environment.total_payment;
  private recordatorioPagi: string = environment.recordatorio_pagi;
  private pagoAgrupadoUrl: string = environment.pago_agrupado;

  constructor(private http: HttpClient) {}

  /**
   * Pagos que comparten número de transacción (pago compartido entre varias cuentas, p. ej. «Pagar
   * varias cuentas» con Wompi). Solo lectura; trae la cuenta, el estudiante y el programa de cada uno.
   */
  pagosPorTransaccion(numeros: string[]): Observable<ResponseAPI<any[]>> {
    const params: any = {
      'filter[numero_transaccion][_in]': numeros.join(','),
      'filter[estado][_neq]': 'TRASLADADO',
      fields: 'id,valor,estado,metodo_pago,fecha_pago,numero_transaccion,cuenta_cobrar_id.id,cuenta_cobrar_id.es_inscripcion,cuenta_cobrar_id.estudiante_id.nombre,cuenta_cobrar_id.estudiante_id.apellido,cuenta_cobrar_id.curso_id.nombre',
      limit: '200'
    };
    return this.http.get<ResponseAPI<any[]>>(this.apiUrl, { params });
  }

  /** Métodos de pago registrados, con cuántos pagos tiene cada uno. */
  getMetodosPago(): Observable<{ metodo: string; total: number }[]> {
    const params = { 'aggregate[count]': '*', 'groupBy[]': 'metodo_pago', limit: '-1' };
    return this.http.get<ResponseAPI<any[]>>(this.apiUrl, { params }).pipe(
      map(r => (r.data || [])
        .filter(x => x.metodo_pago)
        .map(x => ({ metodo: String(x.metodo_pago), total: Number(x.count) || 0 })))
    );
  }

  getPayments(page: number = 1, limit: number = 10, searchTerm?: string, startDate?: string, endDate?: string, metodos?: string[]): Observable<ResponseAPI<PaymentModel[]>> {
    let params: any = {
      page: page.toString(),
      limit: limit.toString(),
      meta: 'total_count,filter_count',
      fields: '*,responsable.*'
    };
    if (searchTerm && searchTerm.trim()) {
      params['filter[_or][0][pagador][_icontains]'] = searchTerm;
      params['filter[_or][1][numero_transaccion][_icontains]'] = searchTerm;
      params['filter[_or][2][estado][_icontains]'] = searchTerm;
    }
    if (startDate) {
      params['filter[fecha_pago][_gte]'] = startDate + 'T00:00:00';
    }
    if (endDate) {
      params['filter[fecha_pago][_lte]'] = endDate + 'T23:59:59';
    }
    if (metodos && metodos.length) {
      params['filter[metodo_pago][_in]'] = metodos.join(',');
    }
    params['sort'] = '-fecha_pago';

    return this.http.get<ResponseAPI<PaymentModel[]>>(this.apiUrl, { params });
  }

  getPaymentsByAccountId(accountId: string): Observable<ResponseAPI<PaymentModel[]>> {
    const params = {
      'filter[cuenta_cobrar_id][_eq]': accountId,
      'fields': '*,responsable.*'
    };
    return this.http.get<ResponseAPI<PaymentModel[]>>(this.apiUrl, { params });
  }

  createPayment(payment: PaymentModel ): Observable<ResponseAPI<PaymentModel>> {
    return this.http.post<ResponseAPI<PaymentModel>>(this.manualPayment, payment);
  }

  deletePayment(id: string): Observable<ResponseAPI<any>> {
    return this.http.delete<ResponseAPI<any>>(`${this.apiUrl}/${id}`);
  }

  uploadFile(formData: FormData): Observable<ResponseAPI<any>> {
    return this.http.post<ResponseAPI<any>>(environment.files, formData);
  }

  getDirectusUrl(): string {
    return 'https://api.appthinkingmind.com';
  }

  getPaymentByTransactionNumber(transactionNumber: string): Observable<ResponseAPI<PaymentModel[]>> {
    const params = {
      'filter[numero_transaccion][_eq]': transactionNumber,
      'fields': '*,cuenta_cobrar_id.*,cuenta_cobrar_id.curso_id.*'
    };
    return this.http.get<ResponseAPI<PaymentModel[]>>(this.apiUrl, { params });
  }

  totalPayment(): Observable<ResponseAPI<any>> {
    return this.http.get<ResponseAPI<any>>(this.total);
  }

  recordatorioPago(payload: any): Observable<any> {
    return this.http.post<any>(this.recordatorioPagi, payload);
  }

  /** Cuentas pendientes de un acudiente que pueden pagarse juntas en un solo pago Wompi. */
  consultarPagoAgrupado(clienteId: string): Observable<any> {
    return this.http.post<any>(this.pagoAgrupadoUrl, { accion: 'consultar', cliente_id: clienteId });
  }

  /** Crea el pago agrupado con el valor que va a cada cuenta; devuelve su id para la referencia de Wompi. */
  crearPagoAgrupado(clienteId: string, cuentas: { id: string; valor: number }[]): Observable<any> {
    return this.http.post<any>(this.pagoAgrupadoUrl, { accion: 'crear', cliente_id: clienteId, cuentas });
  }
}
