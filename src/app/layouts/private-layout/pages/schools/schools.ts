import {Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';

import { School } from '../../../../core/models/School';
import {SchoolService} from '../../../../core/services/school.service';
import {FormSchool} from './form-school/form-school';
import {SchoolDetail} from './school-detail/school-detail';

import { TODOS_LOS_REGISTROS } from '../../../../core/const/paginacion';
@Component({
  selector: 'app-schools',
  standalone: true,
  imports: [ReactiveFormsModule, FormSchool, SchoolDetail],
  templateUrl: './schools.html',
  styleUrls: ['../students/tm-comun.css', './schools.css']
})
export class Schools implements OnInit {
  schoolForm!: FormGroup;
  showForm = false;
  showModal = false;
  editMode = false;
  schools: School[] = [];
  isLoading = false;
  searchTerm = '';
  private searchTimeout: any;
  selectedSchool: School | null = null;
  
  // Propiedades de paginación
  currentPage = 1;
  itemsPerPage = 10;
  totalItems = 0;
  totalPages = 0;
  itemsPerPageOptions = [5, 10, 15, 20, 50, TODOS_LOS_REGISTROS];
  readonly todosLosRegistros = TODOS_LOS_REGISTROS;
  Math = Math; // Para usar Math.min en el template
  readonly coloresAvatar = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];
  private cifrasCache = new WeakMap<School, CifrasColegio>();


  constructor(private fb: FormBuilder, private schoolServices: SchoolService) {
  }

  ngOnInit() {
    this.initForm();
    this.loadSchools();
  }

  loadSchools() {
    this.loadSchoolsPage();
  }

  initForm(){
    this.schoolForm = this.fb.group({
      schoolName: ['', Validators.required],
      city: ['', Validators.required],
      address: ['', Validators.required],
      principalName: ['', Validators.required],
      phoneNumber: ['', [Validators.required, Validators.pattern('^[0-9]{10}$')]]
    });
  }

  toggleForm() {
    this.showForm = !this.showForm;
    if (!this.showForm) {
      this.schoolForm.reset();
      this.editMode = false;
      this.selectedSchool = null;
    } else {
      // Si se está abriendo el formulario y no hay selectedSchool, es para crear
      if (!this.selectedSchool) {
        this.editMode = false;
      }
    }
  }

  onSubmit() {
    if (this.schoolForm.valid) {
      this.createSchool();
    } else {
      this.markFormGroupTouched(this.schoolForm);
    }
  }

  private markFormGroupTouched(formGroup: FormGroup) {
    Object.values(formGroup.controls).forEach(control => {
      control.markAsTouched();
    });
  }

  viewSchool(school: School) {
    this.selectedSchool = school;
    this.showModal = true;
  }

  editSchool(school: School) {
    this.selectedSchool = school;
    this.showForm = true;
    this.editMode = true;
    this.loadSchoolData();
  }

  closeModal() {
    this.showModal = false;
    this.selectedSchool = null;
  }

  onSchoolUpdated() {
    this.showForm = false;
    this.editMode = false;
    this.selectedSchool = null;
    this.searchSchool();
  }

  onSchoolDeleted() {
    this.showForm = false;
    this.editMode = false;
    this.selectedSchool = null;
    this.searchSchool();
  }

  loadSchoolData() {
    if (this.selectedSchool) {
      this.schoolForm.patchValue({
        schoolName: this.selectedSchool.nombre,
        city: this.selectedSchool.ciudad,
        address: this.selectedSchool.direccion,
        principalName: this.selectedSchool.rector_id,
        phoneNumber: this.selectedSchool.celular
      });
    }
  }

  searchSchool() {
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }

    this.searchTimeout = setTimeout(() => {
      this.currentPage = 1; // Reset a la primera página al buscar
      this.loadSchoolsPage();
    }, 300);
  }

  onSearch() {
    this.searchSchool();
  }

  onSearchInputChange(event: Event) {
    const target = event.target as HTMLInputElement;
    this.searchTerm = target.value;
    this.searchSchool();
  }

  // Métodos de paginación
  onPageChange(page: number): void {
    if (page >= 1 && page <= this.totalPages && page !== this.currentPage) {
      this.currentPage = page;
      this.loadSchoolsPage();
    }
  }

  onItemsPerPageChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.itemsPerPage = parseInt(target.value);
    this.currentPage = 1;
    this.loadSchoolsPage();
  }

  loadSchoolsPage(): void {
    this.isLoading = true;
    const searchMethod = this.searchTerm.trim() ? 
      this.schoolServices.searchSchool(this.searchTerm, this.currentPage, this.itemsPerPage) :
      this.schoolServices.getAllSchools(this.currentPage, this.itemsPerPage);
    
    searchMethod.subscribe({
      next: (response) => {
        this.schools = response.data;
        this.totalItems = response.meta?.filter_count || response.data.length;
        this.totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error al cargar los colegios:', error);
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

  createSchool() {
    const school = {
      nombre: this.schoolForm.value.schoolName,
      ciudad: this.schoolForm.value.city,
      direccion: this.schoolForm.value.address,
      nombre_rector: this.schoolForm.value.principalName,
      celular: this.schoolForm.value.phoneNumber
    }
    this.schoolServices.createSchool(school).subscribe()}

  // ===== Cifras de cada tarjeta (calculadas con lo que ya trae getAllSchools/searchSchool) =====
  iniciales(nombre?: string): string {
    const palabras = (nombre || '').trim().split(/\s+/).filter(p => p.length > 0);
    const ini = palabras.slice(0, 2).map(p => p.charAt(0)).join('');
    return ini.toUpperCase() || '?';
  }

  colorAvatar(indice: number): string {
    return this.coloresAvatar[indice % this.coloresAvatar.length];
  }

  /**
   * Estudiantes del colegio, programas distintos y porcentaje de cuentas pagadas.
   * Las cuentas salen de estudiante_id.acudiente.cuentas_cobrar, filtradas por el estudiante del colegio.
   */
  cifras(school: School): CifrasColegio {
    const enCache = this.cifrasCache.get(school);
    if (enCache) {
      return enCache;
    }
    const estudiantes = Array.isArray(school.estudiante_id) ? school.estudiante_id : [];
    const cuentasVistas = new Set<string>();
    const programas = new Set<string>();
    let cuentas = 0;
    let pagadas = 0;
    estudiantes.forEach((est: any) => {
      const cuentasAcudiente: any[] = est?.acudiente && typeof est.acudiente === 'object' && Array.isArray(est.acudiente.cuentas_cobrar)
        ? est.acudiente.cuentas_cobrar
        : [];
      cuentasAcudiente.forEach(cuenta => {
        if (!cuenta || typeof cuenta !== 'object') return;
        const idEstudiante = typeof cuenta.estudiante_id === 'object' ? cuenta.estudiante_id?.id : cuenta.estudiante_id;
        if (idEstudiante !== est.id) return;
        const clave = String(cuenta.id ?? `${est.id}-${cuentas}`);
        if (cuentasVistas.has(clave)) return;
        cuentasVistas.add(clave);
        cuentas++;
        const estado = String(cuenta.estado || '').toUpperCase();
        if (estado === 'PAGADA' || estado === 'PAGADO') pagadas++;
        const idCurso = cuenta.curso_id && typeof cuenta.curso_id === 'object' ? cuenta.curso_id.id : cuenta.curso_id;
        if (idCurso) programas.add(String(idCurso));
      });
    });
    const resultado: CifrasColegio = {
      estudiantes: estudiantes.length,
      programas: programas.size,
      cuentas,
      pagadas,
      porcentaje: cuentas > 0 ? Math.round((pagadas / cuentas) * 100) : 0
    };
    this.cifrasCache.set(school, resultado);
    return resultado;
  }
}

interface CifrasColegio {
  estudiantes: number;
  programas: number;
  cuentas: number;
  pagadas: number;
  porcentaje: number;
}
