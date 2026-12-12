import {AfterViewInit, Component, OnInit} from '@angular/core';
import {ActivatedRoute} from '@angular/router';
import {FormBuilder, FormGroup, Validators, ReactiveFormsModule} from '@angular/forms';

import {ClientService} from '../../../../core/services/client.service';
import {Client} from '../../../../core/models/Clients';
import {FormClient} from './form-client/form-client';
import {ClientDetail} from './client-detail/client-detail';
import {NotificationService} from '../../../../core/services/notification.service';

@Component({
  selector: 'app-clients',
  standalone: true,
  imports: [ReactiveFormsModule, FormClient, ClientDetail],
  templateUrl: './clients.html',
  styles: [`
    .tm-acc { display: flex; gap: 6px; justify-content: flex-end; }
    .tm-acc svg { width: 16px; height: 16px; }
    .tm-pag-bot button:disabled { opacity: .45; cursor: not-allowed; }
    .tm-pag-izq { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
    .tm-esqueleto { height: 12px; border-radius: 6px; background: #EEF2F7; animation: tm-pulso 1.2s ease-in-out infinite; }
    @keyframes tm-pulso { 50% { opacity: .5; } }
  `]
})
export class Clients implements OnInit {
  showForm = false;
  showDetail = false;
  editMode = false;
  selectedClient: Client | null = null;
  clients: Client[] = [];
  isLoading = false;
  searchTerm = '';
  private searchTimeout: any;
  
  // Pagination properties
  currentPage = 1;
  itemsPerPage = 10;
  totalItems = 0;
  totalPages = 0;
  itemsPerPageOptions = [5, 10, 15, 20, 50, 100, 200, 300];
  Math = Math; // Para usar Math.min en el template
  /** Total de clientes en la base de datos (meta.total_count de la misma consulta del listado). */
  totalRegistrados = 0;
  readonly coloresAvatar = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];
  
  constructor(
    private fb: FormBuilder, 
    private clientServices: ClientService,
    private notificationService: NotificationService,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    // Enlace directo a un cliente (p. ej. desde "documento ya existe" en una cuenta por cobrar):
    // la lista queda filtrada solo con ese cliente.
    const id = this.route.snapshot.queryParamMap.get('cliente');
    if (id) {
      this.isLoading = true;
      this.clientServices.getClientById(id).subscribe({
        next: (r) => {
          const c = r?.data;
          if (!c) { this.loadClientsPage(); return; }
          this.searchTerm = c.numero_documento || '';
          this.clients = [c];
          this.totalItems = 1;
          this.totalPages = 1;
          this.currentPage = 1;
          this.isLoading = false;
          this.clientServices.getAllClients(1, 1).subscribe({
            next: (t) => this.totalRegistrados = t.meta?.total_count ?? 1,
            error: () => this.totalRegistrados = 1
          });
        },
        error: () => {
          this.notificationService.showError('Error', 'No se encontró el cliente.');
          this.loadClientsPage();
        }
      });
      return;
    }
    this.loadClientsPage();
  }

  // Métodos de paginación
  onPageChange(page: number): void {
    if (page >= 1 && page <= this.totalPages && page !== this.currentPage) {
      this.currentPage = page;
      this.loadClientsPage();
    }
  }

  onItemsPerPageChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.itemsPerPage = parseInt(target.value);
    this.currentPage = 1;
    this.loadClientsPage();
  }

  loadClientsPage(): void {
    this.isLoading = true;
    const searchMethod = this.searchTerm.trim() ? 
      this.clientServices.searchClient(this.searchTerm, this.currentPage, this.itemsPerPage) :
      this.clientServices.getAllClients(this.currentPage, this.itemsPerPage);
    
    searchMethod.subscribe({
      next: (response) => {
        this.clients = response.data;
        this.totalItems = response.meta?.filter_count || response.data.length;
        this.totalRegistrados = response.meta?.total_count ?? this.totalItems;
        this.totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error al cargar los clientes:', error);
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

  searchClient() {
    clearTimeout(this.searchTimeout);
    this.searchTimeout = setTimeout(() => {
      this.currentPage = 1;
      this.loadClientsPage();
    }, 300);
  }

  onSearch() {
    this.searchClient();
  }

  onSearchInputChange(event: Event) {
    const target = event.target as HTMLInputElement;
    this.searchTerm = target.value;
    this.searchClient();
  }

  toggleForm() {
    this.showForm = !this.showForm;
    this.editMode = false;
    this.selectedClient = null;
  }

  viewClient(client: Client) {
    this.selectedClient = client;
    this.showDetail = true;
  }

  editClient(client: Client) {
    this.selectedClient = client;
    this.editMode = true;
    this.showForm = true;
    this.showDetail = false;
  }

  closeDetail() {
    this.showDetail = false;
    this.selectedClient = null;
  }

  onClientUpdated() {
    this.loadClientsPage();
    this.toggleForm();
  }

  // Cifras de la página cargada (los estudiantes vienen en la misma consulta del listado)
  get estudiantesEnPagina(): number {
    return this.clients.reduce((suma, c) => suma + (c.estudiantes?.length || 0), 0);
  }

  get clientesConEstudiantes(): number {
    return this.clients.filter(c => (c.estudiantes?.length || 0) > 0).length;
  }

  get clientesSinEstudiantes(): number {
    return this.clients.length - this.clientesConEstudiantes;
  }

  porcentajePagina(valor: number): number {
    return this.clients.length ? Math.round((valor / this.clients.length) * 100) : 0;
  }

  iniciales(client: Client): string {
    return `${(client.nombre || '').trim().charAt(0)}${(client.apellido || '').trim().charAt(0)}`.toUpperCase() || '?';
  }

  formatCurrency(amount: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(amount);
  }

}
