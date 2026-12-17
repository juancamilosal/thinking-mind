import { Component, Inject, OnDestroy, OnInit, PLATFORM_ID, ChangeDetectorRef } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { StorageServices } from '../../core/services/storage.services';
import { PayrollService, DatosBancarios } from '../../core/services/payroll.service';
import { Roles } from '../../core/const/Roles';

/** Segundos que el docente debe esperar antes de poder cerrar o continuar. */
const ESPERA_SEGUNDOS = 5;

/**
 * Recordatorio para los docentes de AYO: el último martes y el último jueves de cada mes
 * (días de clase) se les pregunta si quieren actualizar su información bancaria.
 * Los botones se habilitan después de 5 segundos para que alcancen a leer el mensaje.
 * Se muestra una sola vez por día (cuando el docente elige una opción).
 */
@Component({
  selector: 'app-aviso-datos-bancarios',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './aviso-datos-bancarios.html'
})
export class AvisoDatosBancariosComponent implements OnInit, OnDestroy {
  visible = false;
  segundos = ESPERA_SEGUNDOS;
  datos: DatosBancarios | null = null;
  private intervalo: ReturnType<typeof setInterval> | null = null;
  private clave = '';

  constructor(
    @Inject(PLATFORM_ID) private platformId: object,
    private router: Router,
    private payrollService: PayrollService,
    private cdr: ChangeDetectorRef
  ) {}

  /** true si la fecha es el último martes o el último jueves de su mes. */
  static esUltimoMartesOJueves(fecha: Date): boolean {
    const dia = fecha.getDay();
    if (dia !== 2 && dia !== 4) return false;
    const enUnaSemana = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + 7);
    return enUnaSemana.getMonth() !== fecha.getMonth();
  }

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const usuario = StorageServices.getCurrentUser();
    if (!usuario?.id || usuario.role !== Roles.TEACHER) return;
    const hoy = new Date();
    if (!AvisoDatosBancariosComponent.esUltimoMartesOJueves(hoy)) return;
    const fecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    this.clave = `aviso_banco_${usuario.id}_${fecha}`;
    try { if (localStorage.getItem(this.clave)) return; } catch { /* sin almacenamiento: se muestra */ }

    this.visible = true;
    this.intervalo = setInterval(() => {
      this.segundos--;
      if (this.segundos <= 0) this.detener();
      this.cdr.detectChanges();
    }, 1000);
    this.payrollService.getDatosBancarios().subscribe({
      next: (r) => { this.datos = r?.ok ? (r.datos || null) : null; this.cdr.detectChanges(); },
      error: () => { this.datos = null; }
    });
  }

  get habilitado(): boolean { return this.segundos <= 0; }

  get tieneCuenta(): boolean { return !!this.datos?.banco && !!this.datos?.numero_cuenta_bancaria; }

  /** Últimos 4 caracteres del número (el resto oculto). */
  get numeroOculto(): string {
    const n = String(this.datos?.numero_cuenta_bancaria || '');
    return n.length > 4 ? '••••' + n.slice(-4) : n;
  }

  actualizar(): void {
    if (!this.habilitado) return;
    this.cerrarAviso();
    this.router.navigate(['/private-ayo/payroll-teacher'], { queryParams: { banco: 'editar' }, queryParamsHandling: 'merge' });
  }

  cerrar(): void {
    if (!this.habilitado) return;
    this.cerrarAviso();
  }

  private cerrarAviso(): void {
    this.visible = false;
    try { localStorage.setItem(this.clave, '1'); } catch { /* sin almacenamiento */ }
  }

  private detener(): void {
    if (this.intervalo) { clearInterval(this.intervalo); this.intervalo = null; }
  }

  ngOnDestroy(): void { this.detener(); }
}
