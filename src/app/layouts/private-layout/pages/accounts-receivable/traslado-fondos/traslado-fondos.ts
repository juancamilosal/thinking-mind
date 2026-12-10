import { ChangeDetectorRef, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AccountReceivable, PaymentModel } from '../../../../../core/models/AccountReceivable';
import {
  ClienteDestino, CuentaDestino, ResumenTraslado, TrasladoFondosService
} from '../../../../../core/services/traslado-fondos.service';
import { DOCUMENT_TYPE } from '../../../../../core/const/DocumentTypeConst';
import { NotificationService } from '../../../../../core/services/notification.service';

/**
 * Traslado de fondos: mueve los pagos de una cuenta por cobrar a otra cuenta pendiente,
 * que se busca por el documento de su acudiente.
 * - modo "todos": todos los pagos aprobados de la cuenta (desde el formulario de pago).
 * - modo "uno": un pago específico (desde el historial de pagos).
 */
@Component({
  selector: 'app-traslado-fondos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './traslado-fondos.html',
  styleUrl: './traslado-fondos.css'
})
export class TrasladoFondosComponent {
  @Input({ required: true }) cuenta!: AccountReceivable;
  /** Pagos a trasladar (ya filtrados por el detalle: solo pagos aprobados). */
  @Input({ required: true }) pagos: PaymentModel[] = [];
  @Input() modo: 'todos' | 'uno' = 'todos';
  /** Si hay devoluciones, no se puede trasladar todo de una vez. */
  @Input() bloqueo = '';
  @Output() cerrar = new EventEmitter<void>();
  @Output() trasladado = new EventEmitter<{ estadoOrigen: string }>();

  readonly tipos = DOCUMENT_TYPE;
  tipo = 'CC';
  numero = '';
  buscando = false;
  buscado = false;
  cliente: ClienteDestino | null = null;
  cuentas: CuentaDestino[] = [];
  errorBusqueda = '';

  elegida: CuentaDestino | null = null;
  resumen: ResumenTraslado | null = null;
  trasladando = false;

  constructor(private servicio: TrasladoFondosService, private notificaciones: NotificationService, private cdr: ChangeDetectorRef) {}

  get total(): number {
    return this.pagos.reduce((s, p) => s + (Number(p.valor) || 0), 0);
  }

  get numeroValido(): boolean {
    return /^[0-9A-Za-z]{5,15}$/.test(this.numero.trim());
  }

  buscar(): void {
    if (!this.numeroValido || this.buscando) return;
    this.buscando = true;
    this.errorBusqueda = '';
    this.servicio.buscarDestino(this.tipo, this.numero, this.cuenta.id).subscribe({
      next: (r) => {
        this.cliente = r.cliente;
        this.cuentas = r.cuentas;
        this.buscado = true;
        this.buscando = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.buscando = false;
        this.errorBusqueda = 'No fue posible realizar la búsqueda. Intente de nuevo.';
        this.cdr.detectChanges();
      }
    });
  }

  limpiar(): void {
    this.buscado = false;
    this.cliente = null;
    this.cuentas = [];
  }

  elegir(c: CuentaDestino): void {
    this.elegida = c;
    this.resumen = TrasladoFondosService.resumen(c, this.pagos);
  }

  cancelarConfirmacion(): void {
    if (this.trasladando) return;
    this.elegida = null;
    this.resumen = null;
  }

  async confirmar(): Promise<void> {
    if (!this.elegida || !this.cliente || this.trasladando) return;
    this.trasladando = true;
    this.cdr.detectChanges();
    try {
      const r = await this.servicio.trasladar(this.cuenta, this.pagos, this.elegida, this.cliente);
      const n = this.pagos.length;
      this.notificaciones.showSuccess('Traslado realizado',
        `Se ${n === 1 ? 'trasladó 1 pago' : 'trasladaron ' + n + ' pagos'} por ${this.moneda(this.total)} a la cuenta de ${this.elegida.estudiante}.` +
        (r.resumen.saldoFavor > 0 ? ` Esa cuenta quedó con un saldo a favor de ${this.moneda(r.resumen.saldoFavor)}.` : ''));
      this.trasladando = false;
      this.elegida = null;
      this.trasladado.emit({ estadoOrigen: r.estadoOrigen });
    } catch (e) {
      this.trasladando = false;
      this.notificaciones.showError('No se completó el traslado',
        'Ocurrió un error durante el traslado. Revise el historial de pagos de las dos cuentas antes de intentarlo de nuevo.');
      this.cdr.detectChanges();
    }
  }

  tipoCuenta(c: CuentaDestino): string {
    return String(c.es_inscripcion || '').toUpperCase() === 'TRUE' ? 'Inscripción' : 'Programa';
  }

  moneda(v: number): string {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(v || 0);
  }

  fecha(f: string): string {
    return f ? new Date(f).toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Bogota' }) : '';
  }
}
