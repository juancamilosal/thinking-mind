import { POLITICA_DATOS, TEXTO_AUTORIZACION_DATOS } from '../../../../core/const/PoliticaDatos';
import { minimoDePago } from '../../../../core/const/PagoMinimo';
import { Component, OnInit, HostListener, ElementRef, ViewChild, ChangeDetectorRef, NgZone } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DOCUMENT_TYPE } from '../../../../core/const/DocumentTypeConst';
import { CourseService } from '../../../../core/services/course.service';
import { Course } from '../../../../core/models/Course';
import { AccountReceivableService, errorDeFlujo } from '../../../../core/services/account-receivable.service';
import { ClientService } from '../../../../core/services/client.service';
import { SchoolService } from '../../../../core/services/school.service';
import { Client } from '../../../../core/models/Clients';
import { StudentService } from '../../../../core/services/student.service';
import { Student } from '../../../../core/models/Student';
import { School } from '../../../../core/models/School';
import {
  NotificationModalComponent,
  NotificationData
} from '../../../../components/notification-modal/notification-modal';
import { PaymentService } from '../../../../core/services/payment.service';
import { ExchangeRateService } from '../../../../core/services/exchange-rate.service';
import { AccountReceivable, PaymentModel } from '../../../../core/models/AccountReceivable';
import { Grupo } from '../../../../core/models/School';
import { environment } from '../../../../../environments/environment';
import * as CryptoJS from 'crypto-js';
import { PagoVariasCuentasComponent } from '../../../../components/pago-varias-cuentas/pago-varias-cuentas';
import { textoEdicion } from '../../../../core/utils/edicion';
import { datosClienteWompi } from '../../../../core/utils/datos-protegidos';

declare var WidgetCheckout: any;

@Component({
  selector: 'app-payment-record',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, NotificationModalComponent, PagoVariasCuentasComponent],
  templateUrl: './payment-record.html',
  styleUrl: './payment-record.css'
})
export class PaymentRecord implements OnInit {
  /** Autorización de tratamiento de datos (Ley 1581 de 2012): obligatoria para registrar el programa. */
  aceptaDatos = false;
  readonly textoAutorizacion = TEXTO_AUTORIZACION_DATOS;
  readonly rutaPolitica = POLITICA_DATOS.ruta;
  paymentForm!: FormGroup;
  DOCUMENT_TYPE = DOCUMENT_TYPE;
  isSubmitting = false;
  courses: Course[] = [];
  availableCourses: Course[] = [];
  // Ediciones (colegios_cursos) disponibles del programa seleccionado para el colegio actual
  availableEditions: any[] = [];
  selectedColegioCurso: any = null;
  schools: School[] = [];
  filteredSchools: School[] = [];
  /** Selector de colegio: panel abierto y texto que se busca dentro de él. */
  panelColegio = false;
  textoColegio = '';
  grado: Grupo[] = []; // Nueva propiedad para los grupos
  grados: any[] = []; // Nueva propiedad para los grados
  readonly openProgramSchoolId = 'dfdc71c9-20ab-4981-865f-f5e93fa3efc7';

  isLoadingCourses = false;
  isLoadingSchools = false;
  isSchoolSelected = false;
  showConfirmation = false;
  isSearchingClient = false;
  /** El resto del formulario aparece cuando el acudiente ya ingresó su documento. */
  mostrarDatos = false;
  @ViewChild('schoolSearchInput') schoolSearchInputRef?: ElementRef<HTMLInputElement>;

  showRegisteredCourses = false;
  clientData: any = null;
  registeredCourses: any[] = [];
  cliente: Client[];
  student: Student[];
  showAddCourseForm = false;
  studentId: string | null = null;

  // Properties for payments modal
  showPaymentsModal = false;
  selectedAccountData: any = null;
  selectedAccountPayments: PaymentModel[] = [];

  // Properties for payment modal
  showPaymentModal = false;
  paymentModalData: any = null;
  totalAmountToPay = 0;
  editablePaymentAmount = 0;
  selectedAccountReceivable: AccountReceivable | null = null;

  // Properties for discount modal
  showDiscountModal = false;
  selectedDiscountCourse: any = null;

  // Variables para el modal de notificaciones
  showNotification: boolean = false;
  notificationData: NotificationData | null = null;
  // true cuando el acudiente existe pero tiene datos incompletos (bloquea pago y registro)
  isGuardianDataIncomplete: boolean = false;
  /** Estudiante ya registrado con otro acudiente: solo su acudiente actual lo puede inscribir. */
  bloqueoAcudiente: { estudiante: string; acudiente: string } | null = null;
  // Exchange rates (consumidas sin mostrar)
  usdToCop: number | null = null;
  eurToCop: number | null = null;
  // Flags para control de visibilidad y moneda de tasa de cambio
  hasInscription: boolean = false;
  isEuroCourse: boolean = false;
  selectedInscriptionAmount: number = 0;
  selectedInscriptionConvertedCop: number | null = null;
  selectedCourseImageUrl: string | null = null;
  // Flags para evitar notificar repetidamente por falla de tasa de cambio
  usdRateErrorNotified: boolean = false;
  eurRateErrorNotified: boolean = false;
  isExchangeRateError: boolean = false;

  wompiConfig = environment.wompi;

  constructor(
    private fb: FormBuilder,
    private courseService: CourseService,
    private accountReceivableService: AccountReceivableService,
    private clientService: ClientService,
    private studentService: StudentService,
    private schoolService: SchoolService,
    private paymentService: PaymentService,
    private exchangeRateService: ExchangeRateService,
    private router: Router,
    private cdRef: ChangeDetectorRef,
    private ngZone: NgZone,
  ) {
  }

  ngOnInit(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('app_context', 'general');
    }
    this.initForm();
    this.loadCourses();
    this.loadExchangeRates();
    this.loadGrupos(); // Cargar los grupos del servicio
    this.loadGrados(); // Cargar los grados del servicio

    const independentCtrl = this.paymentForm.get('independentInstitution');
    independentCtrl?.valueChanges.subscribe((val: any) => {
      if (typeof val === 'string') {
        const capitalized = this.capitalizeText(val || '');
        if (capitalized !== val) {
          independentCtrl.setValue(capitalized, { emitEvent: false });
        }
      }
    });
  }

  loadGrados(): void {
    this.schoolService.getGrados().subscribe({
      next: (response) => {
        this.grados = response.data.sort((a: any, b: any) => {
          const valA = a.grado;
          const valB = b.grado;
          // Verificar si son números
          const isNumA = !isNaN(Number(valA)) && valA.toString().trim() !== '';
          const isNumB = !isNaN(Number(valB)) && valB.toString().trim() !== '';

          // Si ambos son números, ordenar numéricamente
          if (isNumA && isNumB) {
            return Number(valA) - Number(valB);
          }

          // Si ambos son texto (no números), ordenar alfabéticamente
          if (!isNumA && !isNumB) {
            return valA.toString().localeCompare(valB.toString());
          }

          // Si uno es texto y el otro número, el texto va primero
          return !isNumA ? -1 : 1;
        });
        console.log('Grados cargados:', this.grados);
      },
      error: (error) => {
        console.error('Error al cargar grados:', error);
      }
    });
  }

  // Al enfocar el input de colegio en mobile, desplazar la pantalla para que quede al inicio
  onSchoolSearchFocus(): void {
    try {
      const isMobileViewport = window.innerWidth <= 768;
      if (!isMobileViewport) return;
      // Usar un pequeño retraso para permitir que el teclado se muestre y evitar saltos
      setTimeout(() => {
        const el = this.schoolSearchInputRef?.nativeElement;
        if (!el) return;
        const offset = 16; // margen superior para que no quede pegado al borde
        const top = el.getBoundingClientRect().top + window.pageYOffset - offset;
        window.scrollTo({ top, behavior: 'smooth' });
      }, 150);
    } catch (e) {
      // Fallback simple
      this.schoolSearchInputRef?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // Al tocar la lista de resultados, cerrar el teclado para permitir scroll en mobile
  onResultsTouchStart(): void {
    try {
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
        active.blur();
      }
    } catch (e) {
      // Ignorar errores de acceso al DOM
    }
  }

  // Al tocar/click en cualquier otro lado que no sea un campo editable, cerrar el teclado
  @HostListener('document:click', ['$event'])
  @HostListener('document:touchstart', ['$event'])
  handleDocumentInteraction(event: Event): void {
    try {
      const target = event.target as HTMLElement | null;
      const tag = (target?.tagName || '').toUpperCase();
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target?.isContentEditable ?? false);
      if (!isEditable) {
        const active = document.activeElement as HTMLElement | null;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
          active.blur();
        }
      }
    } catch (e) {
      // Ignorar errores de acceso al DOM
    }
  }


  initForm(): void {
    this.paymentForm = this.fb.group({
      // Guardian fields
      guardianDocumentType: ['CC', [Validators.required]],
      guardianDocumentNumber: ['', [Validators.required, Validators.minLength(6), Validators.pattern(/^[0-9]+$/)]],
      guardianFirstName: ['', [Validators.required, Validators.minLength(2)]],
      guardianLastName: ['', [Validators.required, Validators.minLength(2)]],
      guardianPhoneNumber: ['', [Validators.required, Validators.pattern(/^[0-9]{10}$/)]],
      guardianEmail: ['', [Validators.required, Validators.email]],
      guardianAddress: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(80)]],

      // Student fields
      studentDocumentType: ['TI', [Validators.required]],
      studentDocumentNumber: ['', [Validators.required, Validators.minLength(6), Validators.pattern(/^[0-9]+$/)]],
      studentFirstName: ['', [Validators.required, Validators.minLength(2)]],
      studentLastName: ['', [Validators.required, Validators.minLength(2)]],
      studentGrado: ['', [Validators.required]],
      studentGrupo: [''],
      studentSchool: ['', [Validators.required]],
      schoolSearchTerm: [''],
      isOpenProgram: [false],
      independentInstitution: [''],

      // Course fields
      selectedCourse: ['', [Validators.required]],
      selectedEdicion: [''],
      coursePrice: [{ value: '', disabled: true }, [Validators.required]],
      courseInscriptionPrice: [{ value: '', disabled: true }],
    });
  }


  onSubmit(): void {
    if (this.student?.length && this.revisarAcudiente(this.student[0])) {
      this.mostrarBloqueoAcudiente();
      return;
    }
    if (this.paymentForm.valid && this.isDuplicateEnrollment()) {
      this.showDuplicateEnrollmentNotification();
      return;
    }
    if (this.paymentForm.valid) {
      this.showConfirmation = true;
      this.cdRef.detectChanges();
    } else {
      this.markFormGroupTouched(this.paymentForm);
    }
  }

  private markFormGroupTouched(formGroup: FormGroup): void {
    Object.keys(formGroup.controls).forEach(key => {
      const control = formGroup.get(key);
      control?.markAsTouched();

      if (control instanceof FormGroup) {
        this.markFormGroupTouched(control);
      }
    });
  }

  onGuardianFirstNameChange(event: any): void {
    const value = this.capitalizeText(event.target.value);
    this.paymentForm.get('guardianFirstName')?.setValue(value, { emitEvent: false });
  }

  onGuardianLastNameChange(event: any): void {
    const value = this.capitalizeText(event.target.value);
    this.paymentForm.get('guardianLastName')?.setValue(value, { emitEvent: false });
  }

  onStudentFirstNameChange(event: any): void {
    const value = this.capitalizeText(event.target.value);
    this.paymentForm.get('studentFirstName')?.setValue(value, { emitEvent: false });
  }

  onStudentLastNameChange(event: any): void {
    const value = this.capitalizeText(event.target.value);
    this.paymentForm.get('studentLastName')?.setValue(value, { emitEvent: false });
  }

  onStudentSchoolChange(event: any): void {
    const value = this.capitalizeText(event.target.value);
    this.paymentForm.get('studentSchool')?.setValue(value, { emitEvent: false });
  }

  onStudentGradoChange(event: any): void {
    const value = event.target.value.toUpperCase();
    this.paymentForm.get('studentGrado')?.setValue(value, { emitEvent: false });
  }

  onStudentGrupoChange(event: any): void {
    // Simplemente actualizar el valor del formulario
    this.paymentForm.get('studentGrupo')?.setValue(event.target.value);
  }

  getCombinedGrado(): string {
    const grado = this.paymentForm.get('studentGrado')?.value || '';
    const grupo = this.paymentForm.get('studentGrupo')?.value || '';

    // Si grupo está vacío, es "null" o es "No Aplica", solo devolver el grado
    if (grado && grupo && grupo.trim() !== '' && grupo !== 'null' && grupo !== 'No Aplica') {
      return `${grado} ${grupo}`;
    }
    return grado;
  }

  onGuardianDocumentTypeChange(event: any): void {
    this.searchClientIfReady();
  }

  onGuardianDocumentNumberChange(event: any): void {
    this.searchClientIfReady();
  }

  onStudentDocumentTypeChange(event: any): void {
    this.searchStudentIfReady();
  }

  onStudentDocumentNumberChange(event: any): void {
    this.searchStudentIfReady();
  }

  private searchClientIfReady(): void {
    const documentType = this.paymentForm.get('guardianDocumentType')?.value;
    const documentNumber = this.paymentForm.get('guardianDocumentNumber')?.value;

    if (documentType && documentNumber && documentNumber.length >= 6) {
      this.searchClientPayment(documentType, documentNumber);
    } else {
      this.clearGuardianFields();
      this.isGuardianDataIncomplete = false;
    }
  }

  private searchClientPayment(documentType: string, documentNumber: string): void {
    this.isSearchingClient = true;
    // Mientras se consulta no se muestra ningún formulario: así no aparece uno y luego cambia por otro
    this.mostrarDatos = false;
    this.clientService.searchClientPayment(documentType, documentNumber).subscribe({ error: () => {
      this.isSearchingClient = false;
      this.mostrarResultadoConsulta();
    }, next: data => {
      this.isSearchingClient = false;
      this.cliente = data.data;
      // Si ya hay un estudiante cargado, se revisa de nuevo contra el acudiente consultado
      setTimeout(() => { if (this.student?.length) { this.revisarAcudiente(this.student[0]); this.cdRef.detectChanges(); } });
      if (data.data.length > 0) {
        const client = data.data[0];
        this.clientData = client;
        this.fillGuardianFields(client);

        // Si el acudiente existe pero tiene datos incompletos, avisar y bloquear acciones
        this.isGuardianDataIncomplete = this.hasIncompleteGuardianData(client);
        if (this.isGuardianDataIncomplete) {
          this.showIncompleteGuardianNotification();
        }

        if (client.cuentas_cobrar && client.cuentas_cobrar.length > 0) {
          this.prepareRegisteredCoursesTable(client);
          this.showRegisteredCourses = true;
        } else {
          this.registeredCourses = [];
          this.showRegisteredCourses = false;
        }
      } else {
        this.clearGuardianFields();
        this.clientData = null;
        this.showRegisteredCourses = false;
        this.registeredCourses = [];
        // Acudiente nuevo: se diligencia el formulario, no hay bloqueo
        this.isGuardianDataIncomplete = false;
      }
      this.mostrarResultadoConsulta();
    }});
  }

  /** Muestra lo que corresponde según la consulta (programas o formularios) y lleva la vista hasta allí. */
  private mostrarResultadoConsulta(): void {
    this.mostrarDatos = true;
    this.cdRef.detectChanges();
    if (typeof document === 'undefined') return;
    setTimeout(() => {
      const destino = document.getElementById('pr-datos');
      destino?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  }

  private searchStudentIfReady(): void {
    const documentType = this.paymentForm.get('studentDocumentType')?.value;
    const documentNumber = this.paymentForm.get('studentDocumentNumber')?.value;

    if (documentType && documentNumber && documentNumber.length >= 6) {
      this.searchStudentPayment(documentType, documentNumber);
    }
  }

  private searchStudentPayment(documentType: string, documentNumber: string): void {
    this.bloqueoAcudiente = null;
    this.student = [];
    // Si había un estudiante consultado (nombres ocultos), se limpian: el nuevo documento puede ser otro estudiante
    if (this.estudianteProtegido) {
      this.desbloquear(PaymentRecord.CAMPOS_ESTUDIANTE);
      this.paymentForm.patchValue({ studentFirstName: '', studentLastName: '' }, { emitEvent: false });
    }
    this.studentService.searchStudentProtegido(documentType, documentNumber).subscribe((data: any) => {
      const responseData = data.data;
      const estudiantes: any[] = Array.isArray(responseData)
        ? responseData
        : (responseData?.estudiante || []);

      if (estudiantes.length > 0) {
        const studentData = estudiantes[0];
        this.student = [studentData];
        this.fillStudentFields(studentData);
        if (this.revisarAcudiente(studentData)) this.mostrarBloqueoAcudiente();
      }
      this.cdRef.detectChanges();
    });
  }

  /**
   * Un estudiante que ya tiene acudiente solo lo puede inscribir ese mismo acudiente.
   * Devuelve true (y deja el bloqueo listo) si quien registra es otra persona.
   */
  private revisarAcudiente(estudiante: any): boolean {
    this.bloqueoAcudiente = null;
    const acudiente = estudiante?.acudiente;
    if (!acudiente) return false;
    const esObjeto = typeof acudiente === 'object';
    const idActual = esObjeto ? acudiente.id : acudiente;
    // Mismo acudiente (ya registrado): puede inscribirlo
    if (idActual && this.clientData?.id && idActual === this.clientData.id) return false;
    if (esObjeto) {
      const doc = (v: any) => String(v ?? '').replace(/\D/g, '');
      const docIngresado = doc(this.paymentForm.get('guardianDocumentNumber')?.value);
      if (docIngresado && doc(acudiente.numero_documento) === docIngresado) return false;
      // La consulta protegida devuelve el documento del acudiente oculto: se compara ocultando el ingresado
      const docAcudiente = String(acudiente.numero_documento ?? '').trim();
      if (docIngresado && this.esOculto(docAcudiente) && this.ocultarDocumento(docIngresado) === docAcudiente) return false;
    }
    return this.fijarBloqueo(estudiante, esObjeto ? acudiente : null);
  }

  private fijarBloqueo(estudiante: any, acudiente: any): boolean {
    const nombre = (o: any) => `${o?.nombre || ''} ${o?.apellido || ''}`.replace(/\s+/g, ' ').trim();
    this.bloqueoAcudiente = {
      estudiante: nombre(estudiante) || 'este estudiante',
      acudiente: nombre(acudiente) || 'otro acudiente'
    };
    return true;
  }

  private mostrarBloqueoAcudiente(): void {
    if (!this.bloqueoAcudiente) return;
    this.notificationData = {
      title: 'No es posible inscribir al estudiante',
      message: `El estudiante ${this.bloqueoAcudiente.estudiante} se encuentra registrado con el acudiente ${this.bloqueoAcudiente.acudiente}. ` +
        'Por este motivo, solo su acudiente actual puede realizar la inscripción. Si requiere actualizar esta información, comuníquese con la administración.',
      type: 'error'
    };
    this.showNotification = true;
    this.cdRef.detectChanges();
  }

  private fillGuardianFields(client: any): void {
    this.paymentForm.patchValue({
      guardianFirstName: client.nombre || '',
      guardianLastName: client.apellido || '',
      guardianPhoneNumber: client.celular || '',
      guardianEmail: client.email || '',
      guardianAddress: client.direccion || ''
    });
    this.bloquearOcultos(PaymentRecord.CAMPOS_ACUDIENTE);
  }

  // ===== Datos personales protegidos =====
  // La consulta devuelve los datos ya registrados ocultos con *** (solo las primeras letras). Esos campos
  // quedan de solo lectura: no se pueden editar ni se guardan (el servidor ignora los valores con ***).
  private static readonly CAMPOS_ACUDIENTE = ['guardianFirstName', 'guardianLastName', 'guardianPhoneNumber', 'guardianEmail', 'guardianAddress'];
  private static readonly CAMPOS_ESTUDIANTE = ['studentFirstName', 'studentLastName'];

  /** true si el valor viene oculto con *** desde la consulta protegida. */
  esOculto(valor: any): boolean {
    return typeof valor === 'string' && valor.includes('*');
  }

  /** El valor solo si es real (no oculto); para enviarlo a Wompi o mostrarlo completo. */
  private sinOcultos(valor: any): any {
    return this.esOculto(valor) ? undefined : (valor || undefined);
  }

  get acudienteProtegido(): boolean {
    return PaymentRecord.CAMPOS_ACUDIENTE.some(k => this.paymentForm.get(k)?.disabled);
  }

  get estudianteProtegido(): boolean {
    return PaymentRecord.CAMPOS_ESTUDIANTE.some(k => this.paymentForm.get(k)?.disabled);
  }

  private bloquearOcultos(campos: string[]): void {
    for (const k of campos) {
      const c = this.paymentForm.get(k);
      if (!c) continue;
      if (this.esOculto(c.value)) c.disable({ emitEvent: false }); else c.enable({ emitEvent: false });
    }
  }

  private desbloquear(campos: string[]): void {
    for (const k of campos) this.paymentForm.get(k)?.enable({ emitEvent: false });
  }

  /** Ocultar un documento igual que la consulta protegida (primeros 2 y últimos 2). */
  private ocultarDocumento(valor: any): string {
    const s = String(valor ?? '').trim();
    if (!s) return '';
    return s.length > 4 ? s.slice(0, 2) + '*'.repeat(s.length - 4) + s.slice(-2) : '***';
  }

  private fillStudentFields(student: any): void {
    let gradoValue = '';
    let grupoValue = '';
    if (student.grado) {
      const parts = student.grado.trim().split(' ');
      gradoValue = parts[0] || '';
      grupoValue = parts.slice(1).join(' ') || '';
    }

    this.paymentForm.patchValue({
      studentFirstName: student.nombre || '',
      studentLastName: student.apellido || '',
      studentGrado: gradoValue,
      studentGrupo: grupoValue,
      studentSchool: student.colegio || '',
    });
    this.bloquearOcultos(PaymentRecord.CAMPOS_ESTUDIANTE);

    // Verificar si el colegio viene como objeto o como ID
    let schoolId = null;
    let schoolName = '';

    if (student.colegio_id) {
      if (typeof student.colegio_id === 'object' && student.colegio_id.id) {
        // El colegio viene como objeto completo
        schoolId = student.colegio_id.id;
        schoolName = student.colegio_id.nombre || '';
      } else if (typeof student.colegio_id === 'string') {
        // El colegio viene como ID string
        schoolId = student.colegio_id;
      }
    }

    // Si tenemos el nombre del colegio directamente, usarlo
    if (schoolName) {
      this.paymentForm.get('schoolSearchTerm')?.setValue(schoolName);
      this.paymentForm.get('studentSchool')?.setValue(schoolId); // Establecer el ID en el campo requerido
      // NO establecer isSchoolSelected = true para permitir cambios
    }
    // Si solo tenemos el ID, buscar el nombre
    else if (schoolId) {
      this.schoolService.getSchoolById(schoolId).subscribe({
        next: (response) => {
          if (response.data) {
            this.paymentForm.get('schoolSearchTerm')?.setValue(response.data.nombre);
            this.paymentForm.get('studentSchool')?.setValue(schoolId); // Establecer el ID en el campo requerido
            // NO establecer isSchoolSelected = true para permitir cambios
          }
        },
        error: (error) => {
          this.showServerErrorNotification('Error al cargar el nombre del colegio.');
        }
      });
    }
    // Si viene en el campo 'colegio' (compatibilidad hacia atrás)
    else if (student.colegio) {
      this.schoolService.getSchoolById(student.colegio).subscribe({
        next: (response) => {
          if (response.data) {
            this.paymentForm.get('schoolSearchTerm')?.setValue(response.data.nombre);
            this.paymentForm.get('studentSchool')?.setValue(student.colegio); // Establecer el ID en el campo requerido
            // NO establecer isSchoolSelected = true para permitir cambios
          }
        },
        error: (error) => {
          this.showServerErrorNotification('Error al cargar el nombre del colegio.');
        }
      });
    }
    this.updateAvailableCourses();
  }

  private clearGuardianFields(): void {
    this.desbloquear(PaymentRecord.CAMPOS_ACUDIENTE);
    this.paymentForm.patchValue({
      guardianFirstName: '',
      guardianLastName: '',
      guardianPhoneNumber: '',
      guardianEmail: '',
      guardianAddress: ''
    });
  }

  private clearStudentFields(): void {
    this.desbloquear(PaymentRecord.CAMPOS_ESTUDIANTE);
    this.paymentForm.patchValue({
      studentFirstName: '',
      studentLastName: '',
      studentGrado: '',
      studentGrupo: '',
      studentSchool: '',
      schoolSearchTerm: ''
    });
    this.filteredSchools = [];
    this.isSchoolSelected = false;
  }


  /** Fecha de hoy en Colombia (AAAA-MM-DD). */
  private hoyColombia(): string {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  }

  private prepareRegisteredCoursesTable(client: any): void {
    this.registeredCourses = [];
    if (client.cuentas_cobrar && client.estudiantes) {
      client.cuentas_cobrar.forEach((cuenta: any, index: number) => {
        // Solo programas activos: no se muestran los archivados ni los que ya finalizaron
        if (cuenta.fecha_archivado) {
          return;
        }
        // Se compara solo la fecha (AAAA-MM-DD) contra el día de hoy en Colombia: el último día aún se muestra
        const fin = String(cuenta.fecha_finalizacion || '').slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(fin) && fin < this.hoyColombia()) {
          return;
        }

        const student = client.estudiantes.find((est: any) => est.id === cuenta.estudiante_id.id);

        // Calcular el saldo pendiente (Precio del Curso - Total Abonado)
        const backendFinalRaw = Number(cuenta.monto || 0);
        const courseInscriptionPriceNumber = cuenta.curso_id?.precio_inscripcion || 0;
        const totalPaidNumber = cuenta.saldo || 0;

        // Lógica de descuento: precio final = base - (base * porcentaje)
        const discountPercentage = parseFloat(cuenta.descuento ?? '0') || 0;
        const basePriceNumber = Number(cuenta.monto_original ?? cuenta.monto ?? 0);
        let originalPriceNumber = basePriceNumber;
        let discountAmountNumber = 0;
        let finalPriceNumber = 0;

        if (discountPercentage > 0 && basePriceNumber > 0) {
          discountAmountNumber = Math.round(basePriceNumber * (discountPercentage / 100));
          finalPriceNumber = Math.max(0, basePriceNumber - discountAmountNumber);
        } else if (Number(cuenta.monto_descuento ?? 0) > 0) {
          discountAmountNumber = Number(cuenta.monto_descuento || 0);
          finalPriceNumber = Math.max(0, basePriceNumber - discountAmountNumber);
        } else if (backendFinalRaw > 0) {
          finalPriceNumber = backendFinalRaw;
          discountAmountNumber = Math.max(0, basePriceNumber - finalPriceNumber);
        } else {
          finalPriceNumber = basePriceNumber;
        }

        const hasDiscount = discountPercentage > 0 || discountAmountNumber > 0;
        const pendingBalanceNumber = finalPriceNumber - totalPaidNumber;

        const isInscription = (() => {
          const val = cuenta.es_inscripcion;
          if (typeof val === 'string') {
            return val.trim().toUpperCase() === 'TRUE';
          }
          return !!val;
        })();

        const courseData = {
          id: cuenta.id,
          courseName: cuenta.curso_id?.nombre || 'N/A',
          // Edición del programa (solo si la cuenta tiene una registrada)
          edicion: (cuenta.edicion_programa ?? '') !== '' ? this.formatEdicion(cuenta.edicion_programa) : null,
          isInscription: isInscription,
          studentName: student ? `${student.nombre} ${student.apellido}` : `${cuenta.estudiante_id.nombre} ${cuenta.estudiante_id.apellido}`,
          studentDocumentType: student ? student.tipo_documento : cuenta.estudiante_id.tipo_documento,
          studentDocumentNumber: student ? student.numero_documento : cuenta.estudiante_id.numero_documento,
          coursePrice: this.formatCurrency(finalPriceNumber), // Precio con descuento
          coursePriceNumber: finalPriceNumber, // Valor numérico con descuento
          originalPrice: this.formatCurrency(originalPriceNumber), // Precio original
          hasDiscount: hasDiscount,
          discountPercentage: discountPercentage,
          discountAmount: this.formatCurrency(discountAmountNumber),
          courseInscriptionPriceNumber: courseInscriptionPriceNumber, // Valor numérico inscripción
          courseInscriptionCurrency: cuenta.curso_id?.moneda || null,
          balance: this.formatCurrency(totalPaidNumber), // Total abonado
          balanceNumber: totalPaidNumber, // Valor numérico del total abonado
          pendingBalance: this.formatCurrency(pendingBalanceNumber), // Saldo pendiente
          pendingBalanceNumber: pendingBalanceNumber, // Valor numérico del saldo pendiente
          status: cuenta.estado,
          courseId: cuenta.curso_id?.id,
          date: cuenta.created_at,
          endDate: this.fechaCorta(cuenta.fecha_finalizacion),
        };
        this.registeredCourses.push(courseData);
      });
      // Ordenar para que las inscripciones aparezcan primero
      this.registeredCourses.sort((a: any, b: any) => Number(b.isInscription) - Number(a.isInscription));
    }
  }

  onViewPayments(courseData: any): void {

    const account = this.clientData?.cuentas_cobrar?.find((cuenta: any) =>
      cuenta.id === courseData.id
    );

    if (account) {
      this.selectedAccountData = courseData;
      this.selectedAccountPayments = account.pagos || [];
      this.showPaymentsModal = true;
    } else {
      this.notificationData = {
        title: 'Error',
        message: 'No se encontró la cuenta para mostrar los pagos.',
        type: 'error'
      };
      this.showNotification = true;
    }
  }

  closePaymentsModal(): void {
    this.showPaymentsModal = false;
    this.selectedAccountData = null;
    this.selectedAccountPayments = [];
  }

  printPaymentHistory(): void {
    if (!this.selectedAccountData || !this.selectedAccountPayments) {
      this.notificationData = {
        title: 'Sin datos',
        message: 'No hay datos para imprimir.',
        type: 'warning'
      };
      this.showNotification = true;
      return;
    }
    window.print();
  }

  get totalPaid(): number {
    return this.selectedAccountPayments?.reduce((sum, payment) => {
      if (payment.estado === 'PAGADO') {
        return sum + (payment.valor || 0);
      }
      if (payment.estado === 'DEVOLUCION') {
        return sum - (payment.valor || 0);
      }
      return sum;
    }, 0) || 0;
  }

  get pendingBalance(): number {
    return (this.selectedAccountData?.coursePriceNumber || 0) - this.totalPaid;
  }

  get printDate(): string {
    return new Date().toLocaleDateString('es-CO', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  formatDateForPrint(dateString: string): string {
    if (!dateString) return 'N/A';

    const date = new Date(dateString);
    return date.toLocaleDateString('es-CO', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  formatPaymentMethod(method: string): string {
    if (method === 'CARD') {
      return 'TARJETA';
    }
    if (method === 'BANCOLOMBIA_TRANSFER') {
      return 'TRANSFERENCIA BANCOLOMBIA';
    }
    if (method === 'BANCOLOMBIA_COLLECT') {
      return 'CORRESPONSAL BANCARIO';
    }
    return method;
  }

  showAddCourseFormView(): void {
    this.showAddCourseForm = true;
    this.desbloquear(PaymentRecord.CAMPOS_ESTUDIANTE);
    this.paymentForm.patchValue({
      studentDocumentType: 'TI',
      studentDocumentNumber: '',
      studentFirstName: '',
      studentLastName: '',
      studentGrado: '',
      studentGrupo: '',
      studentSchool: '',
      schoolSearchTerm: '',
      selectedCourse: '',
      selectedEdicion: '',
      coursePrice: '',
      courseInscriptionPrice: ''
    });
    this.filteredSchools = [];
    this.isSchoolSelected = false;
    this.availableEditions = [];
    this.selectedColegioCurso = null;
    this.irAFormularioEstudiante();
  }

  /** Lleva la vista al formulario del estudiante y deja el cursor en su número de documento. */
  private irAFormularioEstudiante(): void {
    this.cdRef.detectChanges();
    if (typeof document === 'undefined') return;
    setTimeout(() => {
      document.getElementById('pr-estudiante')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      (document.getElementById('studentDocumentNumber') as HTMLInputElement | null)?.focus({ preventScroll: true });
    }, 120);
  }

  backToTableView(): void {
    this.showAddCourseForm = false;
  }

  // ---- Ayudas solo de presentación (rediseño); no cambian datos ni cálculos de pago ----
  private readonly coloresAvatar = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];

  colorAvatar(indice: number): string {
    return this.coloresAvatar[indice % this.coloresAvatar.length];
  }

  /** Mismo color para todas las tarjetas de un mismo estudiante. */
  colorEstudiante(nombre: string | null | undefined): string {
    const nombres = Array.from(new Set((this.registeredCourses || []).map((c: any) => c.studentName)));
    const i = nombres.indexOf(nombre);
    return this.colorAvatar(i >= 0 ? i : 0);
  }

  iniciales(nombre: string | null | undefined): string {
    const partes = (nombre || '').trim().split(/\s+/).filter(Boolean);
    return ((partes[0]?.charAt(0) || '') + (partes[1]?.charAt(0) || '')).toUpperCase();
  }

  /** 'YYYY-MM-DD' → 'DD/MM/YYYY' sin desfase de zona horaria. */
  fechaCorta(fecha: string | null | undefined): string {
    const [y, m, d] = String(fecha || '').slice(0, 10).split('-');
    return y && m && d ? `${d}/${m}/${y}` : '';
  }

  /** Porcentaje pagado de un programa, para la barra de avance. */
  porcentajePagado(curso: any): number {
    const valor = Number(curso?.coursePriceNumber) || 0;
    const pagado = Number(curso?.balanceNumber) || 0;
    if (valor <= 0) return pagado > 0 ? 100 : 0;
    return Math.max(0, Math.min(100, Math.round((pagado / valor) * 100)));
  }

  get nombreProgramaSeleccionado(): string {
    const id = this.paymentForm?.get('selectedCourse')?.value;
    if (!id) return '';
    return this.availableCourses.find(c => c.id === id)?.nombre || '';
  }

  /** «Consultar mis pagos»: lleva al campo del documento del acudiente. */
  irADocumento(): void {
    if (typeof document === 'undefined') return;
    const campo = document.getElementById('guardianDocumentNumber') as HTMLInputElement | null;
    document.getElementById('pr-documento')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    campo?.focus({ preventScroll: true });
  }

  /** «Continuar»: al salir del campo se hace la búsqueda de siempre; aquí solo se desplaza al siguiente bloque. */
  irASiguientePaso(): void {
    const tipo = this.paymentForm.get('guardianDocumentType');
    const num = this.paymentForm.get('guardianDocumentNumber');
    if (!tipo?.valid || !num?.valid) { tipo?.markAsTouched(); num?.markAsTouched(); return; }
    // Si la consulta está en curso, al terminar se muestra el resultado
    if (this.isSearchingClient) return;
    this.mostrarResultadoConsulta();
  }

  private capitalizeText(text: string): string {
    if (!text) return '';
    return text.toLowerCase().split(' ').map(word => {
      if (word.length === 0) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join(' ');
  }

  onlyNumbers(event: KeyboardEvent): void {
    const charCode = event.which ? event.which : event.keyCode;
    // Allow: backspace, delete, tab, escape, enter
    if ([46, 8, 9, 27, 13].indexOf(charCode) !== -1 ||
      (charCode === 65 && event.ctrlKey === true) ||
      (charCode === 67 && event.ctrlKey === true) ||
      (charCode === 86 && event.ctrlKey === true) ||
      (charCode === 88 && event.ctrlKey === true)) {
      return;
    }
    if ((charCode < 48 || charCode > 57)) {
      event.preventDefault();
    }
  }

  loadCourses(): void {
    this.isLoadingCourses = true;
    this.courseService.searchCourse(undefined, true).subscribe({
      next: (response) => {
        if (response.data) {
          // Ordenar los cursos alfabéticamente por nombre
          this.courses = response.data.sort((a, b) =>
            a.nombre.toLowerCase().localeCompare(b.nombre.toLowerCase())
          );
          this.courses.forEach((course, index) => {
            if (course.colegios_cursos && course.colegios_cursos.length > 0) {
              course.colegios_cursos.forEach((cc, ccIndex) => {
              });
            }
          });
          this.updateAvailableCourses();
        }
        this.isLoadingCourses = false;
      },
      error: (error) => {
        this.showServerErrorNotification('Error al cargar los programas.');
        this.isLoadingCourses = false;
      }
    });
  }

  private updateAvailableCourses(): void {
    const schoolId: string | null = this.paymentForm?.get('studentSchool')?.value || null;
    if (!schoolId) {
      this.availableCourses = [];
      return;
    }
    this.availableCourses = this.courses.filter(course => this.getSchoolSpecificPrice(course, schoolId) !== null);
  }


  abrirPanelColegio(): void {
    this.panelColegio = true;
    this.textoColegio = '';
    this.filteredSchools = [];
    this.isLoadingSchools = false;
    this.cdRef.detectChanges();
    // Foco de inmediato (dentro del mismo toque/clic, así el celular abre el teclado) y otra vez al
    // soltar el clic, para poder escribir el colegio sin tocar el campo de búsqueda
    this.schoolSearchInputRef?.nativeElement?.focus();
    const enfocar = () => { if (this.panelColegio) this.schoolSearchInputRef?.nativeElement?.focus(); };
    document.addEventListener('mouseup', () => setTimeout(enfocar), { once: true });
    setTimeout(enfocar, 30);
  }

  cerrarPanelColegio(): void {
    this.panelColegio = false;
    this.paymentForm.get('studentSchool')?.markAsTouched();
  }

  buscarEnPanelColegio(event: Event): void {
    this.textoColegio = ((event.target as HTMLInputElement).value || '').toString();
    const texto = this.textoColegio.trim();
    if (texto.length < 2) {
      this.filteredSchools = [];
      this.isLoadingSchools = false;
      return;
    }
    this.searchSchools(texto);
  }

  elegirColegio(school: School): void {
    this.panelColegio = false;
    this.selectSchool(school);
  }

  onSchoolSearch(event: any): void {
    const searchTerm = (event.target.value || '').toString();
    this.paymentForm.get('schoolSearchTerm')?.setValue(searchTerm);
    this.isSchoolSelected = false; // Reset cuando el usuario empieza a escribir

    // Limpiar el valor del colegio seleccionado cuando el usuario empieza a escribir
    this.paymentForm.get('studentSchool')?.setValue('');
    // NO limpiar el grado/grupo al buscar otro colegio

    const trimmed = searchTerm.trim();
    if (!trimmed || trimmed.length < 2) {
      this.filteredSchools = [];
      this.isLoadingSchools = false;
      this.cdRef.detectChanges();
      return;
    }

    // Buscar inmediatamente para evitar demoras por throttling de timers en móviles
    this.searchSchools(trimmed);
  }

  searchSchools(searchTerm: string): void {
    this.isLoadingSchools = true;
    this.cdRef.detectChanges();
    this.schoolService.searchSchool(searchTerm, 1, 15).subscribe({
      next: (response) => {
        const data = response.data || [];
        const normalizedTerm = this.normalize(searchTerm);
        const accentMatches = data.filter(s => {
          const name = this.normalize(s.nombre || '');
          const city = this.normalize(s.ciudad || '');
          return name.includes(normalizedTerm) || city.includes(normalizedTerm);
        });

        if (accentMatches.length > 0) {
          this.ngZone.run(() => {
            this.filteredSchools = accentMatches.slice(0, 10);
            this.isLoadingSchools = false;
            this.cdRef.detectChanges();
          });
          return;
        }

        // Fallback: ampliar búsqueda y filtrar localmente sin acentos
        this.schoolService.getAllSchools(1, 100).subscribe({
          next: (allResp) => {
            const all = allResp.data || [];
            this.ngZone.run(() => {
              this.filteredSchools = all.filter(s => {
                const name = this.normalize(s.nombre || '');
                const city = this.normalize(s.ciudad || '');
                return name.includes(normalizedTerm) || city.includes(normalizedTerm);
              }).slice(0, 10);
              this.isLoadingSchools = false;
              this.cdRef.detectChanges();
            });
          },
          error: () => {
            this.ngZone.run(() => {
              this.filteredSchools = [];
              this.isLoadingSchools = false;
              this.cdRef.detectChanges();
            });
          }
        });
      },
      error: (error) => {
        this.ngZone.run(() => {
          this.showServerErrorNotification('Error al buscar colegios.');
          this.filteredSchools = [];
          this.isLoadingSchools = false;
          this.cdRef.detectChanges();
        });
      }
    });
  }

  private normalize(value: string): string {
    return (value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  selectSchool(school: School): void {
    this.paymentForm.get('studentSchool')?.setValue(school.id);
    this.paymentForm.get('schoolSearchTerm')?.setValue(school.nombre);
    // NO limpiar el grado al cambiar de colegio
    this.filteredSchools = [];
    this.isSchoolSelected = true;
    this.cdRef.detectChanges();
    // Al seleccionar colegio, cerrar el teclado del input de búsqueda en móvil
    try {
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
        active.blur();
      }
    } catch (e) {
      // Ignorar errores de acceso al DOM
    }
    // Validar precio y ediciones del programa seleccionado con el colegio recién seleccionado
    const selectedCourseId = this.paymentForm.get('selectedCourse')?.value;
    this.updateAvailableCourses();
    if (selectedCourseId) {
      if (!this.availableCourses.some(c => c.id === selectedCourseId)) {
        this.resetCourseSelection();
        return;
      }
      // Reutilizar la lógica de onCourseChange, que ya resuelve precio(s) y ediciones disponibles
      this.onCourseChange(selectedCourseId);
    }
  }

  clearSchoolSearch(): void {
    this.paymentForm.get('schoolSearchTerm')?.setValue('');
    this.filteredSchools = [];
    this.isSchoolSelected = false;
    this.paymentForm.get('studentSchool')?.setValue('');
    // NO limpiar el grado al limpiar el colegio
    // Al limpiar el colegio, reiniciar también la selección de programa y sus precios
    this.resetCourseSelection();
    this.updateAvailableCourses();
    this.cdRef.detectChanges();
  }

  onOpenProgramChange(event: any): void {
    const checked = !!event.target.checked;

    // Si se intenta marcar el check, mostrar confirmación
    if (checked) {
      this.showOpenProgramConfirmation();
      // Restablecer el valor del check temporalmente
      this.paymentForm.get('isOpenProgram')?.setValue(false);
      return;
    }

    // Si se desmarca, proceder normalmente
    this.processOpenProgramChange(false);
  }

  private showOpenProgramConfirmation(): void {
    this.notificationData = {
      type: 'warning',
      title: 'Atención',
      message: '¿Su asesor de Programa le informó que va a contratar un PROGRAMA INDEPENDIENTE?',
      hideDefaultButton: true,
      onClose: () => {
        // No hacer nada, solo cerrar
      }
    };
    this.showNotification = true;

    // Crear botones personalizados para Sí/No
    setTimeout(() => {
      const modal = document.querySelector('.modal-content');
      if (modal) {
        const sections = modal.querySelectorAll('.px-6.pb-6');
        const footer = sections.length > 1 ? sections[sections.length - 1] as HTMLElement : null;
        if (footer) {
          // Limpiar el botón existente
          footer.innerHTML = '';

          // Crear contenedor para botones
          const buttonContainer = document.createElement('div');
          buttonContainer.className = 'flex gap-3';

          // Botón NO
          const noButton = document.createElement('button');
          noButton.textContent = 'NO';
          noButton.className = 'flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-gray-200 rounded-lg hover:bg-gray-300 transition-colors duration-200';
          noButton.onclick = () => {
            this.onNotificationClose();
          };

          // Botón SÍ
          const yesButton = document.createElement('button');
          yesButton.textContent = 'SI';
          yesButton.className = 'flex-1 px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 transition-colors duration-200';
          yesButton.onclick = () => {
            this.onNotificationClose();
            this.processOpenProgramChange(true);
          };

          buttonContainer.appendChild(noButton);
          buttonContainer.appendChild(yesButton);
          footer.appendChild(buttonContainer);
        }
      }
    }, 100);
  }

  private processOpenProgramChange(checked: boolean): void {
    this.paymentForm.get('isOpenProgram')?.setValue(checked);
    const indCtrl = this.paymentForm.get('independentInstitution');
    if (checked) {
      this.paymentForm.get('studentSchool')?.setValue(this.openProgramSchoolId);
      // NO limpiar el grado al cambiar a programa abierto
      this.paymentForm.get('studentSchool')?.updateValueAndValidity();
      this.paymentForm.get('schoolSearchTerm')?.setValue('');
      this.filteredSchools = [];
      this.isSchoolSelected = true;
      this.updateSelectedCoursePriceIfAny();

    } else {
      this.paymentForm.get('independentInstitution')?.setValue('');
      this.clearSchoolSearch();
    }
    this.updateAvailableCourses();
  }

  onCourseChange(courseId: string): void {
    if (courseId) {
      // Bloquear selección si no está permitido seleccionar el curso
      if (!this.canSelectCourse()) {
        this.notificationData = {
          title: 'Información del Estudiante incompleta',
          message: 'Debe diligenciar completamente la Información del Estudiante antes de seleccionar un programa.',
          type: 'warning'
        };
        this.showNotification = true;
        this.resetCourseSelection();
        return;
      }

      // Segundo / tercer hermano: el requisito se revisa por edición cuando se conoce la edición elegida
      // (ver cumpleRequisitoHermano en applySelectedColegioCurso)

      const selectedCourse = this.courses.find(course => course.id === courseId);
      if (selectedCourse) {
        // Actualizar imagen del curso seleccionado si existe
        this.selectedCourseImageUrl = selectedCourse.img_url || null;

        // Buscar TODAS las ediciones (colegios_cursos) de este programa para el colegio seleccionado
        const schoolId: string | null = this.paymentForm.get('studentSchool')?.value || null;
        this.availableEditions = this.getMatchingColegioCursos(selectedCourse, schoolId);
        this.paymentForm.get('selectedEdicion')?.setValue('');

        if (this.availableEditions.length > 1) {
          // Hay varias ediciones: esperar a que el usuario elija una antes de calcular el precio
          this.selectedColegioCurso = null;
          this.paymentForm.get('selectedEdicion')?.setValidators([Validators.required]);
          this.paymentForm.get('selectedEdicion')?.updateValueAndValidity();
          this.paymentForm.patchValue({ coursePrice: '', courseInscriptionPrice: '' });
          this.hasInscription = false;
        } else {
          this.paymentForm.get('selectedEdicion')?.clearValidators();
          this.paymentForm.get('selectedEdicion')?.updateValueAndValidity();
          const onlyMatch = this.availableEditions[0] || null;
          this.applySelectedColegioCurso(selectedCourse, onlyMatch);
        }
      }
    } else {
      this.resetCourseSelection();
    }
  }

  // Selección explícita de la edición del programa cuando hay más de una disponible
  onEdicionChange(colegioCursoId: string): void {
    const courseId = this.paymentForm.get('selectedCourse')?.value;
    const selectedCourse = this.courses.find(course => course.id === courseId);
    if (!selectedCourse) return;

    const match = this.availableEditions.find((cc: any) => String(cc?.id) === String(colegioCursoId)) || null;
    this.applySelectedColegioCurso(selectedCourse, match);
  }

  // Obtiene todas las coincidencias de colegios_cursos de un programa para un colegio (una por cada edición)
  private getMatchingColegioCursos(course: Course, schoolId: string | null): any[] {
    if (!course || !Array.isArray((course as any).colegios_cursos) || !schoolId) return [];
    const hoy = this.hoyColombia();
    return (course as any).colegios_cursos.filter((cc: any) => {
      const ccSchoolId = typeof cc?.colegio_id === 'string' ? cc.colegio_id : cc?.colegio_id?.id;
      if (!ccSchoolId || ccSchoolId !== schoolId) return false;
      // Solo ediciones vigentes: si su fecha de finalización ya pasó, no se ofrece para inscribir
      const fin = String(cc?.fecha_finalizacion || '').slice(0, 10);
      return !(/^\d{4}-\d{2}-\d{2}$/.test(fin) && fin < hoy);
    });
  }

  // Resuelve la edición (colegio_curso) efectivamente seleccionada a partir de los valores
  // ACTUALES del formulario, en lugar de depender de una propiedad de estado que podría
  // haber quedado desactualizada. Se usa tanto para validar duplicados como al enviar la cuenta.
  private getSelectedColegioCurso(): any | null {
    const courseId = this.paymentForm.get('selectedCourse')?.value;
    const schoolId = this.paymentForm.get('studentSchool')?.value;
    if (!courseId) return null;

    const course = this.courses.find(c => c.id === courseId);
    if (!course) return null;

    const matches = this.getMatchingColegioCursos(course, schoolId);
    if (matches.length === 0) return null;
    if (matches.length === 1) return matches[0];

    const selectedEdicionId = this.paymentForm.get('selectedEdicion')?.value;
    return matches.find((cc: any) => String(cc?.id) === String(selectedEdicionId)) || null;
  }

  // Formatea el número de edición para mostrarlo junto al programa
  formatEdicion(edicion: any): string {
    return textoEdicion(edicion);
  }

  // Aplica el precio, la inscripción y la imagen a partir de una edición (colegio_curso) específica ya resuelta
  private applySelectedColegioCurso(selectedCourse: Course, match: any | null): void {
    if (!this.cumpleRequisitoHermano(selectedCourse.id, match)) {
      this.resetCourseSelection();
      return;
    }
    this.selectedColegioCurso = match;
    this.selectedCourseImageUrl = selectedCourse.img_url || null;

    let inscriptionNumber: number = 0;
    let courseCurrency: string | null = null;
    let coursePrice: number = 0;

    if (match) {
      // Obtener precio del curso (especial o regular)
      if (match.tiene_precio_especial === "TRUE" && match.precio_especial) {
        coursePrice = Number(match.precio_especial) || 0;
      } else {
        coursePrice = Number(match.precio_curso) || 0;
      }

      // Obtener precio de inscripción y moneda
      inscriptionNumber = Number(match.precio_inscripcion) || 0;
      courseCurrency = match.moneda || null;
    }

    // Si no se encontró en colegios_cursos, usar valores del curso principal como fallback
    if (coursePrice === 0) {
      coursePrice = Number((selectedCourse as any).precio) || 0;
    }
    if (inscriptionNumber === 0 && courseCurrency === null) {
      const inscriptionRaw: any = (selectedCourse as any).precio_inscripcion;
      inscriptionNumber = Number(inscriptionRaw) || 0;
      courseCurrency = selectedCourse.moneda;
    }

    // Determinar si el curso usa EUR o USD basándose en el atributo moneda
    this.isEuroCourse = courseCurrency === 'EUR';

    // Formatear precios
    const formattedPrice = coursePrice > 0 ? this.formatCurrency(coursePrice) : '';
    const inscriptionFormatted = inscriptionNumber > 0
      ? `${courseCurrency || 'COP'} ${new Intl.NumberFormat('es-CO', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
      }).format(inscriptionNumber)}`
      : '';

    this.paymentForm.patchValue({
      coursePrice: formattedPrice,
      courseInscriptionPrice: inscriptionFormatted
    });

    // Si no se encontró el precio específico para el colegio seleccionado, mostrar notificación y ocultar imagen
    if (coursePrice === 0 && this.paymentForm.get('studentSchool')?.value) {
      this.showCourseSchoolNotFoundNotification();
      this.selectedCourseImageUrl = null;
    }

    // Actualizar banderas para mostrar tasa de cambio
    this.hasInscription = inscriptionNumber > 0;
    this.selectedInscriptionAmount = inscriptionNumber;
    this.updateInscriptionConversion();
  }

  // Obtiene el precio del curso específico del colegio seleccionado (si existe)
  private getSchoolSpecificPrice(course: Course, schoolId: string | null): number | null {
    try {
      const match = this.getMatchingColegioCursos(course, schoolId)[0];
      if (!match) return null;
      // Normalizar flag de precio especial: acepta 'TRUE' | true | 1
      const hasSpecial = (() => {
        const val = match?.tiene_precio_especial;
        if (typeof val === 'string') return val.trim().toUpperCase() === 'TRUE';
        if (typeof val === 'boolean') return val === true;
        if (typeof val === 'number') return val === 1;
        return false;
      })();

      // Elegir precio según flag; si no aplica o no existe, usar precio_curso
      const rawSpecial = hasSpecial ? match?.precio_especial : undefined;
      const rawRegular = match?.precio_curso;
      const selectedRaw = rawSpecial ?? rawRegular;
      const num = typeof selectedRaw === 'string' ? parseFloat(selectedRaw) : Number(selectedRaw);
      return isNaN(num) ? null : num;
    } catch {
      return null;
    }
  }

  // Recalcula y actualiza el precio y las ediciones del curso en el formulario si hay curso seleccionado
  private updateSelectedCoursePriceIfAny(): void {
    const selectedCourseId = this.paymentForm.get('selectedCourse')?.value;
    if (!selectedCourseId) return;
    // Reutilizar la lógica de onCourseChange, que ya resuelve precio(s) y ediciones disponibles
    this.onCourseChange(selectedCourseId);
  }

  // Verifica si la sección de Información del Estudiante está diligenciada completamente
  /** Indica si los campos obligatorios de una sección del formulario ya están diligenciados. */
  seccionCompleta(seccion: 'acudiente' | 'estudiante' | 'programa'): boolean {
    const campos: Record<string, string[]> = {
      acudiente: ['guardianDocumentType', 'guardianDocumentNumber', 'guardianFirstName', 'guardianLastName', 'guardianPhoneNumber', 'guardianEmail', 'guardianAddress'],
      estudiante: ['studentDocumentType', 'studentDocumentNumber', 'studentFirstName', 'studentLastName', 'studentSchool', 'studentGrado', 'studentGrupo', 'independentInstitution'],
      programa: ['selectedCourse', 'selectedEdicion']
    };
    return campos[seccion].every(key => {
      const control = this.paymentForm.get(key);
      return !control || control.disabled || control.valid;
    });
  }

  isStudentInfoComplete(): boolean {
    const keys = [
      'studentDocumentType',
      'studentDocumentNumber',
      'studentFirstName',
      'studentLastName',
      'studentGrado',
      'studentSchool'
    ];
    return keys.every(key => {
      const control = this.paymentForm.get(key);
      if (!control) return false;
      const value = control.value;
      const hasValue = typeof value === 'string' ? value.trim().length > 0 : !!value;
      return (control.disabled || control.valid) && hasValue;
    });
  }

  canSelectCourse(): boolean {
    const isOpen = !!this.paymentForm.get('isOpenProgram')?.value;
    if (isOpen) {
      return true;
    }
    return this.isStudentInfoComplete();
  }

  onIndependentInstitutionChange(event: any): void {
    const value = this.capitalizeText((event?.target?.value || '').toString().trim());
    this.paymentForm.get('independentInstitution')?.setValue(value, { emitEvent: false });
  }

  // ===== Will-Go segundo / tercer hermano =====
  private static readonly WG_ESTANDAR = '98e183f7-a568-4992-b1e8-d2f00915a153';
  private static readonly WG_SEGUNDO = '2818d82d-25e3-4396-a964-1ae7bdc60054';
  private static readonly WG_TERCER = 'a218abdb-50e6-4b51-bc51-570e9efdfdc8';

  /**
   * Cada edición es independiente: para inscribir al segundo hermano debe existir una cuenta Will-Go
   * pagada de la MISMA edición (y del mismo colegio, porque la numeración de ediciones es por colegio);
   * para el tercero, una de segundo hermano de esa misma edición. Una cuenta de otra edición no sirve.
   * Si no cumple, muestra el aviso y devuelve false.
   */
  private cumpleRequisitoHermano(courseId: string, colegioCurso: any | null): boolean {
    const C = PaymentRecord;
    const requerido = courseId === C.WG_SEGUNDO ? { id: C.WG_ESTANDAR, nombre: 'Will Go Estandar' }
      : courseId === C.WG_TERCER ? { id: C.WG_SEGUNDO, nombre: 'Will Go (Segundo Hermano)' }
      : null;
    if (!requerido) return true;

    const edicion = colegioCurso?.edicion ?? null;
    const colegio = this.paymentForm.get('studentSchool')?.value || null;
    const cuentas: any[] = this.clientData?.cuentas_cobrar || [];
    const idCurso = (c: any) => c?.curso_id?.id || c?.curso_id;
    const mismaEdicion = (c: any) => {
      if (!this.editionsMatch(c?.edicion_programa ?? null, edicion)) return false;
      const colegioCuenta = c?.estudiante_id?.colegio_id?.id || c?.estudiante_id?.colegio_id || null;
      return !colegio || !colegioCuenta || String(colegioCuenta) === String(colegio);
    };
    const anulada = (c: any) => ['DEVOLUCION', 'FONDOS TRASLADADOS'].includes(String(c?.estado || '').toUpperCase());
    const textoEd = this.formatEdicion(edicion);

    const pendiente = cuentas.some(c => idCurso(c) === courseId && c.estado === 'PENDIENTE' && mismaEdicion(c));
    if (pendiente) {
      this.notificationData = {
        title: 'Cuenta pendiente existente',
        message: `Tiene una cuenta ${courseId === C.WG_SEGUNDO ? 'Will-Go Segundo Hermano' : 'Will-Go Tercer Hermano'} pendiente en la ${textoEd}.`,
        type: 'error'
      };
      this.showNotification = true;
      return false;
    }

    const pagada = cuentas.some(c => idCurso(c) === requerido.id && mismaEdicion(c) && !anulada(c) &&
      Array.isArray(c.pagos) && c.pagos.length > 0);
    if (!pagada) {
      this.notificationData = {
        title: 'Requisito no cumplido',
        message: `Para aplicar a este programa, debe haber comprado y pagado el programa ${requerido.nombre} en la misma edición (${textoEd}). ` +
          'Cada edición es independiente: una cuenta pagada de otra edición no aplica.',
        type: 'error'
      };
      this.showNotification = true;
      return false;
    }
    return true;
  }


  private showCourseSchoolNotFoundNotification(): void {
    this.notificationData = {
      title: 'Programa no encontrado',
      message: 'No se encontró el programa para el colegio. Comuniquese con la persona encargada',
      type: 'error'
    };
    this.showNotification = true;
  }

  private resetCourseSelection(): void {
    this.paymentForm.patchValue({
      selectedCourse: '',
      selectedEdicion: '',
      coursePrice: '',
      courseInscriptionPrice: ''
    });
    // Reiniciar flags y valores asociados al programa
    this.hasInscription = false;
    this.isEuroCourse = false;
    this.selectedInscriptionAmount = 0;
    this.selectedInscriptionConvertedCop = null;
    this.selectedCourseImageUrl = null;
    this.isExchangeRateError = false;
    this.availableEditions = [];
    this.selectedColegioCurso = null;
    // Limpiar estado de validación del control de curso
    const courseControl = this.paymentForm.get('selectedCourse');
    courseControl?.markAsPristine();
    courseControl?.markAsUntouched();
    this.paymentForm.get('selectedEdicion')?.clearValidators();
    this.paymentForm.get('selectedEdicion')?.updateValueAndValidity();
  }

  private formatCurrency(amount: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  }

  private parseCurrencyToNumber(currencyString: string): number {
    return parseFloat(currencyString.replace(/[^\d]/g, ''));
  }

  private updateInscriptionConversion(): void {
    const amount = this.selectedInscriptionAmount;
    if (!amount || amount <= 0) {
      this.selectedInscriptionConvertedCop = null;
      this.isExchangeRateError = false;
      return;
    }
    const rate = this.isEuroCourse ? this.eurToCop : this.usdToCop;
    if (typeof rate === 'number' && rate > 0) {
      this.selectedInscriptionConvertedCop = Math.round(amount * rate);
      this.isExchangeRateError = false;
    } else {
      this.selectedInscriptionConvertedCop = null;
      this.isExchangeRateError = true;
      // Notificar cuando la tasa de conversión no esté disponible para inscripciones en EUR/USD
      if (this.hasInscription) {
        const currency = this.isEuroCourse ? 'EUR' : 'USD';
        const alreadyNotified = this.isEuroCourse ? this.eurRateErrorNotified : this.usdRateErrorNotified;
        if (!alreadyNotified) {
          this.notificationData = {
            title: 'Tasa de conversión no disponible',
            message: `La tasa de conversión de ${currency} a COP no está disponible en este momento. Intente más tarde.`,
            type: 'warning'
          };
          this.showNotification = true;
          if (this.isEuroCourse) {
            this.eurRateErrorNotified = true;
          } else {
            this.usdRateErrorNotified = true;
          }
        }
      }
    }
  }

  goBackToForm(): void {
    this.showConfirmation = false;
    this.cdRef.detectChanges();
  }

  confirmAndSubmit(): void {
    if (!this.aceptaDatos) return;
    if (this.isDuplicateEnrollment()) {
      this.showDuplicateEnrollmentNotification();
      return;
    }

    this.isSubmitting = true;
    this.cdRef.detectChanges();
    const studentDocType = this.paymentForm.get('studentDocumentType')?.value;
    const studentDocNumber = this.paymentForm.get('studentDocumentNumber')?.value;

    this.studentService.searchStudentProtegido(studentDocType, studentDocNumber).subscribe({
      next: (data: any) => {
        const estudiantes: any[] = data?.data?.estudiante || [];
        this.studentId = estudiantes.length > 0 ? (estudiantes[0].id || null) : null;
        // Se revisa de nuevo con los datos más recientes antes de crear la cuenta
        if (estudiantes.length > 0 && this.revisarAcudiente(estudiantes[0])) {
          this.isSubmitting = false;
          this.showConfirmation = false;
          this.mostrarBloqueoAcudiente();
          return;
        }
        this.proceedWithAccountCreation();
      },
      error: () => {
        this.studentId = null;
        this.proceedWithAccountCreation();
      }
    });
  }

  private proceedWithAccountCreation(): void {
    this.createAccountRecord();
    this.showAddCourseForm = false;
    const guardianDocType = this.paymentForm.get('guardianDocumentType')?.value;
    const guardianDocNumber = this.paymentForm.get('guardianDocumentNumber')?.value;
    setTimeout(() => {
      this.searchClientPayment(guardianDocType, guardianDocNumber);
    }, 500);
  }

  createAccountRecord = () => {
    const coursePriceString = this.paymentForm.get('coursePrice')?.value;
    const coursePriceNumber = this.parseCurrencyToNumber(coursePriceString);
    const selectedCourseId = this.paymentForm.get('selectedCourse')?.value;

    const isOpen = !!this.paymentForm.get('isOpenProgram')?.value;
    const currentSchoolId = this.paymentForm.get('studentSchool')?.value;
    if (isOpen && (!currentSchoolId || currentSchoolId.trim() === '')) {
      this.paymentForm.get('studentSchool')?.setValue(this.openProgramSchoolId);
    }

    // Resolver el colegio_curso EXACTO (colegio + edición) que el usuario seleccionó,
    // en lugar de enviar el array completo de colegios_cursos del programa (todas las
    // ediciones y colegios), que hacía llegar al backend una edición distinta a la elegida.
    const selectedColegioCurso = this.getSelectedColegioCurso();
    const colegiosCursos = selectedColegioCurso ? [selectedColegioCurso] : [];

    // Obtener el precio de inscripción y moneda desde el colegio_curso ya resuelto
    let inscriptionNumber: number = 0;
    let inscriptionCurrency: string = 'USD'; // Por defecto USD

    if (selectedColegioCurso) {
      inscriptionNumber = selectedColegioCurso.precio_inscripcion || 0;
      inscriptionCurrency = selectedColegioCurso.moneda || 'USD';
    }

    // Convertir inscripción a COP usando la tasa correspondiente según la moneda
    let inscriptionConvertedCop: number = 0;
    if (inscriptionNumber && inscriptionNumber > 0) {
      const rate = inscriptionCurrency === 'EUR' ? this.eurToCop : this.usdToCop;
      // Si aún no se cargó la tasa, mantener valor 0 para evitar NaN
      inscriptionConvertedCop = rate ? Math.round(inscriptionNumber * rate) : 0;
    }
    const paymentForm = {
      cliente: {
        tipo_documento: this.paymentForm.get('guardianDocumentType')?.value,
        numero_documento: this.paymentForm.get('guardianDocumentNumber')?.value,
        nombre: this.paymentForm.get('guardianFirstName')?.value,
        apellido: this.paymentForm.get('guardianLastName')?.value,
        celular: this.paymentForm.get('guardianPhoneNumber')?.value,
        email: this.paymentForm.get('guardianEmail')?.value,
        direccion: this.paymentForm.get('guardianAddress')?.value,
      },
      estudiante: {
        id: this.studentId,
        tipo_documento: this.paymentForm.get('studentDocumentType')?.value,
        numero_documento: this.paymentForm.get('studentDocumentNumber')?.value,
        nombre: this.paymentForm.get('studentFirstName')?.value,
        apellido: this.paymentForm.get('studentLastName')?.value,
        grado: this.getCombinedGrado(),
        colegio: isOpen ? this.openProgramSchoolId : this.paymentForm.get('studentSchool')?.value,
        colegio_independiente: this.paymentForm.get('independentInstitution')?.value,
      },
      curso_id: selectedCourseId,
      colegios_cursos: colegiosCursos,
      // Edición específica del programa elegida (si el programa tiene varias ediciones)
      edicion_programa: selectedColegioCurso?.edicion ?? null,
      precio: coursePriceNumber,
      // Enviar la inscripción ya convertida a COP
      precio_inscripcion: inscriptionConvertedCop,

      estado: 'PENDIENTE',
      fecha_creacion: new Date().toLocaleString('sv-SE', { timeZone: 'America/Bogota' })
    };
    this.accountReceivableService.createAccountRecord(paymentForm).subscribe({
      next: (response: any) => {
        // El flow responde 200 aunque falle (p. ej. documento de estudiante repetido): se revisa el cuerpo
        const fallo = errorDeFlujo(response);
        if (fallo) {
          this.isSubmitting = false;
          this.showConfirmation = false;
          this.showServerErrorNotification(fallo);
          this.cdRef.detectChanges();
          return;
        }
        // Verificar si la respuesta tiene status ERROR
        if (response && response.status === 'ERROR') {
          this.isSubmitting = false;
          this.showConfirmation = false;

          // Mostrar notificación de error específica del servidor
          this.showServerErrorNotification(response.message || response.data);
          this.cdRef.detectChanges();
          return;
        }

        // Si no hay error, proceder normalmente
        this.guardarAutorizacionDatos(this.paymentForm.get('guardianDocumentType')?.value, this.paymentForm.get('guardianDocumentNumber')?.value);
        this.isSubmitting = false;
        this.showConfirmation = false;
        this.cdRef.detectChanges();
        // Mostrar notificación de éxito
        this.showSuccessNotification();
        // Buscar nuevamente para actualizar la tabla de cuentas por cobrar
        this.searchClientIfReady();
      },
      error: (error) => {
        this.isSubmitting = false;
        this.showConfirmation = false;
        this.showErrorNotification();
        this.cdRef.detectChanges();
      }
    })
  }

  /** Deja constancia en el cliente de la autorización de datos aceptada (no bloquea el registro si falla). */
  private guardarAutorizacionDatos(tipo: string, numero: string): void {
    if (!this.aceptaDatos || !tipo || !numero) return;
    this.accountReceivableService.registrarAutorizacionDatos(tipo, numero, POLITICA_DATOS.version).subscribe({
      error: () => console.warn('No se pudo guardar la autorización de datos')
    });
  }

  showSuccessNotification(type: 'course' | 'payment' = 'course') {
    if (type === 'payment') {
      this.notificationData = {
        type: 'success',
        title: 'Pago exitoso',
        message: 'El pago se ha procesado correctamente.',
        duration: 5000
      };
    } else {
      this.notificationData = {
        type: 'success',
        title: 'Programa registrado con éxito',
        message: 'El programa ha sido registrado exitosamente. Puedes dirigirte a la tabla de Programas Registrados y realizar el pago.',
        duration: 5000
      };
    }
    this.showNotification = true;
  }

  showErrorNotification(type: 'course' | 'payment' = 'course') {
    if (type === 'payment') {
      this.notificationData = {
        type: 'error',
        title: 'Error en el pago',
        message: 'Hubo un problema al procesar el pago.',
        duration: 5000
      };
    } else {
      this.notificationData = {
        type: 'error',
        title: 'Error al registrar programa',
        message: 'No se pudo registrar el programa. Por favor, inténtalo nuevamente.',
        duration: 5000
      };
    }
    this.showNotification = true;
  }

  /**
   * Indica si el acudiente existe pero le faltan datos obligatorios
   * (nombre, apellido, celular, email o dirección vacíos o nulos).
   */
  private hasIncompleteGuardianData(client: any): boolean {
    if (!client) return false;

    const requiredFields = ['nombre', 'apellido', 'celular', 'email', 'direccion'];
    return requiredFields.some(field => {
      const value = client[field];
      return value === null || value === undefined || String(value).trim() === '';
    });
  }

  /**
   * Notifica que el acudiente tiene información incompleta y no puede continuar.
   */
  private showIncompleteGuardianNotification(): void {
    this.notificationData = {
      type: 'warning',
      title: 'Información del acudiente incompleta',
      message: 'Comuníquese con el administrador para actualizar la información del acudiente y continuar con el pago o el registro de un programa.',
      duration: 8000
    };
    this.showNotification = true;
    this.cdRef.detectChanges();
  }

  showServerErrorNotification(errorMessage: string) {
    this.notificationData = {
      type: 'error',
      title: 'Error del servidor',
      message: errorMessage || 'Ha ocurrido un error en el servidor. Por favor, inténtalo nuevamente.',
      duration: 7000
    };
    this.showNotification = true;
  }

  onNotificationClose() {
    this.showNotification = false;
    this.notificationData = null;
    this.cdRef.detectChanges();
  }

  // Validation method to check for duplicate enrollment
  private isDuplicateEnrollment(): boolean {
    if (!this.clientData?.cuentas_cobrar) {
      return false;
    }

    const selectedCourseId = this.paymentForm.get('selectedCourse')?.value;
    const selectedStudentDoc = this.paymentForm.get('studentDocumentNumber')?.value;
    const currentYear = new Date().getFullYear();

    // Edición del programa que se está seleccionando actualmente (null si no aplica)
    const selectedEdicion = this.getSelectedColegioCurso()?.edicion ?? null;

    // Check if there's already an account for the same course, edition, school, and student in the current year
    return this.clientData.cuentas_cobrar.some((cuenta: any) => {
      // Check course ID (cuenta.curso_id is an object with id property)
      const accountCourseId = cuenta.curso_id?.id || cuenta.curso_id;
      if (accountCourseId !== selectedCourseId) {
        return false;
      }

      // Si la edición es diferente, no se considera el mismo programa: se permite el registro
      const accountEdicion = cuenta.edicion_programa ?? null;
      if (!this.editionsMatch(accountEdicion, selectedEdicion)) {
        return false;
      }

      // Check if it's the same student (by document number)
      // Mismo estudiante: por id si ya se consultó; si no, por documento (la consulta protegida lo trae oculto)
      const idEstudiante = this.student?.[0]?.id;
      const accountStudentId = cuenta.estudiante_id?.id || cuenta.estudiante_id;
      const accountStudentDoc = String(cuenta.estudiante_id?.numero_documento ?? '').trim();
      const docSeleccionado = String(selectedStudentDoc ?? '').trim();
      const mismoEstudiante = idEstudiante && accountStudentId
        ? String(accountStudentId) === String(idEstudiante)
        : (accountStudentDoc === docSeleccionado || (this.esOculto(accountStudentDoc) && accountStudentDoc === this.ocultarDocumento(docSeleccionado)));
      if (!mismoEstudiante) {
        return false;
      }

      // Cuentas archivadas (edición terminada), devueltas o con fondos trasladados no impiden una nueva inscripción
      if (cuenta.fecha_archivado || ['DEVOLUCION', 'FONDOS TRASLADADOS'].includes(String(cuenta.estado || '').toUpperCase())) {
        return false;
      }

      // Check if it's from the current year
      // Try different possible date fields
      const possibleDates = [
        cuenta.created_at,
        cuenta.fecha_creacion,
        cuenta.date_created,
        cuenta.fecha_finalizacion
      ];

      let accountYear = null;

      for (const dateField of possibleDates) {
        if (dateField) {
          try {
            const accountDate = new Date(dateField);
            if (!isNaN(accountDate.getTime())) {
              accountYear = accountDate.getFullYear();
              break;
            }
          } catch (e) {
            continue;
          }
        }
      }

      // If we couldn't parse any date, consider it a duplicate for safety
      if (accountYear === null || isNaN(accountYear)) {
        return true;
      }

      return accountYear === currentYear;
    });
  }

  // Compara dos valores de edición tratando null/undefined/'' como equivalentes ("sin edición")
  private editionsMatch(a: any, b: any): boolean {
    const normalize = (val: any): string => (val === null || val === undefined || val === '') ? '' : String(val).trim();
    return normalize(a) === normalize(b);
  }

  // Show notification for duplicate enrollment
  private showDuplicateEnrollmentNotification(): void {
    const estudiante = `${this.paymentForm.get('studentFirstName')?.value || ''} ${this.paymentForm.get('studentLastName')?.value || ''}`.replace(/\s+/g, ' ').trim();
    const programa = this.nombreProgramaSeleccionado;
    this.notificationData = {
      title: 'Estudiante ya inscrito en este programa',
      message: `El estudiante${estudiante ? ' ' + estudiante : ''} ya se encuentra inscrito en ${programa ? 'el programa ' + programa : 'este programa'}. ` +
        'No es posible registrarlo nuevamente en el mismo programa. Puede consultar su estado en «Programas registrados».',
      type: 'error'
    };
    this.showNotification = true;
  }

  showPagoVarias = false;

  /** Cuentas con saldo pendiente: con dos o más se ofrece pagarlas en un solo pago. */
  get cuentasPendientes(): number {
    return (this.registeredCourses || []).filter((c: any) => c.status === 'PENDIENTE' && Number(c.pendingBalanceNumber) > 0).length;
  }

  onPayCourse(courseData: any): void {
    // Buscar la cuenta original por ID para validar si tiene inscripción pendiente
    const account = this.clientData?.cuentas_cobrar?.find((cuenta: any) => cuenta.id === courseData.id);
    if (account) {
      this.selectedAccountReceivable = account as AccountReceivable;
      let hasPendingInscription = false;
      // Caso 1: la inscripción viene expandida en id_inscripcion
      if (account.id_inscripcion && typeof account.id_inscripcion === 'object') {
        hasPendingInscription = (account.id_inscripcion.estado === 'PENDIENTE');
      } else {
        // Caso 2: buscar una cuenta marcada como inscripción para el mismo curso y estudiante
        const pendingInscription = (this.clientData?.cuentas_cobrar || []).find((c: any) =>
          (c.es_inscripcion === 'TRUE') &&
          (c.estado === 'PENDIENTE') &&
          ((c.curso_id?.id || c.curso_id) === (account.curso_id?.id || account.curso_id)) &&
          ((c.estudiante_id?.id || c.estudiante_id) === (account.estudiante_id?.id || account.estudiante_id))
        );
        hasPendingInscription = !!pendingInscription;
      }

      // Si la cuenta actual no es de inscripción y tiene inscripción pendiente, bloquear y avisar
      if (hasPendingInscription && account.es_inscripcion !== 'TRUE') {
        this.notificationData = {
          type: 'error',
          title: 'Inscripción pendiente',
          message: 'Para poder realizar el pago del programa, debe primero pagar la Inscripción',
          duration: 6000
        };
        this.showNotification = true;
        return;
      }
    }

    const coursePrice = courseData.coursePriceNumber || 0;
    const balance = this.parseCurrencyToNumber(courseData.balance) || 0;
    this.totalAmountToPay = coursePrice - balance;
    // El monto queda libre: el acudiente escribe cuánto paga o usa «Pagar el saldo»
    this.editablePaymentAmount = 0;

    // Configurar los datos del modal con toda la información necesaria
    this.paymentModalData = {
      ...courseData,
      clientName: `${this.clientData?.nombre || ''} ${this.clientData?.apellido || ''}`.trim(),
      clientDocumentType: this.paymentForm.get('guardianDocumentType')?.value,
      clientDocumentNumber: this.paymentForm.get('guardianDocumentNumber')?.value,
      clientEmail: this.clientData?.email || this.paymentForm.get('guardianEmail')?.value,
      clientPhone: this.clientData?.celular || this.paymentForm.get('guardianPhoneNumber')?.value,
      // Información del estudiante
      // Datos del estudiante de la cuenta (no del formulario, que puede estar vacío)
      studentName: courseData.studentName,
      studentDocumentType: courseData.studentDocumentType,
      studentDocumentNumber: courseData.studentDocumentNumber
    };

    this.showPaymentModal = true;
  }

  closePaymentModal(): void {
    this.showPaymentModal = false;
    this.paymentModalData = null;
    this.totalAmountToPay = 0;
    this.editablePaymentAmount = 0;
    this.selectedAccountReceivable = null;
  }

  openDiscountModal(course: any): void {
    if (course.hasDiscount) {
      this.selectedDiscountCourse = course;
      this.showDiscountModal = true;
    }
  }

  closeDiscountModal(): void {
    this.showDiscountModal = false;
    this.selectedDiscountCourse = null;
  }

  onPaymentAmountChange(event: any): void {
    let inputValue = event.target.value.replace(/[^0-9]/g, '');

    if (inputValue === '') {
      this.editablePaymentAmount = 0;
      event.target.value = '';
      return;
    }

    const numericValue = parseInt(inputValue) || 0;
    this.editablePaymentAmount = Math.min(numericValue, this.totalAmountToPay);
    event.target.value = this.getFormattedPaymentAmount();
  }

  /** Mínimo a pagar: $100.000, o el saldo completo si es menor. */
  get pagoMinimo(): number {
    return minimoDePago(this.totalAmountToPay);
  }

  get montoValido(): boolean {
    return this.editablePaymentAmount >= this.pagoMinimo && this.editablePaymentAmount > 0 && this.editablePaymentAmount <= this.totalAmountToPay;
  }

  pagarSaldo(): void {
    this.editablePaymentAmount = this.totalAmountToPay;
  }

  formatNumberWithCommas(value: number): string {
    return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  getFormattedPaymentAmount(): string {
    if (this.editablePaymentAmount === 0) {
      return '';
    }
    return 'COP   ' + this.formatNumberWithCommas(this.editablePaymentAmount);
  }

  // Función para generar referencia única usando el ID de la cuenta de cobro
  private generatePaymentReference(accountReceivableId: string): string {
    // Fecha de hoy en formato DDMMYYYY
    const hoy = new Date();
    const dia = String(hoy.getDate()).padStart(2, '0');
    const mes = String(hoy.getMonth() + 1).padStart(2, '0');
    const año = hoy.getFullYear();
    const fecha = `${dia}${mes}${año}`;

    // Generar 4 números aleatorios
    const numerosAleatorios = Math.floor(1000 + Math.random() * 9000);

    // Crear la referencia final: id_cuenta_cobrar-fecha-numeros_aleatorios
    const reference = `${accountReceivableId}-${fecha}-${numerosAleatorios}`;
    return reference;
  }

  async confirmPayment(): Promise<void> {
    if (!this.montoValido) return;
    const reference = this.generatePaymentReference(this.paymentModalData?.id);
    const amountInCents = this.editablePaymentAmount * 100;

    const selectedAccount: any = this.selectedAccountReceivable || ({ id: this.paymentModalData?.id } as AccountReceivable);
    const email =
      selectedAccount?.email ||
      this.clientData?.email ||
      this.paymentModalData?.clientEmail ||
      this.paymentForm?.get('guardianEmail')?.value ||
      null;
    const clienteNombre = this.clientData?.nombre || (this.paymentModalData as any)?.clientName?.split(' ')?.[0] || null;
    const clienteApellido = this.clientData?.apellido || null;
    const fechaActual = new Date().toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' });

    this.paymentService.recordatorioPago({
      cuentas_cobrar: [selectedAccount],
      email,
      cliente_nombre: clienteNombre,
      cliente_apellido: clienteApellido,
      fecha_actual: fechaActual,
      reference,
      amount: this.editablePaymentAmount,
      amount_in_cents: amountInCents,
      monto_pago: this.editablePaymentAmount,
    }).subscribe({ next: () => {}, error: () => {} });

    const signature = await this.generateIntegrity(reference, amountInCents, 'COP', this.wompiConfig.integrityKey);
    const checkout = new (window as any).WidgetCheckout({
      currency: 'COP',
      amountInCents: amountInCents,
      reference: reference,
      publicKey: this.wompiConfig.publicKey,
      signature: { integrity: signature },
      redirectUrl: this.wompiConfig.redirectUrl,
      // Los datos que llegan ocultos con *** no se envían: el acudiente los diligencia en Wompi
      customerData: datosClienteWompi({
        email: this.paymentModalData?.clientEmail,
        fullName: this.paymentModalData?.clientName,
        phoneNumber: this.paymentModalData?.clientPhone,
        legalId: this.paymentModalData?.clientDocumentNumber,
        legalIdType: this.paymentModalData?.clientDocumentType,
      }),
    });
    checkout.open((result: any) => {
      this.closePaymentModal();
      if (result.transaction && result.transaction.status === 'APPROVED') {
        this.router.navigate(['/payment-status'], {
          queryParams: {
            transaction: result.transaction.id || 'N/A',
            reference: reference,
            status: 'APROBADA',
            course: this.paymentModalData?.courseName || 'N/A',
            amount: this.editablePaymentAmount
          }
        });
      } else {
        this.showErrorNotification('payment');
      }
    });
  }

  async generateIntegrity(reference: string, amountInCents: number, currency: string, secretKey: string): Promise<string> {
    const data = `${reference}${amountInCents}${currency}${secretKey}`;

    try {
      // Usar crypto-js para generar SHA-256
      const hash = CryptoJS.SHA256(data);
      const signature = hash.toString(CryptoJS.enc.Hex);
      return signature;
    } catch (error) {
      throw new Error('Error generando la firma de integridad');
    }
  }

  private loadExchangeRates(): void {
    this.exchangeRateService.getUsdToCop().subscribe({
      next: (rate) => {
        this.usdToCop = rate;
        this.usdRateErrorNotified = false;
        this.isExchangeRateError = false;
      },
      error: () => this.usdToCop = null
    });
    this.exchangeRateService.getEurToCop().subscribe({
      next: (rate) => {
        this.eurToCop = rate;
        this.eurRateErrorNotified = false;
        this.isExchangeRateError = false;
      },
      error: () => this.eurToCop = null
    });
    // Intentar actualizar conversión cuando se tengan tasas
    setTimeout(() => this.updateInscriptionConversion(), 0);
  }

  private loadGrupos(): void {
    this.schoolService.getGroup().subscribe(data => {
      this.grado = data.data;
      // Ordenar primero alfabéticamente, luego numéricamente
      this.grado.sort((a, b) => {
        const grupoA = a.grupo.toString();
        const grupoB = b.grupo.toString();

        // Verificar si son números
        const isNumberA = !isNaN(Number(grupoA));
        const isNumberB = !isNaN(Number(grupoB));

        // Si ambos son letras, ordenar alfabéticamente
        if (!isNumberA && !isNumberB) {
          return grupoA.localeCompare(grupoB);
        }

        // Si uno es letra y otro número, las letras van primero
        if (!isNumberA && isNumberB) {
          return -1;
        }
        if (isNumberA && !isNumberB) {
          return 1;
        }

        // Si ambos son números, ordenar numéricamente
        return Number(grupoA) - Number(grupoB);
      });
    });
  }
}
