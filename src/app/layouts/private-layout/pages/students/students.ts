import {Component, DestroyRef, OnInit, inject} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormBuilder} from '@angular/forms';
import {ActivatedRoute} from '@angular/router';

import {StudentService} from '../../../../core/services/student.service';
import {Student} from '../../../../core/models/Student';
import {FormStudent} from './form-student/form-student';
import {StudentDetail} from './student-detail/student-detail';

import { TODOS_LOS_REGISTROS } from '../../../../core/const/paginacion';
@Component({
  selector: 'app-students',
  standalone: true,
  imports: [FormStudent, StudentDetail],
  templateUrl: './students.html',
  styleUrls: ['./tm-comun.css']
})
export class Students implements OnInit {
  showForm = false;
  showDetail = false;
  editMode = false;
  students: Student[] = [];
  selectedStudent: Student | null = null;
  isLoading = false;
  searchTerm = '';
  
  // Pagination properties
  currentPage = 1;
  itemsPerPage = 10;
  totalItems = 0;
  totalPages = 0;
  itemsPerPageOptions = [5, 10, 15, 20, 50, TODOS_LOS_REGISTROS];
  readonly todosLosRegistros = TODOS_LOS_REGISTROS;
  Math = Math; // Para usar Math.min en el template
  private searchTimeout: any;
  /** Total de estudiantes registrados (meta.total_count del servidor, sin filtros). */
  totalRegistrados = 0;
  readonly coloresAvatar = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  
  constructor(private fb: FormBuilder, private studentService: StudentService) {
  }

  ngOnInit(): void {
    // La barra superior manda a /private/students?q=<texto>: se usa como búsqueda (y sus cambios).
    let primeraCarga = true;
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        const q = (params.get('q') || '').trim();
        if (primeraCarga || q !== this.searchTerm.trim()) {
          primeraCarga = false;
          clearTimeout(this.searchTimeout);
          this.searchTerm = q;
          this.currentPage = 1;
          if (this.showForm) {
            this.showForm = false;
            this.editMode = false;
            this.selectedStudent = null;
          }
          this.loadStudentsPage();
        }
      });
  }

  // Cifras de la cabecera (solo con lo que ya devuelve el servidor o la página cargada)
  get ayoEnPagina(): number {
    return this.students.filter(s => !!s.estudiante_ayo).length;
  }

  get sinAcudienteEnPagina(): number {
    return this.students.filter(s => !s.acudiente).length;
  }

  iniciales(nombre?: string, apellido?: string): string {
    return ((nombre || '').trim().charAt(0) + (apellido || '').trim().charAt(0)).toUpperCase() || '?';
  }

  colorAvatar(indice: number): string {
    return this.coloresAvatar[indice % this.coloresAvatar.length];
  }

  // Métodos de paginación
  onPageChange(page: number): void {
    if (page >= 1 && page <= this.totalPages && page !== this.currentPage) {
      this.currentPage = page;
      this.loadStudentsPage();
    }
  }

  onItemsPerPageChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.itemsPerPage = parseInt(target.value);
    this.currentPage = 1;
    this.loadStudentsPage();
  }

  loadStudentsPage(): void {
    this.isLoading = true;
    const searchMethod = this.searchTerm.trim() ? 
      this.studentService.searchStudent(this.searchTerm, this.currentPage, this.itemsPerPage) :
      this.studentService.getAllStudents(this.currentPage, this.itemsPerPage);
    
    searchMethod.subscribe({
      next: (response) => {
        this.students = response.data;
        this.totalItems = response.meta?.filter_count || response.data.length;
        this.totalRegistrados = response.meta?.total_count ?? (this.searchTerm.trim() ? this.totalRegistrados : this.totalItems);
        this.totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error al cargar los estudiantes:', error);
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

  searchStudent() {
    clearTimeout(this.searchTimeout);
    this.searchTimeout = setTimeout(() => {
      this.currentPage = 1;
      this.loadStudentsPage();
    }, 300);
  }

  onSearch() {
    this.searchStudent();
  }

  onSearchInputChange(event: Event) {
    const target = event.target as HTMLInputElement;
    this.searchTerm = target.value;
    this.searchStudent();
  }

  toggleForm() {
    this.showForm = !this.showForm;
  }

  viewStudent(student: Student) {
    this.selectedStudent = student;
    this.showDetail = true;
    this.editMode = false;
  }

  editStudent(student: Student) {
    this.selectedStudent = student;
    this.showForm = true;
    this.editMode = true;
    this.showDetail = false;
  }

  closeDetail() {
    this.showDetail = false;
    this.selectedStudent = null;
  }

  onStudentUpdated() {
    this.showForm = false;
    this.editMode = false;
    this.selectedStudent = null;
    this.loadStudentsPage();
  }
}