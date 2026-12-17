import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { StorageServices } from '../../../../core/services/storage.services';
import { PayrollService, DatosBancarios } from '../../../../core/services/payroll.service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

export interface PayrollSummary {
  valorPorHora: number;
  horasTrabajadasMes: number;
  pagoTotalMes: number;
}

export interface PaymentHistory {
  id: string;
  horasTrabajadas: number;
  valorPorHora: number;
  fechaPago: string;
  metodoPago: string;
  estado: 'Pagado' | 'Pendiente';
  fecha_clase?: string;
  calificado_a_tiempo?: boolean;
}

@Component({
  selector: 'app-payroll-teacher',
  standalone: true,
  imports: [CommonModule, TranslateModule, FormsModule],
  templateUrl: './payroll-teacher.html',
  styleUrl: './payroll-teacher.css'
})
export class PayrollTeacher implements OnInit {
  isLoading: boolean = true;
  currentDate = new Date();

  // Payroll Summary Data
  payrollSummary: PayrollSummary = {
    valorPorHora: 0,
    horasTrabajadasMes: 0,
    pagoTotalMes: 0
  };

  // Payment History Data
  paymentHistory: PaymentHistory[] = [];

  // Pagination properties
  currentPage = 1;
  itemsPerPage = 10;
  totalItems = 0;
  totalPages = 0;
  itemsPerPageOptions = [5, 10, 15, 20, 100, 200, 300];
  Math = Math;

  // Datos bancarios (solo Bancolombia, Nequi o Llave)
  readonly bancos = ['Bancolombia', 'Nequi', 'Llave'];
  datosBancarios: DatosBancarios | null = null;
  cargandoBanco = true;
  editandoBanco = false;
  guardandoBanco = false;
  errorBanco = '';
  okBanco = false;
  form: DatosBancarios = { banco: '', tipo_cuenta_bancaria: '', numero_cuenta_bancaria: '' };

  constructor(
    private payrollService: PayrollService,
    private translate: TranslateService,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.loadPayrollData();
    this.cargarDatosBancarios();
  }

  cargarDatosBancarios(): void {
    this.cargandoBanco = true;
    this.payrollService.getDatosBancarios().subscribe({
      next: (r) => {
        this.datosBancarios = r?.ok ? (r.datos || null) : null;
        this.cargandoBanco = false;
        this.abrirSiViene();
      },
      error: () => { this.datosBancarios = null; this.cargandoBanco = false; }
    });
  }

  /** Si llega desde el recordatorio (?banco=editar), abre el formulario y lo muestra. */
  private abrirSiViene(): void {
    if (this.route.snapshot.queryParamMap.get('banco') !== 'editar') return;
    this.editarBanco();
    this.router.navigate([], { relativeTo: this.route, queryParams: { banco: null }, queryParamsHandling: 'merge', replaceUrl: true });
    setTimeout(() => document.getElementById('datos-bancarios')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  /** El banco guardado es uno de los permitidos (si no, hay que elegir uno nuevo). */
  get bancoPermitido(): boolean {
    return !!this.datosBancarios?.banco && this.bancos.includes(this.datosBancarios.banco);
  }

  get tieneDatosBancarios(): boolean {
    return !!this.datosBancarios?.banco && !!this.datosBancarios?.numero_cuenta_bancaria;
  }

  editarBanco(): void {
    const d = this.datosBancarios;
    this.form = {
      banco: d?.banco && this.bancos.includes(d.banco) ? d.banco : '',
      tipo_cuenta_bancaria: d?.tipo_cuenta_bancaria || '',
      numero_cuenta_bancaria: d?.banco && this.bancos.includes(d.banco) ? (d.numero_cuenta_bancaria || '') : ''
    };
    this.errorBanco = '';
    this.okBanco = false;
    this.editandoBanco = true;
  }

  cancelarBanco(): void {
    this.editandoBanco = false;
    this.errorBanco = '';
  }

  elegirBanco(banco: string): void {
    if (this.form.banco !== banco) {
      this.form = { banco, tipo_cuenta_bancaria: '', numero_cuenta_bancaria: '' };
      this.errorBanco = '';
    }
  }

  /** Validación rápida en pantalla (el servidor vuelve a validar). */
  private validarBanco(): string {
    const n = String(this.form.numero_cuenta_bancaria || '').trim();
    if (!this.form.banco) return 'payroll_teacher.bank.errors.bank';
    if (this.form.banco === 'Bancolombia') {
      if (!this.form.tipo_cuenta_bancaria) return 'payroll_teacher.bank.errors.type';
      if (!/^\d{9,12}$/.test(n.replace(/[\s-]/g, ''))) return 'payroll_teacher.bank.errors.account';
    } else if (this.form.banco === 'Nequi') {
      if (!/^3\d{9}$/.test(n.replace(/[\s-]/g, ''))) return 'payroll_teacher.bank.errors.nequi';
    } else if (!/^[A-Za-z0-9@._+-]{3,60}$/.test(n.replace(/\s/g, ''))) {
      return 'payroll_teacher.bank.errors.key';
    }
    return '';
  }

  guardarBanco(): void {
    const error = this.validarBanco();
    if (error) { this.errorBanco = this.translate.instant(error); return; }
    this.guardandoBanco = true;
    this.errorBanco = '';
    const datos: DatosBancarios = {
      banco: this.form.banco,
      tipo_cuenta_bancaria: this.form.banco === 'Bancolombia' ? this.form.tipo_cuenta_bancaria : null,
      numero_cuenta_bancaria: String(this.form.numero_cuenta_bancaria || '').trim()
    };
    this.payrollService.guardarDatosBancarios(datos).subscribe({
      next: (r) => {
        this.guardandoBanco = false;
        if (r?.ok) {
          this.datosBancarios = r.datos || datos;
          this.editandoBanco = false;
          this.okBanco = true;
        } else {
          this.errorBanco = r?.message || this.translate.instant('payroll_teacher.bank.errors.save');
        }
      },
      error: () => {
        this.guardandoBanco = false;
        this.errorBanco = this.translate.instant('payroll_teacher.bank.errors.save');
      }
    });
  }

  tipoCuentaTexto(tipo: string | null | undefined): string {
    if (tipo === 'AHORROS') return this.translate.instant('payroll_teacher.bank.savings');
    if (tipo === 'CORRIENTE') return this.translate.instant('payroll_teacher.bank.checking');
    return '';
  }

  etiquetaNumero(banco: string | null | undefined): string {
    if (banco === 'Nequi') return 'payroll_teacher.bank.nequiNumber';
    if (banco === 'Llave') return 'payroll_teacher.bank.keyNumber';
    return 'payroll_teacher.bank.accountNumber';
  }

  loadPayrollData(): void {
    this.isLoading = true;
    const currentUser = StorageServices.getCurrentUser();
    const teacherId = currentUser?.id;

    if (!teacherId) {
      this.isLoading = false;
      return;
    }

    // Load summary for current month
    this.payrollService.getTeacherPayrollSummary(teacherId).subscribe({
      next: (summary) => {
        this.payrollSummary = summary;
      },
      error: (error) => {
        console.error('Error loading payroll summary:', error);
        this.payrollSummary = {
          valorPorHora: 0,
          horasTrabajadasMes: 0,
          pagoTotalMes: 0
        };
      }
    });

    // Load payment history
    this.loadPaymentHistory();
  }

  loadPaymentHistory(): void {
    const currentUser = StorageServices.getCurrentUser();
    const teacherId = currentUser?.id;

    if (!teacherId) {
      this.isLoading = false;
      return;
    }

    this.payrollService.getTeacherPayrollHistory(teacherId, this.currentPage, this.itemsPerPage).subscribe({
      next: (response) => {
        this.paymentHistory = response.data.map(record => ({
          id: record.id,
          horasTrabajadas: record.horasTrabajadas,
          valorPorHora: record.valorPorHora,
          fechaPago: record.fechaPago,
          metodoPago: record.metodoPago,
          estado: record.estado,
          fecha_clase: record.fecha_clase,
          calificado_a_tiempo: record.calificado_a_tiempo
        }));
        this.totalItems = response.meta?.filter_count || this.paymentHistory.length;
        this.totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error loading payroll history:', error);
        this.paymentHistory = [];
        this.isLoading = false;
      }
    });
  }

  // Pagination methods
  onPageChange(page: number): void {
    if (page >= 1 && page <= this.totalPages && page !== this.currentPage) {
      this.currentPage = page;
      this.loadPaymentHistory();
    }
  }

  onItemsPerPageChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.itemsPerPage = parseInt(target.value);
    this.currentPage = 1;
    this.loadPaymentHistory();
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

  formatCurrency(amount: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  }

  formatHours(hours: number): string {
    return new Intl.NumberFormat('es-CO', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(hours);
  }

  getEstadoBadgeClass(estado: string): string {
    return estado === 'Pagado'
      ? 'bg-green-100 text-green-800 border-green-200'
      : 'bg-yellow-100 text-yellow-800 border-yellow-200';
  }
}
