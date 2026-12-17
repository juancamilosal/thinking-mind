import { Component, OnInit, OnDestroy, inject } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { PaymentService } from '../../../../core/services/payment.service';
import { WompiTariffService, WompiTariff } from '../../../../core/services/wompi-tariff.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { DescargaExcelService } from '../../../../core/services/descarga-excel.service';
import { ResponseAPI } from '../../../../core/models/ResponseAPI';
import {PaymentModel} from '../../../../core/models/AccountReceivable';
import { PaymentDetailComponent } from '../accounts-receivable/payment-detail/payment-detail';

@Component({
  selector: 'app-payments',
  standalone: true,
  imports: [FormsModule, PaymentDetailComponent],
  templateUrl: './payments.html',
  styleUrl: './payments.scss'
})
export class Payments implements OnInit, OnDestroy {
  payments: PaymentModel[] = [];
  searchTerm: string = '';
  isLoading: boolean = false;
  selectedPayment: PaymentModel | null = null;
  showPaymentDetail: boolean = false;
  isDownloadingExcel: boolean = false;

  // Propiedades para filtros de fecha
  startDate: string = '';
  endDate: string = '';

  // Filtro por método de pago (casillas)
  metodosPago: { metodo: string; total: number }[] = [];
  metodosSeleccionados: string[] = [];

  // Propiedades de paginación Directus
  currentPage = 1;
  itemsPerPage = 10;
  totalItems = 0;
  totalPages = 0;
  itemsPerPageOptions = [5, 10, 15, 20, 50, 100, 200, 300];
  Math = Math; // Para usar Math.min en el template



  // Propiedades para las tarifas Wompi
  wompiTariffs: WompiTariff = {
    tarifa: 0,
    comision: 0,
    iva: 0,
    retencion_fuente: 0
  };
  isLoadingTariffs: boolean = false;
  isUpdatingTariffs: boolean = false;
  currentTariffId: number | null = null;
  
  // Propiedad para el acordeón
  isAccordionOpen: boolean = false;

  private readonly descargaExcel = inject(DescargaExcelService);

  constructor(
    private paymentService: PaymentService,
    private wompiTariffService: WompiTariffService,
    private notificationService: NotificationService
  ) {}

  ngOnInit() {
    this.loadPaymentsPage();
    this.loadWompiTariffs();
    this.paymentService.getMetodosPago().subscribe({
      next: (m) => this.metodosPago = m.sort((a, b) => this.formatPaymentMethod(a.metodo).localeCompare(this.formatPaymentMethod(b.metodo), 'es')),
      error: () => this.metodosPago = []
    });
  }

  metodoMarcado(metodo: string): boolean {
    return this.metodosSeleccionados.includes(metodo);
  }

  toggleMetodo(metodo: string): void {
    this.metodosSeleccionados = this.metodoMarcado(metodo)
      ? this.metodosSeleccionados.filter(m => m !== metodo)
      : [...this.metodosSeleccionados, metodo];
    this.currentPage = 1;
    this.loadPaymentsPage();
  }

  limpiarMetodos(): void {
    this.metodosSeleccionados = [];
    this.currentPage = 1;
    this.loadPaymentsPage();
  }

  loadWompiTariffs(): void {
    this.isLoadingTariffs = true;
    this.wompiTariffService.getWompiTariffs().subscribe({
      next: (response: ResponseAPI<WompiTariff[]>) => {
        if (response.data && response.data.length > 0) {
          // Tomar la primera tarifa encontrada
          const firstTariff = response.data[0];
          this.wompiTariffs = {
            tarifa: firstTariff.tarifa,
            comision: firstTariff.comision,
            iva: firstTariff.iva,
            retencion_fuente: firstTariff.retencion_fuente
          };
          this.currentTariffId = firstTariff.id || null;
        } else {
          // Si no hay tarifas, crear una nueva
          this.createInitialTariff();
        }
        this.isLoadingTariffs = false;
      },
      error: (error) => {
        console.error('Error al cargar las tarifas Wompi:', error);
        this.notificationService.showError('Error al cargar las tarifas de Wompi');
        this.isLoadingTariffs = false;
      }
    });
  }

  createInitialTariff(): void {
    const initialTariff = {
      tarifa: 3.4,
      comision: 900,
      iva: 19,
      retencion_fuente: 1.5
    };

    this.wompiTariffService.createWompiTariff(initialTariff).subscribe({
      next: (response: ResponseAPI<WompiTariff>) => {
        if (response.data) {
          this.wompiTariffs = {
            tarifa: response.data.tarifa,
            comision: response.data.comision,
            iva: response.data.iva,
            retencion_fuente: response.data.retencion_fuente
          };
          this.currentTariffId = response.data.id || null;
          this.notificationService.showSuccess('Éxito', 'Tarifas iniciales creadas correctamente');
        }
      },
      error: (error) => {
        console.error('Error al crear las tarifas iniciales:', error);
        this.notificationService.showError('Error al crear las tarifas iniciales');
      }
    });
  }

  updateWompiTariffs(): void {
    if (!this.currentTariffId) {
      this.notificationService.showError('No se encontró el ID de la tarifa para actualizar');
      return;
    }

    this.isUpdatingTariffs = true;

    const updatedTariff = {
      tarifa: this.wompiTariffs.tarifa,
      comision: this.wompiTariffs.comision,
      iva: this.wompiTariffs.iva,
      retencion_fuente: this.wompiTariffs.retencion_fuente
    };

    this.wompiTariffService.updateWompiTariff(this.currentTariffId, updatedTariff).subscribe({
      next: (response: ResponseAPI<WompiTariff>) => {
        this.notificationService.showSuccess('Éxito', 'Tarifas de Wompi actualizadas correctamente');
        this.isUpdatingTariffs = false;
      },
      error: (error) => {
        console.error('Error al actualizar las tarifas Wompi:', error);
        this.notificationService.showError('Error al actualizar las tarifas de Wompi');
        this.isUpdatingTariffs = false;
      }
    });
  }

  loadPaymentsPage(): void {
    this.isLoading = true;
    this.paymentService.getPayments(
      this.currentPage,
      this.itemsPerPage,
      this.searchTerm.trim() || undefined,
      this.startDate || undefined,
      this.endDate || undefined,
      this.metodosSeleccionados
    ).subscribe({
      next: (response: ResponseAPI<PaymentModel[]>) => {
        this.payments = response.data || [];
        // Usar filter_count cuando hay filtros aplicados, sino total_count
        this.totalItems = response.meta?.filter_count || response.meta?.total_count || 0;
        this.totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
      },
      error: (error) => {
        console.error('Error loading payments:', error);
        this.notificationService.showError('Error al cargar los pagos');
      },
      complete: () => {
        this.isLoading = false;
      }
    });
  }

  onPageChange(page: number): void {
    if (page >= 1 && page <= this.totalPages && page !== this.currentPage) {
      this.currentPage = page;
      this.loadPaymentsPage();
    }
  }

  onItemsPerPageChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.itemsPerPage = parseInt(target.value);
    this.currentPage = 1;
    this.loadPaymentsPage();
  }

  getPaginationArray(): number[] {
    const pages: number[] = [];
    const maxVisiblePages = 5;
    let startPage = Math.max(1, this.currentPage - Math.floor(maxVisiblePages / 2));
    let endPage = Math.min(this.totalPages, startPage + maxVisiblePages - 1);

    if (endPage - startPage + 1 < maxVisiblePages) {
      startPage = Math.max(1, endPage - maxVisiblePages + 1);
    }

    for (let i = startPage; i <= endPage; i++) {
      pages.push(i);
    }

    return pages;
  }

  onSearchInputChange(event: any) {
    this.searchTerm = event.target.value;
    // Realizar búsqueda en tiempo real con debounce
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }
    this.searchTimeout = setTimeout(() => {
      this.performSearch();
    }, 500); // Esperar 500ms después de que el usuario deje de escribir
  }

  onSearch() {
    this.currentPage = 1;
    this.loadPaymentsPage();
  }

  private searchTimeout: any;

  performSearch() {
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }
    this.currentPage = 1;
    this.loadPaymentsPage();
  }

  // Método para mostrar el detalle del pago
  viewPaymentDetail(payment: PaymentModel) {
    this.selectedPayment = payment;
    this.showPaymentDetail = true;
  }

  // Método para volver al listado de pagos
  backToPaymentHistory() {
    this.showPaymentDetail = false;
    this.selectedPayment = null;
  }

  async downloadExcel(): Promise<void> {
    const alcance = await this.descargaExcel.preguntar({ que: 'los pagos', filtros: this.filtrosParaExcel() });
    if (!alcance) return;

    this.isDownloadingExcel = true;
    try {
      const filtrado = alcance === 'filtrado';
      const pagos = await this.descargaExcel.traerTodo<PaymentModel>((pagina, limite) => this.paymentService.getPayments(
        pagina,
        limite,
        filtrado ? this.searchTerm.trim() || undefined : undefined,
        filtrado ? this.startDate || undefined : undefined,
        filtrado ? this.endDate || undefined : undefined,
        filtrado ? this.metodosSeleccionados : undefined
      ));
      if (pagos.length === 0) {
        this.notificationService.showWarning('Sin datos', 'No hay pagos para descargar.');
        return;
      }

      let ExcelJS: any;
      let Workbook: any;

      ExcelJS = await import('exceljs');
      if (ExcelJS.default && ExcelJS.default.Workbook) {
        Workbook = ExcelJS.default.Workbook;
      } else if (ExcelJS.Workbook) {
        Workbook = ExcelJS.Workbook;
      } else {
        throw new Error('No se pudo encontrar la clase Workbook');
      }

      const workbook = new Workbook();
      const worksheet = workbook.addWorksheet('Pagos');

      worksheet.columns = [
        { header: 'Pagador', key: 'pagador', width: 28 },
        { header: 'Responsable', key: 'responsable', width: 28 },
        { header: 'Valor', key: 'valor', width: 16 },
        { header: 'Fecha de Pago', key: 'fecha_pago', width: 16 },
        { header: 'Método de Pago', key: 'metodo_pago', width: 22 },
        { header: 'Estado', key: 'estado', width: 14 },
        { header: 'Núm. Transacción', key: 'numero_transaccion', width: 20 }
      ];

      worksheet.getRow(1).font = { bold: true };

      for (const payment of pagos as any[]) {
        const responsable = payment.responsable
          ? `${payment.responsable?.first_name || ''} ${payment.responsable?.last_name || ''}`.trim()
          : '';
        worksheet.addRow({
          pagador: payment.pagador || '',
          responsable,
          valor: payment.valor ?? 0,
          fecha_pago: payment.fecha_pago ? this.formatDate(payment.fecha_pago) : '',
          metodo_pago: payment.metodo_pago ? this.formatPaymentMethod(payment.metodo_pago) : '',
          estado: payment.estado || '',
          numero_transaccion: payment.numero_transaccion || ''
        });
      }

      const datePart = new Date().toISOString().split('T')[0];
      const fileName = `Pagos_${datePart}.xlsx`;
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (error: any) {
      console.error('Error al generar Excel:', error);
      this.notificationService.showError('Error', error?.message || 'No se pudo generar el Excel.');
    } finally {
      this.isDownloadingExcel = false;
    }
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
    }); // Esto devuelve DD/MM/YYYY
  }

  // Clase de estado del rediseño (tm-ok / tm-pend / tm-mal / tm-neu)
  getStatusColor(estado: string): string {
    switch (estado) {
      case 'PAGADO':
      case 'Completado':
        return 'tm-ok';
      case 'PENDIENTE':
      case 'Pendiente':
        return 'tm-pend';
      case 'RECHAZADA':
      case 'RECHAZADO':
      case 'Cancelado':
        return 'tm-mal';
      default:
        return 'tm-neu';
    }
  }

  // ---- Apoyos visuales del rediseño (solo presentación) ----
  private readonly coloresAvatar = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];

  /** Filtros aplicados, para mostrarlos en la ventana de descarga del Excel. */
  private filtrosParaExcel(): string[] {
    const f: string[] = [];
    if (this.searchTerm.trim()) f.push(`Búsqueda: «${this.searchTerm.trim()}»`);
    if (this.startDate) f.push(`Desde ${this.startDate}`);
    if (this.endDate) f.push(`Hasta ${this.endDate}`);
    if (this.metodosSeleccionados.length) f.push(`Método de pago: ${this.metodosSeleccionados.map(m => this.formatPaymentMethod(m)).join(', ')}`);
    return f;
  }

  get hayFiltros(): boolean {
    return !!(this.searchTerm.trim() || this.startDate || this.endDate || this.metodosSeleccionados.length);
  }

  /** Suma de los pagos aprobados (PAGADO) de la página cargada. */
  get totalPagadoPagina(): number {
    return this.payments
      .filter(p => p.estado === 'PAGADO' || p.estado === 'Completado')
      .reduce((total, p) => total + (Number(p.valor) || 0), 0);
  }

  get pagadosPagina(): number {
    return this.payments.filter(p => p.estado === 'PAGADO' || p.estado === 'Completado').length;
  }

  formatNumber(valor: number): string {
    return new Intl.NumberFormat('es-CO').format(valor || 0);
  }

  iniciales(nombre: string | undefined | null): string {
    const partes = (nombre || '').trim().split(/\s+/).filter(Boolean);
    if (partes.length === 0) return '—';
    const primera = partes[0][0] || '';
    const segunda = partes.length > 1 ? partes[1][0] : (partes[0][1] || '');
    return (primera + segunda).toUpperCase();
  }

  colorAvatar(indice: number): string {
    return this.coloresAvatar[indice % this.coloresAvatar.length];
  }

  /** Fecha y hora del pago, p. ej. «28 nov 2026 · 17:13». */
  fechaHora(dateString: string): string {
    if (!dateString) return '—';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    const dia = date.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Bogota' }).replace(/\./g, '').replace(/ de /g, ' ');
    const hora = date.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: false, timeZone: 'America/Bogota' });
    return `${dia} · ${hora}`;
  }

  // Métodos para filtros de fecha
  onDateFilterChange(): void {
    this.currentPage = 1;
    this.loadPaymentsPage();
  }

  clearDateFilters(): void {
    this.startDate = '';
    this.endDate = '';
    this.currentPage = 1;
    this.loadPaymentsPage();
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
    if (method === 'BANCOLOMBIA_BNPL') {
      return 'BANCOLOMBIA BNPL';
    }
    if (method === 'SU_PLUS') {
      return 'SU+ PAY';
    }
    return method;
  }

  ngOnDestroy() {
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }
  }

  // Método para alternar el acordeón
  toggleAccordion(): void {
    this.isAccordionOpen = !this.isAccordionOpen;
  }
}
