import {Component, OnInit, ChangeDetectorRef, inject} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {ActivatedRoute, Router} from '@angular/router';
import {AccountReceivableFormComponent} from '../accounts-receivable/account-recevable-form/account-receivable-form';
import {AccountReceivableDetailAyoComponent} from './account-receivable-detail/account-receivable-detail';
import {AccountReceivable} from '../../../../core/models/AccountReceivable';
import {AccountReceivableService} from '../../../../core/services/account-receivable.service';
import {ConfirmationService} from '../../../../core/services/confirmation.service';
import {NotificationService} from '../../../../core/services/notification.service';
import { DescargaExcelService } from '../../../../core/services/descarga-excel.service';
import { StorageServices } from '../../../../core/services/storage.services';

@Component({
  selector: 'app-accounts-receivable-ayo',
  imports: [CommonModule, FormsModule, AccountReceivableFormComponent, AccountReceivableDetailAyoComponent],
  templateUrl: './accounts-receivable-ayo.html',
  styleUrls: ['../accounts-receivable/accounts-receivable.css', './accounts-receivable-ayo.css'],
  standalone: true
})
export class AccountsReceivableAyo implements OnInit {
  showForm = false;
  showDetail = false;
  selectedAccount: AccountReceivable | null = null;
  accounts: AccountReceivable[] = [];
  isLoading = false;
  // Search
  searchTerm: string = '';

  // User role and colegio info
  userRole: string = '';
  userColegioId: string = '';
  isRector: boolean = false;

  // Filtros
  filters = {
    colegio: '',
    fechaCreacionDesde: '',
    fechaCreacionHasta: '',
    estado: ''
  };

  // Pagination properties
  currentPage = 1;
  itemsPerPage = 10;
  totalItems = 0;
  totalPages = 0;
  itemsPerPageOptions = [5, 10, 15, 20, 50, 100, 200, 300];
  Math = Math; // Para usar Math.min en el template
  isDownloadingExcel: boolean = false;
  get totalAbonado(): number {
    return (this.accounts || []).reduce((sum, account) => {
      const value = Number((account as any)?.saldo ?? 0);
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0);
  }

  private readonly descargaExcel = inject(DescargaExcelService);

  constructor(
    private accountService: AccountReceivableService,
    private cdr: ChangeDetectorRef,
    private route: ActivatedRoute,
    private router: Router,
    private confirmationService: ConfirmationService,
    private notificationService: NotificationService
  ) {
  }

  goBack(): void {
    this.router.navigate(['/private/ayo']);
  }

  ngOnInit(): void {
    // Obtener información del usuario desde StorageServices
    const user = StorageServices.getCurrentUser();
    if (user) {
      this.userRole = user.role;
      this.userColegioId = user.colegio_id;
      this.isRector = user.role === 'a4ed6390-5421-46d1-b81e-5cad06115abc';
    }

    // Si es rector, cargar solo las cuentas de su colegio
    if (this.isRector && this.userColegioId) {
      // Pre-configurar filtro de colegio si es necesario, o manejarlo en applyFilters
      // this.filters.colegio = ... (no necesario si usamos colegio_id)
    }
    
    // Cargar cuentas aplicando filtros
    this.applyFilters();

    this.route.queryParams.subscribe(params => {
      const cuentaCobrarId = params['cuentaCobrarId'];
      if (cuentaCobrarId) {
        this.loadAndShowAccountDetail(cuentaCobrarId);
      }
    });
  }

  // Método para manejar cambios en los filtros
  onFilterChange(): void {
    this.currentPage = 1; // Resetear a la primera página cuando se aplican filtros
    this.applyFilters();
  }

  /**
   * Parámetros para getFilteredAccountsReceivable. Siempre solo cuentas AYO y, para el
   * rector, solo su colegio. Con `conFiltrosPantalla` en false no se aplica nada más.
   */
  private construirFiltros(conFiltrosPantalla: boolean): any {
    const filterParams: any = {
      es_programa_ayo: true // Filtro obligatorio para este componente
    };

    // Si es rector, filtrar por su colegio
    if (this.isRector && this.userColegioId) {
      filterParams.colegio_id = this.userColegioId;
    }
    if (!conFiltrosPantalla) {
      return filterParams;
    }

    // Incluir el término de búsqueda si existe
    if (this.searchTerm.trim()) {
      filterParams.search = this.searchTerm.trim();
    }

    if (this.filters.colegio.trim()) {
      filterParams.colegio = this.filters.colegio.trim();
    }

    if (this.filters.fechaCreacionDesde) {
      filterParams.fecha_creacion_desde = this.filters.fechaCreacionDesde;
    }

    if (this.filters.fechaCreacionHasta) {
      filterParams.fecha_creacion_hasta = this.filters.fechaCreacionHasta;
    }

    if (this.filters.estado) {
      filterParams.estado = this.filters.estado;
    }
    return filterParams;
  }

  /** Filtros aplicados, para mostrarlos en la ventana de descarga del Excel. */
  private filtrosParaExcel(): string[] {
    const f: string[] = [];
    if (this.searchTerm.trim()) f.push(`Búsqueda: «${this.searchTerm.trim()}»`);
    if (this.filters.estado) {
      const chip = this.estadoChips.find(c => c.value === this.filters.estado);
      f.push(`Estado: ${chip?.label || this.filters.estado}`);
    }
    if (this.filters.colegio.trim()) f.push(`Colegio: ${this.filters.colegio.trim()}`);
    if (this.filters.fechaCreacionDesde) f.push(`Creada desde ${this.filters.fechaCreacionDesde}`);
    if (this.filters.fechaCreacionHasta) f.push(`Creada hasta ${this.filters.fechaCreacionHasta}`);
    return f;
  }

  // Método para aplicar filtros
  private applyFilters(): void {
    this.isLoading = true;

    const filterParams: any = this.construirFiltros(true);
    filterParams.page = this.currentPage;
    filterParams.limit = this.itemsPerPage;

    // Llamar al servicio con los filtros
    this.accountService.getFilteredAccountsReceivable(filterParams).subscribe({
      next: (response) => {
        this.accounts = response.data || [];

        // Como siempre filtramos por es_programa_ayo, preferimos filter_count
        // Si filter_count viene definido, lo usamos. Si no, usamos total_count.
        this.totalItems = response.meta?.filter_count !== undefined 
          ? response.meta.filter_count 
          : (response.meta?.total_count || 0);

        // Calcular totalPages correctamente
        this.totalPages = this.totalItems > 0 ? Math.ceil(this.totalItems / this.itemsPerPage) : 0;

        // Si no hay resultados, resetear a página 1
        if (this.totalItems === 0) {
          this.currentPage = 1;
        }
        // Si la página actual es mayor que el total de páginas disponibles, ir a la primera página
        else if (this.currentPage > this.totalPages && this.totalPages > 0) {
          this.currentPage = 1;
          // Recargar con la página corregida
          setTimeout(() => {
            this.applyFilters();
          }, 0);
          return;
        }

        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }

  // Método para verificar si hay filtros activos
  hasActiveFilters(): boolean {
    return !!(
      this.searchTerm.trim() ||
      this.filters.colegio.trim() ||
      this.filters.fechaCreacionDesde ||
      this.filters.fechaCreacionHasta ||
      this.filters.estado
    );
  }

  onSearch(): void {
    this.currentPage = 1; // Resetear a la primera página cuando se busca
    this.applyFilters();
  }

  onSearchChange(term: string): void {
    this.searchTerm = term;
    if (term === '') {
      this.onSearch();
    }
  }

  onClearFilters(): void {
    this.searchTerm = '';
    this.filters = {
      colegio: '',
      fechaCreacionDesde: '',
      fechaCreacionHasta: '',
      estado: ''
    };
    this.currentPage = 1;
    this.applyFilters();
  }

  toggleForm() {
    this.showForm = !this.showForm;
  }

  openForm() {
    this.showForm = true;
  }

  closeForm() {
    this.showForm = false;
  }

  onAccountCreated(account: AccountReceivable) {
    this.accounts.unshift(account);
    this.showForm = false;
    this.applyFilters(); // Recargar la lista
    
    // Mostrar notificación de éxito
    this.notificationService.showSuccess('Éxito', 'Cuenta por cobrar creada exitosamente');
  }

  loadAndShowAccountDetail(id: string) {
    this.isLoading = true;
    const fields = '*,cliente_id.*,estudiante_id.*,estudiante_id.colegio_id.*,pagos.*,pagos.responsable.*,curso_id.*';
    this.accountService.getAccountById(id, fields).subscribe({
      next: (response) => {
        if (response.data) {
          this.selectedAccount = response.data;
          this.showDetail = true;
        }
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
        this.notificationService.showError('Error', 'Error al cargar los detalles de la cuenta');
      }
    });
  }

  showAccountDetail(account: AccountReceivable) {
    this.selectedAccount = account;
    this.showDetail = true;
  }

  closeDetail() {
    this.showDetail = false;
    this.selectedAccount = null;
    // Remove query param
    this.router.navigate([], {
      queryParams: {
        cuentaCobrarId: null
      },
      queryParamsHandling: 'merge'
    });
    this.applyFilters(); // Recargar para actualizar estados si hubo pagos
  }

  // Vista (diseño tm-*)
  readonly estadoChips: { value: string; label: string }[] = [
    { value: '', label: 'Todas' },
    { value: 'PENDIENTE', label: 'Pendientes' },
    { value: 'PAGADA', label: 'Pagadas' },
    { value: 'DEVOLUCION', label: 'Devolución' },
    { value: 'SALDO_0', label: 'Saldo 0' }
  ];
  private readonly avatarColors = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];

  setEstadoFilter(value: string): void {
    if (this.filters.estado === value) return;
    this.filters.estado = value;
    this.onFilterChange();
  }

  getFinalAmount(account: AccountReceivable): number {
    const monto = Number(account?.monto) || 0;
    const descuento = Number(account?.descuento) || 0;
    return descuento > 0 ? monto * (1 - descuento / 100) : monto;
  }

  getPendingBalance(account: AccountReceivable): number {
    const pendiente = this.getFinalAmount(account) - (Number(account?.saldo) || 0);
    return pendiente > 0 ? Math.round(pendiente) : 0;
  }

  get totalPendientePagina(): number {
    return (this.accounts || []).reduce((t, a) => t + this.getPendingBalance(a), 0);
  }

  get totalFacturadoPagina(): number {
    return (this.accounts || []).reduce((t, a) => t + this.getFinalAmount(a), 0);
  }

  get porcentajeAbonadoPagina(): number {
    const total = this.totalFacturadoPagina;
    return total > 0 ? Math.round((this.totalAbonado / total) * 100) : 0;
  }

  getEstadoLabel(account: AccountReceivable): string {
    const estado = (account?.estado || '').toUpperCase();
    return this.getEstadoText(account?.estado);
  }

  getEstadoTmClass(account: AccountReceivable): string {
    switch ((account?.estado || '').toUpperCase()) {
      case 'PAGADA': return 'tm-ok';
      case 'PENDIENTE': return 'tm-pend'; // Pendiente aunque tenga abonos: aún no se paga la totalidad
      case 'DEVOLUCION': return 'tm-mal';
      case 'FONDOS TRASLADADOS': return 'tm-trasladada';
      default: return 'tm-neu';
    }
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

  formatNumber(value: number): string {
    return new Intl.NumberFormat('es-CO').format(value || 0);
  }

  getEstadoClass(status: string): string {
    switch (status) {
      case 'PAGADA':
        return 'bg-green-100 text-green-800';
      case 'PENDIENTE':
        return 'bg-yellow-100 text-yellow-800';
      case 'VENCIDA':
        return 'bg-red-100 text-red-800';
      case 'ANULADA':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  }

  // Método para obtener el texto del estado
  getEstadoText(estado: string): string {
    switch (estado?.toUpperCase()) {
      case 'PENDIENTE':
        return 'Pendiente';
      case 'PAGADA':
        return 'Pagada';
      case 'DEVOLUCION':
        return 'Devolución';
      case 'SALDO_0':
        return 'Saldo 0';
      default:
        return estado || 'N/A';
    }
  }

  // Métodos auxiliares para obtener información de objetos anidados
  getClientDocument(account: AccountReceivable): string {
    if (account.cliente_id && typeof account.cliente_id === 'object') {
      return (account.cliente_id as any).numero_documento || '';
    }
    return '';
  }

  getClientDocumentType(account: AccountReceivable): string {
    if (account.cliente_id && typeof account.cliente_id === 'object') {
      return (account.cliente_id as any).tipo_documento || '';
    }
    return '';
  }

  getStudentLastName(account: AccountReceivable): string {
    if (account.estudiante_id && typeof account.estudiante_id === 'object') {
      return (account.estudiante_id as any).apellido || '';
    }
    return '';
  }

  getStudentDocument(account: AccountReceivable): string {
    if (account.estudiante_id && typeof account.estudiante_id === 'object') {
      return (account.estudiante_id as any).numero_documento || '';
    }
    return '';
  }

  getStudentDocumentType(account: AccountReceivable): string {
    if (account.estudiante_id && typeof account.estudiante_id === 'object') {
      return (account.estudiante_id as any).tipo_documento || '';
    }
    return '';
  }

  viewDetail(account: AccountReceivable) {
    this.router.navigate(['/private/accounts-receivable-ayo', account.id]);
  }

  deleteAccount(accountId: string): void {
    // Buscar la cuenta en la lista actual
    const account = this.accounts.find(acc => acc.id === accountId);
    if (!account) {
      this.notificationService.showError('Error', 'No se encontró la cuenta por cobrar.');
      return;
    }

    // Validar saldo
    if ((account.saldo || 0) > 0) {
      this.notificationService.showError('No se puede eliminar', 'No se puede eliminar la cuenta porque tiene saldo pendiente o pagos realizados.');
      return;
    }

    this.confirmationService.showConfirmation(
      {
        title: 'Eliminar cuenta por cobrar',
        message: '¿Estás seguro de que deseas eliminar esta cuenta? Esta acción no se puede deshacer.',
        confirmText: 'Eliminar',
        cancelText: 'Cancelar',
        type: 'danger'
      },
      () => {
        this.accountService.deleteAccountReceivable(accountId).subscribe({
          next: () => {
            // Quitar la cuenta al instante y recargar la misma página con los mismos filtros
            const eraLaUltimaDeLaPagina = this.accounts.length === 1 && this.currentPage > 1;
            this.accounts = this.accounts.filter(a => a.id !== accountId);
            this.totalItems = Math.max(0, this.totalItems - 1);
            if (eraLaUltimaDeLaPagina) this.currentPage--;
            this.applyFilters();
            this.notificationService.showSuccess('Cuenta eliminada', 'La cuenta por cobrar ha sido eliminada exitosamente.');
            
            if (this.selectedAccount && this.selectedAccount.id === accountId) {
              this.closeDetail();
            }
          },
          error: (error) => {
            console.error('Error al eliminar:', error);
            this.notificationService.showError('Error', 'No se pudo eliminar la cuenta.');
          }
        });
      }
    );
  }

  formatCurrency(amount: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(amount);
  }

  async downloadExcel(): Promise<void> {
    const alcance = await this.descargaExcel.preguntar({ que: 'las cuentas AYO', filtros: this.filtrosParaExcel() });
    if (!alcance) return;

    this.isDownloadingExcel = true;
    try {
      const base = this.construirFiltros(alcance === 'filtrado');
      const cuentas = await this.descargaExcel.traerTodo<AccountReceivable>((pagina, limite) =>
        this.accountService.getFilteredAccountsReceivable({ ...base, page: pagina, limit: limite })
      );
      if (cuentas.length === 0) {
        this.notificationService.showWarning('Sin datos', 'No hay cuentas para descargar.');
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
      const worksheet = workbook.addWorksheet('Cuentas AYO');

      worksheet.columns = [
        { header: 'Cliente', key: 'cliente', width: 28 },
        { header: 'Documento Cliente', key: 'doc_cliente', width: 20 },
        { header: 'Estudiante', key: 'estudiante', width: 28 },
        { header: 'Documento Estudiante', key: 'doc_estudiante', width: 22 },
        { header: 'Colegio', key: 'colegio', width: 24 },
        { header: 'Estado', key: 'estado', width: 14 },
        { header: 'Monto', key: 'monto', width: 16 },
        { header: 'Abonado', key: 'abonado', width: 16 },
        { header: 'Fecha Creación', key: 'fecha_creacion', width: 16 }
      ];

      worksheet.getRow(1).font = { bold: true };

      for (const account of cuentas) {
        const clienteDoc = `${this.getClientDocumentType(account)}: ${this.getClientDocument(account)}`.trim();
        const estudianteDoc = `${this.getStudentDocumentType(account)}: ${this.getStudentDocument(account)}`.trim();
        worksheet.addRow({
          cliente: account.clientName || '',
          doc_cliente: clienteDoc,
          estudiante: account.studentName || '',
          doc_estudiante: estudianteDoc,
          colegio: account.schoolName || '',
          estado: account.estado || '',
          monto: account.monto ?? 0,
          abonado: account.saldo ?? 0,
          fecha_creacion: account.fecha_creacion ? new Date(account.fecha_creacion).toLocaleDateString('es-CO') : ''
        });
      }

      const datePart = new Date().toISOString().split('T')[0];
      const fileName = `Cuentas_AYO_${alcance === 'filtrado' ? 'filtradas' : 'todas'}_${datePart}.xlsx`;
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

  backToList() {
    this.closeDetail();
  }

  refreshAccountDetail() {
    if (this.selectedAccount) {
      this.loadAndShowAccountDetail(this.selectedAccount.id);
    }
  }

  // Pagination methods
  onPageChange(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.applyFilters();
    }
  }

  onItemsPerPageChange(event: any): void {
    this.itemsPerPage = Number(event.target.value);
    this.currentPage = 1;
    this.applyFilters();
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
}
