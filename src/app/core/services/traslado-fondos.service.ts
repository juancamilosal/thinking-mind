import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, firstValueFrom, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AccountReceivable, PaymentModel } from '../models/AccountReceivable';
import { StorageServices } from './storage.services';

/** Cuenta por cobrar a la que se pueden trasladar fondos. */
export interface CuentaDestino {
  id: string;
  monto: number;
  descuento?: number | string | null;
  saldo: number;
  estado: string;
  es_inscripcion?: string;
  edicion_programa?: string | null;
  fecha_inscripcion?: string | null;
  curso?: string;
  estudiante?: string;
  estudianteDoc?: string;
  /** Valor del programa con el descuento aplicado. */
  valorFinal: number;
  /** Lo que le falta por pagar (nunca negativo). */
  pendiente: number;
}

export interface ClienteDestino {
  id: string;
  nombre: string;
  documento: string;
}

/** Cómo quedará la cuenta destino si se le trasladan los pagos. */
export interface ResumenTraslado {
  total: number;
  pagos: number;
  pendienteAntes: number;
  saldoFavor: number;
  quedaPagada: boolean;
}

/** Estado de la cuenta cuando todos sus pagos se trasladaron a otra. */
export const ESTADO_TRASLADADA = 'FONDOS TRASLADADOS';
/** Estado de un pago que se trasladó a otra cuenta. */
export const ESTADO_PAGO_TRASLADADO = 'TRASLADADO';
export const METODO_TRASLADO = 'TRASLADO DE FONDOS';

@Injectable({ providedIn: 'root' })
export class TrasladoFondosService {
  constructor(private http: HttpClient) {}

  /** Valor del programa con el descuento aplicado (mismo cálculo del detalle de la cuenta). */
  static valorFinal(c: { monto: number; descuento?: number | string | null }): number {
    const d = typeof c.descuento === 'string' ? parseFloat(c.descuento) : (c.descuento || 0);
    return d > 0 ? c.monto * (1 - d / 100) : c.monto;
  }

  /** Total abonado: pagos aprobados menos devoluciones. */
  static totalAbonado(pagos: PaymentModel[]): number {
    const suma = (estado: string) => pagos.filter(p => p.estado === estado).reduce((s, p) => s + (Number(p.valor) || 0), 0);
    return suma('PAGADO') - suma('DEVOLUCION');
  }

  static resumen(destino: CuentaDestino, pagos: PaymentModel[]): ResumenTraslado {
    const total = pagos.reduce((s, p) => s + (Number(p.valor) || 0), 0);
    const pagadoDespues = (Number(destino.saldo) || 0) + total;
    return {
      total,
      pagos: pagos.length,
      pendienteAntes: destino.pendiente,
      saldoFavor: Math.max(0, pagadoDespues - destino.valorFinal),
      quedaPagada: pagadoDespues >= destino.valorFinal
    };
  }

  /** Busca al cliente por documento y sus cuentas por cobrar pendientes (sin la cuenta de origen). */
  buscarDestino(tipo: string, numero: string, excluirId: string): Observable<{ cliente: ClienteDestino | null; cuentas: CuentaDestino[] }> {
    return new Observable(sub => {
      (async () => {
        const cli: any = await firstValueFrom(this.http.get(environment.clients, {
          params: {
            'filter[tipo_documento][_eq]': tipo,
            'filter[numero_documento][_eq]': numero.trim(),
            fields: 'id,nombre,apellido,tipo_documento,numero_documento',
            limit: '1'
          }
        }));
        const c = cli?.data?.[0];
        if (!c) { sub.next({ cliente: null, cuentas: [] }); sub.complete(); return; }
        const cliente: ClienteDestino = {
          id: c.id,
          nombre: `${c.nombre || ''} ${c.apellido || ''}`.trim(),
          documento: `${c.tipo_documento || ''} ${c.numero_documento || ''}`.trim()
        };
        const r: any = await firstValueFrom(this.http.get(environment.accountsReceivable, {
          params: {
            'filter[cliente_id][_eq]': c.id,
            'filter[estado][_eq]': 'PENDIENTE',
            'filter[fecha_archivado][_null]': 'true',
            'filter[id][_neq]': excluirId,
            fields: 'id,monto,descuento,saldo,estado,es_inscripcion,edicion_programa,fecha_inscripcion,curso_id.nombre,estudiante_id.nombre,estudiante_id.apellido,estudiante_id.tipo_documento,estudiante_id.numero_documento',
            sort: '-fecha_creacion',
            limit: '-1'
          }
        }));
        const cuentas: CuentaDestino[] = (r?.data || []).map((x: any) => {
          const valorFinal = TrasladoFondosService.valorFinal(x);
          const saldo = Number(x.saldo) || 0;
          return {
            id: x.id, monto: x.monto, descuento: x.descuento, saldo, estado: x.estado,
            es_inscripcion: x.es_inscripcion, edicion_programa: x.edicion_programa, fecha_inscripcion: x.fecha_inscripcion,
            curso: x.curso_id?.nombre || 'Programa',
            estudiante: `${x.estudiante_id?.nombre || ''} ${x.estudiante_id?.apellido || ''}`.trim(),
            estudianteDoc: `${x.estudiante_id?.tipo_documento || ''} ${x.estudiante_id?.numero_documento || ''}`.trim(),
            valorFinal,
            pendiente: Math.max(0, valorFinal - saldo)
          };
        });
        sub.next({ cliente, cuentas }); sub.complete();
      })().catch(e => sub.error(e));
    });
  }

  /**
   * Traslada pagos de la cuenta de origen a la cuenta destino.
   * - En la cuenta destino se crea un pago "TRASLADO DE FONDOS" por cada pago trasladado (misma fecha y valor).
   * - En la cuenta de origen cada pago queda en estado TRASLADADO, con la constancia de a quién, cuándo y quién lo hizo.
   * - Se recalculan el abono y el estado de las dos cuentas. Si a la de origen no le queda ningún pago aprobado,
   *   queda en estado TRASLADADA.
   */
  async trasladar(origen: AccountReceivable, pagos: PaymentModel[], destino: CuentaDestino, clienteDestino: ClienteDestino): Promise<{ estadoOrigen: string; resumen: ResumenTraslado }> {
    const resumen = TrasladoFondosService.resumen(destino, pagos);
    const usuario = StorageServices.getCurrentUser() as any;
    const quien = `${usuario?.first_name || ''} ${usuario?.last_name || ''}`.trim() || usuario?.email || 'Usuario';
    const ahora = new Date();
    const cuando = ahora.toLocaleString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
    const est = (a: any) => a && typeof a === 'object' ? `${a.nombre || ''} ${a.apellido || ''}`.trim() : '';
    const cliOrigen: any = origen.cliente_id;
    const origenTxt = `${est(origen.estudiante_id) || origen.studentName || 'estudiante'} · ${(origen.curso_id as any)?.nombre || 'programa'} (acudiente ${est(cliOrigen)}${cliOrigen?.numero_documento ? ', ' + (cliOrigen.tipo_documento || '') + ' ' + cliOrigen.numero_documento : ''})`;
    const destinoTxt = `${destino.estudiante || 'estudiante'} · ${destino.curso}${destino.edicion_programa ? ' ' + destino.edicion_programa : ''} (acudiente ${clienteDestino.nombre}, ${clienteDestino.documento})`;
    const anexar = (previo: any, nota: string) => (previo && String(previo).trim() ? String(previo).trim() + '\n' : '') + nota;

    for (const p of pagos) {
      const comprobante: any = p.comprobante;
      const nuevo: any = {
        cuenta_cobrar_id: destino.id,
        valor: p.valor,
        fecha_pago: p.fecha_pago,
        metodo_pago: METODO_TRASLADO,
        pagador: p.pagador,
        estado: 'PAGADO',
        comprobante: comprobante && typeof comprobante === 'object' ? comprobante.id : (comprobante || null),
        numero_transaccion: p.numero_transaccion || null,
        valor_neto: p.valor_neto ?? null,
        tarifa: p.tarifa ?? null,
        comision: p.comision ?? null,
        iva: p.iva ?? null,
        retencion_fuente: p.retencion_fuente ?? null,
        responsable: usuario?.id || null,
        observaciones: `Traslado de fondos recibido de la cuenta de ${origenTxt}. Pago original: ${p.metodo_pago || 'N/A'}. Trasladado el ${cuando} por ${quien}.`
      };
      await firstValueFrom(this.http.post(environment.payment, nuevo));
      await firstValueFrom(this.http.patch(`${environment.payment}/${p.id}`, {
        estado: ESTADO_PAGO_TRASLADADO,
        observaciones: anexar(p.observaciones, `Trasladado a la cuenta de ${destinoTxt} el ${cuando} por ${quien}.`)
      }));
    }

    // Cuenta destino: suma el abono y queda pagada si cubre el valor del programa
    const abonoDestino = (Number(destino.saldo) || 0) + resumen.total;
    const datosDestino: any = { saldo: abonoDestino, estado: abonoDestino >= destino.valorFinal ? 'PAGADA' : 'PENDIENTE' };
    if (!destino.fecha_inscripcion) datosDestino.fecha_inscripcion = ahora.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
    await firstValueFrom(this.http.patch(`${environment.accountsReceivable}/${destino.id}`, datosDestino));
    if (datosDestino.estado === 'PAGADA') {
      // Segundo/tercer hermano: Directus decide si queda POR VALIDAR
      await firstValueFrom(this.http.post(environment.hermanos_decidir, { cuenta_cobrar_id: destino.id })).catch(() => null);
    }

    // Cuenta origen: abono con los pagos que le quedan
    const movidos = new Set(pagos.map(p => p.id));
    const restantes = (origen.pagos || []).filter(p => !movidos.has(p.id));
    const abonoOrigen = TrasladoFondosService.totalAbonado(restantes);
    const quedanAprobados = restantes.some(p => p.estado === 'PAGADO');
    const estadoOrigen = !quedanAprobados ? ESTADO_TRASLADADA
      : abonoOrigen >= TrasladoFondosService.valorFinal(origen) ? 'PAGADA' : 'PENDIENTE';
    await firstValueFrom(this.http.patch(`${environment.accountsReceivable}/${origen.id}`, { saldo: Math.max(0, abonoOrigen), estado: estadoOrigen }));
    if (estadoOrigen === 'PAGADA') {
      await firstValueFrom(this.http.post(environment.hermanos_decidir, { cuenta_cobrar_id: origen.id })).catch(() => null);
    }

    return { estadoOrigen, resumen };
  }
}
