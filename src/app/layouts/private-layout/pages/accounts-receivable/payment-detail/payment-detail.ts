import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { Router } from '@angular/router';

import { PaymentModel } from '../../../../../core/models/AccountReceivable';
import { PaymentService } from '../../../../../core/services/payment.service';

@Component({
  selector: 'app-payment-detail',
  imports: [],
  templateUrl: './payment-detail.html',
  styleUrl: './payment-detail.css',
  standalone: true
})
export class PaymentDetailComponent implements OnChanges {
  @Input() payment!: PaymentModel;
  @Output() backToPaymentHistory = new EventEmitter<void>();

  /** Pagos de la misma transacción (incluido este) cuando el pago se repartió entre varias cuentas. */
  compartidos: any[] = [];
  private turno = 0;

  constructor(private paymentService: PaymentService, private router: Router, private cdr: ChangeDetectorRef) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['payment']) this.cargarCompartidos();
  }

  /** Busca otros pagos con el mismo número de transacción (solo lectura; los trasladados no cuentan). */
  private cargarCompartidos(): void {
    const turno = ++this.turno;
    this.compartidos = [];
    const numero = String(this.payment?.numero_transaccion || '').trim();
    if (!numero || String(this.payment?.estado || '').toUpperCase() === 'TRASLADADO') return;
    this.paymentService.pagosPorTransaccion([numero]).subscribe({
      next: (r) => {
        if (turno !== this.turno) return;
        const pagos = (r?.data || []).filter(p => String(p.numero_transaccion || '').trim() === numero);
        // Es compartido solo si hay pagos de otras cuentas; este pago va primero
        const otros = pagos.filter(p => String(p.id) !== String(this.payment.id));
        if (!otros.length) return;
        const propio = pagos.find(p => String(p.id) === String(this.payment.id)) || { ...this.payment, cuenta_cobrar_id: null };
        this.compartidos = [propio, ...otros];
        this.cdr.detectChanges();
      },
      error: () => {} // Es informativo: si falla, el detalle se ve igual
    });
  }

  get totalCompartido(): number {
    return this.compartidos.reduce((t, p) => t + (Number(p.valor) || 0), 0);
  }

  esEstePago(p: any): boolean {
    return String(p?.id) === String(this.payment?.id);
  }

  nombreCuenta(p: any): string {
    const e = p?.cuenta_cobrar_id?.estudiante_id;
    return `${e?.nombre || ''} ${e?.apellido || ''}`.trim() || 'Estudiante';
  }

  programaCuenta(p: any): string {
    const c = p?.cuenta_cobrar_id;
    const nombre = c?.curso_id?.nombre || 'Programa';
    return String(c?.es_inscripcion ?? '').toUpperCase() === 'TRUE' ? `Inscripción ${nombre}` : nombre;
  }

  verCuenta(p: any): void {
    const id = p?.cuenta_cobrar_id?.id;
    if (id) this.router.navigate(['/private/accounts-receivable', id]);
  }

  onBack() {
    this.backToPaymentHistory.emit();
  }

  formatCurrency(amount: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(amount);
  }

  formatDate(dateString: string): string {
    const date = new Date(dateString);
    // Agregar 5 horas
    date.setHours(date.getHours() + 5);
    return date.toLocaleDateString('es-CO', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Bogota'
    });
  }

  formatPaymentMethod(method: string): string {
    if (method === 'CARD') {
      return 'TARJETA';
    }
    if (method === 'BANCOLOMBIA_TRANSFER') {
      return 'TRANSFERENCIA BANCOLOMBIA';
    }
    if (method === 'BANCOLOMBIA_COLLECT') {
      return 'CORRESPONSAL BANCARIO';
    }
    return method;
  }
}
