import { Component, ElementRef, EventEmitter, HostListener, OnInit, Output, inject } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';
import { LoginService } from '../../core/services/login.service';
import { StorageServices } from '../../core/services/storage.services';
import { TokenRefreshService } from '../../core/services/token-refresh.service';

/** Barra superior del portal de administración (rediseño): menú en celular, buscador y usuario. */
@Component({
  selector: 'tm-header',
  standalone: true,
  imports: [FormsModule],
  template: `
    <header class="tm-barra-sup">
      <button type="button" class="tm-hamb" (click)="menu.emit()" aria-label="Abrir menú">
        <svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" stroke-linecap="round"/></svg>
      </button>
      <img src="assets/images/tm-logo.png" alt="Thinking Mind" class="tm-logo-cel">
      <form class="tm-busca" (submit)="$event.preventDefault(); buscar()">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5" stroke-linecap="round"/></svg>
        <input [(ngModel)]="texto" name="q" placeholder="Buscar estudiantes por nombre o documento…" aria-label="Buscar estudiantes">
      </form>
      <div class="tm-der">
        @if (usuario) {
          <div class="tm-usuario" data-menu-usuario>
            <button type="button" class="tm-usuario-btn" (click)="abierto = !abierto" [attr.aria-expanded]="abierto">
              <span class="tm-av">{{ iniciales }}</span>
              <span class="tm-nombre"><b>{{ nombre }}</b><small>{{ usuario.email }}</small></span>
              <svg class="tm-flecha" [class.girada]="abierto" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            @if (abierto) {
              <div class="tm-menu-usuario">
                <button type="button" class="tm-menu-clave" (click)="abierto = false; cambiarClave()">
                  <svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4" stroke-linecap="round" stroke-linejoin="round"/></svg>
                  Cambiar contraseña
                </button>
                <button type="button" (click)="salir()">
                  <svg viewBox="0 0 24 24"><path d="M15 17l5-5-5-5M20 12H9M12 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7" stroke-linecap="round" stroke-linejoin="round"/></svg>
                  Cerrar sesión
                </button>
              </div>
            }
          </div>
        }
      </div>
    </header>
  `,
  styles: [`
    .tm-barra-sup { height: 68px; background: #fff; border-bottom: 1px solid #E2E8F0; display: flex; align-items: center; gap: 16px; padding: 0 28px; }
    svg { width: 18px; height: 18px; stroke: currentColor; fill: none; stroke-width: 1.8; flex-shrink: 0; }
    .tm-hamb { display: none; width: 40px; height: 40px; border-radius: 12px; border: 1px solid #E2E8F0; background: #fff; color: #334155; align-items: center; justify-content: center; padding: 0; }
    .tm-logo-cel { display: none; height: 26px; width: auto; }
    .tm-busca { flex: 1; max-width: 420px; display: flex; align-items: center; gap: 10px; background: #F4F6FB; border: 1px solid #E2E8F0; border-radius: 12px; padding: 0 14px; color: #64748B; }
    .tm-busca input { flex: 1; border: 0; outline: none; background: transparent; padding: 10px 0; font-size: 13.5px; color: #0F172A; min-width: 0; }
    .tm-der { margin-left: auto; display: flex; align-items: center; gap: 14px; }
    .tm-usuario { position: relative; }
    .tm-usuario-btn { display: flex; align-items: center; gap: 10px; background: none; border: 0; padding: 4px; border-radius: 12px; cursor: pointer; text-align: left; }
    .tm-usuario-btn:hover { background: #F8FAFC; }
    .tm-av { width: 40px; height: 40px; border-radius: 50%; background: linear-gradient(90deg,#0D9488 0%,#2563EB 55%,#DC2626 100%); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px; flex-shrink: 0; }
    .tm-nombre b { display: block; font-size: 13.5px; color: #0F172A; font-weight: 600; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tm-nombre small { display: block; font-size: 12px; color: #64748B; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tm-flecha { color: #94A3B8; transition: transform .2s; } .tm-flecha.girada { transform: rotate(180deg); }
    .tm-menu-usuario { position: absolute; right: 0; top: calc(100% + 6px); width: 220px; background: #fff; border: 1px solid #E2E8F0; border-radius: 14px; box-shadow: 0 16px 40px -16px rgba(15,23,42,.35); padding: 6px; z-index: 60; }
    .tm-menu-usuario button { display: flex; align-items: center; gap: 10px; width: 100%; white-space: nowrap; text-align: left; padding: 9px 12px; border-radius: 10px; border: 0; background: none; color: #B91C1C; font-weight: 600; font-size: 13.5px; cursor: pointer; }
    .tm-menu-usuario button:hover { background: #FEF2F2; }
    .tm-menu-usuario button.tm-menu-clave { color: #0F172A; } .tm-menu-usuario button.tm-menu-clave:hover { background: #F1F5F9; }
    @media (max-width: 767px) {
      .tm-barra-sup { height: 60px; padding: 0 14px; gap: 10px; }
      .tm-hamb { display: inline-flex; } .tm-logo-cel { display: block; }
      .tm-busca, .tm-nombre, .tm-flecha { display: none; }
    }
  `],
})
export class TmHeaderComponent implements OnInit {
  @Output() menu = new EventEmitter<void>();
  private router = inject(Router);
  private login = inject(LoginService);
  private token = inject(TokenRefreshService);
  private translate = inject(TranslateService);
  private el = inject(ElementRef);

  usuario: { email: string; first_name?: string; last_name?: string; role?: string } | null = null;
  abierto = false;
  texto = '';

  ngOnInit(): void {
    this.usuario = StorageServices.getCurrentUser() as any;
    // El portal de administración va siempre en español (AYO maneja su propio idioma)
    this.translate.use('es');
    if (typeof localStorage !== 'undefined') localStorage.setItem('ayo_language', 'ES');
  }

  get nombre(): string { const u = this.usuario; return u ? (`${u.first_name ?? ''} ${u.last_name ?? ''}`.trim() || u.email) : ''; }
  get iniciales(): string {
    const u = this.usuario; if (!u) return '';
    const i = `${(u.first_name ?? '').charAt(0)}${(u.last_name ?? '').charAt(0)}`.trim();
    return (i || u.email.charAt(0)).toUpperCase();
  }

  /** Busca estudiantes: abre Estudiantes con el texto escrito. */
  buscar(): void {
    const q = this.texto.trim();
    this.router.navigate(['/private/students'], { queryParams: q ? { q } : {} });
  }

  @HostListener('document:click', ['$event'])
  fuera(e: Event): void { if (this.abierto && !this.el.nativeElement.querySelector('[data-menu-usuario]')?.contains(e.target as Node)) this.abierto = false; }

  cambiarClave(): void {
    this.router.navigate(['/private/cambiar-clave']);
  }

  salir(): void {
    this.token.stopTokenRefreshService();
    const user = StorageServices.getCurrentUser();
    if (user?.role && typeof localStorage !== 'undefined') localStorage.setItem('last_user_role', user.role);
    const fin = () => { StorageServices.clearAllSession(); this.router.navigate(['/login']); };
    this.login.logout().subscribe({ next: fin, error: fin });
  }
}
