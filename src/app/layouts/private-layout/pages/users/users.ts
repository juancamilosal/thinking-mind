import { Component, OnInit, ChangeDetectorRef, NgZone } from '@angular/core';
import { forkJoin, of, Observable } from 'rxjs';
import { switchMap, map, catchError, shareReplay, startWith } from 'rxjs/operators';
import { CommonModule } from '@angular/common';

import { FormsModule } from '@angular/forms';
import { FormUser } from './form-user/form-user';
import { UserList } from './user-list/user-list';
import { UserService } from '../../../../core/services/user.service';
import { SchoolService } from '../../../../core/services/school.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { RoleService, Role } from '../../../../core/services/role.service';
import { User } from '../../../../core/models/User';
import { Roles } from '../../../../core/const/Roles';


@Component({
  selector: 'app-users',
  standalone: true,
  imports: [CommonModule, FormsModule, FormUser, UserList],
  templateUrl: './users.html',
  styles: [`
    .ur-barra { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; flex-wrap: wrap; }
    .ur-filtro { max-width: 360px; background: #fff; }
    .ur-total { font-size: 13px; color: #64748B; font-weight: 500; }
    .ur-grupo { display: flex; align-items: center; gap: 8px; font-size: 11.5px; letter-spacing: .12em; text-transform: uppercase; color: #64748B; font-weight: 700; margin: 6px 2px 10px; }
    .ur-grupo span:last-child { background: #E2E8F0; color: #475569; border-radius: 999px; padding: 1px 8px; letter-spacing: 0; font-size: 11px; }
    .ur-grupo-punto { width: 8px; height: 8px; border-radius: 50%; }
    .ur-rejilla { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 14px; margin-bottom: 22px; }
    .ur-card { --rc: #2563EB; position: relative; display: flex; align-items: center; gap: 14px; text-align: left; background: #fff; border: 1px solid #E2E8F0; border-radius: 18px; padding: 16px; cursor: pointer; overflow: hidden; transition: transform .15s, box-shadow .15s, border-color .15s; }
    .ur-card::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 4px; background: var(--rc); opacity: .9; }
    .ur-card:hover { transform: translateY(-2px); box-shadow: 0 14px 30px -18px rgba(15,23,42,.45); border-color: color-mix(in srgb, var(--rc) 35%, #E2E8F0); }
    .ur-card.on { border-color: var(--rc); box-shadow: 0 0 0 3px color-mix(in srgb, var(--rc) 22%, transparent), 0 14px 30px -18px rgba(15,23,42,.45); background: color-mix(in srgb, var(--rc) 5%, #fff); }
    .ur-ico { width: 46px; height: 46px; border-radius: 14px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; color: var(--rc); background: color-mix(in srgb, var(--rc) 12%, #fff); }
    .ur-ico svg { width: 22px; height: 22px; }
    .ur-cuerpo { flex: 1; min-width: 0; }
    .ur-cuerpo b { display: block; font-size: 14px; font-weight: 700; color: #0F172A; line-height: 1.3; }
    .ur-cuerpo small { display: block; font-size: 12px; color: #64748B; margin-top: 2px; line-height: 1.35; }
    .ur-cifra { text-align: right; flex-shrink: 0; }
    .ur-cifra b { display: block; font-size: 22px; font-weight: 800; color: #0F172A; line-height: 1.1; }
    .ur-cifra small { font-size: 11px; color: #94A3B8; }
    .ur-check { position: absolute; top: 8px; right: 8px; width: 20px; height: 20px; border-radius: 50%; background: var(--rc); color: #fff; display: flex; align-items: center; justify-content: center; }
    .ur-check svg { width: 12px; height: 12px; }
    .ur-esq { height: 80px; animation: tm-pulso 1.2s ease-in-out infinite; background: #EEF2F7; }
    .ur-lista { scroll-margin-top: 80px; }
    .tm-buscador.tm-apagado { opacity: .55; }
    .tm-esqueleto { display: inline-block; height: 30px; width: 96px; border-radius: 999px; background: #EEF2F7; animation: tm-pulso 1.2s ease-in-out infinite; }
    @keyframes tm-pulso { 50% { opacity: .5; } }
    @media (max-width: 760px) { .tm-filtro-rol { width: 100%; } }
  `]
})
export class Users implements OnInit {
  selectedRole = '';
  showForm = false;
  showDetail = false;
  editMode = false;
  selectedUser: User | null = null;
  allUsers: User[] = [];
  roles: Role[] = [];
  filteredUsers: User[] = [];
  isLoading = false;
  isLoadingRoles = false;
  searchTerm = '';
  roleSearchTerm = '';
  schools: { [key: number]: string } = {};
  private searchTimeout: any;
  private roleSearchTimeout: any;

  readonly rolesConst = Roles;
  /** Cantidad de usuarios por rol (getUsersCountByRole: limit 1, solo meta.filter_count). */
  conteoPorRol: { [roleId: string]: number | null } = {};
  /** Texto para filtrar en pantalla los usuarios del rol elegido (nombre, apellido o correo). */
  busquedaUsuario = '';

  constructor(
    private userService: UserService,
    private schoolService: SchoolService,
    private notificationService: NotificationService,
    private roleService: RoleService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone
  ) {}

  ngOnInit(): void {
    // Solo cargar roles al inicio
    this.loadRoles();
    this.loadSchools(); // Cargar escuelas para mostrar nombres en la tabla
  }

  /** Cuántos usuarios tiene cada rol (una consulta pequeña por rol: solo el conteo). */
  private cargarConteos(): void {
    const roles = this.roles.map(r => r.id).filter(id => this.conteoPorRol[id] === undefined);
    if (!roles.length) return;
    forkJoin(roles.map(id => this.userService.getUsersCountByRole(id).pipe(
      map(r => r?.meta?.filter_count ?? r?.meta?.total_count ?? null),
      catchError(() => of(null))
    ))).subscribe(valores => {
      roles.forEach((id, i) => this.conteoPorRol[id] = valores[i]);
    });
  }

  get totalUsuarios(): string {
    const t = this.roles.reduce((s, r) => s + (this.conteoPorRol[r.id] ?? 0), 0);
    return t.toLocaleString('es-CO');
  }

  /** Roles agrupados: SABE, AYO y Will-Go. */
  get gruposRoles(): { id: string; nombre: string; color: string; roles: Role[] }[] {
    const willGo = (n: string) => /will\s*go/i.test(n);
    const ayo = (r: Role) => r.id === Roles.STUDENT || r.id === Roles.TEACHER || /ayo/i.test(r.name);
    const orden = (l: Role[]) => [...l].sort((a, b) => (this.conteoPorRol[b.id] ?? 0) - (this.conteoPorRol[a.id] ?? 0) || a.name.localeCompare(b.name));
    return [
      { id: 'tm', nombre: 'SABE', color: '#2563EB', roles: orden(this.roles.filter(r => !willGo(r.name) && !ayo(r))) },
      { id: 'ayo', nombre: 'AYO', color: '#0D9488', roles: orden(this.roles.filter(r => !willGo(r.name) && ayo(r))) },
      { id: 'wg', nombre: 'Will-Go', color: '#EA580C', roles: orden(this.roles.filter(r => willGo(r.name))) },
    ];
  }

  /** Ícono, color y descripción de cada rol según su nombre. */
  vistaRol(role: Role): { icono: string; color: string; descripcion: string } {
    const n = (role.name || '').toLowerCase();
    const I = {
      escudo: 'M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z',
      llave: 'M15 7a3 3 0 11-3 3m3-3a3 3 0 00-3 3m3-3l5-5m-8 8l-7 7v3h3l7-7',
      edificio: 'M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6M10 10h4',
      gorro: 'M22 9L12 4 2 9l10 5 10-5zm-16 2.5V16c0 1.66 2.69 3 6 3s6-1.34 6-3v-4.5',
      pizarra: 'M3 4h18v12H3zM8 20h8M12 16v4',
      grafica: 'M4 20V10m6 10V4m6 16v-7m6 7H2',
      dinero: 'M12 21a9 9 0 100-18 9 9 0 000 18zm3-12.5c-.5-1-1.6-1.5-3-1.5-1.9 0-3 .9-3 2.2 0 3 6 1.6 6 4.6 0 1.4-1.2 2.2-3 2.2-1.5 0-2.6-.6-3.1-1.6',
      venta: 'M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.3 2.3c-.6.6-.2 1.7.7 1.7H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z',
      estrella: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3z',
      banco: 'M3 10l9-6 9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 21h18',
      caja: 'M4 7h16v13H4zM4 7l2-4h12l2 4M9 12h6',
      familia: 'M16 19v-1a4 4 0 00-4-4H6a4 4 0 00-4 4v1M9 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zm13 9v-1a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75',
      tv: 'M3 5h18v12H3zM8 21h8M12 17v4',
      persona: 'M12 12a4 4 0 100-8 4 4 0 000 8zm-7 9a7 7 0 0114 0',
    };
    const r = (icono: string, color: string, descripcion: string) => ({ icono, color, descripcion });
    if (role.id === Roles.ADMIN || n === 'administrador') return r(I.llave, '#0F172A', 'Acceso completo a la plataforma');
    if (n.includes('banco')) return r(I.banco, '#0D9488', 'Maneja el banco de su país');
    if (n.includes('cajero')) return r(I.caja, '#DB2777', 'Vende en la tienda GO•STORE');
    if (n.includes('tv')) return r(I.tv, '#4F46E5', 'Proyecta la economía en pantalla');
    if (n.includes('acudiente')) return r(I.familia, '#7C3AED', 'Sigue a sus hijos en Will-Go');
    if (n.includes('administrativo')) return r(I.escudo, '#EA580C', 'Administra las ediciones Will-Go');
    if (n.includes('docente') && n.includes('will')) return r(I.pizarra, '#2563EB', 'Califica y paga en Will-Go');
    if (role.id === Roles.TEACHER || n === 'docente') return r(I.pizarra, '#0D9488', 'Dicta las clases de AYO');
    if (role.id === Roles.STUDENT || n.includes('estudiante')) return r(I.gorro, '#2563EB', 'Toma clases en AYO');
    if (n.includes('ejecutivo')) return r(I.grafica, '#0F172A', 'Dirección general y resultados');
    if (n.includes('académico') || n.includes('academico')) return r(I.gorro, '#0891B2', 'Programas y calidad académica');
    if (n.includes('aprendizaje')) return r(I.estrella, '#059669', 'Acompaña el aprendizaje');
    if (role.id === Roles.RECTOR || n === 'rector') return r(I.edificio, '#7C3AED', 'Ve solo la información de su colegio');
    if (n.includes('finanza')) return r(I.dinero, '#059669', 'Pagos, cartera y reportes');
    if (n.includes('venta')) return r(I.venta, '#DC2626', 'Inscripciones y clientes');
    if (n.includes('embajador')) return r(I.estrella, '#D97706', 'Promueve los programas');
    return r(I.persona, '#64748B', 'Usuarios con este rol');
  }

  conteo(roleId: string): string {
    const v = this.conteoPorRol[roleId];
    return v === undefined || v === null ? '—' : v.toLocaleString('es-CO');
  }

  /** Usuarios del rol elegido que coinciden con la búsqueda (sin volver a pedirlos al servidor). */
  get usuariosVisibles(): User[] {
    const term = this.busquedaUsuario.trim().toLowerCase();
    if (!term) return this.filteredUsers;
    return this.filteredUsers.filter(user =>
      (user.first_name || '').toLowerCase().includes(term) ||
      (user.last_name || '').toLowerCase().includes(term) ||
      `${user.first_name || ''} ${user.last_name || ''}`.toLowerCase().includes(term) ||
      (user.email || '').toLowerCase().includes(term)
    );
  }

  onBusquedaUsuario(event: Event): void {
    this.busquedaUsuario = (event.target as HTMLInputElement).value;
  }

  selectRole(roleId: string): void {
    setTimeout(() => document.getElementById('usuarios-del-rol')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    this.selectedRole = roleId;
    this.onRoleChange();
  }

  // Nuevo método para cargar usuarios por rol
  loadUsersByRole(): void {
    if (!this.selectedRole) return;

    this.isLoading = true;
    this.userService.getUsersByRole(this.selectedRole).subscribe({
      next: (response) => {
        this.filteredUsers = response.data || [];
        this.isLoading = false;
      },
      error: (error) => {
        this.notificationService.showError('Error', 'No se pudieron cargar los usuarios');
        this.isLoading = false;
      }
    });
  }

  loadSchools(): void {
    this.schoolService.getAllSchools().subscribe({
      next: (response) => {
        response.data.forEach(school => {
          this.schools[school.id!] = school.nombre;
        });
      }
    });
  }

  getSchoolName(schoolId: number | string): string {
    const id = typeof schoolId === 'string' ? parseInt(schoolId, 10) : schoolId;
    return this.schools[id] || 'N/A';
  }

  getCollegeName(colegio_id: any): string {
    if (!colegio_id) return 'N/A';

    // Si colegio_id es un objeto con la propiedad nombre
    if (typeof colegio_id === 'object' && colegio_id.nombre) {
      return colegio_id.nombre;
    }

    // Si colegio_id es solo un ID, buscar en el array de schools
    if (typeof colegio_id === 'string' || typeof colegio_id === 'number') {
      const id = typeof colegio_id === 'string' ? parseInt(colegio_id, 10) : colegio_id;
      return this.schools[id] || 'N/A';
    }

    return 'N/A';
  }

  getRoleName(roleId: string): string {
    const role = this.roles.find(r => r.id === roleId);
    return role ? role.name : 'Usuario';
  }

  getSelectedRole(): Role | null {
    return this.roles.find(r => r.id === this.selectedRole) || null;
  }

  onRoleChange(): void {
    // No mostrar formulario automáticamente al seleccionar rol
    this.showForm = false;
    this.showDetail = false;
    this.editMode = false;
    this.selectedUser = null;

    // Limpiar datos anteriores
    this.filteredUsers = [];
    this.busquedaUsuario = '';

    // Solo cargar usuarios cuando se selecciona un rol
    if (this.selectedRole) {
      this.loadUsersByRole();
    }
  }

  getRoleImage(roleId: string): string {
    // Rector
    if (roleId === 'a4ed6390-5421-46d1-b81e-5cad06115abc') {
      return 'assets/icons/rector.png';
    }
    // Director Ejecutivo
    if (roleId === 'ad299f85-8137-4709-a3ad-beaeb579cdb3') {
      return 'assets/icons/ejecutivo.png';
    }
    // Administrador
    if (roleId === 'ca89252c-6b5c-4f51-a6e4-34ab4d0e2a02') {
      return 'assets/icons/director.png';
    }
    // Student
    if (roleId === 'ca8ffc29-c040-439f-8017-0dcb141f0fd3') {
      return 'assets/icons/estudiante.png';
    }
    // Teacher
    if (roleId === 'fe83d2f3-1b89-477d-984a-de3b56e12001') {
      return 'assets/icons/docente.png';
    }
    // Finanzas
    if (roleId === 'b9cf2164-22ab-4dc8-be5a-8a9420c82f1c') {
      return 'assets/icons/finanzas.png';
    }
    // Ventas
    if (roleId === 'b40cfe25-bd79-4d62-818b-6cf96674fc12') {
      return 'assets/icons/clients.png';
    }

    // Default
    return 'assets/icons/users.png';
  }

  toggleForm() {
    this.showForm = !this.showForm;
    this.showDetail = false;

    if (!this.showForm) {
        this.editMode = false;
        this.selectedUser = null;
    }
  }

  onSearch() {
    // Implementar búsqueda genérica si es necesario
    // Por ahora, filtrar localmente filteredUsers
    if (!this.searchTerm) {
        this.loadUsersByRole();
        return;
    }

    const term = this.searchTerm.toLowerCase();
    this.filteredUsers = this.filteredUsers.filter(user =>
        (user.first_name && user.first_name.toLowerCase().includes(term)) ||
        (user.last_name && user.last_name.toLowerCase().includes(term)) ||
        (user.email && user.email.toLowerCase().includes(term))
    );
  }

  onSearchInputChange(event: Event) {
    const target = event.target as HTMLInputElement;
    this.searchTerm = target.value;

    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }

    this.searchTimeout = setTimeout(() => {
      this.onSearch();
    }, 500);
  }

  closeDetail() {
    this.showDetail = false;
    this.selectedUser = null;
  }

  closeForm() {
    this.showForm = false;
    this.editMode = false;
    this.selectedUser = null;
  }

  loadRoles(): void {
    this.isLoadingRoles = true;
    this.roleService.getAllRoles(this.roleSearchTerm).subscribe({
      next: (response) => {
        // El rol Administrador no se muestra en Usuarios
        this.roles = (response.data || []).filter((r: Role) => r.id !== Roles.ADMIN && (r.name || '').trim().toLowerCase() !== 'administrador');
        if (this.selectedRole && !this.roles.some(r => r.id === this.selectedRole)) this.selectedRole = '';
        this.isLoadingRoles = false;
        this.cargarConteos();
      },
      error: (error) => {
        console.error('Error loading roles data:', error);
        this.isLoadingRoles = false;
        this.notificationService.showError(
          'Error al cargar roles',
          'No se pudieron cargar los roles. Inténtalo nuevamente.'
        );
      }
    });
  }

  onRoleSearchInput(event: Event) {
    const target = event.target as HTMLInputElement;
    this.roleSearchTerm = target.value;

    if (this.roleSearchTimeout) {
      clearTimeout(this.roleSearchTimeout);
    }

    this.roleSearchTimeout = setTimeout(() => {
      this.loadRoles();
    }, 500);
  }

  // Métodos para el formulario genérico de usuarios
  onUserCreated(user: User): void {
    this.showForm = false;
    this.editMode = false;
    this.selectedUser = null;
    this.notificationService.showSuccess('Usuario creado', 'El usuario ha sido creado exitosamente');
    // Recargar usuarios del rol actual
    this.loadUsersByRole();
    this.cargarConteos();
  }

  onUserUpdated(user: User): void {
    this.showForm = false;
    this.editMode = false;
    this.selectedUser = null;
    this.notificationService.showSuccess('Usuario actualizado', 'El usuario ha sido actualizado exitosamente');
    // Recargar usuarios del rol actual
    this.loadUsersByRole();
  }

  onUserDeleted(user: User): void {
    this.showForm = false;
    this.showDetail = false;
    this.editMode = false;
    this.selectedUser = null;
    this.notificationService.showSuccess('Usuario eliminado', 'El usuario ha sido eliminado exitosamente');
    // Recargar usuarios del rol actual
    this.loadUsersByRole();
    this.cargarConteos();
  }

  // Métodos para editar usuarios de la tabla filtrada
  editUser(user: User): void {
    this.selectedUser = user;
    this.editMode = true;
    this.showForm = true;
    this.showDetail = false;
  }
}
