import { EdicionesArchivadasService } from '../../../../core/services/ediciones-archivadas.service';
import {Component, OnInit, ChangeDetectorRef, inject} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {ActivatedRoute, Router} from '@angular/router';
import {AccountReceivableFormComponent} from './account-recevable-form/account-receivable-form';
import {AccountReceivableDetailComponent} from './accout-receivable-detail/account-receivable-detail';
import {AccountReceivable, TotalAccounts} from '../../../../core/models/AccountReceivable';
import {AccountReceivableService} from '../../../../core/services/account-receivable.service';
import { Course } from '../../../../core/models/Course';
import { SchoolService } from '../../../../core/services/school.service';
import { School } from '../../../../core/models/School';
import {ConfirmationService} from '../../../../core/services/confirmation.service';
import {NotificationService} from '../../../../core/services/notification.service';
import { DescargaExcelService } from '../../../../core/services/descarga-excel.service';
import { StorageServices } from '../../../../core/services/storage.services';
import { textoEdicion } from '../../../../core/utils/edicion';

@Component({
  selector: 'app-accounts-receivable',
  imports: [CommonModule, FormsModule, AccountReceivableFormComponent, AccountReceivableDetailComponent],
  templateUrl: './accounts-receivable.html',
  styleUrl: './accounts-receivable.css',
  standalone: true
})
export class AccountsReceivable implements OnInit {
  private readonly LIST_STATE_STORAGE_KEY = 'accounts_receivable_list_state';
  showForm = false;
  showDetail = false;
  selectedAccount: AccountReceivable | null = null;
  activeTab: 'pending' | 'paid' | 'refund' | 'zero' = 'pending';
  accounts: AccountReceivable[] = [];
  isLoading = false;
  isLoadingTotals = false;
  allAccounts: AccountReceivable[] = []; // Todas las cuentas cargadas una sola vez
  pendingAccounts: AccountReceivable[] = [];
  paidAccounts: AccountReceivable[] = [];
  refundAccounts: AccountReceivable[] = [];
  zeroBalanceAccounts: AccountReceivable[] = [];
  total: TotalAccounts;
  // Search
  searchTerm: string = '';

  // User role and colegio info
  userRole: string = '';
  userColegioId: string = '';
  isRector: boolean = false;

  // Filtros
  filters = {
    colegio: '',
    colegio_id: '',
    fechaCreacionDesde: '',
    fechaCreacionHasta: '',
    estado: '',
    programa_id: '',
    edicion: ''
  };

  courses: Course[] = [];
  /** Ediciones del programa elegido en el filtro. */
  edicionesPrograma: string[] = [];
  isLoadingCourses = false;
  schools: School[] = [];
  schoolSuggestions: School[] = [];
  showSchoolSuggestions = false;
  isLoadingSchools = false;
  private schoolSearchTimeout: any;
  private schoolBlurTimeout: any;

  // Pagination properties
  currentPage = 1;
  itemsPerPage = 10;
  totalItems = 0;
  totalPages = 0;
  itemsPerPageOptions = [5, 10, 15, 20, 50, 100, 200, 300];
  Math = Math; // Para usar Math.min en el template
  isDownloadingExcel: boolean = false;

  private readonly descargaExcel = inject(DescargaExcelService);

  constructor(
    private accountService: AccountReceivableService,
    private schoolService: SchoolService,
    private cdr: ChangeDetectorRef,
    private route: ActivatedRoute,
    private router: Router,
    private confirmationService: ConfirmationService,
    private notificationService: NotificationService,
    private archivadas: EdicionesArchivadasService
  ) {
  }

  ngOnInit(): void {
    // Obtener información del usuario desde StorageServices
    const user = StorageServices.getCurrentUser();
    if (user) {
      this.userRole = user.role;
      this.userColegioId = user.colegio_id;
      this.isRector = user.role === 'a4ed6390-5421-46d1-b81e-5cad06115abc';
    }

    this.restoreListState();

    this.loadCourses();
    this.loadSchoolsForAutocomplete();

    this.applyFilters();
    this.loadTotals();

    this.route.queryParams.subscribe(params => {
      const cuentaCobrarId = params['cuentaCobrarId'];
      if (cuentaCobrarId) {
        this.loadAndShowAccountDetail(cuentaCobrarId);
      }
    });
  }

  // Método para cargar todas las cuentas
  private loadAllAccounts(): void {
    this.isLoading = true;
    this.accountService.getAllAccountsReceivable(this.currentPage, this.itemsPerPage).subscribe({
      next: (response) => {
        this.accounts = response.data || [];
        this.totalItems = response.meta?.total_count || 0;
        this.totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }

  // Método para manejar cambios en los filtros
  onFilterChange(): void {
    this.currentPage = 1; // Resetear a la primera página cuando se aplican filtros
    this.persistListState();
    this.applyFilters();
  }

  // Método para aplicar filtros
  /** Al cambiar de programa se reinicia la edición y se cargan las del nuevo programa. */
  onProgramaChange(): void {
    this.filters.edicion = '';
    this.edicionesPrograma = [];
    if (this.filters.programa_id) this.cargarEdicionesPrograma();
    this.onFilterChange();
  }

  private cargarEdicionesPrograma(): void {
    const id = this.filters.programa_id;
    this.archivadas.edicionesDePrograma(id).subscribe(eds => {
      if (this.filters.programa_id !== id) return;
      this.edicionesPrograma = eds;
      this.cdr.detectChanges();
    });
  }

  textoEdicionFiltro(e: string): string {
    return textoEdicion(e);
  }

  private applyFilters(): void {
    this.isLoading = true;

    const filterParams: any = this.construirFiltros(true);
    filterParams.page = this.currentPage;
    filterParams.limit = this.itemsPerPage;

    // Llamar al servicio con los filtros
    this.accountService.getFilteredAccountsReceivable(filterParams).subscribe({
      next: (response) => {
        this.accounts = response.data || [];

        // Si hay filtros aplicados y no hay resultados, mostrar 0
        // Si hay filtros aplicados y hay resultados, usar filter_count
        // Si no hay filtros aplicados, usar total_count
        if (this.hasActiveFilters()) {
          // Cuando hay filtros aplicados, usar filter_count o el length de los datos
          this.totalItems = response.meta?.filter_count || this.accounts.length;
        } else {
          // Cuando no hay filtros, usar total_count
          this.totalItems = response.meta?.total_count || 0;
        }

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

  /**
   * Parámetros para getFilteredAccountsReceivable. Con `conFiltrosPantalla` en false
   * solo queda la restricción del rol (el rector siempre ve únicamente su colegio).
   */
  private construirFiltros(conFiltrosPantalla: boolean): any {
    const filterParams: any = {};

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

    if (!this.isRector && this.filters.colegio_id && this.filters.colegio_id.trim()) {
      filterParams.colegio_id = this.filters.colegio_id.trim();
    }

    if (this.filters.programa_id && this.filters.programa_id.trim()) {
      filterParams.programa_id = this.filters.programa_id.trim();
    }

    if (this.filters.programa_id && this.filters.edicion) {
      filterParams.edicion = this.filters.edicion;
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
    if (!this.isRector && this.filters.colegio_id?.trim()) {
      f.push(`Colegio: ${this.filters.colegio?.trim() || this.filters.colegio_id}`);
    }
    if (this.filters.programa_id?.trim()) {
      const curso: any = (this.courses || []).find((c: any) => c.id === this.filters.programa_id);
      f.push(`Programa: ${curso?.nombre || this.filters.programa_id}`);
      if (this.filters.edicion) f.push(this.textoEdicionFiltro(this.filters.edicion));
    }
    if (this.filters.fechaCreacionDesde) f.push(`Creada desde ${this.filters.fechaCreacionDesde}`);
    if (this.filters.fechaCreacionHasta) f.push(`Creada hasta ${this.filters.fechaCreacionHasta}`);
    return f;
  }

  // Método específico para cargar cuentas de rector (similar a list-schools)
  private loadRectorAccounts(): void {
    this.isLoading = true;

    // Usar searchAccountReceivable con el colegioId del rector
    this.accountService.searchAccountReceivable(
      this.currentPage,
      this.itemsPerPage,
      this.searchTerm || undefined,
      this.userColegioId
    ).subscribe({
      next: (response) => {
        this.accounts = response.data || [];
        this.totalItems = response.meta?.filter_count || this.accounts.length;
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
            this.loadRectorAccounts();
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
  // Método para limpiar filtros
  clearFilters(): void {
    this.filters = {
      colegio: '',
      colegio_id: '',
      fechaCreacionDesde: '',
      fechaCreacionHasta: '',
      estado: '',
      programa_id: '',
      edicion: ''
    };
    this.edicionesPrograma = [];
    this.searchTerm = '';
    this.currentPage = 1;
    this.persistListState();

    this.applyFilters();
  }

  // ===== Rediseño: cifras y ayudas visuales =====
  readonly estadoChips: { value: string; label: string }[] = [
    { value: '', label: 'Todas' },
    { value: 'PENDIENTE', label: 'Pendientes' },
    { value: 'ABONADO', label: 'Abonadas' },
    { value: 'PAGADA', label: 'Pagadas' },
    { value: 'POR VALIDAR', label: 'Por validar' },
    { value: 'DEVOLUCION', label: 'Devolución' },
    { value: 'FONDOS TRASLADADOS', label: 'Traslado de fondos' },
    { value: 'SALDO_0', label: 'Saldo 0' }
  ];
  private readonly avatarColors = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];

  // Totales globales (flujo existente del servidor: total por cobrar y vencido)
  private loadTotals(): void {
    this.isLoadingTotals = true;
    const colegioId = this.isRector && this.userColegioId ? this.userColegioId : undefined;
    this.accountService.totalAccounts(colegioId).subscribe({
      next: (response) => {
        this.total = (response as any)?.data ?? (null as any);
        this.isLoadingTotals = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.total = null as any;
        this.isLoadingTotals = false;
        this.cdr.detectChanges();
      }
    });
  }

  hasTotal(key: 'total_charge' | 'total_expired'): boolean {
    const raw: any = (this.total as any)?.[key];
    return raw !== null && raw !== undefined && raw !== '' && Number.isFinite(Number(raw));
  }

  getTotalValue(key: 'total_charge' | 'total_expired'): number {
    return Number((this.total as any)?.[key]) || 0;
  }

  setEstadoFilter(value: string): void {
    if (this.filters.estado === value) return;
    this.filters.estado = value;
    this.onFilterChange();
  }

  hasFiltersApplied(): boolean {
    return this.hasActiveFilters() || (this.isRector && !!this.userColegioId);
  }

  // Valor a pagar de la cuenta (con descuento si lo tiene), igual que en el detalle
  getFinalAmount(account: AccountReceivable): number {
    const monto = Number(account?.monto) || 0;
    const descuento = Number(account?.descuento) || 0;
    return descuento > 0 ? monto * (1 - descuento / 100) : monto;
  }

  // Lo que falta por pagar: valor final menos lo abonado (campo saldo)
  getPendingBalance(account: AccountReceivable): number {
    const pendiente = this.getFinalAmount(account) - (Number(account?.saldo) || 0);
    return pendiente > 0 ? Math.round(pendiente) : 0;
  }

  getPageBilled(): number {
    return (this.accounts || []).reduce((t, a) => t + this.getFinalAmount(a), 0);
  }

  getPagePaid(): number {
    return (this.accounts || []).reduce((t, a) => t + (Number(a?.saldo) || 0), 0);
  }

  getPagePaidPercent(): number {
    const billed = this.getPageBilled();
    return billed > 0 ? Math.round((this.getPagePaid() / billed) * 100) : 0;
  }

  getEstadoLabel(account: AccountReceivable): string {
    const estado = (account?.estado || '').toUpperCase();
    return this.getEstadoText(account?.estado);
  }

  getEstadoTmClass(account: AccountReceivable): string {
    const estado = (account?.estado || '').toUpperCase();
    switch (estado) {
      case 'PAGADA':
        return 'tm-ok';
      case 'PENDIENTE':
        return 'tm-pend'; // Pendiente aunque tenga abonos: aún no se paga la totalidad
      case 'DEVOLUCION':
        return 'tm-mal';
      case 'FONDOS TRASLADADOS':
        return 'tm-trasladada';
      case 'POR VALIDAR':
        return 'tm-porvalidar';
      default:
        return 'tm-neu';
    }
  }

  getInitials(name?: string): string {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    const first = parts[0].charAt(0);
    const second = parts.length > 1 ? parts[1].charAt(0) : '';
    return (first + second).toUpperCase();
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

  // Método para obtener la clase CSS del estado
  getEstadoClass(estado: string): string {
    switch (estado?.toUpperCase()) {
      case 'PENDIENTE':
        return 'bg-yellow-100 text-yellow-800';
      case 'PAGADA':
        return 'bg-green-100 text-green-800';
      case 'DEVOLUCION':
        return 'bg-purple-100 text-purple-800';
      case 'SALDO_0':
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
      case 'FONDOS TRASLADADOS':
        return 'Traslado de fondos';
      case 'POR VALIDAR':
        return 'Por validar';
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

  // Métodos de paginación
  onPageChange(page: number): void {
    if (page >= 1 && page <= this.totalPages && page !== this.currentPage) {
      this.currentPage = page;
      this.persistListState();
      // Siempre usar applyFilters para mantener consistencia en la paginación
      this.applyFilters();
    }
  }

  onItemsPerPageChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.itemsPerPage = parseInt(target.value, 10);
    this.currentPage = 1; // Reset to first page when changing items per page
    this.persistListState();

    this.applyFilters();
  }

  // Método para verificar si hay filtros activos (incluyendo búsqueda)
  // Nota: El filtro de estado vacío significa "Todos los estados" y NO cuenta como filtro activo
  private hasActiveFilters(): boolean {
    return !!(
      this.filters.colegio.trim() ||
      this.filters.colegio_id.trim() ||
      this.filters.fechaCreacionDesde ||
      this.filters.fechaCreacionHasta ||
      this.filters.estado.trim() ||
      this.filters.programa_id.trim() ||
      this.filters.edicion.trim() ||
      this.searchTerm.trim()
    );
  }

  private loadCourses(): void {
    this.isLoadingCourses = true;
    this.accountService.getCoursesForFilter().subscribe({
      next: (response) => {
        const list = Array.isArray(response?.data) ? response.data : [];
        this.courses = list.sort((a: any, b: any) =>
          (a?.nombre || '').toString().localeCompare((b?.nombre || '').toString(), 'es', { sensitivity: 'base' })
        );
        this.isLoadingCourses = false;
      },
      error: () => {
        this.courses = [];
        this.isLoadingCourses = false;
      }
    });
  }

  private loadSchoolsForAutocomplete(): void {
    this.isLoadingSchools = true;
    this.schoolService.getSchoolsForAutocomplete(1, 2000).subscribe({
      next: (response) => {
        this.schools = Array.isArray(response?.data) ? response.data : [];
        this.isLoadingSchools = false;
      },
      error: () => {
        this.schools = [];
        this.isLoadingSchools = false;
      }
    });
  }

  onColegioInputChange(event: any): void {
    const value = (event?.target?.value ?? '').toString();
    this.filters.colegio = value;
    this.filters.colegio_id = '';
    this.currentPage = 1;
    this.persistListState();

    if (this.schoolSearchTimeout) {
      clearTimeout(this.schoolSearchTimeout);
    }

    const trimmed = value.trim();
    if (!trimmed) {
      this.schoolSuggestions = [];
      this.showSchoolSuggestions = false;
      this.onFilterChange();
      return;
    }

    this.schoolSearchTimeout = setTimeout(() => {
      const normalizedTerm = this.normalizeText(trimmed);
      const base = this.schools || [];
      this.schoolSuggestions = base
        .filter(s => {
          const name = this.normalizeText((s as any)?.nombre || '');
          const city = this.normalizeText((s as any)?.ciudad || '');
          return name.includes(normalizedTerm) || city.includes(normalizedTerm);
        })
        .slice(0, 10);
      this.showSchoolSuggestions = this.schoolSuggestions.length > 0;
    }, 150);
  }

  onColegioFocus(): void {
    if (this.schoolBlurTimeout) {
      clearTimeout(this.schoolBlurTimeout);
    }
    if (this.schoolSuggestions.length > 0) {
      this.showSchoolSuggestions = true;
    }
  }

  onColegioBlur(): void {
    if (this.schoolBlurTimeout) {
      clearTimeout(this.schoolBlurTimeout);
    }
    this.schoolBlurTimeout = setTimeout(() => {
      this.showSchoolSuggestions = false;
    }, 150);
  }

  selectSchoolSuggestion(school: School): void {
    if (!school?.id) return;
    this.filters.colegio = (school as any)?.nombre || '';
    this.filters.colegio_id = school.id as any;
    this.schoolSuggestions = [];
    this.showSchoolSuggestions = false;
    this.onFilterChange();
  }

  private normalizeText(value: string): string {
    return (value || '')
      .toString()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  getProgramName(account: AccountReceivable): string {
    const courseSource: any =
      (account as any)?.curso_id && typeof (account as any).curso_id === 'object'
        ? (account as any).curso_id
        : ((account as any)?.id_inscripcion?.curso_id && typeof (account as any).id_inscripcion.curso_id === 'object'
            ? (account as any).id_inscripcion.curso_id
            : null);
    return courseSource?.nombre || 'N/A';
  }

  loadAccountsPage(): void {
    this.isLoading = true;
    const serviceCall = this.searchTerm.trim()
      ? this.accountService.getAllAccountsReceivable(this.currentPage, this.itemsPerPage, this.searchTerm.trim())
      : this.accountService.getAllAccountsReceivable(this.currentPage, this.itemsPerPage);

    serviceCall.subscribe({
      next: (response) => {
        this.accounts = response.data || [];
        this.totalItems = response.meta?.total_count || 0;
        this.totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
      }
    });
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

  private filterAccountsByStatus(): void {
    this.pendingAccounts = this.allAccounts.filter(account => account.estado === 'pending');
    this.paidAccounts = this.allAccounts.filter(account => account.estado === 'paid');
    this.refundAccounts = this.allAccounts.filter(account => account.estado === 'refund');
    this.zeroBalanceAccounts = this.allAccounts.filter(account => account.saldo === 0);

    // Actualizar las cuentas mostradas según la pestaña activa
    this.updateAccountsForActiveTab();
  }

  private loadAccountsByTab(tab: 'pending' | 'paid' | 'refund' | 'zero'): void {
    // Cargar cuentas filtradas por estado desde el servidor
    this.loadAccountsByStatus(tab);
  }

  setActiveTab(tab: 'pending' | 'paid' | 'refund' | 'zero') {
    this.activeTab = tab;
    this.currentPage = 1; // Resetear a la primera página
    this.persistListState();
    this.loadAccountsByTab(tab);
  }

  private updateAccountsForActiveTab(): void {
    let base: AccountReceivable[] = [];
    switch (this.activeTab) {
      case 'pending':
        base = this.pendingAccounts;
        break;
      case 'paid':
        base = this.paidAccounts;
        break;
      case 'refund':
        base = this.refundAccounts;
        break;
      case 'zero':
        base = this.zeroBalanceAccounts;
        break;
    }
    const term = this.searchTerm?.trim().toLowerCase();
    if (term) {
      // Ignorar pestaña activa: buscar en todos los estados
      const searchBase = this.allAccounts || [];
      this.accounts = searchBase.filter(acc => this.matchesSearch(acc, term));
    } else {
      this.accounts = base;
    }
  }

  openForm() {
    this.showForm = true;
  }

  closeForm() {
    this.showForm = false;
  }

  getFilteredAccounts(): AccountReceivable[] {
    switch (this.activeTab) {
      case 'pending':
        return this.pendingAccounts;
      case 'paid':
        return this.paidAccounts;
      case 'refund':
        return this.refundAccounts;
      case 'zero':
        return this.zeroBalanceAccounts;
      default:
        return this.pendingAccounts;
    }
  }

  onAccountCreated(newAccount: AccountReceivable): void {
    // Agregar la nueva cuenta a la lista principal
    this.allAccounts.unshift(newAccount);

    // Refiltrar todas las cuentas
    this.filterAccountsByStatus();
    this.updatePagination();

    this.showForm = false;

  }

  private loadAccountsByStatus(status: 'pending' | 'paid' | 'refund' | 'zero'): void {
    this.isLoading = true;

    // Si es rector, incluir su colegioId en la búsqueda
    const colegioId = this.isRector && this.userColegioId ? this.userColegioId : undefined;

    this.accountService.searchAccountReceivableByStatusWithPagination(
      status,
      this.currentPage,
      this.itemsPerPage,
      this.searchTerm || undefined,
      colegioId
    ).subscribe({
      next: (response) => {
        this.accounts = response.data;
        this.totalItems = response.meta?.filter_count || 0;
        this.totalPages = Math.ceil(this.totalItems / this.itemsPerPage);

        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Error loading accounts by status:', error);
        this.isLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  onSearchChange(term: string) {
    this.searchTerm = term;
    this.currentPage = 1; // Resetear a la primera página cuando se busca
    this.persistListState();
    // Si hay filtros aplicados o término de búsqueda, usar applyFilters
    if (this.hasActiveFilters()) {
      this.applyFilters();
    } else {
      this.loadAllAccounts();
    }
  }

  onSearch(): void {
    this.currentPage = 1; // Resetear a la primera página
    this.persistListState();

    // Si es rector, usar su método específico
    if (this.isRector && this.userColegioId) {
      this.loadRectorAccounts();
    } else {
      // Siempre usar applyFilters para mantener consistencia
      this.applyFilters();
    }
  }

  private fetchServerSearchByStatus(): void {
    this.isLoading = true;
    this.accountService.searchAccountReceivableByStatusWithPagination(
      this.activeTab,
      1,
      10,
      this.searchTerm || undefined
    ).subscribe({
      next: (response) => {
        this.accounts = response.data;
        this.totalItems = response.meta?.filter_count || 0;
        this.totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
        this.currentPage = 1;
        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Error searching accounts by status:', error);
        this.isLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  getTotalPending(): number {
    // Sumar cuentas pendientes + cuentas con devolución (ya que las devoluciones se suman al pendiente)
    const pendingTotal = this.pendingAccounts.reduce((total, account) => total + (account.saldo || 0), 0);
    const refundTotal = this.refundAccounts.reduce((total, account) => total + (account.saldo || 0), 0);
    return pendingTotal + refundTotal;
  }

  getTotalOverdue(): number {
    const today = new Date().toISOString().split('T')[0];

    // Incluir cuentas pendientes vencidas
    const pendingOverdue = this.pendingAccounts
      .filter(account => account.fecha_finalizacion && account.fecha_finalizacion < today)
      .reduce((total, account) => total + (account.saldo || 0), 0);

    // Incluir cuentas con devolución vencidas (también forman parte del pendiente)
    const refundOverdue = this.refundAccounts
      .filter(account => account.fecha_finalizacion && account.fecha_finalizacion < today)
      .reduce((total, account) => total + (account.saldo || 0), 0);

    return pendingOverdue + refundOverdue;
  }

  formatCurrency(amount: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(amount);
  }

  async downloadExcel(): Promise<void> {
    const alcance = await this.descargaExcel.preguntar({ que: 'las cuentas por cobrar', filtros: this.filtrosParaExcel() });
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
      const worksheet = workbook.addWorksheet('Cuentas');

      worksheet.columns = [
        { header: 'Cliente', key: 'cliente', width: 28 },
        { header: 'Documento Cliente', key: 'doc_cliente', width: 20 },
        { header: 'Estudiante', key: 'estudiante', width: 28 },
        { header: 'Documento Estudiante', key: 'doc_estudiante', width: 22 },
        { header: 'Colegio', key: 'colegio', width: 24 },
        { header: 'Programa', key: 'programa', width: 22 },
        { header: 'Estado', key: 'estado', width: 14 },
        { header: 'Fecha Creación', key: 'fecha_creacion', width: 16 },
        { header: 'Fecha Finalización', key: 'fecha_finalizacion', width: 18 },
        { header: 'Valor Cuenta', key: 'monto', width: 16 },
        { header: 'Descuento', key: 'descuento', width: 12 },
        { header: 'Valor a Pagar', key: 'valor_final', width: 16 },
        { header: 'Valor Abono', key: 'valor_pago', width: 15 },
        { header: 'Fecha Abono', key: 'fecha_pago', width: 16 },
        { header: 'Método Pago', key: 'metodo_pago', width: 18 },
        { header: 'Total Abonado', key: 'total_abonado', width: 16 },
        { header: 'Saldo Pendiente', key: 'saldo_pendiente', width: 18 }
      ];

      worksheet.getRow(1).font = { bold: true };
      const formatoPesos = '"$"#,##0';
      ['monto', 'valor_final', 'valor_pago', 'total_abonado', 'saldo_pendiente'].forEach(k => worksheet.getColumn(k).numFmt = formatoPesos);

      for (const account of cuentas) {
        const clienteDoc = `${this.getClientDocumentType(account)}: ${this.getClientDocument(account)}`.trim();
        const estudianteDoc = `${this.getStudentDocumentType(account)}: ${this.getStudentDocument(account)}`.trim();
        const descuento = Number(account.descuento) || 0;
        const abonos = (account.pagos || []).filter((p: any) => (p?.estado || '').toUpperCase() === 'PAGADO');
        const totalAbonado = Number(account.saldo) || 0;

        // Fila de la cuenta (fondo gris), como en el Excel de Inscripciones
        const filaCuenta = worksheet.addRow({
          cliente: account.clientName || '',
          doc_cliente: clienteDoc,
          estudiante: account.studentName || '',
          doc_estudiante: estudianteDoc,
          colegio: account.schoolName || '',
          programa: this.getProgramName(account),
          estado: this.getEstadoLabel(account),
          fecha_creacion: account.fecha_creacion ? new Date(account.fecha_creacion).toLocaleDateString('es-CO') : '',
          fecha_finalizacion: account.fecha_finalizacion ? new Date(account.fecha_finalizacion).toLocaleDateString('es-CO') : '',
          monto: Number(account.monto) || 0,
          descuento: descuento > 0 ? `${descuento}%` : '',
          valor_final: Math.round(this.getFinalAmount(account)),
          valor_pago: '',
          fecha_pago: '',
          metodo_pago: abonos.length === 0 ? 'Sin abonos' : '',
          total_abonado: totalAbonado,
          saldo_pendiente: this.getPendingBalance(account)
        });
        filaCuenta.eachCell((cell: any) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E0E0' } };
        });

        // Una fila por cada abono con su método de pago
        for (const pago of abonos as any[]) {
          worksheet.addRow({
            valor_pago: Number(pago?.valor) || 0,
            fecha_pago: pago?.fecha_pago ? new Date(pago.fecha_pago).toLocaleDateString('es-CO') : '',
            metodo_pago: pago?.metodo_pago || ''
          });
        }
      }

      const datePart = new Date().toISOString().split('T')[0];
      const fileName = `Cuentas_por_cobrar_${alcance === 'filtrado' ? 'filtradas' : 'todas'}_${datePart}.xlsx`;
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

  private fetchServerSearch(): void {
    this.isLoading = true;
    this.accountService.getAllAccountsReceivable(1, 10, this.searchTerm).subscribe({
      next: (response) => {
        // Reemplazar allAccounts con resultados del servidor para reflejar búsqueda
        this.allAccounts = response.data || [];
        this.filterAccountsByStatus();
        this.isLoading = false;
        this.updatePagination();
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }

  markAsPaid(accountId: string): void {
    if (confirm('¿Está seguro de que desea marcar esta cuenta como pagada?')) {
      const updateData = { estado: 'PAGADA', saldo: 0 };
      this.accountService.updateAccountReceivable(accountId, updateData).subscribe({
        next: (response) => {
          // Actualizar la cuenta en la lista principal
          const index = this.allAccounts.findIndex(account => account.id === accountId);
          if (index !== -1) {
            this.allAccounts[index] = { ...this.allAccounts[index], ...updateData };
          }

          // Refiltrar todas las cuentas
          this.filterAccountsByStatus();
          this.updatePagination();

        },
        error: (error) => {
          console.error('Error al marcar como pagada:', error);
        }
      });
    }
  }

  deleteAccount(accountId: string): void {
  // Buscar la cuenta en la lista actual que se muestra en la tabla
    const account = this.accounts.find(acc => acc.id === accountId);
    if (!account) {
      this.notificationService.showError(
        'Error',
        'No se encontró la cuenta por cobrar.'
      );
      return;
    }

    // Validar que el saldo sea 0 antes de permitir la eliminación
    const saldo = account.saldo || 0;
    if (saldo > 0) {
      this.notificationService.showError(
        'No se puede eliminar',
        'No se puede eliminar la cuenta porque ya se han realizado pagos.'
      );
      return;
    }

    // Obtener información del cliente para el modal
    let clientName = 'Cliente no encontrado';
    let tipoDocumento = '';
    let numeroDocumento = '';

    // Usar exactamente el mismo valor que se muestra en la columna CLIENTE de la tabla
    clientName = account.clientName || 'N/A';

    // Si no hay clientName, intentar construirlo desde cliente_id
    if (clientName === 'N/A' && account.cliente_id && typeof account.cliente_id === 'object') {
      const cliente = account.cliente_id as any;
      if (cliente.nombre && cliente.apellido) {
        clientName = `${cliente.nombre} ${cliente.apellido}`;
      }
    }

    // Obtener tipo y número de documento
    tipoDocumento = this.getClientDocumentType(account);
    numeroDocumento = this.getClientDocument(account);
    // Crear mensaje personalizado con el formato solicitado
    const customMessage = `¿Estás seguro de que deseas eliminar la cuenta por cobrar de ${clientName} ${tipoDocumento} ${numeroDocumento}? Esta acción no se puede deshacer.`;
   this.confirmationService.showConfirmation(
      {
        title: 'Eliminar cuenta por cobrar',
        message: customMessage,
        confirmText: 'Eliminar',
        cancelText: 'Cancelar',
        type: 'danger'
      },
      () => {
        this.accountService.deleteAccountReceivable(accountId).subscribe({
          next: () => {
            // Quitar la cuenta de la tabla al instante, sin perder búsqueda, filtros ni página
            const eraLaUltimaDeLaPagina = this.accounts.length === 1 && this.currentPage > 1;
            this.accounts = this.accounts.filter(account => account.id !== accountId);
            this.allAccounts = this.allAccounts.filter(account => account.id !== accountId);
            this.totalItems = Math.max(0, this.totalItems - 1);
            if (eraLaUltimaDeLaPagina) this.currentPage--;

            // Recargar la página actual con los mismos filtros para completar la tabla y los totales
            if (this.isRector && this.userColegioId) {
              this.loadRectorAccounts();
            } else {
              this.applyFilters();
            }
            this.loadTotals();


            // Si la cuenta eliminada era la seleccionada, cerrar el detalle
            if (this.selectedAccount && this.selectedAccount.id === accountId) {
              this.backToList();
            }

            // Mostrar notificación de éxito
            this.notificationService.showSuccess(
              'Cuenta eliminada',
              'La cuenta por cobrar ha sido eliminada exitosamente.'
            );
            this.cdr.detectChanges();
          },
          error: (error) => {
            console.error('Error al eliminar la cuenta:', error);
            this.notificationService.showError(
              'Error al eliminar',
              'No se pudo eliminar la cuenta por cobrar. Inténtalo nuevamente.'
            );
          }
        });
      },
    );
  }

  viewDetail(account: AccountReceivable) {
    this.persistListState();
    this.router.navigate(['/private/accounts-receivable', account.id]);
  }

  backToList() {
    this.showDetail = false;
    this.selectedAccount = null;
    // Mantener los filtros aplicados al regresar
    this.applyFilters();
    this.cdr.detectChanges();
  }

  private persistListState(): void {
    try {
      if (typeof sessionStorage === 'undefined') return;
      sessionStorage.setItem(this.LIST_STATE_STORAGE_KEY, JSON.stringify({
        activeTab: this.activeTab,
        currentPage: this.currentPage,
        itemsPerPage: this.itemsPerPage,
        searchTerm: this.searchTerm,
        filters: this.filters
      }));
    } catch {
    }
  }

  private restoreListState(): void {
    try {
      if (typeof sessionStorage === 'undefined') return;
      const raw = sessionStorage.getItem(this.LIST_STATE_STORAGE_KEY);
      if (!raw) return;
      const parsed: any = JSON.parse(raw);

      if (parsed?.activeTab) {
        this.activeTab = parsed.activeTab;
      }
      if (Number.isFinite(parsed?.currentPage)) {
        this.currentPage = Math.max(1, Number(parsed.currentPage));
      }
      if (Number.isFinite(parsed?.itemsPerPage)) {
        this.itemsPerPage = Math.max(1, Number(parsed.itemsPerPage));
      }
      if (typeof parsed?.searchTerm === 'string') {
        this.searchTerm = parsed.searchTerm;
      }

      const f = parsed?.filters || {};
      this.filters = {
        colegio: typeof f.colegio === 'string' ? f.colegio : '',
        colegio_id: typeof f.colegio_id === 'string' ? f.colegio_id : '',
        fechaCreacionDesde: typeof f.fechaCreacionDesde === 'string' ? f.fechaCreacionDesde : '',
        fechaCreacionHasta: typeof f.fechaCreacionHasta === 'string' ? f.fechaCreacionHasta : '',
        estado: typeof f.estado === 'string' ? f.estado : '',
        programa_id: typeof f.programa_id === 'string' ? f.programa_id : '',
        edicion: typeof f.edicion === 'string' ? f.edicion : ''
      };
      if (this.filters.programa_id) this.cargarEdicionesPrograma();
    } catch {
    }
  }

  refreshAccountDetail(updatedAccount?: AccountReceivable) {
    if (updatedAccount) {
      // Actualizar la cuenta en la lista principal
      const index = this.allAccounts.findIndex(account => account.id === updatedAccount.id);
      if (index !== -1) {
        this.allAccounts[index] = updatedAccount;
      }

      // Refiltrar todas las cuentas
      this.filterAccountsByStatus();
      this.updatePagination();

      // Actualizar la cuenta seleccionada si coincide
      if (this.selectedAccount && this.selectedAccount.id === updatedAccount.id) {
        this.selectedAccount = updatedAccount;
      }

      this.cdr.detectChanges();
    } else {
      // Mantener la pestaña activa al refrescar
      this.loadAccountsByStatus(this.activeTab);
      setTimeout(() => {
        if (this.selectedAccount) {
          const updatedAccount = [...this.pendingAccounts, ...this.paidAccounts]
            .find(account => account.id === this.selectedAccount!.id);

          if (updatedAccount) {
            this.selectedAccount = updatedAccount;
            this.cdr.detectChanges();
          }
        }
      }, 100);
    }
  }

  // Pagination methods
  updatePagination() {
    this.totalPages = Math.ceil(this.accounts.length / this.itemsPerPage);
    if (this.currentPage > this.totalPages && this.totalPages > 0) {
      this.currentPage = this.totalPages;
    }
    this.updatePaginatedAccounts();
  }

  updatePaginatedAccounts() {
    const startIndex = (this.currentPage - 1) * this.itemsPerPage;
    const endIndex = startIndex + this.itemsPerPage;
    // Fixed: Changed paginatedAccounts to accounts since we're using server-side pagination
    // this.paginatedAccounts = this.accounts.slice(startIndex, endIndex);
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;

      // Si es rector, usar su método específico
      if (this.isRector && this.userColegioId) {
        this.loadRectorAccounts();
      } else {
        this.applyFilters();
      }
    }
  }

  previousPage() {
    if (this.currentPage > 1) {
      this.currentPage--;
      this.loadAccountsByStatus(this.activeTab);
    }
  }

  nextPage() {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      this.loadAccountsByStatus(this.activeTab);
    }
  }

  private matchesSearch(account: AccountReceivable, term: string): boolean {
    const t = term || '';
    const clientName = (account.clientName || '').toLowerCase();
    const studentName = (account.studentName || '').toLowerCase();

    let clientDoc = '';
    let clientNombre = '';
    let clientApellido = '';
    let studentNombre = '';
    let studentApellido = '';

    const clienteObj: any = account.cliente_id as any;
    if (clienteObj && typeof clienteObj === 'object') {
      clientDoc = (clienteObj.numero_documento || '').toLowerCase();
      clientNombre = (clienteObj.nombre || '').toLowerCase();
      clientApellido = (clienteObj.apellido || '').toLowerCase();
    }

    const estudianteObj: any = account.estudiante_id as any;
    if (estudianteObj && typeof estudianteObj === 'object') {
      studentNombre = (estudianteObj.nombre || '').toLowerCase();
      studentApellido = (estudianteObj.apellido || '').toLowerCase();
    }

    return (
      clientName.includes(t) ||
      studentName.includes(t) ||
      clientDoc.includes(t) ||
      clientNombre.includes(t) ||
      clientApellido.includes(t) ||
      studentNombre.includes(t) ||
      studentApellido.includes(t)
    );
  }

  private loadAndShowAccountDetail(accountId: string) {
    this.accountService.getAccountById(accountId).subscribe({
      next: (response) => {
        if (response.data) {
          this.selectedAccount = response.data;
          this.showDetail = true;
          this.cdr.detectChanges();
        }
      },
      error: (error) => {
        console.error('Error loading account details:', error);
      }
    });
  }
}
