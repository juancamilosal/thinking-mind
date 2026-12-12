import { Component, OnInit, Input, Output, EventEmitter, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { CourseService } from '../../../../../core/services/course.service';
import { Course } from '../../../../../core/models/Course';
import { SchoolService } from '../../../../../core/services/school.service';
import { School } from '../../../../../core/models/School';
import { NotificationService } from '../../../../../core/services/notification.service';
import { ColegioCursosService } from '../../../../../core/services/colegio-cursos.service';
import { textoEdicion } from '../../../../../core/utils/edicion';


@Component({
  selector: 'app-form-colegio-cursos',
  standalone: true,
  imports: [
    ReactiveFormsModule
],
  templateUrl: './form-colegio-cursos.html',
  styleUrls: ['./form-colegio-cursos.css', '../programas.css']
})
export class ColegioCursosComponent implements OnInit {
  @Input() selectedCourse: Course | null = null;
  @Output() goBack = new EventEmitter<void>();
  @Output() colegioAdded = new EventEmitter<void>(); // Nuevo evento para notificar que se agregó un colegio

  fechaFinalizacionForm!: FormGroup;
  filteredSchools: School[] = [];
  filteredCourses: Course[] = [];
  courses: Course[] = [];
  isLoadingSchools: boolean = false;
  isLoadingCourses: boolean = false;
  isSchoolSelected: boolean = false;
  isCourseSelected: boolean = false;

  /** Programas de hermanos (segundo y tercero) que se ofrecen crear con la misma información. */
  hermanos: { curso: Course; etiqueta: string; crear: boolean; precio: string; error: string }[] = [];
  mostrarHermanos = false;
  creandoHermanos = false;
  private datosCreados: any = null;
  private nombreCreado = '';
  private colegioCreado = '';

  constructor(
    private fb: FormBuilder,
    private courseService: CourseService,
    private schoolService: SchoolService,
    private notificationService: NotificationService,
    private colegioCursosService: ColegioCursosService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.initForm();
    this.loadCourses();

    // Si hay un curso seleccionado, pre-llenarlo
    if (this.selectedCourse) {
      this.fechaFinalizacionForm.get('curso_id')?.setValue(this.selectedCourse.id);
      this.fechaFinalizacionForm.get('courseSearchTerm')?.setValue(this.selectedCourse.nombre);
      this.isCourseSelected = true;
    }

    const specialLaunchCtrl = this.fechaFinalizacionForm.get('precio_especial_lanzamiento');
    const specialPriceCtrl = this.fechaFinalizacionForm.get('precio_especial');
    specialLaunchCtrl?.valueChanges.subscribe((checked: boolean) => {
      if (checked) {
        specialPriceCtrl?.addValidators(Validators.required);
      } else {
        specialPriceCtrl?.clearValidators();
        // Limpiar el campo cuando se desmarca
        specialPriceCtrl?.setValue('');
      }
      specialPriceCtrl?.updateValueAndValidity();
    });
  }

  initForm(): void {
    this.fechaFinalizacionForm = this.fb.group({
      fecha_finalizacion: [null, Validators.required],
      edicion: [null, Validators.required], // Automática: contador del año por colegio y programa (2026-1, 2026-2…)
      curso_id: [null, Validators.required],
      colegio_id: [null, Validators.required],
      precio_curso: [null, Validators.required],
      programa_con_inscripcion: [false], // Checkbox para mostrar/ocultar campos de inscripción
      precio_inscripcion: [null], // Campo opcional
      moneda: [''], // Campo para moneda
      precio_especial_lanzamiento: [false],
      precio_especial: [null],
      fecha_finalizacion_precio_especial: [null], // Nuevo campo para fecha de finalización del precio especial
      programa_independiente: [false], // Checkbox para programa independiente
      courseSearchTerm: [null],
      schoolSearchTerm: [null]
    });

    // La vista debe reflejar de inmediato cada cambio del formulario (casillas que muestran u ocultan secciones)
    this.fechaFinalizacionForm.valueChanges.subscribe(() => this.cdr.detectChanges());

    // La edición se calcula sola al elegir programa y colegio
    this.fechaFinalizacionForm.get('curso_id')?.valueChanges.subscribe(() => this.calcularEdicion());
    this.fechaFinalizacionForm.get('colegio_id')?.valueChanges.subscribe(() => this.calcularEdicion());

    // Escuchar cambios en el checkbox de programa independiente
    this.fechaFinalizacionForm.get('programa_independiente')?.valueChanges.subscribe(value => {
      const colegioControl = this.fechaFinalizacionForm.get('colegio_id');

      if (value) {
        // Si se marca programa independiente, establecer el valor específico y limpiar búsqueda
        colegioControl?.setValue('dfdc71c9-20ab-4981-865f-f5e93fa3efc7');
        colegioControl?.clearValidators(); // Remover validaciones
        this.fechaFinalizacionForm.get('schoolSearchTerm')?.setValue('');
        this.isSchoolSelected = false;
        this.filteredSchools = [];
      } else {
        // Si se desmarca, limpiar el valor del colegio y restaurar validaciones
        colegioControl?.setValue(null);
        colegioControl?.setValidators([Validators.required]); // Restaurar validación requerida
        this.fechaFinalizacionForm.get('schoolSearchTerm')?.setValue('');
        this.isSchoolSelected = false;
        this.filteredSchools = [];
      }

      colegioControl?.updateValueAndValidity(); // Actualizar estado de validación
    });
  }

  calculandoEdicion = false;
  private turnoEdicion = 0;

  /** Texto de la edición asignada («Edición 1 · 2026»). */
  get edicionTexto(): string {
    const v = this.fechaFinalizacionForm?.get('edicion')?.value;
    return v ? textoEdicion(v) : '';
  }

  /** Colegio contra el que se cuenta la edición (en programas independientes, el colegio fijo de ese tipo). */
  private colegioParaEdicion(): string | null {
    return this.fechaFinalizacionForm.get('colegio_id')?.value || null;
  }

  /** Asigna la siguiente edición del año del programa en el colegio elegido. */
  async calcularEdicion(): Promise<void> {
    const cursoId = this.fechaFinalizacionForm.get('curso_id')?.value;
    const colegioId = this.colegioParaEdicion();
    const control = this.fechaFinalizacionForm.get('edicion');
    const turno = ++this.turnoEdicion;
    if (!cursoId || !colegioId) {
      control?.setValue(null, { emitEvent: false });
      this.calculandoEdicion = false;
      this.cdr.detectChanges();
      return;
    }
    this.calculandoEdicion = true;
    this.cdr.detectChanges();
    const siguiente = await this.colegioCursosService.siguienteEdicion(cursoId, colegioId);
    if (turno !== this.turnoEdicion) return; // cambió la selección mientras se consultaba
    control?.setValue(siguiente, { emitEvent: false });
    this.calculandoEdicion = false;
    this.cdr.detectChanges();
  }

  loadCourses(): void {
    this.isLoadingCourses = true;
    this.courseService.searchCourse().subscribe({
      next: (response) => {
        if (response.data) {
          this.courses = response.data.sort((a, b) =>
            a.nombre.toLowerCase().localeCompare(b.nombre.toLowerCase())
          );
          this.filteredCourses = [...this.courses];
        }
        this.isLoadingCourses = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Error loading courses:', error);
        this.isLoadingCourses = false;
        this.cdr.detectChanges();
      }
    });
  }

  onCourseSearch(event: any): void {
    const searchTerm = event.target.value;
    this.fechaFinalizacionForm.get('courseSearchTerm')?.setValue(searchTerm);

    if (!this.isCourseSelected) {
      this.searchCourses(searchTerm);
    }
  }

  searchCourses(searchTerm: string): void {
    if (!searchTerm || searchTerm.length < 2) {
      this.filteredCourses = [];
      this.cdr.detectChanges();
      return;
    }

    this.filteredCourses = this.courses.filter(course =>
      course.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
      course.sku.toLowerCase().includes(searchTerm.toLowerCase())
    );
    this.cdr.detectChanges();
  }

  selectCourse(course: Course): void {
    this.fechaFinalizacionForm.get('curso_id')?.setValue(course.id);
    this.fechaFinalizacionForm.get('courseSearchTerm')?.setValue(course.nombre);
    this.filteredCourses = [];
    this.isCourseSelected = true;
    this.cdr.detectChanges();
  }

  clearCourseSearch(): void {
    this.fechaFinalizacionForm.get('courseSearchTerm')?.setValue('');
    this.filteredCourses = [];
    this.isCourseSelected = false;
    this.fechaFinalizacionForm.get('curso_id')?.setValue('');
    this.cdr.detectChanges();
  }

  onSchoolSearch(event: any): void {
    const searchTerm = event.target.value;
    this.fechaFinalizacionForm.get('schoolSearchTerm')?.setValue(searchTerm);

    if (!this.isSchoolSelected) {
      this.searchSchools(searchTerm);
    }
  }

  searchSchools(searchTerm: string): void {
    if (!searchTerm || searchTerm.length < 2) {
      this.filteredSchools = [];
      this.cdr.detectChanges();
      return;
    }

    this.isLoadingSchools = true;
    this.schoolService.searchSchool(searchTerm, 1, 10).subscribe({
      next: (response) => {
        this.filteredSchools = response.data;
        this.isLoadingSchools = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Error searching schools:', error);
        this.filteredSchools = [];
        this.isLoadingSchools = false;
        this.cdr.detectChanges();
      }
    });
  }

  selectSchool(school: School): void {
    this.fechaFinalizacionForm.get('colegio_id')?.setValue(school.id);
    this.fechaFinalizacionForm.get('schoolSearchTerm')?.setValue(school.nombre);
    this.filteredSchools = [];
    this.isSchoolSelected = true;
    this.cdr.detectChanges();
  }

  clearSchoolSearch(): void {
    this.fechaFinalizacionForm.get('schoolSearchTerm')?.setValue('');
    this.filteredSchools = [];
    this.isSchoolSelected = false;
    this.fechaFinalizacionForm.get('colegio_id')?.setValue('');
    this.cdr.detectChanges();
  }

  onCancel(): void {
    this.goBack.emit();
  }

  async onSubmit(): Promise<void> {
    if (this.fechaFinalizacionForm.valid && !this.calculandoEdicion) {
      // La edición no se puede repetir en el mismo colegio y programa
      const errorEdicion = await this.colegioCursosService.validarEdicion({
        colegioId: this.colegioParaEdicion(),
        cursoId: this.fechaFinalizacionForm.get('curso_id')?.value,
        edicion: this.fechaFinalizacionForm.get('edicion')?.value,
      }).catch(() => null);
      if (errorEdicion) {
        this.notificationService.showError('Edición no válida', errorEdicion);
        this.cdr.detectChanges();
        return;
      }
      const precioEspecialLanzamiento = !!this.fechaFinalizacionForm.get('precio_especial_lanzamiento')?.value;
      const precioEspecialValor = precioEspecialLanzamiento
        ? this.unformatPrice(this.fechaFinalizacionForm.get('precio_especial')?.value)
        : null;

      // Obtener la fecha actual sin hora (solo fecha)
      const fechaCreacion = new Date();
      fechaCreacion.setHours(0, 0, 0, 0); // Establecer hora a 00:00:00
      const fechaCreacionISO = fechaCreacion.toISOString().split('T')[0]; // Formato YYYY-MM-DD

      const rawEdicion = this.fechaFinalizacionForm.get('edicion')?.value;
      const edicionValue = rawEdicion !== null && rawEdicion !== undefined && String(rawEdicion).trim() !== ''
        ? String(rawEdicion).trim()
        : null;

      const formData = {
        fecha_finalizacion: this.fechaFinalizacionForm.get('fecha_finalizacion')?.value,
        edicion: edicionValue,
        curso_id: this.fechaFinalizacionForm.get('curso_id')?.value,
        colegio_id: this.fechaFinalizacionForm.get('colegio_id')?.value,
        // Enviar el precio desformateado (sin puntos) como número
        precio_curso: this.unformatPrice(this.fechaFinalizacionForm.get('precio_curso')?.value),
        // Campos de inscripción (solo si el checkbox está marcado)
        programa_con_inscripcion: this.fechaFinalizacionForm.get('programa_con_inscripcion')?.value || false,
        precio_inscripcion: this.fechaFinalizacionForm.get('programa_con_inscripcion')?.value && this.fechaFinalizacionForm.get('precio_inscripcion')?.value
          ? this.unformatPrice(this.fechaFinalizacionForm.get('precio_inscripcion')?.value)
          : null,
        moneda: this.fechaFinalizacionForm.get('programa_con_inscripcion')?.value && this.fechaFinalizacionForm.get('moneda')?.value
          ? this.fechaFinalizacionForm.get('moneda')?.value
          : null,
        // Nuevo: precio especial para Directus
        tiene_precio_especial: precioEspecialLanzamiento ? 'TRUE' : 'FALSE',
        precio_especial: precioEspecialValor,
        fecha_finalizacion_precio_especial: this.fechaFinalizacionForm.get('fecha_finalizacion_precio_especial')?.value,
        // Nueva fecha de creación
        fecha_creacion: fechaCreacionISO,
        // Enviar el valor del checkbox programa_independiente
        programa_independiente: this.fechaFinalizacionForm.get('programa_independiente')?.value || false
      };
      // Enviar datos a Directus
      this.colegioCursosService.createColegioCurso(formData).subscribe({
        next: (response) => {
          // Obtener nombres para mostrar en la notificación
          const cursoNombre = this.fechaFinalizacionForm.get('courseSearchTerm')?.value;
          const colegioNombre = this.fechaFinalizacionForm.get('programa_independiente')?.value
            ? 'Programa Independiente'
            : this.fechaFinalizacionForm.get('schoolSearchTerm')?.value;

          // Programa con versiones de hermanos (ej. WILL-GO): se ofrece crearlas con la misma información
          const hermanos = this.buscarHermanos(formData.curso_id);
          if (hermanos.length) {
            this.datosCreados = formData;
            this.nombreCreado = cursoNombre;
            this.colegioCreado = colegioNombre;
            this.hermanos = hermanos;
            this.mostrarHermanos = true;
            this.colegioAdded.emit();
            this.cdr.detectChanges();
            return;
          }

          this.notificationService.showSuccess(
            'Colegio y fecha de finalización guardados',
            `Se ha establecido la fecha de finalización para el programa ${cursoNombre} en ${colegioNombre}`
          );

          // Resetear formulario
          this.fechaFinalizacionForm.reset();
          this.isSchoolSelected = false;
          this.isCourseSelected = false;
          this.filteredSchools = [];
          this.filteredCourses = [];

          // Emitir evento para notificar que se agregó un colegio
          this.colegioAdded.emit();

          // Emitir evento para regresar
          this.goBack.emit();
          this.cdr.detectChanges();
        },
        error: (error) => {
          console.error('Error al crear colegio-curso:', error);
          this.notificationService.showError(
            'Error al guardar',
            'No se pudo guardar la información. Inténtalo nuevamente.'
          );
          this.cdr.detectChanges();
        }
      });
    } else {
      this.markFormGroupTouched();
    }
  }

  /** Busca "<programa> (Segundo hermano)" y "<programa> (Tercer hermano)" entre los programas. */
  private buscarHermanos(cursoId: string): { curso: Course; etiqueta: string; crear: boolean; precio: string; error: string }[] {
    const base = this.courses.find(c => String(c.id) === String(cursoId));
    if (!base?.nombre) return [];
    const norm = (t: string) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const nombreBase = norm(base.nombre);
    const salida: { curso: Course; etiqueta: string; crear: boolean; precio: string; error: string }[] = [];
    for (const [orden, etiqueta] of [['segundo', 'Segundo hermano'], ['tercer', 'Tercer hermano']]) {
      const curso = this.courses.find(c => norm(c.nombre) === `${nombreBase} (${orden} hermano)`);
      if (curso) salida.push({ curso, etiqueta, crear: true, precio: '', error: '' });
    }
    return salida;
  }

  get resumenCreado(): string {
    return `${this.nombreCreado} en ${this.colegioCreado}`;
  }

  get precioEspecialCreado(): boolean {
    return this.datosCreados?.tiene_precio_especial === 'TRUE';
  }

  onPrecioHermano(i: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const formatted = this.formatPrice((input.value || '').replace(/\D/g, ''));
    input.value = formatted;
    this.hermanos[i].precio = formatted;
    this.hermanos[i].error = '';
    this.cdr.detectChanges();
  }

  onElegirHermano(i: number, event: Event): void {
    this.hermanos[i].crear = (event.target as HTMLInputElement).checked;
    this.hermanos[i].error = '';
    this.cdr.detectChanges();
  }

  get puedeCrearHermanos(): boolean {
    const elegidos = this.hermanos.filter(h => h.crear);
    return !this.creandoHermanos && elegidos.length > 0 && elegidos.every(h => this.unformatPrice(h.precio) > 0);
  }

  /** Crea los programas de hermanos elegidos con la misma información; solo cambia programa y precio. */
  async crearHermanos(): Promise<void> {
    if (!this.puedeCrearHermanos || !this.datosCreados) return;
    this.creandoHermanos = true;
    this.cdr.detectChanges();
    const creados: string[] = [];
    for (const h of this.hermanos.filter(x => x.crear)) {
      h.error = '';
      // Cada programa de hermanos lleva su propio contador de ediciones del año en el colegio
      const colegioId = this.datosCreados.colegio_id || null;
      const edicion = await this.colegioCursosService.siguienteEdicion(String(h.curso.id), colegioId);
      const errorEdicion = await this.colegioCursosService.validarEdicion({
        colegioId,
        cursoId: String(h.curso.id),
        edicion,
      }).catch(() => null);
      if (errorEdicion) { h.error = errorEdicion; continue; }
      const datos = {
        ...this.datosCreados,
        edicion,
        curso_id: h.curso.id,
        precio_curso: this.unformatPrice(h.precio),
        // El precio especial es propio de cada programa: no se copia
        tiene_precio_especial: 'FALSE',
        precio_especial: null,
        fecha_finalizacion_precio_especial: null,
      };
      try {
        await firstValueFrom(this.colegioCursosService.createColegioCurso(datos));
        creados.push(h.curso.nombre);
        h.crear = false;
      } catch {
        h.error = 'No se pudo crear. Inténtalo nuevamente.';
      }
    }
    this.creandoHermanos = false;
    if (this.hermanos.some(h => h.error)) {
      if (creados.length) this.colegioAdded.emit();
      this.cdr.detectChanges();
      return;
    }
    this.terminarHermanos(creados);
  }

  terminarHermanos(creados: string[] = []): void {
    const extra = creados.length ? ` También se crearon: ${creados.join(' y ')}.` : '';
    this.notificationService.showSuccess(
      'Colegio y fecha de finalización guardados',
      `Se ha establecido la fecha de finalización para el programa ${this.resumenCreado}.${extra}`
    );
    if (creados.length) this.colegioAdded.emit();
    this.mostrarHermanos = false;
    this.hermanos = [];
    this.datosCreados = null;
    this.fechaFinalizacionForm.reset();
    this.isSchoolSelected = false;
    this.isCourseSelected = false;
    this.filteredSchools = [];
    this.filteredCourses = [];
    this.goBack.emit();
    this.cdr.detectChanges();
  }

  onInscriptionPriceInput(event: any): void {
    const input = event.target;
    const value = input.value;

    // Remover todo lo que no sea dígito
    const numericValue = value.replace(/\D/g, '');

    // Formatear con puntos como separadores de miles
    const formattedValue = this.formatPrice(numericValue);

    // Actualizar el valor del input
    input.value = formattedValue;

    // Actualizar el FormControl
    this.fechaFinalizacionForm.get('precio_inscripcion')?.setValue(formattedValue, { emitEvent: false });
  }

  onPriceInput(event: any): void {
    const inputEl = event.target as HTMLInputElement;
    // Mantener solo dígitos, luego formatear con puntos cada 3
    const digitsOnly = (inputEl.value || '').replace(/\D/g, '');
    const formatted = this.formatPrice(digitsOnly);
    this.fechaFinalizacionForm.get('precio_curso')?.setValue(formatted, { emitEvent: false });
  }

  onSpecialPriceInput(event: any): void {
    const inputEl = event.target as HTMLInputElement;
    const digitsOnly = (inputEl.value || '').replace(/\D/g, '');
    const formatted = this.formatPrice(digitsOnly);
    this.fechaFinalizacionForm.get('precio_especial')?.setValue(formatted, { emitEvent: false });
  }

  private formatPrice(value: string): string {
    if (!value) return '';
    // Insertar puntos como separadores de miles
    return value.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  private unformatPrice(value: string | null | undefined): number {
    const numericStr = (value || '').replace(/\./g, '');
    return numericStr ? parseInt(numericStr, 10) : 0;
  }

  private markFormGroupTouched(): void {
    Object.values(this.fechaFinalizacionForm.controls).forEach(control => {
      control.markAsTouched();
    });
  }

  // Método para obtener la fecha actual en formato ISO
  getCurrentDate(): string {
    return new Date().toISOString().split('T')[0];
  }

  // Método para calcular días entre dos fechas
  calculateDaysBetweenDates(startDate: string, endDate: string): number {
    if (!startDate || !endDate) return 0;

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) return 0;

    const timeDifference = end.getTime() - start.getTime();
    const daysDifference = Math.ceil(timeDifference / (1000 * 3600 * 24));

    return daysDifference > 0 ? daysDifference : 0;
  }
}
