import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SchoolService } from '../../../../core/services/school.service';
import { AccountReceivableService } from '../../../../core/services/account-receivable.service';
import { CourseService } from '../../../../core/services/course.service';
import { PaymentService } from '../../../../core/services/payment.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { DashboardService } from '../../../../core/services/dashboard.service';
import { StudentService } from '../../../../core/services/student.service';
import { Course } from '../../../../core/models/Course';
import { PaymentModel } from '../../../../core/models/AccountReceivable';
import { forkJoin } from 'rxjs';
import { DashboardStats, RectorDashboardStats, CourseWithStudents, TeacherDashboardStats } from '../../../../core/models/DashboardModels';
import {Roles} from '../../../../core/const/Roles';
import { StorageServices } from '../../../../core/services/storage.services';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './dashboard.html',
  styles: [`
    .tm-fecha { display: inline-flex; align-items: center; gap: 8px; border: 1px solid #E2E8F0; background: #fff; border-radius: 12px; padding: 9px 14px; font-size: 13px; font-weight: 600; color: #0F172A; white-space: nowrap; }
    .tm-fecha svg { width: 17px; height: 17px; color: #64748B; }
    .tm-lista { list-style: none; margin: 0; padding: 4px 18px 14px; }
    .tm-lista li { display: flex; align-items: center; gap: 12px; padding: 11px 0; border-bottom: 1px solid #EEF2F7; font-size: 13.5px; }
    .tm-lista li:last-child { border-bottom: 0; }
    .tm-lista .tm-punto { width: 10px; height: 10px; border-radius: 3px; flex-shrink: 0; }
    .tm-lista .tm-barra { margin-top: 6px; }
    .tm-porc { font-size: 34px; font-weight: 700; letter-spacing: -.02em; color: #0F172A; line-height: 1.1; }
    .tm-cargando { width: 40px; height: 40px; border-radius: 50%; border: 3px solid #E2E8F0; border-top-color: #2563EB; margin: 0 auto 14px; animation: tm-giro .8s linear infinite; }
    @keyframes tm-giro { to { transform: rotate(360deg); } }
    .tm-reunion { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 12px; }
    .tm-reunion div { background: #F8FAFC; border: 1px solid #EEF2F7; border-radius: 12px; padding: 10px 12px; min-width: 0; }
    .tm-reunion span { display: block; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: #64748B; font-weight: 600; }
    .tm-reunion b { display: block; font-size: 13.5px; font-weight: 600; color: #0F172A; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `]
})
export class Dashboard implements OnInit {
  paymentProgressFromFlow: number | null = null;
  stats: DashboardStats = {
    totalStudents: 0,
    totalAccountsReceivable: 0,
    totalAmountReceivable: 0,
    totalPaidAmount: 0,
    pendingPayments: 0,
    overdueAmount: 0,
    monthlyPayments: 0,
    totalPendingAccountsReceivable: 0
  };

  rectorStats: RectorDashboardStats = {
    totalStudentsEnrolled: 0,
    totalStudentsWithPendingStatus: 0,
    totalPinsDelivered: 0,
    totalStudentsWithPaidStatus: 0
  };

  isLoading = true;
  courses: Course[] = [];
  students: any[] = [];
  accounts: any[] = [];
  coursesWithStudents: CourseWithStudents[] = [];
  currentDate = new Date();
  userRole: string = '';
  userColegioId: string = '';
  isRector: boolean = false;
  isSales: boolean = false;
  isCEO: boolean = false;
  isAyoStudent: boolean = false;
  isAyoTeacher: boolean = false;
  rol = Roles;

  /** Nombre del usuario para el saludo «Hola, …». */
  nombreUsuario = '';
  /** Últimos pagos registrados (se piden con el método getPayments que ya existe en PaymentService). */
  ultimosPagos: PaymentModel[] = [];
  cargandoPagos = false;
  errorPagos = false;
  readonly coloresAvatar = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];

  ceoStats: any = {};

  // AYO Student Stats
  ayoStats: any = {
    creditos: 0,
    nivel: '',
    calificacion: 0,
    resultado_test: '',
    estado_cuenta: '',
    idioma: '',
    subcategoria: '',
    tematica: '',
    reuniones_meet: []
  };

  // AYO Teacher Stats
  teacherStats: TeacherDashboardStats = {
    horas_trabajadas: 0,
    reuniones_meet_id: []
  };

  constructor(
    private schoolService: SchoolService,
    private accountReceivableService: AccountReceivableService,
    private courseService: CourseService,
    private paymentService: PaymentService,
    private notificationService: NotificationService,
    private dashboardService: DashboardService,
    private studentService: StudentService
  ) {}

  ngOnInit(): void {
    this.loadDashboardData();
  }

  private sortReuniones(reuniones: any[]): any[] {
    const weekdayOrder = ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO', 'DOMINGO'];
    return reuniones.sort((a, b) => {
        const dayA = a.DIA ? a.DIA.toUpperCase() : '';
        const dayB = b.DIA ? b.DIA.toUpperCase() : '';
        return weekdayOrder.indexOf(dayA) - weekdayOrder.indexOf(dayB);
    });
  }

  private loadDashboardData(): void {
    this.isLoading = true;

    // Obtener información del usuario desde sessionStorage usando StorageServices
    const user = StorageServices.getItemObjectFromSessionStorage('current_user');

    if (user) {
      this.nombreUsuario = (user.first_name || user.email || '').trim();
      this.userRole = user.role;
      this.userColegioId = user.colegio_id;
      this.isRector = user.role === this.rol.RECTOR;
      this.isSales = user.role === this.rol.SALES;
      this.isCEO = user.role === Roles.CEO;
      this.isAyoStudent = user.role === Roles.STUDENT;
      this.isAyoTeacher = user.role === Roles.TEACHER;

      if (this.isCEO) {
        this.loadCEOData();
        this.loadUltimosPagos();
        return;
      }

      if (this.isSales) {
        // Consumir el servicio dashboardSale para el rol específico
        this.loadSalesData();
        return;
      }

      if (this.isAyoTeacher) {
        this.loadTeacherData();
        return;
      }

      const isRegularStudent = user.resultado_test !== undefined || user.student_id !== undefined;

      if (this.isAyoStudent || isRegularStudent) {
        this.ayoStats.creditos = user.creditos || 0;
        this.ayoStats.calificacion = user.calificacion || 0;
        this.ayoStats.nivel_idioma = user.nivel_idioma || 'N/A';
        this.ayoStats.resultado_test = user.resultado_test || 'N/A';
        this.studentService.dashboardStudent({ params: { user_id: user.id, role_id: user.role } }).subscribe({
          next: (response) => {
            const data = response.data || response;
            if (data) {
              this.ayoStats = {
                creditos: data.creditos ?? 0,
                nivel: data.nivel || data.nivel_idioma || 'N/A',
                calificacion: data.calificacion ?? 0,
                resultado_test: data.resultado_test === 'undefined' ? 'N/A' : (data.resultado_test || 'N/A'),
                estado_cuenta: data.estado_cuenta || 'N/A',
                idioma: data.idioma || 'N/A',
                subcategoria: data.subcategoria || 'N/A',
                tematica: data.tematica || 'N/A',
                reuniones_meet: data.reuniones_meet ? this.sortReuniones(data.reuniones_meet) : []
              };
            }
            this.isLoading = false;
          },
          error: (error) => {
            this.isLoading = false;
          }
        });

        return;
      }
    }

    if (this.isRector && this.userColegioId) {
      // Usuario es rector - cargar solo datos de su colegio
      this.loadRectorData();
    } else {
      // Usuario es administrador - cargar todos los datos
      this.loadAdminData();
      this.loadUltimosPagos();
    }
  }

  private loadRectorData(): void {
    this.dashboardService.dashboardRector().subscribe({
      next: (response) => {
        if (response && response.data) {
          this.rectorStats.totalStudentsEnrolled = response.data.total_estudiantes || 0;
          this.rectorStats.totalStudentsWithPendingStatus = response.data.cuentas_pendientes || 0;
          this.rectorStats.totalStudentsWithPaidStatus = response.data.cuentas_pagadas || 0;
          this.rectorStats.totalPinsDelivered = response.data.pines_entregados || 0;
        }
        this.isLoading = false;
      },
      error: (error) => {
        this.isLoading = false;
      }
    });
  }

  private loadAdminData(): void {
    this.dashboardService.dashboard().subscribe({
      next: (response) => {
        if (response && response.data) {
          this.processDefaultDashboardData(response.data);
        }
        this.isLoading = false;
      },
      error: (error) => {
        this.loadAdminDataFallback();
      }
    });
  }

  private processDefaultDashboardData(data: any): void {


    this.stats = {
      totalStudents: 0,
      totalAccountsReceivable: data.total_cuentas || 0,
      totalAmountReceivable: data.monto_total || 0,
      totalPaidAmount: data.saldo_total || 0,
      pendingPayments: data.saldo_pendiente || 0,
      overdueAmount: 0,
      monthlyPayments: data.total_pagos_mes || 0,
      totalPendingAccountsReceivable: data.total_cuentas || 0
    };
    // Porcentaje abonado de las cuentas pendientes, calculado en el flujo del dashboard
    const progress = Number(data.porcentaje_pagado);
    this.paymentProgressFromFlow = data.porcentaje_pagado !== undefined && data.porcentaje_pagado !== null && !isNaN(progress) ? progress : null;
  }

  private loadAdminDataFallback(): void {
    const currentDate = new Date();
    const firstDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
    const lastDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0);

    const startDate = firstDayOfMonth.toISOString().split('T')[0];
    const endDate = lastDayOfMonth.toISOString().split('T')[0];

    forkJoin({
        courses: this.courseService.searchCourse(),
        accounts: this.accountReceivableService.searchAccountReceivable(1, 1000), // Aumentar el límite para obtener todas las cuentas
        monthlyPayments: this.paymentService.getPayments(1, 1000, undefined, startDate, endDate)
      }).subscribe({
      next: ({ courses, accounts, monthlyPayments }) => {
        this.courses = courses.data;
        this.accounts = accounts.data;

        this.calculateCoursesWithStudents();
        this.calculateStats(this.courses, this.accounts);
        this.calculateMonthlyPayments(monthlyPayments.data || []);
        this.isLoading = false;
      },
      error: (error) => {
        this.isLoading = false;
      }
    });
  }

  private calculateCoursesWithStudents(): void {
    this.coursesWithStudents = this.courses.map(course => {
      // Contar estudiantes únicos por curso usando las cuentas por cobrar
      const uniqueStudentIds = new Set();
      this.accounts.forEach(account => {
        if (account.curso_id && account.curso_id.id === course.id && account.estudiante_id && account.estudiante_id.id) {
          uniqueStudentIds.add(account.estudiante_id.id);
        }
      });

      return {
        course,
        studentCount: uniqueStudentIds.size
      };
    });
  }


  private calculateStats(courses: Course[], accounts: any[]): void {
    const uniqueStudentIds = new Set();
    accounts.forEach(account => {
      if (account.estudiante_id && account.estudiante_id.id) {
        uniqueStudentIds.add(account.estudiante_id.id);
      }
    });

    this.stats.totalStudents = uniqueStudentIds.size;
    this.stats.totalAccountsReceivable = accounts.filter(account => account.estado === 'PENDIENTE').length;

    let totalAmount = 0;
    let totalPaid = 0;
    let pendingCount = 0;
    let overdueAmount = 0;
    let monthlyPayments = 0;
    let totalPendingAccountsReceivable = 0;
    const currentDate = new Date();
    const currentMonth = currentDate.getMonth();
    const currentYear = currentDate.getFullYear();

    accounts.forEach(account => {
      const precio = parseFloat(account.monto || account.precio) || 0;
      if (account.estado === 'PENDIENTE') {
        totalAmount += precio;
      }

      if (account.pagos && Array.isArray(account.pagos)) {
        // Calcular total pagado excluyendo devoluciones
        const paidAmount = account.pagos
          .filter((pago: any) => pago.estado === 'PAGADO')
          .reduce((sum: number, pago: any) => {
            return sum + (parseFloat(pago.valor || pago.monto) || 0);
          }, 0);

        const refundAmount = account.pagos
          .filter((pago: any) => pago.estado === 'DEVOLUCION')
          .reduce((sum: number, pago: any) => {
            return sum + (parseFloat(pago.valor || pago.monto) || 0);
          }, 0);

        const netPaidAmount = paidAmount - refundAmount;
        totalPaid += netPaidAmount;

        const monthlyPaid = account.pagos
          .filter((pago: any) => pago.estado === 'PAGADO')
          .filter((pago: any) => {
            if (pago.fecha_pago) {
              const paymentDate = new Date(pago.fecha_pago);
              return paymentDate.getMonth() === currentMonth && paymentDate.getFullYear() === currentYear;
            }
            return false;
          })
          .reduce((sum: number, pago: any) => {
            const valorNeto = parseFloat(pago.valor_neto?.toString() || '0') || 0;
            return sum + valorNeto;
          }, 0);

        const monthlyRefunds = account.pagos
          .filter((pago: any) => pago.estado === 'DEVOLUCION')
          .filter((pago: any) => {
            if (pago.fecha_pago) {
              const paymentDate = new Date(pago.fecha_pago);
              return paymentDate.getMonth() === currentMonth && paymentDate.getFullYear() === currentYear;
            }
            return false;
          })
          .reduce((sum: number, pago: any) => {
            const valorNeto = parseFloat(pago.valor_neto?.toString() || '0') || 0;
            return sum + valorNeto;
          }, 0);

        monthlyPayments += (monthlyPaid - monthlyRefunds);

        if (account.estado === 'PENDIENTE' && account.fecha_finalizacion) {
          const dueDate = new Date(account.fecha_finalizacion);
          if (currentDate > dueDate) {
            pendingCount++;
          }
        }

        if (netPaidAmount < precio) {
          if (account.fecha_vencimiento) {
            const dueDate = new Date(account.fecha_vencimiento);
            if (currentDate > dueDate) {
              overdueAmount += (precio - netPaidAmount);
            }
          }
        }
      } else {
        if (account.estado === 'PENDIENTE' && account.fecha_finalizacion) {
          const dueDate = new Date(account.fecha_finalizacion);
          if (currentDate > dueDate) {
            pendingCount++;
          }
        }

        if (account.fecha_vencimiento) {
          const dueDate = new Date(account.fecha_vencimiento);
          if (currentDate > dueDate) {
            overdueAmount += precio;
          }
        }
      }

      if (account.estado === 'PENDIENTE') {
        totalPendingAccountsReceivable++;
      }
    });

    this.stats.totalAmountReceivable = totalAmount;
    this.stats.totalPaidAmount = totalPaid;
    this.stats.pendingPayments = pendingCount;
    this.stats.overdueAmount = overdueAmount;
    this.stats.monthlyPayments = monthlyPayments;
    this.stats.totalPendingAccountsReceivable = totalPendingAccountsReceivable;
  }

  private calculateMonthlyPayments(payments: PaymentModel[]): void {
    // Calcular la suma de pagos del mes actual usando solo valor_neto
    const monthlyTotal = payments
      .filter(payment => payment.estado === 'PAGADO')
      .reduce((sum, payment) => {
        const valorNeto = parseFloat(payment.valor_neto?.toString() || '0') || 0;
        return sum + valorNeto;
      }, 0);

    // Actualizar el valor en las estadísticas
    this.stats.monthlyPayments = monthlyTotal;
  }

  /** Últimos 5 pagos, ordenados por fecha de pago (más reciente primero). */
  private loadUltimosPagos(): void {
    this.cargandoPagos = true;
    this.errorPagos = false;
    this.paymentService.getPayments(1, 5).subscribe({
      next: (response) => {
        this.ultimosPagos = response?.data || [];
        this.cargandoPagos = false;
      },
      error: () => {
        this.ultimosPagos = [];
        this.errorPagos = true;
        this.cargandoPagos = false;
      }
    });
  }

  get mesActual(): string {
    const texto = this.currentDate.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }

  get maxEstudiantesCurso(): number {
    return Math.max(1, ...this.coursesWithStudents.map(c => c.studentCount));
  }

  get cursosConEstudiantes(): CourseWithStudents[] {
    return [...this.coursesWithStudents].filter(c => c.studentCount > 0).sort((a, b) => b.studentCount - a.studentCount).slice(0, 6);
  }

  /** Avance de cuentas pagadas sobre el total (pagadas + pendientes) del rector / ventas. */
  get avanceCuentasRector(): number {
    const total = this.rectorStats.totalStudentsWithPaidStatus + this.rectorStats.totalStudentsWithPendingStatus;
    return total > 0 ? (this.rectorStats.totalStudentsWithPaidStatus / total) * 100 : 0;
  }

  iniciales(nombre: string | undefined | null): string {
    const partes = (nombre || '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return '?';
    return ((partes[0][0] || '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
  }

  claseEstadoPago(estado: string | undefined): string {
    switch ((estado || '').toUpperCase()) {
      case 'PAGADO':
      case 'COMPLETADO':
        return 'tm-ok';
      case 'PENDIENTE':
        return 'tm-pend';
      case 'RECHAZADA':
      case 'RECHAZADO':
      case 'CANCELADO':
      case 'DEVOLUCION':
        return 'tm-mal';
      default:
        return 'tm-neu';
    }
  }

  textoEstadoPago(estado: string | undefined): string {
    const e = (estado || '').toUpperCase();
    if (e === 'DEVOLUCION') return 'Devolución';
    return e ? e.charAt(0) + e.slice(1).toLowerCase() : '—';
  }

  metodoPago(metodo: string | undefined): string {
    if (!metodo) return '—';
    const m = metodo.replace(/_/g, ' ').toLowerCase();
    return m.charAt(0).toUpperCase() + m.slice(1);
  }

  /** «Hace 3 min», «Hace 2 h», «Hace 4 días» o la fecha si es más antigua. */
  haceCuanto(fecha: string | undefined): string {
    if (!fecha) return '';
    const d = new Date(fecha);
    if (isNaN(d.getTime())) return '';
    const min = Math.floor((Date.now() - d.getTime()) / 60000);
    if (min < 1) return 'Hace un momento';
    if (min < 60) return `Hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `Hace ${h} h`;
    const dias = Math.floor(h / 24);
    if (dias < 8) return dias === 1 ? 'Hace 1 día' : `Hace ${dias} días`;
    return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  formatCurrency(amount: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  }

  getPaymentProgress(): number {
    if (this.paymentProgressFromFlow !== null) return this.paymentProgressFromFlow;
    if (this.stats.totalAmountReceivable === 0) return 0;
    return (this.stats.totalPaidAmount / this.stats.totalAmountReceivable) * 100;
  }

  private loadTeacherData(): void {
    this.dashboardService.dashboardTeacher().subscribe({
      next: (response) => {
        if (response && response.data) {
          // Si es un array, tomamos el primer elemento (el más reciente o relevante)
          if (Array.isArray(response.data) && response.data.length > 0) {
            this.teacherStats = response.data[0];
          }
          // Si es un objeto directo (no array), lo asignamos directamente
          else if (!Array.isArray(response.data) && typeof response.data === 'object') {
            this.teacherStats = response.data;
          }
        }
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error loading teacher dashboard', error);
        this.isLoading = false;
      }
    });
  }

  private loadSalesData(): void {
    this.dashboardService.dashboardSale().subscribe({
      next: (response) => {
        if (response && response.data) {
          this.rectorStats.totalStudentsEnrolled = response.data.total_estudiantes || 0;
          this.rectorStats.totalStudentsWithPendingStatus = response.data.cuentas_pendientes || 0;
          this.rectorStats.totalStudentsWithPaidStatus = response.data.cuentas_pagadas || 0;
          this.rectorStats.totalPinsDelivered = response.data.pines_entregados || 0;
        }
        this.isLoading = false;
      },
      error: (error) => {
        this.isLoading = false;
      }
    });
  }

  private loadCEOData(): void {
    this.dashboardService.dashboardCEO().subscribe({
      next: (response) => {
        if (response) {
          const data = response.data || response;
          this.processDefaultDashboardData(data);
        }
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error loading CEO dashboard', error);
        this.isLoading = false;
      }
    });
  }
}
