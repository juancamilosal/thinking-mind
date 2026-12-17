import { firstValueFrom } from 'rxjs';
import {Component, EventEmitter, Input, Output, ChangeDetectorRef, OnInit, OnChanges, SimpleChanges, ChangeDetectionStrategy, NgZone} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {ActivatedRoute, Router} from '@angular/router';
import {AccountReceivable, PaymentModel} from '../../../../../core/models/AccountReceivable';
import { PaymentDetailComponent } from '../payment-detail/payment-detail';
import {PAYMENT_METHOD} from '../../../../../core/const/PaymentMethod';
import {PaymentService} from '../../../../../core/services/payment.service';
import {AccountReceivableService} from '../../../../../core/services/account-receivable.service';
import { ConfirmationService } from '../../../../../core/services/confirmation.service';
import { NotificationService } from '../../../../../core/services/notification.service';
import { StorageServices } from '../../../../../core/services/storage.services';
import { ClientService } from '../../../../../core/services/client.service';
import { StudentService } from '../../../../../core/services/student.service';
import { DOCUMENT_TYPE } from '../../../../../core/const/DocumentTypeConst';
import { TrasladoFondosComponent } from '../traslado-fondos/traslado-fondos';
import { ESTADO_PAGO_TRASLADADO, ESTADO_TRASLADADA, METODO_TRASLADO } from '../../../../../core/services/traslado-fondos.service';

@Component({
  selector: 'app-account-receivable-detail',
  imports: [CommonModule, FormsModule, PaymentDetailComponent, TrasladoFondosComponent],
  templateUrl: './account-receivable-detail.html',
  styleUrl: './account-receivable-detail.css',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Default
})
export class AccountReceivableDetailComponent implements OnInit, OnChanges {
  @Input() account!: AccountReceivable;
  @Output() backToList = new EventEmitter<void>();
  @Output() llamarFuncion = new EventEmitter<void>();
  @Output() addPayment = new EventEmitter<PaymentModel>();
  isLoading = false;
  readonly METODO_TRASLADO = METODO_TRASLADO;
  /** Pago que se está trasladando desde el historial (traslado de un pago específico). */
  pagoATrasladar: PaymentModel | null = null;

  /** Pagos aprobados: son los que se pueden trasladar. */
  get pagosAprobados(): PaymentModel[] {
    return this.payments.filter(p => p.estado === 'PAGADO');
  }

  /** Con devoluciones no se traslada todo de una vez (el valor devuelto ya salió de la cuenta). */
  get bloqueoTraslado(): string {
    return this.payments.some(p => p.estado === 'DEVOLUCION')
      ? 'Esta cuenta tiene devoluciones registradas, por eso no se pueden trasladar todos los pagos de una vez. Traslade los pagos uno a uno desde el historial.'
      : '';
  }

  /** Pagos trasladados a otra cuenta y pagos recibidos por traslado: forman el historial de traslados. */
  get movimientosTraslado(): { pago: PaymentModel; tipo: 'enviado' | 'recibido' }[] {
    return this.payments
      .filter(p => p.estado === ESTADO_PAGO_TRASLADADO || p.metodo_pago === METODO_TRASLADO)
      .map(p => ({ pago: p, tipo: p.estado === ESTADO_PAGO_TRASLADADO ? 'enviado' as const : 'recibido' as const }));
  }

  /** Última nota de traslado guardada en las observaciones del pago. */
  notaTraslado(p: PaymentModel): string {
    const lineas = String(p.observaciones || '').split('\n').map(l => l.trim()).filter(Boolean);
    return [...lineas].reverse().find(l => /^Traslad/.test(l)) || lineas[lineas.length - 1] || '';
  }

  /** Lo que se pagó de más (por ejemplo, después de recibir un traslado mayor al saldo pendiente). */
  getSaldoFavor(): number {
    const v = this.getTotalPaid() - this.finalAmount;
    return v > 0 ? v : 0;
  }

  get esTrasladada(): boolean {
    return (this.account?.estado || '').toUpperCase() === ESTADO_TRASLADADA;
  }

  abrirTrasladoPago(p: PaymentModel): void {
    this.pagoATrasladar = p;
    this.cdr.detectChanges();
  }

  onTrasladoRealizado(): void {
    this.pagoATrasladar = null;
    this.showAddPaymentForm = false;
    this.resetPaymentForm();
    this.refreshAccountData();
    this.llamarFuncion.emit();
  }

  ngOnInit() {
    if (this.account) {
      this.initializeDiscountValues();
      setTimeout(() => this.checkAndUpdateAccountStatus(), 0);
      this.initializeComponentProperties();
      this.cdr.detectChanges();
    } else {
      this.route.paramMap.subscribe(params => {
        const id = params.get('id');
        if (id) {
          this.loadAccount(id);
        }
      });
    }
  }

  loadAccount(id: string) {
    this.isLoading = true;
    this.accountService.getAccountById(id).subscribe({
      next: (response) => {
        this.isLoading = false;
        if (response.data) {
          this.account = response.data;
          this.initializeDiscountValues();
          this.checkAndUpdateAccountStatus();
          this.initializeComponentProperties();
          this.cdr.detectChanges();
        }
      },
      error: (error) => {
        this.isLoading = false;
        this.notificationService.showError('Error', 'No se pudo cargar la cuenta');
        this.goBack();
      }
    });
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['account'] && changes['account'].currentValue) {
      this.initializeDiscountValues();
      this.initializeComponentProperties();
      setTimeout(() => this.checkAndUpdateAccountStatus(), 0);
      this.cdr.detectChanges();
    }
  }

  goBack() {
    if (this.route.snapshot.paramMap.get('id')) {
      this.router.navigate(['/private/accounts-receivable']);
    } else {
      this.backToList.emit();
    }
    this.cdr.detectChanges();
  }


  get payments(): PaymentModel[] {
    return this.account?.pagos || [];
  }

  // ===== Pagos compartidos: un mismo pago (misma transacción) repartido entre varias cuentas =====
  /** Otros pagos de la misma transacción, por número de transacción. */
  compartidos: Record<string, any[]> = {};
  private turnoCompartidos = 0;

  private cargarPagosCompartidos(): void {
    const turno = ++this.turnoCompartidos;
    this.compartidos = {};
    const numeros = [...new Set(this.payments
      .filter(p => p.numero_transaccion && String(p.estado || '').toUpperCase() !== 'TRASLADADO')
      .map(p => String(p.numero_transaccion).trim()))].filter(Boolean);
    if (!numeros.length) return;
    const propios = new Set(this.payments.map(p => String(p.id)));
    this.paymentService.pagosPorTransaccion(numeros).subscribe({
      next: (r) => {
        if (turno !== this.turnoCompartidos) return;
        const mapa: Record<string, any[]> = {};
        for (const p of r?.data || []) {
          if (propios.has(String(p.id))) continue;
          const n = String(p.numero_transaccion || '').trim();
          (mapa[n] = mapa[n] || []).push(p);
        }
        this.compartidos = mapa;
        this.cdr.detectChanges();
      },
      error: () => {} // Es informativo: si falla, la lista de pagos se ve igual
    });
  }

  otrosDelPago(payment: PaymentModel): any[] {
    if (!payment?.numero_transaccion || String(payment.estado || '').toUpperCase() === 'TRASLADADO') return [];
    return this.compartidos[String(payment.numero_transaccion).trim()] || [];
  }

  esPagoCompartido(payment: PaymentModel): boolean {
    return this.otrosDelPago(payment).length > 0;
  }


  selectedPayment: PaymentModel | null = null;
  showPaymentDetailView = false;
  showAddPaymentForm = false;
  newPaymentAmount: number;
  newPaymentAmountDisplay: string = '';
  newPaymentMethod: string;
  newPaymentReference: string;
  newPayerName: string;
  newPaymentObservations: string = '';
  newApprovalNumber: string;
  newBank: string;
  newPaymentImage: File | null = null;
  newPaymentImagePreview: string | null = null;
  isSubmittingPayment = false;
  isDeletingPayment = false;
  deletingPaymentId: string | null = null;
  PAYMENT_METHOD = PAYMENT_METHOD;
  isEditingAmount = false;
  editedAmount: number = 0;

  // Modal "Editar": valor de la cuenta y datos del acudiente
  readonly tiposDocumento = DOCUMENT_TYPE;
  mostrarEdicion = false;
  guardandoEdicion = false;
  edicion = { tipo_documento: '', numero_documento: '', nombre: '', apellido: '', celular: '', email: '', direccion: '' };
  /** Cliente que ya tiene el número de documento que se intentó guardar. */
  documentoDuplicado: { id: any; nombre: string; documento: string } | null = null;

  // Propiedades para el descuento
  discountPercentage: number = 0;
  originalAmount: number = 0;
  finalAmount: number = 0;
  isEditingDiscount = false;

  // Propiedades para el modal de devolución
  showRefundModal = false;
  refundAmount: number = 0;
  refundAmountDisplay: string = '';
  refundFile: File | null = null;
  refundImagePreview: string | null = null;
  isProcessingRefund = false;
  returnTotalPaid: boolean = false;
  showPaymentObservationsModal = false;
  paymentObservationsText: string = '';

  constructor(
    private paymentService: PaymentService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone,
    private accountService: AccountReceivableService,
    private confirmationService: ConfirmationService,
    private notificationService: NotificationService,
    private route: ActivatedRoute,
    private router: Router,
    private clientService: ClientService,
    private studentService: StudentService
  ) {}

  abrirEdicion(): void {
    const c = this.client || {};
    this.edicion = {
      tipo_documento: c.tipo_documento || 'CC',
      numero_documento: c.numero_documento || '',
      nombre: c.nombre || '',
      apellido: c.apellido || '',
      celular: c.celular || '',
      email: c.email || '',
      direccion: c.direccion || ''
    };
    this.documentoDuplicado = null;
    this.mostrarEdicion = true;
    this.cdr.detectChanges();
  }

  cerrarEdicion(): void {
    if (this.guardandoEdicion) return;
    this.mostrarEdicion = false;
    this.cdr.detectChanges();
  }

  soloDigitos(event: KeyboardEvent): void {
    if (event.key.length === 1 && !/\d/.test(event.key)) event.preventDefault();
  }

  async guardarEdicion(): Promise<void> {
    if (this.guardandoEdicion) return;
    const e = this.edicion;
    const limpio = (v: any) => String(v ?? '').trim();
    const datos = {
      tipo_documento: limpio(e.tipo_documento),
      numero_documento: limpio(e.numero_documento),
      nombre: limpio(e.nombre),
      apellido: limpio(e.apellido),
      celular: limpio(e.celular),
      email: limpio(e.email).toLowerCase(),
      direccion: limpio(e.direccion)
    };
    if (!datos.numero_documento || !datos.nombre || !datos.apellido) {
      this.notificationService.showWarning('Advertencia', 'Documento, nombre y apellido del acudiente son obligatorios');
      return;
    }
    if (datos.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email)) {
      this.notificationService.showWarning('Advertencia', 'El email no es válido');
      return;
    }

    const actual = this.client || {};
    const cambios: any = {};
    (Object.keys(datos) as (keyof typeof datos)[]).forEach(k => {
      if (datos[k] !== limpio(actual[k])) cambios[k] = datos[k];
    });
    if (!Object.keys(cambios).length) {
      this.cerrarEdicion();
      return;
    }

    this.guardandoEdicion = true;
    this.cdr.detectChanges();
    try {
      {
        if (!actual.id) throw new Error('sin cliente');
        if ('numero_documento' in cambios) {
          const r = await firstValueFrom(this.clientService.buscarPorNumeroDocumento(datos.numero_documento));
          const otro = (r?.data || []).find(x => String(x.id) !== String(actual.id));
          if (otro) {
            this.documentoDuplicado = {
              id: otro.id,
              nombre: `${otro.nombre || ''} ${otro.apellido || ''}`.trim() || 'Cliente',
              documento: `${otro.tipo_documento || ''} ${otro.numero_documento || ''}`.trim()
            };
            return;
          }
        }
        await firstValueFrom(this.clientService.updateClient(actual.id, cambios));
        Object.assign(actual, cambios);
      }
      this.notificationService.showSuccess('Éxito', 'La información del acudiente se actualizó.');
      this.llamarFuncion.emit();
      this.mostrarEdicion = false;
    } catch {
      this.notificationService.showError('Error', 'No se pudo guardar la información. Inténtalo nuevamente.');
    } finally {
      this.guardandoEdicion = false;
      this.cdr.detectChanges();
    }
  }

  // ===== Editar estudiante =====
  mostrarEdicionEstudiante = false;
  guardandoEstudiante = false;
  edicionEstudiante = { tipo_documento: '', numero_documento: '', nombre: '', apellido: '', fecha_nacimiento: '', grado: '', email: '' };
  /** Estudiante que ya tiene el número de documento que se intentó guardar. */
  estudianteDuplicado: { nombre: string; documento: string } | null = null;

  getStudentFullName(): string {
    const s = this.student;
    if (!s) return this.account?.studentName || 'N/A';
    return `${s.nombre || ''} ${s.apellido || ''}`.trim() || 'N/A';
  }

  getStudentSchool(): string {
    const col: any = this.student?.colegio_id;
    if (col && typeof col === 'object' && col.nombre) return col.nombre;
    return this.account?.schoolName || this.student?.colegio_independiente || 'N/A';
  }

  abrirEdicionEstudiante(): void {
    const s = this.student;
    if (!s?.id) {
      this.notificationService.showWarning('Advertencia', 'Esta cuenta no tiene un estudiante asociado.');
      return;
    }
    this.edicionEstudiante = {
      tipo_documento: s.tipo_documento || 'TI',
      numero_documento: s.numero_documento || '',
      nombre: s.nombre || '',
      apellido: s.apellido || '',
      fecha_nacimiento: (s.fecha_nacimiento || '').slice(0, 10),
      grado: s.grado != null ? String(s.grado) : '',
      email: s.email || ''
    };
    this.estudianteDuplicado = null;
    this.mostrarEdicionEstudiante = true;
    this.cdr.detectChanges();
  }

  cerrarEdicionEstudiante(): void {
    if (this.guardandoEstudiante) return;
    this.mostrarEdicionEstudiante = false;
    this.estudianteDuplicado = null;
    this.cdr.detectChanges();
  }

  async guardarEdicionEstudiante(): Promise<void> {
    if (this.guardandoEstudiante) return;
    const s = this.student;
    if (!s?.id) return;
    const limpio = (v: any) => String(v ?? '').trim();
    const e = this.edicionEstudiante;
    const datos = {
      tipo_documento: limpio(e.tipo_documento),
      numero_documento: limpio(e.numero_documento),
      nombre: limpio(e.nombre),
      apellido: limpio(e.apellido),
      fecha_nacimiento: limpio(e.fecha_nacimiento),
      grado: limpio(e.grado),
      email: limpio(e.email).toLowerCase()
    };
    if (!datos.numero_documento || !datos.nombre || !datos.apellido) {
      this.notificationService.showWarning('Advertencia', 'Documento, nombre y apellido del estudiante son obligatorios');
      return;
    }
    if (datos.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email)) {
      this.notificationService.showWarning('Advertencia', 'El email no es válido');
      return;
    }

    const actual: any = { ...s, fecha_nacimiento: limpio(s.fecha_nacimiento).slice(0, 10), grado: s.grado != null ? String(s.grado) : '' };
    const cambios: any = {};
    (Object.keys(datos) as (keyof typeof datos)[]).forEach(k => {
      if (datos[k] !== limpio(actual[k])) cambios[k] = datos[k] === '' && (k === 'fecha_nacimiento' || k === 'email' || k === 'grado') ? null : datos[k];
    });
    if (!Object.keys(cambios).length) {
      this.cerrarEdicionEstudiante();
      return;
    }

    this.guardandoEstudiante = true;
    this.cdr.detectChanges();
    try {
      if ('numero_documento' in cambios) {
        const r = await firstValueFrom(this.studentService.buscarPorNumeroDocumento(datos.numero_documento));
        const otro: any = (r?.data || []).find((x: any) => String(x.id) !== String(s.id));
        if (otro) {
          this.estudianteDuplicado = {
            nombre: `${otro.nombre || ''} ${otro.apellido || ''}`.trim() || 'Estudiante',
            documento: `${otro.tipo_documento || ''} ${otro.numero_documento || ''}`.trim()
          };
          return;
        }
      }
      await firstValueFrom(this.studentService.updateStudent(s.id, cambios));
      Object.assign(s, cambios);
      this.account.studentName = `${s.nombre || ''} ${s.apellido || ''}`.trim();
      this.notificationService.showSuccess('Éxito', 'La información del estudiante se actualizó.');
      this.llamarFuncion.emit();
      this.mostrarEdicionEstudiante = false;
    } catch {
      this.notificationService.showError('Error', 'No se pudo guardar la información del estudiante. Inténtalo nuevamente.');
    } finally {
      this.guardandoEstudiante = false;
      this.cdr.detectChanges();
    }
  }

  cerrarDuplicado(): void {
    this.documentoDuplicado = null;
    this.cdr.detectChanges();
  }

  verClienteDuplicado(): void {
    const id = this.documentoDuplicado?.id;
    if (!id) return;
    this.documentoDuplicado = null;
    this.mostrarEdicion = false;
    this.router.navigate(['/private/clients'], { queryParams: { cliente: id } });
  }


  capitalizeText(text: string): string {
    if (!text) return '';
    return text.toLowerCase().split(' ').map(word => {
      if (word.length === 0) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join(' ');
  }


  onPayerNameChange(event: any): void {
    const value = event.target.value;
    const capitalizedValue = this.capitalizeText(value);
    this.newPayerName = capitalizedValue;
  }

  onBack() {
    this.goBack();
  }

  getTotalPaid(): number {
    // Calcular total pagado excluyendo devoluciones
    const totalPagado = this.payments
      .filter(payment => payment.estado === 'PAGADO')
      .reduce((total, payment) => total + payment.valor, 0);

    // Restar las devoluciones del total pagado
    const totalDevoluciones = this.payments
      .filter(payment => payment.estado === 'DEVOLUCION')
      .reduce((total, payment) => total + payment.valor, 0);

    return totalPagado - totalDevoluciones;
  }

  /** Casilla "Comisión": si está marcada se puede devolver el total pagado, sin descontar la tarifa de Wompi. */
  incluirComision = false;

  getMaxRefundAvailable(): number {
    if (this.incluirComision) {
      return this.getTotalPaidAmount();
    }
    const totalValorNeto = this.payments
      .filter(payment => payment.estado === 'PAGADO')
      .reduce((total, payment) => {
        const valorNeto = payment.valor_neto ? parseFloat(payment.valor_neto.toString()) : 0;
        return total + valorNeto;
      }, 0);

    const totalDevoluciones = this.payments
      .filter(payment => payment.estado === 'DEVOLUCION')
      .reduce((total, payment) => total + payment.valor, 0);

    return totalValorNeto - totalDevoluciones;
  }

  getTotalPaidAmount(): number {
    const totalValor = this.payments
      .filter(payment => payment.estado === 'PAGADO')
      .reduce((total, payment) => {
        return total + payment.valor;
      }, 0);

    const totalDevoluciones = this.payments
      .filter(payment => payment.estado === 'DEVOLUCION')
      .reduce((total, payment) => total + payment.valor, 0);

    return totalValor - totalDevoluciones;
  }

  getRemainingBalance(): number {
    return this.finalAmount - this.getTotalPaid();
  }

  getPaymentProgress(): number {
    return (this.getTotalPaid() / this.finalAmount) * 100;
  }

  getPaymentProgressCapped(): number {
    return Math.min(this.getPaymentProgress(), 100);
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
    return date.toLocaleDateString('es-CO', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: 'America/Bogota'
    });
  }

  get client(): any {
    const c: any = this.account?.cliente_id as any;
    return c && typeof c === 'object' ? c : null;
  }

  toggleAddPaymentForm() {
    this.showAddPaymentForm = !this.showAddPaymentForm;
    if (!this.showAddPaymentForm) {
      this.resetPaymentForm();
    }
    this.cdr.detectChanges();
  }

  addNewPayment() {
    this.ngZone.run(() => {
      this.isSubmittingPayment = true;
      this.cdr.detectChanges();
    });
    const currentUser = StorageServices.getCurrentUser();

    const payment: any = {
      cuenta_cobrar_id: this.account.id,
      valor: this.newPaymentAmount,
      fecha_pago: new Date().toISOString(),
      metodo_pago: this.newPaymentMethod,
      pagador: this.newPayerName,
      observaciones: this.newPaymentObservations,
      estado: 'PAGADO',
      comprobante: null,
      responsable: currentUser?.id
    };

    if (this.newPaymentImage) {
      const formData = new FormData();
      formData.append('file', this.newPaymentImage);

      this.paymentService.uploadFile(formData).subscribe({
        next: (uploadResponse) => {
          // Validar respuesta del backend
          if ((uploadResponse as any)?.status === 'ERROR' || !(uploadResponse as any)?.data?.id) {
            this.isSubmittingPayment = false;
            const msg = this.getResponseMessage(uploadResponse) || 'No se pudo subir la imagen del comprobante.';
            this.notificationService.showError('Error al subir comprobante', msg);
            this.cdr.detectChanges();
            return;
          }
          payment.comprobante = (uploadResponse as any).data.id;
          this.createPaymentRecord(payment);
        },
        error: (uploadError) => {
          this.isSubmittingPayment = false;
          const msg = this.getErrorMessage(uploadError);
          this.notificationService.showError('Error al subir comprobante', msg);
          this.cdr.detectChanges();
        }
      });
    } else {
      this.createPaymentRecord(payment);
    }
  }

  private createPaymentRecord(payment: any) {
    this.paymentService.createPayment(payment).subscribe({
      next: (response: any): void => {
        // Si el backend retorna éxito lógico/ERROR en 200, validarlo
        if (response && response.status === 'ERROR') {
          this.isSubmittingPayment = false;
          const msg = this.getResponseMessage(response) || 'El servidor rechazó el registro del pago.';
          this.notificationService.showError('Error al registrar pago', msg);
          this.cdr.detectChanges();
          return;
        }
        const newSaldo = this.account.saldo + this.newPaymentAmount;
        // Use finalAmount instead of account.monto for status determination
        const newEstado = newSaldo >= this.finalAmount ? 'PAGADA' : 'PENDIENTE';
        this.accountService.updateAccountReceivable(this.account.id, {
          saldo: newSaldo,
          estado: newEstado
        }).subscribe({
          next: (updateResponse) => {
            this.account.saldo = newSaldo;
            this.account.estado = newEstado;

            this.resetPaymentForm();
            this.showAddPaymentForm = false;
            this.isSubmittingPayment = false;
            this.refreshAccountData();
            this.notificationService.showSuccess('Éxito', 'El pago ha sido registrado correctamente.');
            this.cdr.detectChanges();

          },
          error: (updateError) => {
            this.isSubmittingPayment = false;
            const msg = this.getErrorMessage(updateError);
            this.notificationService.showError('Error al actualizar saldo', msg);
            this.cdr.detectChanges();

          }
        });
      },
      error: (paymentError) => {
        this.isSubmittingPayment = false;
        const msg = this.getErrorMessage(paymentError);
        this.notificationService.showError('Error al registrar pago', msg);
        this.cdr.detectChanges();
      }
    });
  }

  private getErrorMessage(error: any): string {
    try {
      const e = error || {};
      if (e.error) {
        const err = e.error;
        if (typeof err === 'string') return err;
        if (err.data && typeof err.data === 'string') return err.data;
        if (Array.isArray(err.errors) && err.errors.length > 0) {
          const first = err.errors[0];
          if (first.message) return first.message;
          if (first.extensions && first.extensions.code) return first.extensions.code;
        }
        if (err.message) return err.message;
      }
      if (e.message) return e.message;
      return 'Ocurrió un error no especificado. Inténtalo nuevamente.';
    } catch {
      return 'Ocurrió un error no especificado. Inténtalo nuevamente.';
    }
  }

  private getResponseMessage(response: any): string {
    if (!response) return '';
    const r = response as any;
    if (typeof r.message === 'string' && r.message.trim()) return r.message;
    if (r.data && typeof r.data === 'string' && r.data.trim()) return r.data;
    if (Array.isArray(r.errors) && r.errors.length > 0) {
      const first = r.errors[0];
      if (first?.message) return first.message;
    }
    return '';
  }


  refreshAccountData() {
    this.accountService.getAccountById(this.account.id).subscribe({
      next: (response) => {
        if (response.data) {
          this.account.saldo = response.data.saldo;
          this.account.estado = response.data.estado; // Actualizar también el estado
          this.account.pagos = response.data.pagos || [];
          this.cdr.detectChanges();
          // Check and update account status after refreshing data
          this.checkAndUpdateAccountStatus();
        }
      },
      error: (error) => {
        this.refreshPayments();
      }
    });
  }

  refreshPayments() {
    this.paymentService.getPaymentsByAccountId(this.account.id).subscribe({
      next: (response) => {
        if (response.data) {
          this.account.pagos = response.data;
          this.cdr.detectChanges();
        }
      },
      error: (error) => {
        console.error('Error al obtener los pagos:', error);
      }
    });
  }

  private resetPaymentForm() {
    this.newPaymentAmount = 0;
    this.newPaymentAmountDisplay = '';
    this.newPaymentMethod = '';
    this.newPaymentReference = '';
    this.newPayerName = '';
    this.newPaymentObservations = '';
    this.newApprovalNumber = '';
    this.newBank = '';
    this.newPaymentImage = null;
    this.newPaymentImagePreview = null;
    this.isSubmittingPayment = false;
    // Forzar detección de cambios
    this.cdr.detectChanges();
  }

  onImageSelected(event: any) {
    const file = event.target.files[0];
    if (file) {
      if (file.type.startsWith('image/')) {
        this.newPaymentImage = file;

        // Generate preview
        const reader = new FileReader();
        reader.onload = (e: any) => {
          this.newPaymentImagePreview = e.target.result;
          this.cdr.detectChanges();
        };
        reader.readAsDataURL(file);
      } else {
        this.notificationService.showError('Error', 'Por favor seleccione un archivo de imagen válido.');
        event.target.value = '';
        this.newPaymentImage = null;
        this.newPaymentImagePreview = null;
      }
    }
  }

  removePaymentImage() {
    this.newPaymentImage = null;
    this.newPaymentImagePreview = null;
    this.cdr.detectChanges();
  }

  viewPaymentImage(payment: PaymentModel) {
    if (payment.comprobante) {
      const imageUrl = `${this.paymentService.getDirectusUrl()}/assets/${payment.comprobante}`;
      window.open(imageUrl, '_blank');
    }
  }

  hasPaymentImage(payment: PaymentModel): boolean {
    return payment.comprobante && payment.comprobante.trim() !== '';
  }

  openPaymentObservations(payment: PaymentModel, event?: MouseEvent) {
    if (event) event.stopPropagation();
    const raw = (payment as any)?.observaciones;
    const text = raw === null || raw === undefined ? '' : String(raw);
    this.paymentObservationsText = text.trim() ? text : 'Sin observaciones';
    this.showPaymentObservationsModal = true;
    this.cdr.detectChanges();
  }

  closePaymentObservationsModal() {
    this.showPaymentObservationsModal = false;
    this.paymentObservationsText = '';
    this.cdr.detectChanges();
  }

  viewPaymentDetail(payment: PaymentModel) {
    this.selectedPayment = payment;
    this.showPaymentDetailView = true;
    this.cdr.detectChanges();
  }

  closePaymentDetail() {
    this.showPaymentDetailView = false;
    this.cdr.detectChanges();
  }

  backToPaymentHistory() {
    this.showPaymentDetailView = false;
    this.selectedPayment = null;
    this.cdr.detectChanges();
  }

  // Construye el texto para la sección Curso, incluyendo prefijo "Inscripción -" si aplica
  getCourseLabel(): string {
    const nombre = ((this.account?.curso_id as any)?.nombre || '').toString().trim();
    const isInscripcion = this.isInscripcion();

    const base = nombre || 'Sin programa';
    return isInscripcion ? `Inscripción - ${base}`.trim() : base;
  }

  // Devuelve etiqueta del tipo de cuenta: "Inscripción" o "Curso"
  getAccountTypeLabel(): string {
    return this.isInscripcion() ? 'Inscripción' : 'Programa';
  }

  // Normaliza distintos formatos del backend para el flag de inscripción
  private isInscripcion(): boolean {
    const flag: any = this.account?.es_inscripcion;
    if (typeof flag === 'boolean') return flag;
    if (typeof flag === 'number') return flag === 1;
    const normalized = (flag ?? '').toString().trim().toUpperCase();
    return normalized === 'TRUE' || normalized === 'SI' || normalized === 'YES' || normalized === 'Y' || normalized === '1';
  }

  getStatusColor(): string {
    const progress = this.getPaymentProgress();
    if (progress >= 100) return 'text-green-600';
    if (progress >= 50) return 'text-yellow-600';
    return 'text-red-600';
  }

  getStatusText(): string {
    if (this.account.estado === 'PAGADA') {
      return 'Pagado';
    }
    return 'Pendiente';
  }


  deletePayment(payment: PaymentModel): void {
    const paymentName = `Pago de ${this.formatCurrency(payment.valor)} - ${payment.pagador}`;

    this.confirmationService.showDeleteConfirmation(
      paymentName,
      'pago',
      () => {

        this.ngZone.run(() => {
          this.isDeletingPayment = true;
          this.deletingPaymentId = payment.id;
          this.cdr.detectChanges();
        });
        this.paymentService.deletePayment(payment.id).subscribe({
          next: (response) => {
            this.ngZone.run(() => {
              this.isDeletingPayment = false;
              this.deletingPaymentId = null;
              this.cdr.detectChanges();
            });

            // Lógica correcta para eliminar pagos según su estado
            let newSaldo;
            let newEstado;

            if (payment.estado === 'DEVOLUCION') {
              // Si es una devolución, actualizar el saldo: saldo pendiente + valor de la devolución eliminada
              newSaldo = this.account.saldo + payment.valor;
              newEstado = newSaldo >= this.account.monto ? 'PAGADA' : 'PENDIENTE';
            } else if (payment.estado === 'PAGADO') {
              // Si es un pago PAGADO, al eliminarlo el saldo pendiente disminuye (se resta)
              newSaldo = this.account.saldo - payment.valor;
              newEstado = newSaldo >= this.account.monto ? 'PAGADA' : 'PENDIENTE';
            } else {
              // Para otros tipos de pago, al eliminarlo el saldo aumenta (más deuda)
              newSaldo = this.account.saldo + payment.valor;
              newEstado = newSaldo >= this.account.monto ? 'PAGADA' : 'PENDIENTE';
            }

            this.accountService.updateAccountReceivable(this.account.id, {
              saldo: newSaldo,
              estado: newEstado
            }).subscribe({
              next: (updateResponse) => {
                // Eliminación exitosa - solo actualizar datos sin mostrar modal
                this.ngZone.run(() => {
                  this.account.saldo = newSaldo;
                  this.account.estado = newEstado;
                  this.refreshAccountData();
                  this.llamarFuncion.emit();
                  this.cdr.detectChanges();
                });
              },
              error: (updateError) => {
                console.error('Error al actualizar el saldo:', updateError);
                this.notificationService.showError(
                  'Error al actualizar saldo',
                  'El pago fue eliminado pero no se pudo actualizar el saldo. Por favor, actualiza la página.'
                );

                this.ngZone.run(() => {
                  this.refreshAccountData();
                  this.llamarFuncion.emit();
                  this.cdr.detectChanges();
                });
              }
            });
          },
          error: (error) => {
            console.error('Error al eliminar pago:', error);
            this.notificationService.showError(
              'Error al eliminar',
              'No se pudo eliminar el pago. Inténtalo nuevamente.'
            );
            this.ngZone.run(() => {
              this.isDeletingPayment = false;
              this.deletingPaymentId = null;
              this.cdr.detectChanges();
            });
          }
        });
      }
    );
  }


  startEditingAmount() {
    this.isEditingAmount = true;
    this.editedAmount = this.account.monto;
    this.cdr.detectChanges();
  }

  cancelEditingAmount(event?: Event) {
    if (event) {
      event.stopPropagation();
    }
    this.isEditingAmount = false;
    this.editedAmount = 0;
    this.cdr.detectChanges();
  }

  saveAmount(event?: Event) {
    if (event) {
      event.stopPropagation();
    }
    if (this.editedAmount > 0) {
      // Actualización optimista: Cerrar edición inmediatamente
      this.isEditingAmount = false;

      // Guardar valores anteriores para rollback si falla
      const previousMonto = this.account.monto;
      const previousEstado = this.account.estado;
      const previousMontoDescuento = (this.account as any).monto_descuento;

      let newEstado = '';
      const currentSaldo = this.account.saldo || 0;

      this.originalAmount = this.editedAmount;
      this.calculateDiscount();

      if (currentSaldo >= this.finalAmount) {
        newEstado = 'PAGADA';
      } else {
        newEstado = 'PENDIENTE';
      }

      // Actualizar modelo local inmediatamente
      this.account.monto = this.editedAmount;
      this.account.estado = newEstado;
      (this.account as any).monto_descuento = this.finalAmount;

      this.accountService.updateAccountReceivable(this.account.id, {
        monto: this.editedAmount
      }).subscribe({
        next: (updatedAccount) => {
          this.notificationService.showSuccess('Éxito', `El monto de la cuenta ha sido actualizado. Estado: ${newEstado}`);
          this.llamarFuncion.emit(); // Actualizar la lista principal
        },
        error: (err) => {
          // Rollback en caso de error
          this.account.monto = previousMonto;
          this.account.estado = previousEstado;
          (this.account as any).monto_descuento = previousMontoDescuento;
          this.initializeDiscountValues(); // Recalcular valores derivados
          this.notificationService.showError('Error', 'No se pudo actualizar el monto de la cuenta.');
        }
      });
    } else {
      this.notificationService.showWarning('Advertencia', 'El monto debe ser mayor a 0');
    }
  }

  canDeletePayment(payment: PaymentModel): boolean {
    // Un pago trasladado ya está registrado en la otra cuenta: borrarlo descuadraría los saldos
    if (payment.estado === ESTADO_PAGO_TRASLADADO) return false;
    const allowedMethods = ['EFECTIVO', 'TRANSFERENCIA', 'DATÁFONO', 'CHEQUE'];

    // Permitir eliminar si es un método permitido O si es TRANSACCIÓN y estado DEVOLUCION
    return allowedMethods.includes(payment.metodo_pago) ||
           (payment.metodo_pago === 'TRANSACCIÓN' && payment.estado === 'DEVOLUCION');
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

  // Métodos para el modal de devolución
  openRefundModal(): void {
    this.showRefundModal = true;
    this.refundAmount = 0;
    this.refundFile = null;
    this.returnTotalPaid = false;
    this.incluirComision = false;
    this.refundAmountDisplay = '';
    this.cdr.detectChanges();
  }

  closeRefundModal(): void {
    this.showRefundModal = false;
    this.refundAmount = 0;
    this.refundAmountDisplay = '';
    this.refundFile = null;
    this.returnTotalPaid = false;
    this.incluirComision = false;
    this.isProcessingRefund = false;
    this.cdr.detectChanges();
  }

  toggleReturnTotalPaid(): void {

    if (this.returnTotalPaid) {
      const maxAvailable = this.getMaxRefundAvailable();
      this.refundAmount = maxAvailable;
      this.refundAmountDisplay = this.formatRefundNumber(maxAvailable);
      this.notificationService.hideNotification();
    } else {
      // Si se desactiva, limpiar el monto
      this.refundAmount = 0;
      this.refundAmountDisplay = '';
    }
    this.cdr.detectChanges();
  }

  onRefundAmountChange(event: any): void {
    if (this.returnTotalPaid) {
      this.returnTotalPaid = false;
    }

    let value = event.target.value.replace(/,/g, '').replace(/[^0-9.]/g, '');

    const parts = value.split('.');
    if (parts.length > 2) {
      value = parts[0] + '.' + parts.slice(1).join('');
    }

    const numericValue = parseFloat(value) || 0;
    const maxRefundAvailable = this.getMaxRefundAvailable();


    if (numericValue > maxRefundAvailable && !this.returnTotalPaid) {

       this.refundAmount = maxRefundAvailable;
       this.refundAmountDisplay = this.formatRefundNumber(maxRefundAvailable);
       event.target.value = this.refundAmountDisplay;

       this.notificationService.showWarning('Advertencia',
         `El monto no puede ser mayor al máximo disponible: ${this.formatCurrency(maxRefundAvailable)}`);
       return;
    }

    // Si el usuario selecciona el checkbox, el valor puede ser mayor al disponible neto.
    // Debemos manejar esto. Si numericValue viene de la edición manual, validamos estricto.

    this.refundAmount = numericValue;
    this.refundAmountDisplay = this.formatRefundInputValue(value);

    // Actualizar el valor del input
    event.target.value = this.refundAmountDisplay;
  }

  private formatRefundInputValue(value: string): string {
    if (!value) return '';

    const parts = value.split('.');
    let integerPart = parts[0];
    const decimalPart = parts.length > 1 ? '.' + parts[1] : '';

    // Manejar parte entera vacía o ceros a la izquierda
    if (integerPart === '') {
      integerPart = '0';
    } else {
      const val = parseInt(integerPart);
      integerPart = isNaN(val) ? '0' : val.toString();
    }

    // Agregar separadores de miles (comas)
    integerPart = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

    return integerPart + decimalPart;
  }

  private formatRefundNumber(num: number): string {
    if (num === 0) return '';
    // Manejar decimales si existen
    const parts = num.toString().split('.');
    const integerPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const decimalPart = parts.length > 1 ? '.' + parts[1] : '';
    return integerPart + decimalPart;
  }

  private formatNumberWithDots(num: number): string {
    if (num === 0) return '';
    // Manejar decimales si existen
    const parts = num.toString().split('.');
    const integerPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    // Limitar a 2 decimales si hay muchos? Por ahora mostramos lo que hay
    const decimalPart = parts.length > 1 ? ',' + parts[1] : '';
    return integerPart + decimalPart;
  }

  onPaymentAmountChange(event: any): void {
    const value = event.target.value.replace(/\./g, ''); // Remover puntos existentes
    const numericValue = parseInt(value) || 0;

    this.newPaymentAmount = numericValue;
    this.newPaymentAmountDisplay = this.formatNumberWithDots(numericValue);

    // Actualizar el valor del input
    event.target.value = this.newPaymentAmountDisplay;
  }

  private textoMontoDevolucion(valor: number): string {
    return this.formatRefundNumber(valor);
  }

  /** Al marcar o desmarcar "Comisión" cambia el máximo; el monto se ajusta a él. */
  onComisionChange(): void {
    const max = this.getMaxRefundAvailable();
    if (this.returnTotalPaid || this.refundAmount > max) {
      this.refundAmount = max > 0 ? max : 0;
      this.refundAmountDisplay = this.refundAmount > 0 ? this.textoMontoDevolucion(this.refundAmount) : '';
    }
    this.cdr.detectChanges();
  }

  onRefundFileSelected(event: any): void {
    const file = event.target.files[0];
    if (file) {
      // Validar tamaño del archivo (máximo 10MB)
      const maxSize = 10 * 1024 * 1024; // 10MB en bytes
      if (file.size > maxSize) {
        this.notificationService.showError('Error', 'El archivo no puede ser mayor a 10MB');
        return;
      }

      // Validar tipo de archivo
      const allowedTypes = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
      if (!allowedTypes.includes(file.type)) {
        this.notificationService.showError('Error', 'Solo se permiten archivos PDF, JPG, JPEG o PNG');
        return;
      }

      this.refundFile = file;

      // Generate preview if it is an image
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (e: any) => {
          this.refundImagePreview = e.target.result;
          this.cdr.detectChanges();
        };
        reader.readAsDataURL(file);
      } else {
        this.refundImagePreview = null;
        this.cdr.detectChanges();
      }
    }
  }

  removeRefundFile(): void {
    this.refundFile = null;
    this.refundImagePreview = null;
    this.cdr.detectChanges();
  }

  processRefund(): void {
    if (!this.refundAmount || this.refundAmount <= 0) {
      this.notificationService.showError('Error', 'Debe ingresar un monto válido para la devolución');
      return;
    }

    const maxRefundAvailable = this.getMaxRefundAvailable();
    if (this.refundAmount > maxRefundAvailable) {
      this.notificationService.showError('Error', `El monto de devolución no puede ser mayor al máximo disponible: ${this.formatCurrency(maxRefundAvailable)}`);
      return;
    }

    this.confirmationService.showConfirmation(
      {
        title: 'Confirmar Devolución',
        message: `¿Está seguro de procesar una devolución de ${this.formatCurrency(this.refundAmount)}?`,
        confirmText: 'Procesar',
        cancelText: 'Cancelar',
        type: 'warning'
      },
      () => {
        this.executeRefund();
      }
    );
  }

  private executeRefund(): void {
    this.isProcessingRefund = true;
    const currentUser = StorageServices.getCurrentUser();

    if (this.refundFile) {
      // Primero subir el archivo
      const formData = new FormData();
      formData.append('file', this.refundFile);

      this.paymentService.uploadFile(formData).subscribe({
        next: (uploadResponse) => {
          // Una vez subido el archivo, procesar la devolución
          const returnAccount = {
            id: this.account.id,
            monto: this.refundAmount,
            comprobante: uploadResponse.data.id,
            responsable: currentUser?.id
          };

          this.accountService.returnAccount(returnAccount).subscribe({
            next: (response) => {
              this.isProcessingRefund = false;
              this.notificationService.showSuccess('Devolución Procesada', 'La devolución ha sido procesada exitosamente');
              this.closeRefundModal();

              // Recargar los datos de la cuenta
              this.refreshAccountData();
            },
            error: (error) => {
              this.isProcessingRefund = false;
              this.notificationService.showError('Error', 'Error al subir el comprobante: ' + (error.message || 'Error desconocido'));
            }
          });
        },
        error: (error) => {
          this.isProcessingRefund = false;
          this.notificationService.showError('Error', 'Error al subir el comprobante: ' + (error.message || 'Error desconocido'));
        }
      });
    } else {
      // Si no hay archivo, procesar sin comprobante
      const returnAccount = {
        id: this.account.id,
        monto: this.refundAmount,
        comprobante: undefined,
        responsable: currentUser?.id
      };

      this.accountService.returnAccount(returnAccount).subscribe({
        next: (response) => {
          this.isProcessingRefund = false;
          this.notificationService.showSuccess('Devolución Procesada', 'La devolución ha sido procesada exitosamente');
          this.closeRefundModal();


          this.refreshAccountData();
        },
        error: (error) => {
          this.isProcessingRefund = false;
          this.notificationService.showError('Error', 'Error al procesar la devolución: ' + (error.message || 'Error desconocido'));
        }
      });
    }
  }


  initializeDiscountValues(): void {
    if (!this.account) return;
    const descuento = this.account.descuento;
    this.discountPercentage = typeof descuento === 'string' ? parseFloat(descuento) : (descuento || 0);

    if (this.discountPercentage > 0) {
      this.originalAmount = this.account.monto;
      this.finalAmount = this.originalAmount * (1 - this.discountPercentage / 100);
    } else {
      this.originalAmount = this.account.monto;
      this.finalAmount = this.account.monto;
    }
  }

  private initializeComponentProperties(): void {
    this.documentoHermano = null;
    this.cargarPagosCompartidos();
    this.cargarValidacionHermano();
    this.showRefundModal = false;
    this.showAddPaymentForm = false;
    this.showPaymentDetailView = false;
    this.isSubmittingPayment = false;
    this.isDeletingPayment = false;
    this.isProcessingRefund = false;
    this.isEditingAmount = false;
    this.isEditingDiscount = false;

    // Inicializar propiedades de formulario
    this.newPaymentAmountDisplay = '';
    this.refundAmountDisplay = '';
    this.selectedPayment = null;
    this.deletingPaymentId = null;
    this.newPaymentImage = null;
    this.refundFile = null;
    this.refundImagePreview = null;

    // Forzar detección de cambios múltiple
    this.cdr.markForCheck();
    this.cdr.detectChanges();

    // Usar setTimeout para asegurar que los cambios se apliquen en el próximo ciclo
    setTimeout(() => {
      this.cdr.detectChanges();
    }, 0);
  }

  startEditingDiscount(): void {
    this.isEditingDiscount = true;
    this.cdr.detectChanges();
  }

  cancelEditingDiscount(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.isEditingDiscount = false;
    // Restaurar el descuento original
    const descuento = this.account.descuento;
    this.discountPercentage = typeof descuento === 'string' ? parseFloat(descuento) : (descuento || 0);
    this.calculateDiscount();
    this.cdr.detectChanges();
  }

  saveDiscount(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    if (this.discountPercentage >= 0 && this.discountPercentage <= 100) {
      // Si es la primera vez aplicando descuento, usar el monto actual como original
      if (this.account.descuento === 0 || !this.account.descuento) {
        this.originalAmount = this.account.monto;
      }

      this.calculateDiscount();
      this.updateAccountAmount();
      this.isEditingDiscount = false;
    }
  }

  calculateDiscount(): void {
    const discountAmount = (this.originalAmount * this.discountPercentage) / 100;
    this.finalAmount = this.originalAmount - discountAmount;
  }

  onDiscountPercentageChange(): void {
    if (this.discountPercentage < 0) {
      this.discountPercentage = 0;
    } else if (this.discountPercentage > 100) {
      this.discountPercentage = 100;
    }
    this.calculateDiscount();
  }

  private updateAccountAmount(): void {
    // Guardar valores anteriores para rollback
    const previousMonto = this.account.monto;
    const previousDescuento = this.account.descuento;
    const previousMontoDescuento = (this.account as any).monto_descuento;

    const montoDescuento = this.discountPercentage === 0 ? 0 : this.finalAmount;

    // Actualización optimista del modelo local
    this.account.monto = this.originalAmount;
    this.account.descuento = this.discountPercentage;
    (this.account as any).monto_descuento = montoDescuento;

    const updateData = {
      monto: this.originalAmount,
      descuento: this.discountPercentage,
      monto_descuento: montoDescuento
    };

    this.accountService.updateAccountReceivable(this.account.id, updateData).subscribe({
      next: (response) => {
        this.notificationService.showSuccess('Éxito', 'Descuento aplicado correctamente');
        this.checkAndUpdateAccountStatus();
        this.llamarFuncion.emit();
      },
      error: (error) => {
        // Rollback en caso de error
        this.account.monto = previousMonto;
        this.account.descuento = previousDescuento;
        (this.account as any).monto_descuento = previousMontoDescuento;
        this.initializeDiscountValues();
        this.notificationService.showError('Error', 'Error al aplicar el descuento');
      }
    });
  }

  private checkAndUpdateAccountStatus(): void {
    const totalPaid = this.getTotalPaid();
    const shouldBePaid = totalPaid >= this.finalAmount;

    // Only update if the status needs to change
    if (shouldBePaid && this.account.estado === 'PENDIENTE') {
      this.updateAccountStatus('PAGADA');
    } else if (!shouldBePaid && (this.account.estado === 'PAGADA' || this.account.estado === 'POR VALIDAR')) {
      this.updateAccountStatus('PENDIENTE');
    }
  }


  private updateAccountStatus(newStatus: 'PAGADA' | 'PENDIENTE'): void {
    this.accountService.updateAccountReceivable(this.account.id, {
      estado: newStatus
    }).subscribe({
      next: (response) => {
        this.account.estado = newStatus;
        this.llamarFuncion.emit();
      }
    });
  }

  // ===== Segundo / tercer hermano: validación de parentesco =====
  /** Documento ya registrado para este estudiante con este acudiente (sirve para inscripciones futuras). */
  validacionPrevia: any = null;
  documentoHermano: File | null = null;
  validandoHermano = false;

  get esCuentaHermano(): boolean {
    return /(segundo|tercer)\s+hermano/i.test(String((this.account?.curso_id as any)?.nombre || ''));
  }

  get cuentaHermanoValidada(): boolean {
    return (this.account as any)?.validacion_hermano === 'VALIDADA';
  }

  get pagoHermanoCompleto(): boolean {
    return this.finalAmount > 0 && this.getTotalPaid() >= this.finalAmount;
  }

  get puedeValidarHermano(): boolean {
    const estado = (this.account?.estado || '').toUpperCase();
    return this.esCuentaHermano && !this.cuentaHermanoValidada && this.pagoHermanoCompleto && !this.validandoHermano &&
      (estado === 'POR VALIDAR' || estado === 'PENDIENTE' || estado === 'PAGADA') &&
      (!!this.documentoHermano || !!this.validacionPrevia);
  }

  /** Qué le falta a la cuenta para poder validarla (texto de ayuda bajo el botón). */
  get faltaParaValidar(): string {
    if (this.cuentaHermanoValidada) return '';
    if (!this.pagoHermanoCompleto) return 'Se habilita cuando el total pagado sea igual al valor de la cuenta.';
    if (!this.documentoHermano && !this.validacionPrevia) return 'Anexa el documento que verifica la identidad del estudiante y que es hijo del acudiente.';
    return '';
  }

  private idDe(v: any): string {
    return v && typeof v === 'object' ? v.id : (v || '');
  }

  cargarValidacionHermano(): void {
    this.validacionPrevia = null;
    const estudiante = this.idDe(this.account?.estudiante_id);
    const cliente = this.idDe(this.account?.cliente_id);
    if (!this.esCuentaHermano || !estudiante || !cliente) return;
    this.accountService.getValidacionHermano(estudiante, cliente, (this.account as any)?.edicion_programa ?? null).subscribe(v => {
      this.validacionPrevia = v;
      this.cdr.markForCheck();
      this.cdr.detectChanges();
    });
  }

  urlDocumentoHermano(): string {
    const id = this.validacionPrevia?.documento?.id;
    return id ? `${this.paymentService.getDirectusUrl()}/assets/${id}` : '';
  }

  onDocumentoHermano(event: Event): void {
    const input = event.target as HTMLInputElement;
    const archivo = input.files && input.files[0];
    if (!archivo) return;
    const tipoValido = archivo.type === 'application/pdf' || archivo.type.startsWith('image/');
    if (!tipoValido) {
      this.notificationService.showError('Archivo no válido', 'Anexa un PDF o una imagen (JPG, PNG).');
      input.value = '';
      return;
    }
    if (archivo.size > 10 * 1024 * 1024) {
      this.notificationService.showError('Archivo muy grande', 'El documento no puede pesar más de 10 MB.');
      input.value = '';
      return;
    }
    this.documentoHermano = archivo;
    this.cdr.detectChanges();
  }

  quitarDocumentoHermano(input?: HTMLInputElement): void {
    this.documentoHermano = null;
    if (input) input.value = '';
    this.cdr.detectChanges();
  }

  validarCuentaHermano(): void {
    if (!this.puedeValidarHermano) return;
    const estudiante = this.student ? `${this.student.nombre || ''} ${this.student.apellido || ''}`.trim() : 'el estudiante';
    this.confirmationService.showConfirmation({
      title: 'Validar cuenta',
      message: `La cuenta de ${estudiante} quedará pagada y al acudiente le llegará la confirmación de la inscripción. ` +
        'El documento queda guardado para esta edición: si vuelve a inscribirlo como hermano en la misma edición, la cuenta pasará a pagada automáticamente. En otra edición se debe validar de nuevo.',
      confirmText: 'Validar cuenta',
      cancelText: 'Cancelar',
      type: 'info'
    }, () => this.ejecutarValidacionHermano());
  }

  private ejecutarValidacionHermano(): void {
    this.validandoHermano = true;
    this.cdr.detectChanges();
    const cuenta = { id: this.account.id, estudianteId: this.idDe(this.account.estudiante_id), clienteId: this.idDe(this.account.cliente_id) };
    const terminar = (ok: boolean, mensaje?: string) => {
      this.ngZone.run(() => {
        this.validandoHermano = false;
        if (ok) {
          this.account.estado = 'PAGADA';
          (this.account as any).validacion_hermano = 'VALIDADA';
          this.documentoHermano = null;
          this.cargarValidacionHermano();
          this.llamarFuncion.emit();
          this.notificationService.showSuccess('Cuenta validada', 'La cuenta quedó pagada y se envió la confirmación al acudiente.');
        } else {
          this.notificationService.showError('No se pudo validar', mensaje || 'Intenta de nuevo.');
        }
        this.cdr.detectChanges();
      });
    };
    const validar = (documentoId: string | null) => this.accountService.validarCuentaHermano(cuenta, documentoId).subscribe({
      next: () => terminar(true),
      error: (e) => terminar(false, this.getErrorMessage(e))
    });
    if (!this.documentoHermano) {
      validar(null);
      return;
    }
    const formData = new FormData();
    formData.append('file', this.documentoHermano);
    this.paymentService.uploadFile(formData).subscribe({
      next: (r: any) => {
        const id = r?.data?.id;
        if (!id) { terminar(false, 'No se pudo subir el documento.'); return; }
        validar(id);
      },
      error: (e) => terminar(false, this.getErrorMessage(e))
    });
  }

  // ===== Rediseño: ayudas visuales (solo lectura de datos ya cargados) =====
  private readonly avatarColors = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];

  get student(): any {
    const s: any = this.account?.estudiante_id as any;
    return s && typeof s === 'object' ? s : null;
  }

  getInitials(name?: string): string {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    return (parts[0].charAt(0) + (parts.length > 1 ? parts[1].charAt(0) : '')).toUpperCase();
  }

  getAvatarColor(seed?: string): string {
    const text = seed || '';
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    }
    return this.avatarColors[hash % this.avatarColors.length];
  }

  getStudentSubtitle(): string {
    const partes: string[] = [];
    if (this.account?.schoolName) partes.push(this.account.schoolName);
    const grado = this.student?.grado;
    if (grado !== null && grado !== undefined && String(grado).trim() !== '') partes.push(`Grado ${grado}`);
    return partes.join(' · ') || 'Sin colegio';
  }

  getClientFullName(): string {
    const c = this.client;
    if (!c) return this.account?.clientName || 'N/A';
    return `${c.nombre || ''} ${c.apellido || ''}`.trim() || 'N/A';
  }

  getRemainingBalanceDisplay(): number {
    if (this.esTrasladada) return 0;
    const pendiente = this.getRemainingBalance();
    return pendiente > 0 ? pendiente : 0;
  }

  getPaymentProgressRounded(): number {
    const p = this.getPaymentProgress();
    return Number.isFinite(p) ? Math.round(p) : 0;
  }

  getApprovedPaymentsCount(): number {
    return this.payments.filter(p => p.estado === 'PAGADO').length;
  }

  getDeadlineText(): string {
    if (this.esTrasladada) return 'Fondos trasladados';
    const raw = this.account?.fecha_finalizacion;
    if (!raw) return 'Sin fecha límite';
    if (this.getRemainingBalance() <= 0) return 'Cuenta al día';
    const [y, m, d] = raw.toString().substring(0, 10).split('-').map(Number);
    if (!y || !m || !d) return 'Sin fecha límite';
    const limite = new Date(y, m - 1, d);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const dias = Math.round((limite.getTime() - hoy.getTime()) / 86400000);
    if (dias > 1) return `Vence en ${dias} días`;
    if (dias === 1) return 'Vence mañana';
    if (dias === 0) return 'Vence hoy';
    return dias === -1 ? 'Venció hace 1 día' : `Venció hace ${Math.abs(dias)} días`;
  }

  getAccountEstadoLabel(): string {
    const estado = (this.account?.estado || '').toUpperCase();
    switch (estado) {
      case 'PAGADA': return 'Pagada';
      case 'PENDIENTE': return 'Pendiente';
      case 'DEVOLUCION': return 'Devolución';
      case 'SALDO_0': return 'Saldo 0';
      case 'POR VALIDAR': return 'Por validar';
      case ESTADO_TRASLADADA: return 'Traslado de fondos';
      default: return this.account?.estado || 'N/A';
    }
  }

  getAccountEstadoClass(): string {
    const estado = (this.account?.estado || '').toUpperCase();
    switch (estado) {
      case 'PAGADA': return 'tm-ok';
      case 'PENDIENTE': return 'tm-pend';
      case 'DEVOLUCION': return 'tm-mal';
      case ESTADO_TRASLADADA: return 'cxc-trasladada';
      case 'POR VALIDAR': return 'tm-porvalidar';
      default: return 'tm-neu';
    }
  }

  getPaymentEstadoClass(payment: PaymentModel): string {
    const estado = (payment?.estado || '').toUpperCase();
    if (estado === 'PAGADO') return 'tm-ok';
    if (estado === 'RECHAZADA' || estado === 'RECHAZADO' || estado === 'DEVOLUCION') return 'tm-mal';
    if (estado === ESTADO_PAGO_TRASLADADO) return 'cxc-trasladada';
    return 'tm-pend';
  }

  getPaymentsWithObservations(): PaymentModel[] {
    return this.payments.filter(p => {
      const raw = (p as any)?.observaciones;
      return raw !== null && raw !== undefined && String(raw).trim() !== '';
    });
  }

  getPaymentLabel(payment: PaymentModel, index: number): string {
    if (payment.estado === 'DEVOLUCION') return 'Devolución';
    if (payment.estado === ESTADO_PAGO_TRASLADADO) return 'Pago trasladado';
    if (payment.metodo_pago === METODO_TRASLADO) return 'Traslado recibido';
    return `Pago ${index + 1}`;
  }

  getDiscountAmount(): number {
    return this.originalAmount - this.finalAmount;
  }
}
