import { Component, OnInit, inject } from '@angular/core';
import { map, of } from 'rxjs';

import { Router } from '@angular/router';
import { SchoolService } from '../../../../core/services/school.service';
import { AccountReceivableService } from '../../../../core/services/account-receivable.service';
import { SchoolWithPaymentsService } from '../../../../core/services/school-with-payments.service';
import { School } from '../../../../core/models/School';
import { AccountReceivable } from '../../../../core/models/AccountReceivable';
import { Student } from '../../../../core/models/Student';
import { NotificationService } from '../../../../core/services/notification.service';
import { EdicionesArchivadasService } from '../../../../core/services/ediciones-archivadas.service';
import { DescargaExcelService } from '../../../../core/services/descarga-excel.service';
import { StudentDetail } from '../students/student-detail/student-detail';
import { Client } from '../../../../core/models/Clients';
import { Roles } from '../../../../core/const/Roles';
import {
  SchoolWithAccounts,
  StudentWithAccount,
  CourseWithStudentsAlternative,
  SchoolWithCourses,
  CourseWithSchools,
  SchoolInCourse
} from '../../../../core/models/SchoolModels';
import { coincideEdicion, numeroEdicion, textoEdicion } from '../../../../core/utils/edicion';

@Component({
  selector: 'app-list-schools',
  standalone: true,
  imports: [StudentDetail],
  templateUrl: './list.school.html',
  styleUrls: ['../students/tm-comun.css', './list.school.css']
})


export class ListSchool implements OnInit {
  private readonly descargaExcel = inject(DescargaExcelService);
  schoolsWithAccounts: SchoolWithAccounts[] = [];
  schoolsWithCourses: SchoolWithCourses[] = [];
  coursesWithSchools: CourseWithSchools[] = [];
  isLoading = false;
  showDetail = false;
  selectedStudent: Student | null = null;
  selectedClient: Client | null = null;
  searchTerm = '';
  schoolsAutocomplete: School[] = [];
  isLoadingSchoolsAutocomplete = false;
  schoolSuggestions: School[] = [];
  showSchoolSuggestions = false;
  isLoadingSchoolSuggestions = false;
  selectedSchoolId: string | null = null;
  yearFilter = '';
  editionFilter = '';
  sortByInscriptionDate = false; // Nueva propiedad para el filtro de ordenamiento por fecha de inscripción
  currentDate = new Date();
  isRector = false;
  isSales = false;
  private searchTimeout: any;
  private blurTimeout: any;

  // Modo de vista: 'table' para listado completo, 'courses' para vista por cursos
  viewMode: 'table' | 'courses' = 'table';

  // Paginación
  currentPage = 1;
  itemsPerPage = 10;
  totalItems = 0;
  totalPages = 0;
  itemsPerPageOptions = [10, 15, 25, 50];

  // Para usar Math en el template
  Math = Math;
  readonly coloresAvatar = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];

  constructor(
    private schoolService: SchoolService,
    private accountReceivableService: AccountReceivableService,
    private schoolWithPaymentsService: SchoolWithPaymentsService,
    private notificationService: NotificationService,
    private router: Router,
    private archivadas: EdicionesArchivadasService
  ) { }

  /** Estudiante que se va a archivar (ventana de confirmación). */
  archivando: StudentWithAccount | null = null;
  guardandoArchivo = false;

  pedirArchivar(sw: StudentWithAccount): void {
    this.archivando = sw;
  }

  cancelarArchivar(): void {
    if (!this.guardandoArchivo) this.archivando = null;
  }

  confirmarArchivar(): void {
    const sw = this.archivando;
    if (!sw || this.guardandoArchivo) return;
    this.guardandoArchivo = true;
    this.archivadas.archivarEstudiante(sw.account).subscribe({
      next: () => {
        this.guardandoArchivo = false;
        this.archivando = null;
        this.quitarCuentaDeListas((sw.account as any).id);
        this.notificationService.showSuccess('Estudiante archivado', `${sw.student?.nombre || ''} ${sw.student?.apellido || ''} pasó al Historial de programas.`.trim());
      },
      error: (e) => {
        this.guardandoArchivo = false;
        this.notificationService.showError('No se pudo archivar', e?.error?.errors?.[0]?.message || 'Intenta de nuevo.');
      }
    });
  }

  /** Quita la cuenta archivada de las listas que ya están en pantalla. */
  private quitarCuentaDeListas(id: string): void {
    for (const sd of this.schoolsWithAccounts as any[]) {
      const antes = sd.students?.length || 0;
      if (sd.accounts) sd.accounts = sd.accounts.filter((a: any) => a.id !== id);
      if (sd.students) sd.students = sd.students.filter((x: any) => x.account?.id !== id);
      if ((sd.students?.length || 0) < antes && sd.studentsCount > 0) sd.studentsCount--;
    }
    for (const sd of (this.schoolsWithCourses || []) as any[]) {
      for (const cd of sd.courses || []) {
        if (cd.students) cd.students = cd.students.filter((x: any) => x.account?.id !== id);
      }
    }
  }

  // Método público para usar en el template
  isWillGoCourse(courseName: string): boolean {
    if (!courseName) return false;

    const willGoVariants = [
      'will-go(estándar)',
      'will-go(segundo hermano)',
      'will-go(tercer hermano)',
      'will - go(estándar)',
      'will - go(segundo hermano)',
      'will - go(tercer hermano)',
      'will-go (estándar)',
      'will-go (segundo hermano)',
      'will-go (tercer hermano)',
      'will go',
      'will-go'
    ];

    const normalizedName = courseName.toLowerCase().trim();
    return willGoVariants.some(variant =>
      normalizedName.includes(variant) ||
      normalizedName === variant
    );
  }

  isIndependentProgramSchool(school: School): boolean {
    const name = (school?.nombre || '').toLowerCase().trim();
    return name === 'programa independiente' || name.includes('programa independiente');
  }

  ngOnInit(): void {
    const userData = sessionStorage.getItem('current_user');
    const user = JSON.parse(userData);
    this.loadSchoolsForAutocomplete();
    if (user.role === Roles.RECTOR && user.colegio_id) {
      this.loadSchools();
    }
  }

  loadSchools(): void {
    this.isLoading = true;

    // Verificar si el usuario es rector o ventas
    const userData = sessionStorage.getItem('current_user');
    if (userData) {
      const user = JSON.parse(userData);

      // Si es rector, filtrar por su colegio_id
      if (user.role === Roles.RECTOR && user.colegio_id) {
        this.isRector = true;
        this.loadAccountsForSchool(user.colegio_id);
        return;
      }

      // Si es ventas, establecer la bandera
      if (user.role === Roles.SALES) {
        this.isSales = true;
      }
    }

    // Para ventas/admin: solo cargar información cuando se seleccione un colegio
    this.clearResults();
    this.isLoading = false;
  }

  private loadAllAccountsReceivable(): void {
    // Usar el nuevo servicio que solo trae cuentas con pagos
    const term = this.searchTerm?.trim();
    const request$ = term
      ? this.schoolWithPaymentsService.getAccountsWithPaymentsAll(term, this.yearFilter, this.sortByInscriptionDate, false, this.editionFilter)
      : this.schoolWithPaymentsService.getAccountsWithPayments(1, 1000, undefined, this.yearFilter, this.sortByInscriptionDate, false, this.editionFilter);

    request$.subscribe({
      next: (response) => {
        this.processAccountsReceivable(response.data);
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error al cargar cuentas:', error);
        this.notificationService.showError(
          'Error',
          'Error al cargar las cuentas por cobrar'
        );
        this.isLoading = false;
      }
    });
  }

  private loadAccountsForSchool(schoolId: string): void {
    // Usar el nuevo servicio que solo trae cuentas con pagos para el colegio específico
    const term = this.searchTerm?.trim();
    // Para el rector, Directus solo devuelve cuentas con pagos de programas que no han finalizado
    const request$ = term
      ? this.schoolWithPaymentsService.getAccountsWithPaymentsBySchoolAll(schoolId, term, this.yearFilter, this.sortByInscriptionDate, true, this.editionFilter, true)
      : this.schoolWithPaymentsService.getAccountsWithPaymentsBySchool(schoolId, 1, 1000, this.yearFilter, this.sortByInscriptionDate, true, this.editionFilter, true);

    request$.subscribe({
      next: (response) => {
        this.processAccountsReceivable(response.data);
        this.isLoading = false;
      },
      error: (error) => {
        this.notificationService.showError(
          'Error',
          'Error al cargar las cuentas del colegio'
        );
        this.isLoading = false;
      }
    });
  }

  private loadAccountsForSelectedSchool(schoolId: string): void {
    this.isLoading = true;
    this.schoolWithPaymentsService
      .getAccountsWithPaymentsBySchoolAll(schoolId, undefined, this.yearFilter, this.sortByInscriptionDate, false, this.editionFilter)
      .subscribe({
        next: (response) => {
          this.processAccountsReceivable(response.data);
          this.isLoading = false;
        },
        error: () => {
          this.notificationService.showError('Error', 'Error al cargar las cuentas del colegio');
          this.isLoading = false;
        }
      });
  }

  private processAccountsReceivable(accounts: AccountReceivable[]): void {
    const targetYear = this.getTargetInscriptionYear();
    const targetEdition = this.getTargetEdition();
    // El rector solo ve inscripciones de programas que no han finalizado
    const visibleAccounts = this.isRector
      ? (accounts || []).filter(account => !this.isProgramFinished(account))
      : (accounts || []);
    const saldoFilteredAccounts = visibleAccounts.filter(account => this.hasPositiveSaldo(account));
    const yearFilteredAccounts =
      targetYear === null
        ? saldoFilteredAccounts
        : saldoFilteredAccounts.filter(account => this.isAccountInInscriptionYear(account, targetYear));
    const filteredAccounts =
      targetEdition === null
        ? yearFilteredAccounts
        : yearFilteredAccounts.filter(account => this.isAccountInEdition(account, targetEdition));

    // Agrupar por colegio
    const schoolsMap = new Map<string, { school: School; accounts: AccountReceivable[] }>();
    filteredAccounts.forEach((account) => {
      // Verificar que el account tenga la estructura esperada
      const studentSource: any =
        (account as any)?.estudiante_id && typeof (account as any).estudiante_id === 'object'
          ? (account as any).estudiante_id
          : ((account as any)?.id_inscripcion?.estudiante_id && typeof (account as any).id_inscripcion.estudiante_id === 'object'
              ? (account as any).id_inscripcion.estudiante_id
              : null);

      if (studentSource) {
        {
          const student = studentSource;
          // Verificar que el estudiante tenga colegio_id
          if (student.colegio_id) {
            if (typeof student.colegio_id === 'object') {
              const school = student.colegio_id;
              const schoolId = school.id;
              if (!schoolsMap.has(schoolId)) {
                schoolsMap.set(schoolId, { school, accounts: [] });
              }

              schoolsMap.get(schoolId)!.accounts.push(account);
            } else {
              console.warn('⚠️ colegio_id no es un objeto:', student.colegio_id);
            }
          } else {
            console.warn('⚠️ Estudiante sin colegio_id:', student);
          }
        }
      } else {
        console.warn('⚠️ Cuenta sin estudiante expandido:', account);
      }
    });

    // Por cada colegio: si todas sus cuentas comparten la misma edición de programa (caso habitual),
    // se muestra un único listado. Si hay ediciones distintas, se divide en un listado independiente
    // por cada edición, cada uno con solo los estudiantes de esa edición.
    const result: SchoolWithAccounts[] = [];
    schoolsMap.forEach(({ school, accounts: schoolAccounts }) => {
      const editionGroups = this.groupAccountsByEdition(schoolAccounts);
      const shouldSplit = editionGroups.length > 1;

      editionGroups.forEach(group => {
        result.push({
          school,
          accountsCount: group.accounts.length,
          studentsCount: this.countStudentsWithAccounts(group.accounts),
          totalAmount: group.accounts.reduce((sum, a) => sum + this.toNumber(a.monto), 0),
          accounts: group.accounts,
          edicionPrograma: shouldSplit ? group.edicion : undefined
        });
      });
    });

    this.schoolsWithAccounts = result;
    // Procesar datos para vista por cursos con las cuentas filtradas
    this.processCoursesData(filteredAccounts);

    this.totalItems = this.schoolsWithAccounts.length;
    this.totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
  }

  // Cuenta las cuentas que tienen estudiante expandido (incluyendo duplicados por cada cuenta/curso)
  private countStudentsWithAccounts(accounts: AccountReceivable[]): number {
    let studentsCount = 0;
    accounts.forEach(account => {
      const studentSource: any =
        (account as any)?.estudiante_id && typeof (account as any).estudiante_id === 'object'
          ? (account as any).estudiante_id
          : ((account as any)?.id_inscripcion?.estudiante_id && typeof (account as any).id_inscripcion.estudiante_id === 'object'
              ? (account as any).id_inscripcion.estudiante_id
              : null);
      if (studentSource) {
        studentsCount++;
      }
    });
    return studentsCount;
  }

  // Agrupa un conjunto de cuentas por su número de edición de programa
  private groupAccountsByEdition(accounts: AccountReceivable[]): { edicion: string | number | null; accounts: AccountReceivable[] }[] {
    const groups = new Map<string, AccountReceivable[]>();

    accounts.forEach(account => {
      const key = this.getEditionKey(account);
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key)!.push(account);
    });

    return Array.from(groups.entries())
      .map(([key, accs]) => ({ edicion: key === 'sin-edicion' ? null : key, accounts: accs }))
      .sort((a, b) => (a.edicion ?? '').toString().localeCompare((b.edicion ?? '').toString(), undefined, { numeric: true }));
  }

  private getEditionKey(account: AccountReceivable): string {
    const value = this.getEditionValue(account);
    return value === null || value === undefined || String(value).trim() === '' ? 'sin-edicion' : String(value).trim();
  }

  private getEditionValue(account: AccountReceivable): string | number | null {
    const value = (account as any)?.edicion_programa ?? (account as any)?.id_inscripcion?.edicion_programa;
    return value === undefined ? null : value;
  }

  private getTargetEdition(): string | null {
    const trimmed = (this.editionFilter || '').toString().trim();
    return trimmed === '' ? null : trimmed;
  }

  private isAccountInEdition(account: AccountReceivable, targetEdition: string): boolean {
    const value = this.getEditionValue(account);
    if (value === null || value === undefined) return false;
    return coincideEdicion(value, targetEdition);
  }

  private getTargetInscriptionYear(): number | null {
    const trimmed = (this.yearFilter || '').toString().trim();
    if (!trimmed) return null;

    const parsed = parseInt(trimmed, 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private isAccountInInscriptionYear(account: AccountReceivable, targetYear: number): boolean {
    const dateValue = account?.fecha_inscripcion || (account as any)?.id_inscripcion?.fecha_inscripcion;
    if (!dateValue) return false;

    const parsedDate = new Date(dateValue);
    if (Number.isNaN(parsedDate.getTime())) return false;

    return parsedDate.getFullYear() === targetYear;
  }

  // Método para formatear el número de edición mostrado cuando un colegio/curso se divide en varios listados
  /** Edición corta para los indicadores: «edición 1 · 2026». */
  edicionCorta(edicion: string): string {
    return 'edición ' + numeroEdicion(edicion);
  }

  formatEdition(edicion: string | number | null | undefined): string {
    return textoEdicion(edicion);
  }

  getEffectiveSaldo(account: AccountReceivable): number {
    const saldoCuenta = this.toNumber((account as any)?.saldo);
    const saldoInscripcion = this.toNumber((account as any)?.id_inscripcion?.saldo);
    return Math.max(saldoCuenta, saldoInscripcion);
  }

  /** El programa finalizó si su fecha de finalización es anterior a hoy. Sin fecha, se considera vigente. */
  private isProgramFinished(account: AccountReceivable): boolean {
    const endDate = (account.fecha_finalizacion || '').slice(0, 10);
    if (!endDate) return false;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return endDate < today;
  }

  private hasPositiveSaldo(account: AccountReceivable): boolean {
    return this.getEffectiveSaldo(account) > 0;
  }

  onSearchInputChange(event: any): void {
    this.searchTerm = event.target.value;
    this.currentPage = 1; // Resetear a la primera página al cambiar búsqueda
    this.selectedSchoolId = null;
    this.clearResults();

    // Limpiar el timeout anterior si existe
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }

    const trimmed = (this.searchTerm || '').trim();
    if (!trimmed) {
      this.schoolSuggestions = [];
      this.showSchoolSuggestions = false;
      this.isLoadingSchoolSuggestions = false;
      return;
    }

    this.searchTimeout = setTimeout(() => {
      this.fetchSchoolSuggestions(trimmed);
    }, 300);
  }

  onYearFilterChange(event: any): void {
    this.yearFilter = event.target.value;
    this.currentPage = 1; // Resetear a la primera página al cambiar filtro

    // Limpiar el timeout anterior si existe
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }

    // Establecer un nuevo timeout para la búsqueda
    this.searchTimeout = setTimeout(() => {
      if (this.isRector || this.selectedSchoolId) {
        this.searchSchools();
      }
    }, 500); // Esperar 500ms después de que el usuario deje de escribir
  }

  onEditionFilterChange(event: any): void {
    this.editionFilter = event.target.value;
    this.currentPage = 1; // Resetear a la primera página al cambiar filtro

    // Limpiar el timeout anterior si existe
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }

    // Establecer un nuevo timeout para la búsqueda
    this.searchTimeout = setTimeout(() => {
      if (this.isRector || this.selectedSchoolId) {
        this.searchSchools();
      }
    }, 500); // Esperar 500ms después de que el usuario deje de escribir
  }

  onSortByInscriptionChange(): void {
    this.sortByInscriptionDate = !this.sortByInscriptionDate;
    if (this.isRector || this.selectedSchoolId) {
      this.searchSchools();
    }
  }

  searchSchools(): void {
    this.isLoading = true;

    if (this.isRector) {
      const userData = sessionStorage.getItem('current_user');
      if (userData) {
        const user = JSON.parse(userData);
        this.loadAccountsForSchool(user.colegio_id);
        return;
      }
      this.isLoading = false;
      return;
    }

    if (this.selectedSchoolId) {
      this.loadAccountsForSelectedSchool(this.selectedSchoolId);
      return;
    }

    this.clearResults();
    this.isLoading = false;
  }

  onSearch(): void {
    this.currentPage = 1; // Resetear a la primera página al buscar
    if (this.isRector || this.selectedSchoolId) {
      this.searchSchools();
    }
  }

  onSearchFocus(): void {
    if (this.blurTimeout) {
      clearTimeout(this.blurTimeout);
    }
    if (this.schoolSuggestions.length > 0) {
      this.showSchoolSuggestions = true;
    }
  }

  onSearchBlur(): void {
    if (this.blurTimeout) {
      clearTimeout(this.blurTimeout);
    }
    this.blurTimeout = setTimeout(() => {
      this.showSchoolSuggestions = false;
    }, 150);
  }

  selectSchoolSuggestion(school: School): void {
    if (!school?.id) return;
    this.selectedSchoolId = school.id;
    this.searchTerm = school.nombre || '';
    this.schoolSuggestions = [];
    this.showSchoolSuggestions = false;
    this.searchSchools();
  }

  private clearResults(): void {
    this.schoolsWithAccounts = [];
    this.schoolsWithCourses = [];
    this.coursesWithSchools = [];
    this.totalItems = 0;
    this.totalPages = 0;
  }

  private fetchSchoolSuggestions(term: string): void {
    const safeTerm = (term || '').trim();
    if (safeTerm.length < 2) {
      this.schoolSuggestions = [];
      this.showSchoolSuggestions = false;
      this.isLoadingSchoolSuggestions = false;
      return;
    }

    this.isLoadingSchoolSuggestions = true;
    if (this.schoolsAutocomplete.length > 0) {
      this.applySchoolSuggestionsFromCache(safeTerm);
      this.isLoadingSchoolSuggestions = false;
      return;
    }

    if (this.isLoadingSchoolsAutocomplete) return;
    this.loadSchoolsForAutocomplete(() => {
      this.applySchoolSuggestionsFromCache(safeTerm);
      this.isLoadingSchoolSuggestions = false;
    });
  }

  private loadSchoolsForAutocomplete(onDone?: () => void): void {
    if (this.isLoadingSchoolsAutocomplete) return;
    this.isLoadingSchoolsAutocomplete = true;
    this.schoolService.getSchoolsForAutocomplete(1, 2000).subscribe({
      next: (resp) => {
        this.schoolsAutocomplete = Array.isArray(resp?.data) ? resp.data : [];
        this.isLoadingSchoolsAutocomplete = false;
        if (onDone) onDone();
      },
      error: () => {
        this.schoolsAutocomplete = [];
        this.isLoadingSchoolsAutocomplete = false;
        this.isLoadingSchoolSuggestions = false;
      }
    });
  }

  private applySchoolSuggestionsFromCache(term: string): void {
    const normalizedTerm = this.normalizeText(term);
    const base = this.schoolsAutocomplete || [];
    this.schoolSuggestions = base
      .filter(s => {
        const name = this.normalizeText((s as any)?.nombre || '');
        const city = this.normalizeText((s as any)?.ciudad || '');
        return name.includes(normalizedTerm) || city.includes(normalizedTerm);
      })
      .slice(0, 10);
    this.showSchoolSuggestions = this.schoolSuggestions.length > 0;
  }

  private normalizeText(value: string): string {
    return (value || '')
      .toString()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  // Métodos de paginación
  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages && page !== this.currentPage) {
      this.currentPage = page;
      if (this.searchTerm) {
        this.searchSchools();
      } else {
        this.loadSchools();
      }
    }
  }

  goToPreviousPage(): void {
    if (this.currentPage > 1) {
      this.goToPage(this.currentPage - 1);
    }
  }

  goToNextPage(): void {
    if (this.currentPage < this.totalPages) {
      this.goToPage(this.currentPage + 1);
    }
  }

  getPageNumbers(): number[] {
    const pages: number[] = [];
    const maxVisiblePages = 5;
    let startPage = Math.max(1, this.currentPage - Math.floor(maxVisiblePages / 2));
    let endPage = Math.min(this.totalPages, startPage + maxVisiblePages - 1);

    // Ajustar el inicio si estamos cerca del final
    if (endPage - startPage + 1 < maxVisiblePages) {
      startPage = Math.max(1, endPage - maxVisiblePages + 1);
    }

    for (let i = startPage; i <= endPage; i++) {
      pages.push(i);
    }

    return pages;
  }

  onItemsPerPageChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.itemsPerPage = parseInt(target.value);
    this.currentPage = 1;
    if (this.searchTerm) {
      this.searchSchools();
    } else {
      this.loadSchools();
    }
  }

  navigateToStudents(schoolId: string): void {
    this.router.navigate(['/private/students-school', schoolId]);
  }

  toggleSchoolStudents(schoolData: SchoolWithAccounts): void {
    schoolData.showStudents = !schoolData.showStudents;

    if (schoolData.showStudents) {
      this.loadSchoolStudents(schoolData);
    }
  }

  loadSchoolStudents(schoolData: SchoolWithAccounts): void {
    schoolData.isLoadingStudents = true;

    // Crear un array de estudiantes con sus cuentas (permitir duplicados)
    const studentsWithAccounts: StudentWithAccount[] = [];

    schoolData.accounts.forEach(account => {
      if (!this.hasPositiveSaldo(account)) return;
      const studentSource: any =
        (account as any)?.estudiante_id && typeof (account as any).estudiante_id === 'object'
          ? (account as any).estudiante_id
          : ((account as any)?.id_inscripcion?.estudiante_id && typeof (account as any).id_inscripcion.estudiante_id === 'object'
              ? (account as any).id_inscripcion.estudiante_id
              : null);

      if (studentSource) {
        studentsWithAccounts.push({
          student: studentSource,
          account: account
        });
      }
    });

    schoolData.students = studentsWithAccounts;
    schoolData.isLoadingStudents = false;
  }

  isStudentNewToday(student: Student): boolean {
    // Lógica para determinar si el estudiante es nuevo hoy
    // Como el modelo Student no tiene created_at, usaremos otra lógica
    // Por ejemplo, basándose en accountInfo o simplemente retornar false por ahora

    if (student.accountInfo && student.accountInfo.created_at) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const createdDate = new Date(student.accountInfo.created_at);
      createdDate.setHours(0, 0, 0, 0);
      return createdDate.getTime() === today.getTime();
    }

    return false;
  }

  isSchoolNewToday(school: School): boolean {
    // Como el modelo School no tiene created_at, retornamos false por defecto
    // Esta funcionalidad se puede implementar cuando se agregue la propiedad al modelo
    return false;
  }

  /** Colegio elegido (o el del rector): las camisetas solo se consultan para un colegio. */
  get colegioParaCamisetas(): string | null {
    if (this.selectedSchoolId) return this.selectedSchoolId;
    if (this.isRector) {
      const usuario = JSON.parse(sessionStorage.getItem('current_user') || 'null');
      const colegio = usuario?.colegio_id;
      return (typeof colegio === 'object' ? colegio?.id : colegio) || null;
    }
    return null;
  }

  navigateToShirts(): void {
    const colegio = this.colegioParaCamisetas;
    if (colegio) this.navigateToShirtsForSchool(colegio);
  }

  navigateToShirtsForSchool(schoolId: string): void {
    const school = this.schoolsWithAccounts.find(s => s.school.id === schoolId) ||
      this.schoolsWithCourses.find(s => s.school.id === schoolId);
    const queryParams: any = {
      schoolId: schoolId,
      schoolName: school?.school.nombre || (this.selectedSchoolId === schoolId ? this.searchTerm : '') || ''
    };
    // Solo la edición y el año que se están viendo
    const edicion = (this.editionFilter || '').toString().trim();
    const anio = (this.yearFilter || '').toString().trim();
    if (edicion) queryParams.edicion = edicion;
    if (anio) queryParams.anio = anio;
    this.router.navigate(['/private/shirt-colors'], { queryParams });
  }

  updatePinEntregado(account: AccountReceivable, event: any): void {
    const isChecked = event.target.checked;
    const pinValue = isChecked ? 'SI' : 'NO';

    // Verificar si el saldo es mayor a 0 (nueva validación)
    if (this.getEffectiveSaldo(account) <= 0) {
      event.target.checked = !isChecked; // Revertir el checkbox
      return;
    }

    // Actualizar localmente primero
    account.pin_entregado = pinValue;

    // Preparar los datos para la actualización
    const updateData = {
      pin_entregado: pinValue
    };

    // Llamar al servicio para actualizar en Directus
    this.accountReceivableService.updateAccountReceivable(account.id, updateData).subscribe({
      next: (response) => {
        // Eliminar el modal/notificación de éxito
      },
      error: (error) => {
        // Revertir el cambio local si hay error
        account.pin_entregado = isChecked ? 'NO' : 'SI';
        event.target.checked = !isChecked;

        this.notificationService.showError(
          'Error al actualizar PIN',
          'No se pudo actualizar el estado del PIN. Intente nuevamente.'
        );
        console.error('Error updating pin_entregado:', error);
      }
    });
  }

  isPinEntregado(account: AccountReceivable): boolean {
    return account.pin_entregado === 'SI';
  }

  getPinEntregadoText(account: AccountReceivable): string {
    return account.pin_entregado === 'SI' ? 'Entregado' : 'Pendiente';
  }

  viewStudent(student: Student, account: AccountReceivable): void {
    this.selectedStudent = student;

    const clientSource: any =
      (account as any)?.cliente_id && typeof (account as any).cliente_id === 'object'
        ? (account as any).cliente_id
        : ((account as any)?.id_inscripcion?.cliente_id && typeof (account as any).id_inscripcion.cliente_id === 'object'
            ? (account as any).id_inscripcion.cliente_id
            : null);
    this.selectedClient = clientSource || null;

    this.showDetail = true;
  }

  closeDetail() {
    this.showDetail = false;
    this.selectedStudent = null;
    this.selectedClient = null;
  }

  editStudent(student: Student) {
    // Implementar lógica de edición si es necesario
    this.closeDetail();
  }

  toggleViewMode(): void {
    this.viewMode = this.viewMode === 'table' ? 'courses' : 'table';
  }

  private processCoursesData(accounts: AccountReceivable[]): void {
    // Agrupar por colegio, luego por curso y por edición dentro de cada curso
    const schoolsMap = new Map<string, any>();

    accounts.forEach(account => {
      if (!this.hasPositiveSaldo(account)) return;

      const studentSource: any =
        (account as any)?.estudiante_id && typeof (account as any).estudiante_id === 'object'
          ? (account as any).estudiante_id
          : ((account as any)?.id_inscripcion?.estudiante_id && typeof (account as any).id_inscripcion.estudiante_id === 'object'
              ? (account as any).id_inscripcion.estudiante_id
              : null);
      const courseSource: any =
        (account as any)?.curso_id && typeof (account as any).curso_id === 'object'
          ? (account as any).curso_id
          : ((account as any)?.id_inscripcion?.curso_id && typeof (account as any).id_inscripcion.curso_id === 'object'
              ? (account as any).id_inscripcion.curso_id
              : null);

      if (studentSource && courseSource) {
        const student = studentSource;
        const course = courseSource;

        if (student.colegio_id && typeof student.colegio_id === 'object') {
          const school = student.colegio_id;
          const schoolId = school.id;

          // Crear entrada del colegio si no existe
          if (!schoolsMap.has(schoolId)) {
            schoolsMap.set(schoolId, {
              school: school,
              courseGroups: new Map<string, Map<string, any>>(),
              totalStudents: 0,
              totalAmount: 0
            });
          }

          const schoolData = schoolsMap.get(schoolId)!;

          // Determinar si es un curso Will-Go y usar ID unificado
          const isWillGoCourse = this.isWillGoCourse(course.nombre);
          const baseCourseId = isWillGoCourse ? 'will-go-unified' : course.id;
          const editionKey = this.getEditionKey(account);

          // Crear entrada del curso dentro del colegio si no existe
          if (!schoolData.courseGroups.has(baseCourseId)) {
            schoolData.courseGroups.set(baseCourseId, new Map<string, any>());
          }
          const editionMap = schoolData.courseGroups.get(baseCourseId)!;

          // Crear entrada de la edición dentro del curso si no existe
          if (!editionMap.has(editionKey)) {
            editionMap.set(editionKey, {
              course: isWillGoCourse ? {
                ...course,
                id: 'will-go-unified',
                nombre: 'WILL - GO'
              } : course,
              students: [],
              isExpanded: false,
              edicionPrograma: editionKey === 'sin-edicion' ? null : editionKey
            });
          }

          const courseData = editionMap.get(editionKey)!;

          // Agregar estudiante al curso
          courseData.students.push({
            student: student,
            account: account
          });

          // Actualizar contadores
          schoolData.totalStudents++;
          schoolData.totalAmount += account.monto;
        }
      }
    });

    // Convertir la estructura anidada colegio -> curso -> edición a un listado plano de cursos.
    // Un mismo curso solo se etiqueta y divide por edición si tiene más de una edición distinta.
    this.schoolsWithCourses = Array.from(schoolsMap.values()).map(schoolData => {
      const flatCourses: any[] = [];

      (schoolData.courseGroups as Map<string, Map<string, any>>).forEach(editionMap => {
        const groups = Array.from(editionMap.values());
        const shouldSplit = groups.length > 1;

        groups.forEach(courseData => {
          flatCourses.push({
            ...courseData,
            edicionPrograma: shouldSplit ? courseData.edicionPrograma : undefined
          });
        });
      });

      return {
        school: schoolData.school,
        totalStudents: schoolData.totalStudents,
        totalAmount: schoolData.totalAmount,
        courses: flatCourses
      };
    });
  }

  toggleSchool(schoolIndex: number): void {
    if (this.schoolsWithCourses[schoolIndex]) {
      this.schoolsWithCourses[schoolIndex].isExpanded = !this.schoolsWithCourses[schoolIndex].isExpanded;
    }
  }

  toggleCourse(schoolIndex: number, courseIndex: number): void {
    if (this.schoolsWithCourses[schoolIndex] && this.schoolsWithCourses[schoolIndex].courses[courseIndex]) {
      this.schoolsWithCourses[schoolIndex].courses[courseIndex].isExpanded = !this.schoolsWithCourses[schoolIndex].courses[courseIndex].isExpanded;
    }
  }

  // ===== Rediseño: cifras y ayudas visuales (solo con las cuentas ya cargadas) =====
  /** Inscripciones (cuentas con abono) que se muestran en el listado. */
  get kpiInscripciones(): number {
    return this.schoolsWithAccounts.reduce((sum, s) => sum + (s.accountsCount || 0), 0);
  }

  /** Colegios distintos con inscritos en el listado. */
  get kpiColegios(): number {
    return new Set(this.schoolsWithAccounts.map(s => s.school?.id)).size;
  }

  /** Programas distintos con inscritos (WILL-GO cuenta como uno solo, igual que la vista por programas). */
  get kpiProgramas(): number {
    const ids = new Set<string>();
    this.schoolsWithCourses.forEach(s => (s.courses || []).forEach((c: any) => {
      if (c?.course?.id) ids.add(String(c.course.id));
    }));
    return ids.size;
  }

  /** Cuentas en estado PENDIENTE dentro del listado. */
  get kpiPendientes(): number {
    return this.schoolsWithAccounts.reduce(
      (sum, s) => sum + (s.accounts || []).filter(a => String(a.estado || '').toUpperCase() === 'PENDIENTE').length, 0);
  }

  get kpiPorcentajePagado(): number {
    const total = this.kpiInscripciones;
    if (!total) return 0;
    const pagadas = this.schoolsWithAccounts.reduce((sum, s) => sum + this.contarPagadas(s.accounts), 0);
    return Math.round((pagadas / total) * 100);
  }

  private contarPagadas(accounts: AccountReceivable[] | undefined): number {
    return (accounts || []).filter(a => {
      const estado = String(a.estado || '').toUpperCase();
      return estado === 'PAGADA' || estado === 'PAGADO';
    }).length;
  }

  /** Porcentaje de cuentas pagadas del grupo (colegio o colegio + edición). */
  porcentajePagado(schoolData: SchoolWithAccounts): number {
    const total = schoolData.accounts?.length || 0;
    return total ? Math.round((this.contarPagadas(schoolData.accounts) / total) * 100) : 0;
  }

  /** Fecha de la inscripción más reciente del grupo. */
  ultimaInscripcion(schoolData: SchoolWithAccounts): string {
    let ultima: AccountReceivable | null = null;
    let ultimaFecha = 0;
    (schoolData.accounts || []).forEach(a => {
      const t = a.fecha_inscripcion ? new Date(a.fecha_inscripcion).getTime() : NaN;
      if (!isNaN(t) && t > ultimaFecha) {
        ultimaFecha = t;
        ultima = a;
      }
    });
    return ultima ? this.formatInscriptionDate(ultima) : '—';
  }

  claseEstado(estado: string | undefined): string {
    const e = String(estado || '').toUpperCase();
    if (e === 'PENDIENTE') return 'tm-estado tm-pend';
    if (e === 'PAGADA' || e === 'PAGADO') return 'tm-estado tm-ok';
    return 'tm-estado tm-mal';
  }

  iniciales(texto?: string, otro?: string): string {
    if (otro !== undefined) {
      return (((texto || '').trim().charAt(0)) + ((otro || '').trim().charAt(0))).toUpperCase() || '?';
    }
    const palabras = (texto || '').trim().split(/\s+/).filter(p => p.length > 0);
    return palabras.slice(0, 2).map(p => p.charAt(0)).join('').toUpperCase() || '?';
  }

  colorAvatar(indice: number): string {
    return this.coloresAvatar[Math.abs(indice) % this.coloresAvatar.length];
  }

  // Método para formatear fecha de inscripción
  formatInscriptionDate(account: AccountReceivable): string {
    if (account.fecha_inscripcion) {
      try {
        const date = new Date(account.fecha_inscripcion);
        return date.toLocaleDateString('es-CO', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        });
      } catch (error) {
        return 'Fecha no válida';
      }
    }
    return 'No disponible';
  }

  ngOnDestroy(): void {
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }
  }

  /** Filtros aplicados al listado de un colegio, para la ventana de descarga del Excel. */
  private filtrosParaExcel(schoolData?: SchoolWithAccounts): string[] {
    const f: string[] = [];
    const edicion = (this.editionFilter || '').toString().trim();
    const anio = (this.yearFilter || '').toString().trim();
    if (edicion) f.push(textoEdicion(edicion));
    else if (schoolData?.edicionPrograma !== undefined) f.push(this.formatEdition(schoolData.edicionPrograma));
    if (anio) f.push(`Año de inscripción ${anio}`);
    return f;
  }

  /**
   * Pregunta si se descarga lo filtrado o todo y devuelve las inscripciones del colegio a exportar.
   * - Filtrado: lo que se ve en pantalla (edición, año y el listado de esa edición si el colegio se divide).
   * - Todo: todas las inscripciones del colegio, sin esos filtros (el rector sigue viendo solo programas vigentes).
   * Devuelve null si la persona cierra la ventana o si falla la consulta.
   */
  private async inscripcionesParaExcel(schoolData: SchoolWithAccounts): Promise<SchoolWithAccounts | null> {
    const alcance = await this.descargaExcel.preguntar({ que: 'las inscripciones de este colegio', filtros: this.filtrosParaExcel(schoolData) });
    if (!alcance) return null;
    if (alcance === 'filtrado') return schoolData;

    const schoolId = schoolData.school.id!;
    try {
      // La consulta completa del colegio ya pagina por dentro (y quita ediciones archivadas): se pide una sola vez.
      const todas = await this.descargaExcel.traerTodo<AccountReceivable>((pagina) => pagina === 1
        ? this.schoolWithPaymentsService
            .getAccountsWithPaymentsBySchoolAll(schoolId, undefined, undefined, this.sortByInscriptionDate, false, undefined, this.isRector)
            .pipe(map(r => ({ data: r.data || [], meta: { filter_count: (r.data || []).length } })))
        : of({ data: [] as AccountReceivable[] }));
      // Mismas reglas base que la pantalla: el rector no ve programas finalizados y solo cuentan las inscripciones con abono.
      const accounts = (this.isRector ? todas.filter(a => !this.isProgramFinished(a)) : todas)
        .filter(a => this.hasPositiveSaldo(a));
      return {
        ...schoolData,
        accounts,
        accountsCount: accounts.length,
        studentsCount: this.countStudentsWithAccounts(accounts),
        totalAmount: accounts.reduce((sum, a) => sum + this.toNumber(a.monto), 0),
        edicionPrograma: undefined
      };
    } catch (err: any) {
      this.notificationService.showError('Error al descargar', err?.message || 'No se pudieron cargar las inscripciones del colegio');
      return null;
    }
  }

  // Descargar Excel por colegio (vista de listado completo)
  async downloadSchoolExcel(schoolDataPantalla: SchoolWithAccounts): Promise<void> {
    const schoolData = await this.inscripcionesParaExcel(schoolDataPantalla);
    if (!schoolData) return;
    try {
      // Importación robusta de ExcelJS
      let ExcelJS: any;
      let Workbook: any;

      try {
        ExcelJS = await import('exceljs');
        if (ExcelJS.default && ExcelJS.default.Workbook) {
          Workbook = ExcelJS.default.Workbook;
        } else if (ExcelJS.Workbook) {
          Workbook = ExcelJS.Workbook;
        } else {
          throw new Error('No se pudo encontrar la clase Workbook');
        }
      } catch (importError) {
        console.error('Error al importar ExcelJS:', importError);
        throw new Error('No se pudo cargar la librería ExcelJS');
      }

      const workbook = new Workbook();
      const sheetName = this.sanitizeFileName(schoolData.school.nombre || 'Colegio');
      const worksheet = workbook.addWorksheet(sheetName.substring(0, 31)); // Límite de nombre de hoja en Excel

      // Encabezados - Incluye información de pagos
      worksheet.columns = [
        { header: 'Estudiante', key: 'estudiante', width: 28 },
        { header: 'Tipo Documento', key: 'tipo_documento', width: 16 },
        { header: 'Número Documento', key: 'numero_documento', width: 18 },
        { header: 'Grado', key: 'grado', width: 12 },
        { header: 'Programa', key: 'curso', width: 24 },
        { header: 'Estado de la Cuenta', key: 'estado', width: 18 },
        { header: 'Fecha de Inscripción', key: 'fecha_inscripcion', width: 20 },
        { header: 'Pin Entregado', key: 'pin_entregado', width: 16 },
        { header: 'Acudiente', key: 'acudiente', width: 28 },
        { header: 'Tipo Documento Acudiente', key: 'tipo_documento_acudiente', width: 20 },
        { header: 'Número Documento Acudiente', key: 'numero_documento_acudiente', width: 22 },
        { header: 'Celular Acudiente', key: 'celular_acudiente', width: 18 },
        { header: 'Email Acudiente', key: 'email_acudiente', width: 28 },
        { header: 'Valor Cuenta', key: 'valor_cuenta', width: 15 },
        { header: 'Monto Descuento', key: 'monto_descuento', width: 16 },
        { header: 'Valor Pago', key: 'valor_pago', width: 15 },
        { header: 'Fecha Pago', key: 'fecha_pago', width: 20 },
        { header: 'Método Pago', key: 'metodo_pago', width: 15 },
        { header: 'Total Pagos', key: 'total_pagos', width: 15 },
        { header: 'Saldo Pendiente', key: 'saldo_pendiente', width: 18 },
      ];

      // Datos por cuenta/estudiante con pagos
      for (const account of schoolData.accounts) {
        const student = (account.estudiante_id && typeof account.estudiante_id === 'object') ? account.estudiante_id : null;
        const course = (account.curso_id && typeof account.curso_id === 'object') ? account.curso_id : null;
        const client = (account.cliente_id && typeof account.cliente_id === 'object') ? account.cliente_id : null;
        const pagosPagados = (account.pagos || []).filter(pago => pago.estado === 'PAGADO');
        const totalPagos = pagosPagados.reduce((acc, p) => acc + this.toNumber((p as any)?.valor), 0);
        const valorCuenta = this.toNumber((account as any)?.monto);
        const montoDescuento = this.toNumber((account as any)?.monto_descuento);
        const baseParaResta = montoDescuento > 0 ? montoDescuento : valorCuenta;
        const saldoPendiente = baseParaResta - totalPagos;

        // Primero agregar la fila de la cuenta (sin datos de pagos)
        const accountRow = worksheet.addRow({
          estudiante: student ? `${student.nombre || ''} ${student.apellido || ''}` : 'Sin estudiante',
          tipo_documento: student?.tipo_documento || '',
          numero_documento: student?.numero_documento || '',
          grado: student?.grado || '',
          curso: course ? (this.isWillGoCourse(course.nombre) ? 'WILL - GO' : (course.nombre || '')) : 'Sin programa',
          estado: account.estado || '',
          fecha_inscripcion: account.fecha_inscripcion ? new Date(account.fecha_inscripcion).toLocaleDateString('es-CO') : '',
          pin_entregado: account.pin_entregado || 'NO',
          acudiente: client ? `${client.nombre || ''} ${client.apellido || ''}`.trim() : '',
          tipo_documento_acudiente: client?.tipo_documento || '',
          numero_documento_acudiente: client?.numero_documento || '',
          celular_acudiente: client?.celular || '',
          email_acudiente: client?.email || '',
          valor_cuenta: valorCuenta,
          monto_descuento: montoDescuento > 0 ? montoDescuento : '',
          valor_pago: '',
          fecha_pago: '',
          metodo_pago: '',
          total_pagos: totalPagos,
          saldo_pendiente: saldoPendiente,
        });

        // Aplicar estilo a la fila de la cuenta (fondo gris claro)
        accountRow.eachCell((cell) => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE0E0E0' }
          };
        });

        if (pagosPagados.length > 0) {
          pagosPagados.forEach((pago, index) => {
            const paymentRow = worksheet.addRow({
              estudiante: '',
              tipo_documento: '',
              numero_documento: '',
              grado: '',
              curso: '',
              estado: '',
              fecha_inscripcion: '',
              pin_entregado: '',
              acudiente: '',
              tipo_documento_acudiente: '',
              numero_documento_acudiente: '',
              celular_acudiente: '',
              email_acudiente: '',
              valor_cuenta: '',
              monto_descuento: '',
              valor_pago: (pago as any)?.valor || 0,
              fecha_pago: (pago as any)?.fecha_pago ? new Date((pago as any).fecha_pago).toLocaleDateString('es-CO') : '',
              metodo_pago: (pago as any)?.metodo_pago || '',
              total_pagos: index === pagosPagados.length - 1 ? totalPagos : '',
              saldo_pendiente: index === pagosPagados.length - 1 ? saldoPendiente : '',
            });
          });
        }
      }

      // Estilo simple para encabezados
      worksheet.getRow(1).font = { bold: true };

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const a = document.createElement('a');
      const schoolName = this.sanitizeFileName(schoolData.school.nombre || 'Colegio');
      const datePart = this.getColombiaDateStamp();
      const editionSuffix = schoolData.edicionPrograma !== undefined
        ? ` - ${this.sanitizeFileName(this.formatEdition(schoolData.edicionPrograma))}`
        : '';
      const fileName = `Inscripciones ${schoolName}${editionSuffix} - ${datePart}.xlsx`;
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err: any) {
      this.notificationService.showError('Error al descargar', err?.message || 'No se pudo generar el Excel');
    }
  }

  // Descargar Excel por colegio desde la vista por cursos (por ID)
  async downloadSchoolExcelById(schoolId: string): Promise<void> {
    // Un colegio puede venir dividido en varios listados (uno por edición): se juntan todos.
    const grupos = this.schoolsWithAccounts.filter(s => s.school.id === schoolId);
    if (!grupos.length) {
      this.notificationService.showError('No disponible', 'No se encontró información de cuentas para este colegio');
      return;
    }
    const accounts = grupos.flatMap(g => g.accounts);
    const schoolAccData: SchoolWithAccounts = {
      ...grupos[0],
      accounts,
      accountsCount: accounts.length,
      studentsCount: this.countStudentsWithAccounts(accounts),
      totalAmount: accounts.reduce((sum, a) => sum + this.toNumber(a.monto), 0),
      edicionPrograma: undefined
    };
    const elegido = await this.inscripcionesParaExcel(schoolAccData);
    if (!elegido) return;
    await this.downloadSchoolExcelByCourseTabs(elegido);
  }

  private async downloadSchoolExcelByCourseTabs(schoolData: SchoolWithAccounts): Promise<void> {
    try {
      let ExcelJS: any;
      let Workbook: any;

      try {
        ExcelJS = await import('exceljs');
        if (ExcelJS.default && ExcelJS.default.Workbook) {
          Workbook = ExcelJS.default.Workbook;
        } else if (ExcelJS.Workbook) {
          Workbook = ExcelJS.Workbook;
        } else {
          throw new Error('No se pudo encontrar la clase Workbook');
        }
      } catch (importError) {
        console.error('Error al importar ExcelJS:', importError);
        throw new Error('No se pudo cargar la librería ExcelJS');
      }

      const workbook = new Workbook();

      const courseGroups = new Map<string, AccountReceivable[]>();

      for (const account of schoolData.accounts) {
        const course = (account.curso_id && typeof account.curso_id === 'object') ? account.curso_id : null;
        const courseName = course ? (this.isWillGoCourse(course.nombre) ? 'WILL - GO' : (course.nombre || 'Sin programa')) : 'Sin programa';
        const key = courseName.trim() || 'Sin programa';

        if (!courseGroups.has(key)) {
          courseGroups.set(key, []);
        }
        courseGroups.get(key)!.push(account);
      }

      if (courseGroups.size === 0) {
        const sheetName = this.getUniqueWorksheetName(workbook, this.sanitizeFileName(schoolData.school.nombre || 'Colegio'));
        const worksheet = workbook.addWorksheet(sheetName);
        this.setSchoolExcelColumns(worksheet);
        worksheet.getRow(1).font = { bold: true };
      } else {
        for (const [courseName, accounts] of courseGroups.entries()) {
          const sheetBaseName = this.sanitizeFileName(courseName || 'Programa');
          const sheetName = this.getUniqueWorksheetName(workbook, sheetBaseName);
          const worksheet = workbook.addWorksheet(sheetName);
          this.setSchoolExcelColumns(worksheet);

          for (const account of accounts) {
            this.appendAccountAndPaymentsRows(worksheet, account);
          }

          worksheet.getRow(1).font = { bold: true };
        }
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const a = document.createElement('a');
      const schoolName = this.sanitizeFileName(schoolData.school.nombre || 'Colegio');
      const datePart = this.getColombiaDateStamp();
      const fileName = `Inscripciones ${schoolName} - ${datePart}.xlsx`;
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err: any) {
      this.notificationService.showError('Error al descargar', err?.message || 'No se pudo generar el Excel');
    }
  }

  private setSchoolExcelColumns(worksheet: any): void {
    worksheet.columns = [
      { header: 'Estudiante', key: 'estudiante', width: 28 },
      { header: 'Tipo Documento', key: 'tipo_documento', width: 16 },
      { header: 'Número Documento', key: 'numero_documento', width: 18 },
      { header: 'Grado', key: 'grado', width: 12 },
      { header: 'Programa', key: 'curso', width: 24 },
      { header: 'Estado de la Cuenta', key: 'estado', width: 18 },
      { header: 'Fecha de Inscripción', key: 'fecha_inscripcion', width: 20 },
      { header: 'Pin Entregado', key: 'pin_entregado', width: 16 },
      { header: 'Acudiente', key: 'acudiente', width: 28 },
      { header: 'Tipo Documento Acudiente', key: 'tipo_documento_acudiente', width: 20 },
      { header: 'Número Documento Acudiente', key: 'numero_documento_acudiente', width: 22 },
      { header: 'Celular Acudiente', key: 'celular_acudiente', width: 18 },
      { header: 'Email Acudiente', key: 'email_acudiente', width: 28 },
      { header: 'Valor Cuenta', key: 'valor_cuenta', width: 15 },
      { header: 'Monto Descuento', key: 'monto_descuento', width: 16 },
      { header: 'Valor Pago', key: 'valor_pago', width: 15 },
      { header: 'Fecha Pago', key: 'fecha_pago', width: 20 },
      { header: 'Método Pago', key: 'metodo_pago', width: 15 },
      { header: 'Total Pagos', key: 'total_pagos', width: 15 },
      { header: 'Saldo Pendiente', key: 'saldo_pendiente', width: 18 },
    ];
  }

  private appendAccountAndPaymentsRows(worksheet: any, account: AccountReceivable): void {
    const student = (account.estudiante_id && typeof account.estudiante_id === 'object') ? account.estudiante_id : null;
    const course = (account.curso_id && typeof account.curso_id === 'object') ? account.curso_id : null;
    const client = (account.cliente_id && typeof account.cliente_id === 'object') ? account.cliente_id : null;
    const pagosPagados = (account.pagos || []).filter(pago => pago.estado === 'PAGADO');
    const totalPagos = pagosPagados.reduce((acc, p) => acc + this.toNumber((p as any)?.valor), 0);
    const valorCuenta = this.toNumber((account as any)?.monto);
    const montoDescuento = this.toNumber((account as any)?.monto_descuento);
    const baseParaResta = montoDescuento > 0 ? montoDescuento : valorCuenta;
    const saldoPendiente = baseParaResta - totalPagos;

    const accountRow = worksheet.addRow({
      estudiante: student ? `${student.nombre || ''} ${student.apellido || ''}` : 'Sin estudiante',
      tipo_documento: student?.tipo_documento || '',
      numero_documento: student?.numero_documento || '',
      grado: student?.grado || '',
      curso: course ? (this.isWillGoCourse(course.nombre) ? 'WILL - GO' : (course.nombre || '')) : 'Sin programa',
      estado: account.estado || '',
      fecha_inscripcion: account.fecha_inscripcion ? new Date(account.fecha_inscripcion).toLocaleDateString('es-CO') : '',
      pin_entregado: account.pin_entregado || 'NO',
      acudiente: client ? `${client.nombre || ''} ${client.apellido || ''}`.trim() : '',
      tipo_documento_acudiente: client?.tipo_documento || '',
      numero_documento_acudiente: client?.numero_documento || '',
      celular_acudiente: client?.celular || '',
      email_acudiente: client?.email || '',
      valor_cuenta: valorCuenta,
      monto_descuento: montoDescuento > 0 ? montoDescuento : '',
      valor_pago: '',
      fecha_pago: '',
      metodo_pago: '',
      total_pagos: totalPagos,
      saldo_pendiente: saldoPendiente,
    });

    accountRow.eachCell((cell: any) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE0E0E0' }
      };
    });

    if (pagosPagados.length > 0) {
      pagosPagados.forEach((pago, index) => {
        const paymentRow = worksheet.addRow({
          estudiante: '',
          tipo_documento: '',
          numero_documento: '',
          grado: '',
          curso: '',
          estado: '',
          fecha_inscripcion: '',
          pin_entregado: '',
          acudiente: '',
          tipo_documento_acudiente: '',
          numero_documento_acudiente: '',
          celular_acudiente: '',
          email_acudiente: '',
          valor_cuenta: '',
          monto_descuento: '',
          valor_pago: (pago as any)?.valor || 0,
          fecha_pago: (pago as any)?.fecha_pago ? new Date((pago as any).fecha_pago).toLocaleDateString('es-CO') : '',
          metodo_pago: (pago as any)?.metodo_pago || '',
          total_pagos: index === pagosPagados.length - 1 ? totalPagos : '',
          saldo_pendiente: index === pagosPagados.length - 1 ? saldoPendiente : '',
        });
      });
    }
  }

  private toNumber(value: any): number {
    if (value === null || value === undefined) return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    const cleaned = value.toString().replace(/[^0-9.-]/g, '');
    const parsed = parseFloat(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private getUniqueWorksheetName(workbook: any, baseName: string): string {
    const safeBase = (baseName || 'Hoja').trim() || 'Hoja';
    const trimmedBase = safeBase.substring(0, 31);
    let name = trimmedBase;
    let i = 2;

    while (workbook.getWorksheet(name)) {
      const suffix = ` (${i})`;
      name = `${trimmedBase.substring(0, Math.max(1, 31 - suffix.length))}${suffix}`;
      i++;
    }

    return name;
  }

  private sanitizeFileName(name: string): string {
    // Permite espacios, elimina paréntesis y caracteres no válidos para nombres de archivo
    return (name || '')
      .replace(/[()]/g, '')
      .replace(/\s+/g, ' ')
      .replace(/[^a-zA-Z0-9_\- ]/g, '')
      .trim()
      .substring(0, 100);
  }

  private getColombiaDateStamp(): string {
    const formatter = new Intl.DateTimeFormat('es-CO', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    const parts = formatter.formatToParts(new Date());
    const map: Record<string, string> = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }
    // Formato seguro para nombre de archivo
    return `${map['year']}-${map['month']}-${map['day']}`;
  }

  private formatRectores(school: School): string {
    if (!school.rector_id || school.rector_id.length === 0) return '';
    return school.rector_id.map(r => `${(r as any).first_name || ''} ${(r as any).last_name || ''}`.trim()).join(', ');
  }

}
