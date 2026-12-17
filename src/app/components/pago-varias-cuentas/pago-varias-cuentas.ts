import { minimoDePago } from '../../core/const/PagoMinimo';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import * as CryptoJS from 'crypto-js';
import { PaymentService } from '../../core/services/payment.service';
import { environment } from '../../../environments/environment';
import { datosClienteWompi } from '../../core/utils/datos-protegidos';

/** Cuenta pendiente tal como la devuelve el flujo "Crear Pago Agrupado". */
export interface CuentaGrupo {
  id: string;
  programa: string;
  estudiante: string;
  es_inscripcion: boolean;
  requiere_inscripcion: string | null;
  precio: number;
  abonado: number;
  pendiente: number;
  fecha_finalizacion: string | null;
}

/** Orden de pago: inscripciones primero y luego la fecha de finalización más cercana. */
export function ordenarCuentas(cuentas: CuentaGrupo[]): CuentaGrupo[] {
  const fecha = (c: CuentaGrupo) => (c.fecha_finalizacion || '9999-12-31').slice(0, 10);
  return [...cuentas].sort((a, b) =>
    Number(b.es_inscripcion) - Number(a.es_inscripcion) ||
    fecha(a).localeCompare(fecha(b)) ||
    a.programa.localeCompare(b.programa) ||
    a.estudiante.localeCompare(b.estudiante));
}

/**
 * Reparte el total entre las cuentas (ya ordenadas): cada grupo de cuentas con la misma
 * prioridad se cubre completo antes de pasar al siguiente; si el dinero no alcanza para
 * un grupo, se reparte en proporción a lo que debe cada cuenta.
 */
export function distribuirTotal(cuentas: CuentaGrupo[], total: number): number[] {
  const valores = cuentas.map(() => 0);
  let resto = Math.max(0, Math.floor(total || 0));
  const clave = (c: CuentaGrupo) => `${c.es_inscripcion}|${(c.fecha_finalizacion || '').slice(0, 10)}`;
  let i = 0;
  while (i < cuentas.length && resto > 0) {
    let j = i;
    while (j < cuentas.length && clave(cuentas[j]) === clave(cuentas[i])) j++;
    const grupo = cuentas.slice(i, j).map((c, k) => ({ k: i + k, p: c.pendiente }));
    const deuda = grupo.reduce((a, g) => a + g.p, 0);
    if (resto >= deuda) {
      grupo.forEach(g => (valores[g.k] = g.p));
      resto -= deuda;
    } else {
      // Mayor residuo: la parte entera a cada uno y los pesos sobrantes a las fracciones mayores
      const partes = grupo.map(g => ({ ...g, x: (resto * g.p) / deuda }));
      partes.forEach(g => (valores[g.k] = Math.floor(g.x)));
      let sobra = resto - partes.reduce((a, g) => a + Math.floor(g.x), 0);
      [...partes].sort((a, b) => (b.x % 1) - (a.x % 1)).forEach(g => {
        if (sobra > 0 && valores[g.k] < g.p) { valores[g.k]++; sobra--; }
      });
      resto = 0;
    }
    i = j;
  }
  return valores;
}

@Component({
  selector: 'app-pago-varias-cuentas',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './pago-varias-cuentas.html',
  styleUrl: './pago-varias-cuentas.css'
})
export class PagoVariasCuentasComponent implements OnInit {
  @Input({ required: true }) clienteId!: string;
  @Input() cliente: { nombre?: string; email?: string; celular?: string; tipoDocumento?: string; numeroDocumento?: string } = {};
  @Output() cerrar = new EventEmitter<void>();

  cargando = true;
  enviando = false;
  errorCarga = '';
  errorEnvio = '';
  cuentas: CuentaGrupo[] = [];
  valores: number[] = [];
  total = 0;

  constructor(private paymentService: PaymentService, private router: Router) {}

  ngOnInit(): void {
    this.paymentService.consultarPagoAgrupado(this.clienteId).subscribe({
      next: (r) => {
        this.cuentas = ordenarCuentas((r?.cuentas || []) as CuentaGrupo[]);
        this.valores = this.cuentas.map(() => 0);
        this.cargando = false;
        if (this.cuentas.length) this.fijarTotal(0);
      },
      error: () => {
        this.cargando = false;
        this.errorCarga = 'No fue posible consultar las cuentas pendientes. Intente de nuevo.';
      }
    });
  }

  get totalPendiente(): number {
    return this.cuentas.reduce((a, c) => a + c.pendiente, 0);
  }

  get cuentasConPago(): number {
    return this.valores.filter(v => v > 0).length;
  }

  /** Programas que reciben dinero sin que su inscripción quede pagada en este mismo pago. */
  get errores(): string[] {
    const out: string[] = [];
    this.cuentas.forEach((c, i) => {
      if (!c.requiere_inscripcion || this.valores[i] <= 0) return;
      const k = this.cuentas.findIndex(x => x.id === c.requiere_inscripcion);
      if (k >= 0 && this.valores[k] < this.cuentas[k].pendiente) {
        out.push(`Para abonar a ${c.programa}${c.estudiante ? ' de ' + c.estudiante : ''} primero debe quedar pagada su inscripción.`);
      }
    });
    return out;
  }

  /** Mínimo a pagar: $100.000, o el saldo total si es menor. */
  get pagoMinimo(): number {
    return minimoDePago(this.totalPendiente);
  }

  get puedePagar(): boolean {
    return !this.enviando && this.total > 0 && this.total >= this.pagoMinimo && this.errores.length === 0;
  }

  bloqueada(i: number): boolean {
    const c = this.cuentas[i];
    if (!c.requiere_inscripcion) return false;
    const k = this.cuentas.findIndex(x => x.id === c.requiere_inscripcion);
    return k >= 0 && this.valores[k] < this.cuentas[k].pendiente;
  }

  fijarTotal(valor: number): void {
    this.total = Math.min(Math.max(0, Math.floor(valor || 0)), this.totalPendiente);
    this.valores = distribuirTotal(this.cuentas, this.total);
    this.errorEnvio = '';
  }

  onTotal(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    this.fijarTotal(this.aNumero(input.value));
    input.value = this.formato(this.total);
  }

  onValor(i: number, ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const v = Math.min(this.aNumero(input.value), this.cuentas[i].pendiente);
    this.valores = this.valores.map((x, k) => (k === i ? v : x));
    this.total = this.valores.reduce((a, x) => a + x, 0);
    input.value = this.formato(v);
    this.errorEnvio = '';
  }

  formato(n: number): string {
    return n > 0 ? '$ ' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '';
  }

  fecha(f: string | null): string {
    if (!f) return '';
    const [y, m, d] = f.slice(0, 10).split('-');
    return d && m && y ? `${d}/${m}/${y}` : '';
  }

  private aNumero(txt: string): number {
    return parseInt(String(txt || '').replace(/[^0-9]/g, ''), 10) || 0;
  }

  pagar(): void {
    if (!this.puedePagar) return;
    this.enviando = true;
    this.errorEnvio = '';
    const cuentas = this.cuentas
      .map((c, i) => ({ id: c.id, valor: this.valores[i] }))
      .filter(c => c.valor > 0);
    this.paymentService.crearPagoAgrupado(this.clienteId, cuentas).subscribe({
      next: (r) => {
        const id = Array.isArray(r?.id) ? r.id[0] : r?.id;
        if (r?.status !== 'OK' || !id) {
          this.enviando = false;
          this.errorEnvio = r?.message || 'No fue posible preparar el pago. Intente de nuevo.';
          return;
        }
        this.abrirWompi(String(id), Number(r.total) || this.total, cuentas.length);
      },
      error: () => {
        this.enviando = false;
        this.errorEnvio = 'No fue posible preparar el pago. Intente de nuevo.';
      }
    });
  }

  private abrirWompi(grupoId: string, total: number, n: number): void {
    const hoy = new Date();
    const fecha = `${String(hoy.getDate()).padStart(2, '0')}${String(hoy.getMonth() + 1).padStart(2, '0')}${hoy.getFullYear()}`;
    const reference = `${grupoId}-${fecha}-${Math.floor(1000 + Math.random() * 9000)}`;
    const amountInCents = total * 100;
    const wompi = environment.wompi;
    const integrity = CryptoJS.SHA256(`${reference}${amountInCents}COP${wompi.integrityKey}`).toString(CryptoJS.enc.Hex);
    const checkout = new (window as any).WidgetCheckout({
      currency: 'COP',
      amountInCents,
      reference,
      publicKey: wompi.publicKey,
      signature: { integrity },
      redirectUrl: wompi.redirectUrl,
      // Los datos que llegan ocultos con *** no se envían: el acudiente los diligencia en Wompi
      customerData: datosClienteWompi({
        email: this.cliente.email,
        fullName: this.cliente.nombre,
        phoneNumber: this.cliente.celular,
        legalId: this.cliente.numeroDocumento,
        legalIdType: this.cliente.tipoDocumento,
      }),
    });
    this.enviando = false;
    checkout.open((result: any) => {
      if (result?.transaction?.status === 'APPROVED') {
        this.cerrar.emit();
        this.router.navigate(['/payment-status'], {
          queryParams: {
            transaction: result.transaction.id || 'N/A',
            reference,
            status: 'APROBADA',
            course: `Pago de ${n} cuentas`,
            amount: total
          }
        });
      } else {
        this.errorEnvio = 'El pago no fue aprobado. Puede intentarlo de nuevo.';
      }
    });
  }
}
