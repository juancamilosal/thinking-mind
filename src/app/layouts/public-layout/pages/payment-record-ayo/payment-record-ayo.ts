import { POLITICA_DATOS, TEXTO_AUTORIZACION_DATOS } from '../../../../core/const/PoliticaDatos';
import { Component, OnInit, ViewChild, ElementRef, ChangeDetectorRef, NgZone } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ProgramaAyoService } from '../../../../core/services/programa-ayo.service';
import { PrecioProgramaAyo } from '../../../../core/models/Course';
import { DOCUMENT_TYPE } from '../../../../core/const/DocumentTypeConst';
import { StudentService } from '../../../../core/services/student.service';
import { SchoolService } from '../../../../core/services/school.service';
import { AccountReceivableService, errorDeFlujo } from '../../../../core/services/account-receivable.service';
import { PaymentModel } from '../../../../core/models/AccountReceivable';
import { environment } from '../../../../../environments/environment';
import * as CryptoJS from 'crypto-js';
import { NotificationModalComponent, NotificationData } from '../../../../components/notification-modal/notification-modal';
import {PaymentModalData} from '../../../../core/models/PaymentModalData';

declare var WidgetCheckout: any;

@Component({
    selector: 'app-payment-record-ayo',
    standalone: true,
    imports: [ReactiveFormsModule, CommonModule, RouterModule, NotificationModalComponent],
    templateUrl: './payment-record-ayo.html',
    styleUrls: ['../payment-record/payment-record.css', './payment-record-ayo.css']
})
export class PaymentRecordAyoComponent implements OnInit {
    /** Autorización de tratamiento de datos (Ley 1581 de 2012): obligatoria para registrar el programa. */
    aceptaDatos = false;
    readonly textoAutorizacion = TEXTO_AUTORIZACION_DATOS;
    readonly rutaPolitica = POLITICA_DATOS.ruta;
    paymentForm!: FormGroup;
    isLoading: boolean = false;
    precioPrograma: PrecioProgramaAyo | null = null;
    DOCUMENT_TYPE = DOCUMENT_TYPE;

    // Search flags
    isSearchingClient = false;
    isSearchingStudent = false;
    clientData: any = null;
    studentData: any = null;

    /** Se muestran los formularios/programas solo después de consultar el documento del acudiente. */
    mostrarDatos = false;
    private readonly coloresAvatar = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669'];

    // Confirmation flag
    public showConfirmation: boolean = false;
    public showRegisteredCourses: boolean = false;
    public showAddCourseForm: boolean = false;
    public registeredCourses: any[] = [];

    // Notification
    showNotification: boolean = false;
    notificationData: NotificationData | null = null;

    // Properties for payments modal
    showPaymentsModal = false;
    selectedAccountData: any = null;
    selectedAccountPayments: PaymentModel[] = [];

    // Properties for payment modal
    showPaymentModal = false;
    paymentModalData: PaymentModalData | null = null;
    totalAmountToPay = 0;
    editablePaymentAmount = 0;

    readonly openProgramSchoolId = 'dfdc71c9-20ab-4981-865f-f5e93fa3efc7';
    wompiConfig = environment.wompi;
    grado: any[] = [];
    isSchoolSelected: boolean = false;
    @ViewChild('schoolSearchInput') schoolSearchInput!: ElementRef;

    constructor(
        private formBuilder: FormBuilder,
        private programaAyoService: ProgramaAyoService,
        private programaAYOService: ProgramaAyoService,
        private studentService: StudentService,
        private schoolService: SchoolService,
        private accountReceivableService: AccountReceivableService,
        private cdRef: ChangeDetectorRef,
        private ngZone: NgZone
    ) { }

    ngOnInit(): void {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('app_context', 'ayo');
        }
        this.loadPrecioPrograma();
        this.paymentForm = this.formBuilder.group({
            tipoDocumento: ['CC', Validators.required],
            numeroDocumento: ['', [Validators.required, Validators.minLength(6), Validators.pattern(/^[0-9]+$/)]],
            nombre: ['', [Validators.required, Validators.minLength(2)]],
            apellido: ['', [Validators.required, Validators.minLength(2)]],
            celular: ['', [Validators.required, Validators.pattern(/^[0-9]{10}$/)]],
            email: ['', [Validators.required, Validators.email]],
            direccion: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(80)]],
            // Student Information
            studentTipoDocumento: ['TI', Validators.required],
            studentNumeroDocumento: ['', [Validators.required, Validators.minLength(6), Validators.pattern(/^[0-9]+$/)]],
            studentNombre: ['', [Validators.required, Validators.minLength(2)]],
            studentApellido: ['', [Validators.required, Validators.minLength(2)]],
            studentEmail: ['', [Validators.required, Validators.email]],
            studentFechaNacimiento: ['', Validators.required],
            studentGrado: [''],
            studentGrupo: [''],
            studentSchool: [''], // Holds ID if selected
            schoolSearchTerm: [''], // Search input
            independentInstitution: [''], // Manual entry
            isOpenProgram: [false] // Optional toggle
        });

        // Force lowercase for emails
        const emailCtrl = this.paymentForm.get('email');
        emailCtrl?.valueChanges.subscribe((val: any) => {
            if (val && val !== val.toLowerCase()) {
                emailCtrl.setValue(val.toLowerCase(), { emitEvent: false });
            }
        });

        const studentEmailCtrl = this.paymentForm.get('studentEmail');
        studentEmailCtrl?.valueChanges.subscribe((val: any) => {
            if (val && val !== val.toLowerCase()) {
                studentEmailCtrl.setValue(val.toLowerCase(), { emitEvent: false });
            }
        });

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

    loadPrecioPrograma(): void {
        this.programaAyoService.getPrecioProgramaAyo().subscribe({
            next: (response) => {
                if (response.data) {
                    // Handle both single object and array response
                    this.precioPrograma = Array.isArray(response.data) ? response.data[0] : response.data;
                }
            },
            error: (error) => {
                console.error('Error loading program price:', error);
            }
        });
    }

    onGuardianDocumentTypeChange(event: any): void {
        this.searchGuardianIfReady();
    }

    onGuardianDocumentNumberChange(event: any): void {
        this.searchGuardianIfReady();
    }

    onGuardianNameChange(event: any): void {
        const value = this.capitalizeText(event.target.value);
        this.paymentForm.get('nombre')?.setValue(value, { emitEvent: false });
    }

    onGuardianSurnameChange(event: any): void {
        const value = this.capitalizeText(event.target.value);
        this.paymentForm.get('apellido')?.setValue(value, { emitEvent: false });
    }

    capitalizeText(text: string): string {
        if (!text) return '';
        return text.toLowerCase().replace(/(?:^|\s)\S/g, function (a) { return a.toUpperCase(); });
    }


    private fillGuardianFields(client: any): void {
        this.paymentForm.patchValue({
            nombre: client.nombre || '',
            apellido: client.apellido || '',
            celular: client.celular || '',
            email: client.email || '',
            direccion: client.direccion || ''
        });
    }

    private clearGuardianFields(): void {
        this.paymentForm.patchValue({
            nombre: '',
            apellido: '',
            celular: '',
            email: '',
            direccion: ''
        });
    }

    onStudentDocumentTypeChange(event: any): void {
        this.searchStudentIfReady();
    }

    onStudentDocumentNumberChange(event: any): void {
        this.searchStudentIfReady();
    }

    onStudentNameChange(event: any): void {
        const value = this.capitalizeText(event.target.value);
        this.paymentForm.get('studentNombre')?.setValue(value, { emitEvent: false });
    }

    onStudentSurnameChange(event: any): void {
        const value = this.capitalizeText(event.target.value);
        this.paymentForm.get('studentApellido')?.setValue(value, { emitEvent: false });
    }

    private lastSearchedGuardianDoc: string = '';

    private searchGuardianIfReady(): void {
        const documentType = this.paymentForm.get('tipoDocumento')?.value;
        const documentNumber = this.paymentForm.get('numeroDocumento')?.value;

        if (documentType && documentNumber && documentNumber.length >= 6) {
            const key = `${documentType}-${documentNumber}`;
            if (this.showRegisteredCourses && key === this.lastSearchedGuardianDoc) {
                return;
            }
            this.lastSearchedGuardianDoc = key;
            this.searchGuardianPayment(documentType, documentNumber);
        } else {
            this.lastSearchedGuardianDoc = '';
            this.clearGuardianFields();
        }
    }

    private searchGuardianPayment(documentType: string, documentNumber: string): void {
        this.isSearchingClient = true;
        this.mostrarDatos = false;
        this.programaAYOService.consultarAcudiente(documentType, documentNumber).subscribe({
            next: (data: any) => {
                this.isSearchingClient = false;
                if (data.data && data.data.length > 0) {
                    const client = data.data[0];
                    this.clientData = client;
                    this.fillGuardianFields(client);
                    const cuentasCobrar = (client.cuentas_cobrar || []).filter((c: any) => c.es_programa_ayo === true);
                    if (cuentasCobrar.length > 0) {
                        const filteredClient = { ...client, cuentas_cobrar: cuentasCobrar };
                        this.prepareRegisteredCoursesTable(filteredClient);
                        this.showRegisteredCourses = true;
                        this.showAddCourseForm = false;
                    } else {
                        this.registeredCourses = [];
                        this.showRegisteredCourses = false;
                    }
                } else {
                    this.clearGuardianFields();
                    this.clientData = null;
                    this.showRegisteredCourses = false;
                    this.registeredCourses = [];
                }
                this.mostrarResultadoConsulta();
            },
            error: () => {
                this.isSearchingClient = false;
                this.mostrarResultadoConsulta();
            }
        });
    }

    private searchStudentIfReady(): void {
        const documentType = this.paymentForm.get('studentTipoDocumento')?.value;
        const documentNumber = this.paymentForm.get('studentNumeroDocumento')?.value;

        if (documentType && documentNumber && documentNumber.length >= 6) {
            this.searchStudentPayment(documentType, documentNumber);
        }
    }

    private searchStudentPayment(documentType: string, documentNumber: string): void {
        this.isSearchingStudent = true;
        this.studentService.searchStudentPayment(documentType, documentNumber).subscribe({
            next: (data: any) => {
                this.isSearchingStudent = false;
                const responseData = data.data;
                const estudiantes: any[] = Array.isArray(responseData)
                    ? responseData
                    : (responseData?.estudiante || []);

                if (estudiantes.length > 0) {
                    this.studentData = estudiantes[0];
                    this.fillStudentFields(this.studentData);
                    this.cdRef.detectChanges();
                }
            },
            error: (error) => {
                this.isSearchingStudent = false;
            }
        });
    }

    private fillStudentFields(student: any): void {
        this.paymentForm.patchValue({
            studentNombre: student.nombre || '',
            studentApellido: student.apellido || '',
            studentEmail: student.email || '',
            studentFechaNacimiento: student.fecha_nacimiento ? this.formatDateOnly(student.fecha_nacimiento) : '',
            studentGrado: student.grado || '',
            studentGrupo: '', // Often not in student model or variable
        });

        // Handle Colegio Logic similar to payment-record
        let schoolId = null;
        let schoolName = '';

        if (student.colegio_id) {
            if (typeof student.colegio_id === 'object' && student.colegio_id.id) {
                schoolId = student.colegio_id.id;
                schoolName = student.colegio_id.nombre || '';
            } else if (typeof student.colegio_id === 'string') {
                schoolId = student.colegio_id;
            }
        }

        if (schoolName) {
            this.paymentForm.get('schoolSearchTerm')?.setValue(schoolName);
            this.paymentForm.get('studentSchool')?.setValue(schoolId);
            // Do not set isSchoolSelected = true to allow changes
        } else if (schoolId) {
            this.schoolService.getSchoolById(schoolId).subscribe({
                next: (response) => {
                    if (response.data) {
                        this.paymentForm.get('schoolSearchTerm')?.setValue(response.data.nombre);
                        this.paymentForm.get('studentSchool')?.setValue(schoolId);
                        this.cdRef.detectChanges();
                    }
                },
                error: (error) => {
                    console.error('Error loading school name:', error);
                }
            });
        } else if (student.colegio_independiente) {
            this.paymentForm.get('isOpenProgram')?.setValue(true);
            this.paymentForm.get('independentInstitution')?.setValue(student.colegio_independiente);
            this.paymentForm.get('studentSchool')?.setValue(this.openProgramSchoolId);
            this.isSchoolSelected = true;
        } else if (student.colegio && typeof student.colegio === 'string') {
             // Compatibility
             this.paymentForm.get('schoolSearchTerm')?.setValue(student.colegio);
             this.paymentForm.get('studentSchool')?.setValue(student.colegio); // Might be ID or name, best effort
        }
    }

    private clearStudentFields(): void {
        this.paymentForm.patchValue({
            studentNombre: '',
            studentApellido: '',
            studentEmail: '',
            studentFechaNacimiento: '',
            studentColegio: ''
        });
    }

    private formatDateOnly(dateString: string): string {
        if (!dateString) return '';
        const date = new Date(dateString);
        if (Number.isNaN(date.getTime())) return '';
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Bogota',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(date);
    }

    onSubmit() {
        if (!this.aceptaDatos) return;
        if (this.paymentForm.invalid) {
            this.paymentForm.markAllAsTouched();
            return;
        }
        const studentDocType = String(this.paymentForm.get('studentTipoDocumento')?.value || '').trim().toUpperCase();
        const studentDocNumber = String(this.paymentForm.get('studentNumeroDocumento')?.value || '').trim();
        const hasPendingAccountForStudent = (this.registeredCourses || []).some((c: any) => {
            const cDocType = String(c?.studentDocumentType || '').trim().toUpperCase();
            const cDocNumber = String(c?.studentDocumentNumber || '').trim();
            const status = String(c?.status || '').trim().toUpperCase();
            return cDocType === studentDocType && cDocNumber === studentDocNumber && status === 'PENDIENTE';
        });

        if (studentDocType && studentDocNumber && hasPendingAccountForStudent) {
            const programPrice =
                (this.precioPrograma?.tiene_precio_especial && this.precioPrograma?.precio_especial)
                    ? this.precioPrograma.precio_especial
                    : (this.precioPrograma?.precio || 0);

            this.showWarningNotification(
                `El estudiante ya cuenta con una cuenta para pagar en estado PENDIENTE por valor ${this.formatCurrency(programPrice)}. Realice el pago sobre esa cuenta.`
            );
            return;
        }
        this.isLoading = true;

        const formData = this.paymentForm.value;

        const cleanPayload = (obj: any) => {
            return Object.entries(obj).reduce((acc: any, [key, value]) => {
                if (value !== null && value !== undefined && value !== '') {
                    acc[key] = value;
                }
                return acc;
            }, {});
        };

        let colegioValue = formData.studentSchool;
        if (formData.isOpenProgram) {
            colegioValue = formData.independentInstitution;
        } else if (!colegioValue && formData.schoolSearchTerm) {
            // Fallback: si no se seleccionó un colegio de la lista pero se escribió algo, enviar eso como nombre
            colegioValue = formData.schoolSearchTerm;
        }

        const payload = {
            acudiente: cleanPayload({
                tipo_documento: formData.tipoDocumento,
                numero_documento: formData.numeroDocumento,
                nombre: formData.nombre,
                apellido: formData.apellido,
                celular: formData.celular,
                email: formData.email,
                direccion: formData.direccion
            }),
            estudiante: cleanPayload({
                tipo_documento: formData.studentTipoDocumento,
                numero_documento: formData.studentNumeroDocumento,
                nombre: formData.studentNombre,
                apellido: formData.studentApellido,
                email: formData.studentEmail,
                fecha_nacimiento: formData.studentFechaNacimiento,
                grado: formData.studentGrado,
                colegio: colegioValue
            }),
            precio_programa: (this.precioPrograma?.tiene_precio_especial && this.precioPrograma?.precio_especial)
                ? this.precioPrograma.precio_especial
                : (this.precioPrograma?.precio || 0),
            precio_inscripcion: 0,
            fecha_creacion: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
        };

        this.accountReceivableService.createPaymentRecordAyo(payload).subscribe({
            next: (response) => {
                this.isLoading = false;
                if (response.status === 'SUCCES') {
                    this.showSuccessNotification('Programa AYO inscrito correctamente');

                    const guardianDocType = this.paymentForm.get('tipoDocumento')?.value;
                    const guardianDocNum = this.paymentForm.get('numeroDocumento')?.value;
                    this.guardarAutorizacionDatos(guardianDocType, guardianDocNum);
                    this.showConfirmation = false;
                    this.cdRef.detectChanges();
                    window.scrollTo(0, 0);
                    setTimeout(() => {
                        this.searchGuardianPayment(guardianDocType, guardianDocNum);
                    }, 500);
                } else {
                    this.showErrorNotification(errorDeFlujo(response) || 'Error inesperado. Inténtelo más tarde.');
                }
            },
            error: (error) => {
                this.isLoading = false;
                console.error('Error submitting payment record:', error);
                this.showErrorNotification('Error inesperado. Inténtelo más tarde.');
            }
        });
    }

    /** Deja constancia en el cliente de la autorización de datos aceptada (no bloquea el registro si falla). */
    private guardarAutorizacionDatos(tipo: string, numero: string): void {
        if (!this.aceptaDatos || !tipo || !numero) return;
        this.accountReceivableService.registrarAutorizacionDatos(tipo, numero, POLITICA_DATOS.version).subscribe({
            error: () => console.warn('No se pudo guardar la autorización de datos')
        });
    }

    showSuccessNotification(message: string) {
        this.notificationData = {
            type: 'success',
            title: 'Éxito',
            message: message,
            duration: 5000
        };
        this.showNotification = true;
        this.cdRef.detectChanges();
    }

    showErrorNotification(message: string) {
        this.notificationData = {
            type: 'error',
            title: 'Error',
            message: message,
            duration: 5000
        };
        this.showNotification = true;
        this.cdRef.detectChanges();
    }

    showWarningNotification(message: string) {
        this.notificationData = {
            type: 'warning',
            title: 'Advertencia',
            message: message,
            duration: 7000
        };
        this.showNotification = true;
        this.cdRef.detectChanges();
    }

    onNotificationClose() {
        this.showNotification = false;
        this.notificationData = null;
        this.cdRef.detectChanges();
    }

    onContinue(): void {
        if (this.paymentForm.invalid) {
            this.paymentForm.markAllAsTouched();
            this.notificationData = { type: 'warning', title: 'Faltan datos', message: 'Completa los campos marcados para continuar.', duration: 5000 };
            this.showNotification = true;
            return;
        }
        this.showConfirmation = true;
    }

    onEdit(): void {
        if (this.isLoading) return;
        this.showConfirmation = false;
    }

    /** «Continuar» del paso 1: consulta el documento del acudiente y muestra el resultado. */
    buscarAcudiente(): void {
        const tipo = this.paymentForm.get('tipoDocumento');
        const num = this.paymentForm.get('numeroDocumento');
        if (!tipo?.valid || !num?.valid) { tipo?.markAsTouched(); num?.markAsTouched(); return; }
        if (this.isSearchingClient) return;
        const key = `${tipo.value}-${num.value}`;
        if (key === this.lastSearchedGuardianDoc && this.mostrarDatos) { this.mostrarResultadoConsulta(); return; }
        this.lastSearchedGuardianDoc = key;
        this.searchGuardianPayment(tipo.value, num.value);
    }

    private mostrarResultadoConsulta(): void {
        this.mostrarDatos = true;
        this.cdRef.detectChanges();
        if (typeof document === 'undefined') return;
        setTimeout(() => {
            const destino = document.getElementById(this.showRegisteredCourses && !this.showAddCourseForm ? 'pr-estado' : 'pr-datos');
            destino?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
    }

    /** «Consultar mis pagos»: lleva al campo del documento del acudiente. */
    irADocumento(): void {
        if (typeof document === 'undefined') return;
        document.getElementById('pr-documento')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        (document.getElementById('numeroDocumento') as HTMLInputElement | null)?.focus({ preventScroll: true });
    }

    /** Valor del programa AYO (precio especial si aplica). Es fijo: no se edita. */
    get precioAyo(): number {
        const p = this.precioPrograma;
        return (p?.tiene_precio_especial && p?.precio_especial) ? p.precio_especial : (p?.precio || 0);
    }

    seccionCompleta(seccion: 'acudiente' | 'estudiante'): boolean {
        const campos = seccion === 'acudiente'
            ? ['tipoDocumento', 'numeroDocumento', 'nombre', 'apellido', 'celular', 'email', 'direccion']
            : ['studentTipoDocumento', 'studentNumeroDocumento', 'studentNombre', 'studentApellido', 'studentEmail', 'studentFechaNacimiento'];
        return campos.every(k => !this.paymentForm.get(k) || this.paymentForm.get(k)!.valid);
    }

    /** Mensaje de error de un campo (solo cuando ya fue tocado). */
    err(nombre: string): string {
        const c = this.paymentForm.get(nombre);
        if (!c || !c.touched || !c.errors) return '';
        const e = c.errors;
        if (e['required']) return 'Este campo es obligatorio';
        if (e['email']) return 'Ingrese un correo electrónico válido';
        if (e['minlength']) return `Debe tener al menos ${e['minlength'].requiredLength} caracteres`;
        if (e['maxlength']) return `Máximo ${e['maxlength'].requiredLength} caracteres`;
        if (e['pattern']) return nombre === 'celular' ? 'Ingrese un celular válido de 10 dígitos' : 'Solo se permiten números';
        return '';
    }

    iniciales(nombre: string | null | undefined): string {
        const partes = (nombre || '').trim().split(/\s+/).filter(Boolean);
        return ((partes[0]?.charAt(0) || '') + (partes[1]?.charAt(0) || '')).toUpperCase();
    }

    colorEstudiante(nombre: string | null | undefined): string {
        const nombres = Array.from(new Set((this.registeredCourses || []).map((c: any) => c.studentName)));
        const i = Math.max(0, nombres.indexOf(nombre));
        return this.coloresAvatar[i % this.coloresAvatar.length];
    }

    porcentajePagado(curso: any): number {
        const valor = Number(curso?.coursePriceNumber) || 0;
        const pagado = Number(curso?.balanceNumber) || 0;
        if (valor <= 0) return pagado > 0 ? 100 : 0;
        return Math.max(0, Math.min(100, Math.round((pagado / valor) * 100)));
    }

    showAddCourseFormView(): void {
        this.showAddCourseForm = true;
        this.clearStudentFields();
        // Scroll to student info
        setTimeout(() => {
            const element = document.getElementById('studentInfoCard');
            if (element) {
                element.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }, 100);
    }

    cancelAddCourse(): void {
        this.showAddCourseForm = false;
        window.scrollTo(0, 0);
    }

    private prepareRegisteredCoursesTable(client: any): void {
        this.registeredCourses = [];
        if (client.cuentas_cobrar && client.estudiantes) {
            client.cuentas_cobrar.forEach((cuenta: any) => {
                const student = client.estudiantes.find((est: any) => est.id === cuenta.estudiante_id.id);

                const coursePriceNumber = cuenta.monto || 0;
                const totalPaidNumber = cuenta.saldo || 0;
                const pendingBalanceNumber = coursePriceNumber - totalPaidNumber;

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
                    isInscription: isInscription,
                    studentName: student ? `${student.nombre} ${student.apellido}` : `${cuenta.estudiante_id.nombre} ${cuenta.estudiante_id.apellido}`,
                    studentDocumentType: student ? student.tipo_documento : cuenta.estudiante_id.tipo_documento,
                    studentDocumentNumber: student ? student.numero_documento : cuenta.estudiante_id.numero_documento,
                    studentId: student ? student.id : cuenta.estudiante_id.id,
                    coursePrice: this.formatCurrency(coursePriceNumber),
                    coursePriceNumber: coursePriceNumber,
                    balance: this.formatCurrency(totalPaidNumber),
                    balanceNumber: totalPaidNumber,
                    pendingBalance: this.formatCurrency(pendingBalanceNumber),
                    pendingBalanceNumber: pendingBalanceNumber,
                    status: cuenta.estado,
                    courseId: cuenta.curso_id?.id,
                    date: cuenta.created_at,
                };
                this.registeredCourses.push(courseData);
            });
            this.registeredCourses.sort((a: any, b: any) => Number(b.isInscription) - Number(a.isInscription));
        }
    }

    formatCurrency(amount: number): string {
        return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(amount);
    }

    onPayCourse(courseData: any): void {
        // Buscar la cuenta original por ID para validar si tiene inscripción pendiente
        const account = this.clientData?.cuentas_cobrar?.find((cuenta: any) => cuenta.id === courseData.id);
        if (account) {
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
                this.cdRef.detectChanges();
                return;
            }
        }

        const coursePrice = courseData.coursePriceNumber || 0;
        const balance = this.parseCurrencyToNumber(courseData.balance) || 0;
        this.totalAmountToPay = coursePrice - balance;
        this.editablePaymentAmount = this.totalAmountToPay;

        // Configurar los datos del modal con toda la información necesaria
        this.paymentModalData = {
            ...courseData,
            clientName: this.clientData?.nombre + ' ' + this.clientData?.apellido,
            clientDocumentType: this.paymentForm.get('tipoDocumento')?.value,
            clientDocumentNumber: this.paymentForm.get('numeroDocumento')?.value,
            clientEmail: this.clientData?.email || this.paymentForm.get('email')?.value,
            clientPhone: this.clientData?.celular || this.paymentForm.get('celular')?.value,
            // Información del estudiante
            // Datos del estudiante de la cuenta (no del formulario, que puede estar vacío)
            studentName: courseData.studentName,
            studentDocumentType: courseData.studentDocumentType,
            studentDocumentNumber: courseData.studentDocumentNumber
        };

        this.showPaymentModal = true;
        this.cdRef.detectChanges();
    }

    onResendCode(courseData: any): void {
        const studentDocumentType = courseData.studentDocumentType;
        const studentDocumentNumber = courseData.studentDocumentNumber;

        if (!studentDocumentType || !studentDocumentNumber) {
            this.showErrorNotification('No se encontró información del documento del estudiante para reenviar el código.');
            return;
        }

        this.isLoading = true;
        this.studentService.getStudentByFlow(studentDocumentType, studentDocumentNumber).subscribe({
            next: (response) => {
                const responseData: any = (response as any)?.data ?? response;
                const student = Array.isArray(responseData) ? responseData[0] : responseData;
                const guardianEmail = this.clientData?.email || this.paymentForm.get('email')?.value;

                if (student && student.codigo_registro && guardianEmail) {
                     // Use sendNovedad to send the code
                     const message = `Hola ${student.nombre}, tu código de registro es: ${student.codigo_registro}`;
                     // sendNovedad expects array of emails
                     this.programaAyoService.sendNovedad(message, [guardianEmail]).subscribe({
                        next: () => {
                            this.ngZone.run(() => {
                                this.isLoading = false;
                                this.showSuccessNotification(`El correo fue enviado satisfactoriamente a ${guardianEmail}`);
                            });
                        },
                        error: (err) => {
                            this.ngZone.run(() => {
                                this.isLoading = false;
                                this.showErrorNotification('Error al enviar el código. Inténtelo más tarde.');
                            });
                        }
                    });
                } else {
                    this.isLoading = false;
                    if (!student) {
                        this.showErrorNotification('Estudiante no encontrado.');
                    } else if (!student.codigo_registro) {
                         this.showErrorNotification('El estudiante no tiene código de registro asignado.');
                    } else if (!guardianEmail) {
                         this.showErrorNotification('No se encontró el correo electrónico del acudiente.');
                    }
                }
            },
            error: (error) => {
                this.isLoading = false;
                console.error('Error fetching student details:', error);
                this.showErrorNotification('Error al obtener datos del estudiante.');
            }
        });
    }

    onViewPayments(courseData: any): void {
        const account = this.clientData?.cuentas_cobrar?.find((cuenta: any) =>
            cuenta.id === courseData.id
        );

        if (account) {
            this.selectedAccountData = courseData;
            this.selectedAccountPayments = account.pagos || [];
            this.showPaymentsModal = true;
            this.cdRef.detectChanges();
        } else {
            console.error('No se encontró la cuenta para mostrar los pagos');
        }
    }

    closePaymentsModal(): void {
        this.showPaymentsModal = false;
        this.selectedAccountData = null;
        this.selectedAccountPayments = [];
        this.cdRef.detectChanges();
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

    printPaymentHistory(): void {
        window.print();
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

    closePaymentModal(): void {
        this.showPaymentModal = false;
        this.paymentModalData = null;
        this.totalAmountToPay = 0;
        this.editablePaymentAmount = 0;
        this.isLoading = false;
        this.cdRef.detectChanges();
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
        try {
            this.isLoading = true;
            console.log('Iniciando confirmPayment...');
            const reference = this.generatePaymentReference(this.paymentModalData?.id || 'REF-UNKNOWN');

            // Asegurar que el monto sea entero y en centavos
            const amountInCents = Math.round(this.editablePaymentAmount * 100);

            if (amountInCents <= 0) {
                console.warn('Intento de pago con monto 0 o negativo');
                this.showErrorNotification('El monto a pagar debe ser mayor a cero.');
                this.isLoading = false;
                return;
            }

            const signature = await this.generateIntegrity(reference, amountInCents, 'COP', this.wompiConfig.integrityKey);
            console.log('Firma de integridad generada:', signature);

            if (typeof (window as any).WidgetCheckout === 'undefined') {
                console.error('WidgetCheckout no está definido. Verifique que el script de Wompi se haya cargado.');
                this.showErrorNotification('No se pudo cargar la pasarela de pagos. Por favor recargue la página.');
                this.isLoading = false;
                return;
            }

            const checkout = new (window as any).WidgetCheckout({
                currency: 'COP',
                amountInCents: amountInCents,
                reference: reference,
                publicKey: this.wompiConfig.publicKey,
                signature: { integrity: signature },

                customerData: {
                    email: this.paymentModalData?.clientEmail,
                    fullName: this.paymentModalData?.clientName,
                    phoneNumber: this.paymentModalData?.clientPhone,
                    phoneNumberPrefix: '+57',
                    legalId: this.paymentModalData?.clientDocumentNumber,
                    legalIdType: this.paymentModalData?.clientDocumentType,
                },
            });

            console.log('Abriendo widget de Wompi...');
            checkout.open((result: any) => {
                console.log('Resultado Wompi:', result);
                this.isLoading = false;
                this.closePaymentModal();
                if (result.transaction && result.transaction.status === 'APPROVED') {
                    this.showSuccessNotification('Pago realizado con éxito');
                    this.searchGuardianIfReady();
                } else if (result.transaction) {
                    this.showErrorNotification('El pago no fue aprobado: ' + result.transaction.status);
                } else {
                    // Si se cierra sin transacción (usuario cierra el widget)
                    console.log('Widget cerrado sin transacción completa');
                }
            });
        } catch (error) {
            console.error('Error en confirmPayment:', error);
            this.showErrorNotification('Ocurrió un error inesperado al procesar el pago.');
            this.isLoading = false;
        }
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

    private parseCurrencyToNumber(currencyString: string): number {
        if (!currencyString) return 0;
        return parseFloat(currencyString.replace(/[^\d]/g, ''));
    }
}
