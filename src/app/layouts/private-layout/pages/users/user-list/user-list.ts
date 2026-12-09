import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { User } from '../../../../../core/models/User';
import { Role } from '../../../../../core/services/role.service';
import { Roles } from '../../../../../core/const/Roles';

@Component({
  selector: 'app-user-list',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './user-list.html',
  styles: [`
    .tm-acc { display: flex; justify-content: flex-end; }
    .tm-esqueleto { height: 12px; border-radius: 6px; background: #EEF2F7; animation: tm-pulso 1.2s ease-in-out infinite; }
    @keyframes tm-pulso { 50% { opacity: .5; } }
  `]
})
export class UserList {
  @Input() filteredUsers: User[] = [];
  @Input() isLoading: boolean = false;
  @Input() selectedRole: string = '';
  @Input() rolesList: Role[] = []; // Para obtener el nombre del rol
  @Input() schools: { [key: number]: string } = {};
  /** Total de usuarios del rol antes de aplicar la búsqueda. */
  @Input() totalUsers: number = 0;

  readonly coloresAvatar = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];

  iniciales(user: User): string {
    return `${(user.first_name || '').trim().charAt(0)}${(user.last_name || '').trim().charAt(0)}`.toUpperCase() || (user.email || '?').charAt(0).toUpperCase();
  }

  /** Color estable por usuario (según su id), para que no cambie al filtrar. */
  colorAvatar(user: User, i: number): string {
    const base = user.id ? [...user.id].reduce((s, c) => s + c.charCodeAt(0), 0) : i;
    return this.coloresAvatar[base % this.coloresAvatar.length];
  }

  /** Nombre del colegio o «—» si el usuario no tiene uno. */
  colegio(user: User): string {
    const nombre = this.getCollegeName(user.colegio_id);
    return nombre === 'N/A' ? '—' : nombre;
  }
  
  @Output() editUser = new EventEmitter<User>();

  protected readonly roles = Roles;

  getRoleName(roleId: string): string {
    const role = this.rolesList.find(r => r.id === roleId);
    return role ? role.name : 'Usuario';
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

  onEditUser(user: User): void {
    this.editUser.emit(user);
  }
}
