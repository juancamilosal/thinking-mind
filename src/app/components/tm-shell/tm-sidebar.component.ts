import { Component, EventEmitter, OnInit, Output, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { MenuService } from '../../core/services/menu.service';
import { LoginService } from '../../core/services/login.service';
import { StorageServices } from '../../core/services/storage.services';
import { TokenRefreshService } from '../../core/services/token-refresh.service';
import { Menu } from '../../core/models/Menu';

type Grupo = 'general' | 'finanzas' | 'academico';
interface Opcion { nombre: string; ruta: string; icono: string; grupo: Grupo; orden: number }

/** Grupo e ícono (trazo) de cada sección del menú, por su ruta. Lo que no esté aquí va a «Académico». */
const SECCIONES: Record<string, { grupo: Grupo; icono: string }> = {
  dashboard: { grupo: 'general', icono: 'M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9' },
  clients: { grupo: 'general', icono: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm13 9v-1a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
  students: { grupo: 'general', icono: 'M22 9 12 4 2 9l10 5 10-5Zm-16 2.5V16c0 1.66 2.69 3 6 3s6-1.34 6-3v-4.5' },
  schools: { grupo: 'general', icono: 'M3 21h18M5 21V8l7-4 7 4v13M9 21v-5h6v5M9 10h.01M15 10h.01' },
  users: { grupo: 'general', icono: 'M15 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1m6.5-9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM19 8v6m3-3h-6' },
  'accounts-receivable': { grupo: 'finanzas', icono: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6M9 16h4' },
  payments: { grupo: 'finanzas', icono: 'M3 6h18v12H3zM3 10h18M7 15h4' },
  reports: { grupo: 'finanzas', icono: 'M4 4h16v16H4zM8 16v-4M12 16V8M16 16v-6' },
  'payroll-admin': { grupo: 'finanzas', icono: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm3-12.5c-.5-1-1.6-1.5-3-1.5-1.9 0-3 .9-3 2.2 0 3 6 1.6 6 4.6 0 1.4-1.2 2.2-3 2.2-1.5 0-2.6-.6-3.1-1.6M12 5.5v1.5m0 10v1.5' },
  courses: { grupo: 'academico', icono: 'M3 5h18v12H3zM8 21h8M12 17v4' },
  'list-schools': { grupo: 'academico', icono: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M9 13l2 2 4-4' },
  ayo: { grupo: 'academico', icono: 'M4 5h8M8 3v2m2 0c-.6 3.4-2.7 6.3-6 8m3-4c1 1.8 2.6 3.2 4.5 4M12 21l4.5-10L21 21m-7.5-3h6' },
  advertising: { grupo: 'academico', icono: 'M3 11v2a2 2 0 0 0 2 2h2l5 4V5L7 9H5a2 2 0 0 0-2 2Zm13-3a5 5 0 0 1 0 8' },
};

/** Menú lateral del portal de administración (rediseño). AYO usa su propio menú. */
@Component({
  selector: 'tm-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <aside class="tm-lado">
      <div class="tm-marca"><img src="assets/images/tm-logo.png" alt="Thinking Mind"></div>
      <div class="tm-linea"></div>
      <nav class="tm-nav" aria-label="Menú principal">
        @for (g of grupos; track g.id) {
          @if (deGrupo(g.id).length) {
            <p class="tm-grupo">{{ g.texto }}</p>
            @for (o of deGrupo(g.id); track o.ruta) {
              <a [routerLink]="o.ruta" routerLinkActive="activo" (click)="cerrar.emit()">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="o.icono" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <span>{{ o.nombre }}</span>
              </a>
            }
          }
        }
      </nav>
      <div class="tm-pie">
        <button type="button" (click)="salir()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 17l5-5-5-5M20 12H9M12 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span>Cerrar sesión</span>
        </button>
      </div>
    </aside>
  `,
  styles: [`
    :host { display: block; height: 100vh; height: 100dvh; }
    .tm-lado { height: 100%; display: flex; flex-direction: column; padding: 20px 16px; color: #cbd5e1; overflow-y: auto;
      background: radial-gradient(120% 60% at 0% 0%, #132a4e 0%, #0F172A 55%); }
    .tm-marca { background: #fff; border-radius: 16px; padding: 14px 16px; display: flex; align-items: center; justify-content: center; }
    .tm-marca img { width: 100%; height: auto; max-height: 52px; object-fit: contain; }
    .tm-linea { height: 3px; border-radius: 9px; background: linear-gradient(90deg,#0D9488 0%,#2563EB 55%,#DC2626 100%); margin: 14px 30px 18px; }
    .tm-grupo { font-size: 10.5px; letter-spacing: .14em; text-transform: uppercase; color: #64748b; font-weight: 600; margin: 14px 12px 6px; }
    .tm-nav a, .tm-pie button { display: flex; align-items: center; gap: 12px; padding: 9px 12px; border-radius: 12px; color: #cbd5e1; text-decoration: none; font-size: 13.5px; font-weight: 500; width: 100%; background: none; border: 0; cursor: pointer; text-align: left; transition: background .15s, color .15s; }
    .tm-nav a:hover, .tm-pie button:hover { background: rgba(255,255,255,.06); color: #fff; }
    .tm-nav a.activo { background: linear-gradient(90deg, rgba(13,148,136,.28), rgba(37,99,235,.22)); color: #fff; box-shadow: inset 3px 0 0 #14B8A6; }
    svg { width: 19px; height: 19px; flex-shrink: 0; stroke: currentColor; fill: none; stroke-width: 1.8; }
    .tm-pie { margin-top: auto; border-top: 1px solid rgba(255,255,255,.08); padding-top: 12px; }
    .tm-lado::-webkit-scrollbar { width: 6px; } .tm-lado::-webkit-scrollbar-thumb { background: #334155; border-radius: 3px; }
  `],
})
export class TmSidebarComponent implements OnInit {
  @Output() cerrar = new EventEmitter<void>();
  private menu = inject(MenuService);
  private router = inject(Router);
  private login = inject(LoginService);
  private token = inject(TokenRefreshService);

  readonly grupos: { id: Grupo; texto: string }[] = [
    { id: 'general', texto: 'General' }, { id: 'finanzas', texto: 'Finanzas' }, { id: 'academico', texto: 'Académico' },
  ];
  opciones: Opcion[] = [];

  ngOnInit(): void {
    if (!StorageServices.getAccessToken() || !StorageServices.getCurrentUser()) { this.router.navigate(['/login']); return; }
    this.menu.list().subscribe({
      next: (r) => {
        this.opciones = (r.data as Menu[]).filter((m: any) => m.activo).map((m: any, i: number) => {
          const clave = String(m.ruta ?? '').replace(/^\/private\//, '').split('/')[0];
          const s = SECCIONES[clave] ?? { grupo: 'academico' as Grupo, icono: 'M4 6h16M4 12h16M4 18h16' };
          return { nombre: this.bonito(m.nombre), ruta: m.ruta, icono: s.icono, grupo: s.grupo, orden: Number(m.orden ?? i) };
        });
      },
      error: () => (this.opciones = []),
    });
  }

  deGrupo(g: Grupo): Opcion[] { return this.opciones.filter((o) => o.grupo === g).sort((a, b) => a.orden - b.orden); }
  /** «Cuentas Por Cobrar» → «Cuentas por cobrar». */
  private bonito(n: string): string {
    const t = String(n ?? '').trim();
    if (/AYO/.test(t)) return t;
    return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  }

  salir(): void {
    this.token.stopTokenRefreshService();
    const user = StorageServices.getCurrentUser();
    if (user?.role && typeof localStorage !== 'undefined') localStorage.setItem('last_user_role', user.role);
    const fin = () => { StorageServices.clearAllSession(); this.router.navigate(['/login']); };
    this.login.logout().subscribe({ next: fin, error: fin });
  }
}
