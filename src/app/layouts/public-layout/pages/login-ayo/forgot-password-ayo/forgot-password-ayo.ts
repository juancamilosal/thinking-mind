import { Component, EventEmitter, Output, OnInit, OnDestroy, ChangeDetectorRef, NgZone } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DOCUMENT_TYPE } from '../../../../../core/const/DocumentTypeConst';
import { ProgramaAyoService } from '../../../../../core/services/programa-ayo.service';
import { NotificationService } from '../../../../../core/services/notification.service';

/** Minutos que dura vigente el código enviado al correo (lo controla el servidor; aquí solo se muestra). */
const VIGENCIA_CODIGO_SEG = 5 * 60;
/** Segundos de espera antes de permitir reenviar el código. */
const ESPERA_REENVIO_SEG = 60;

@Component({
  selector: 'app-forgot-password-ayo',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './forgot-password-ayo.html',
  styleUrls: ['./forgot-password-ayo.css']
})
export class ForgotPasswordAyoComponent implements OnInit, OnDestroy {
  @Output() close = new EventEmitter<void>();

  forgotPasswordForm!: FormGroup;
  resetPasswordForm!: FormGroup;
  DOCUMENT_TYPE = DOCUMENT_TYPE;
  isLoading = false;
  enviandoCodigo = false;

  students: any[] = [];
  selectedStudent: any = null;

  currentStep = 1; // 1: Buscar acudiente, 2: Elegir estudiante y enviar código, 3: Código y nueva contraseña

  /** Correo (oculto) al que se envió el código. */
  correoOculto = '';
  /** Segundos que le quedan al código. */
  segundosVigencia = 0;
  /** Segundos para poder reenviar el código. */
  segundosReenvio = 0;
  private reloj: ReturnType<typeof setInterval> | null = null;

  constructor(
    private fb: FormBuilder,
    private programaAyoService: ProgramaAyoService,
    private notificationService: NotificationService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone
  ) {}

  ngOnInit(): void {
    this.forgotPasswordForm = this.fb.group({
      tipoDocumento: ['', Validators.required],
      numeroDocumento: ['', Validators.required]
    });

    this.resetPasswordForm = this.fb.group({
      codigo: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', Validators.required]
    }, { validators: this.passwordMatchValidator });
  }

  ngOnDestroy(): void {
    this.detenerReloj();
  }

  passwordMatchValidator(form: FormGroup) {
    const password = form.get('password');
    const confirmPassword = form.get('confirmPassword');
    return password && confirmPassword && password.value === confirmPassword.value ? null : { mismatch: true };
  }

  /** Tiempo restante del código en formato m:ss. */
  get vigenciaTexto(): string {
    const m = Math.floor(this.segundosVigencia / 60);
    const s = this.segundosVigencia % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  onSubmit(): void {
    if (this.forgotPasswordForm.invalid) {
      this.forgotPasswordForm.markAllAsTouched();
      return;
    }

    this.isLoading = true;
    this.students = [];
    this.selectedStudent = null;

    const { tipoDocumento, numeroDocumento } = this.forgotPasswordForm.value;

    this.programaAyoService.consultarAcudiente(tipoDocumento, numeroDocumento).subscribe({
      next: (response) => {
        this.isLoading = false;

        const acudientes: any[] = Array.isArray(response)
          ? response
          : Array.isArray(response?.data) ? response.data
          : response?.estudiantes ? [response] : [];
        const allStudents: any[] = acudientes.flatMap((item: any) => Array.isArray(item?.estudiantes) ? item.estudiantes : []);

        // Solo estudiantes del programa AYO (true / "true" / 1)
        this.students = allStudents.filter((student: any) => {
          const esAyo = student.estudiante_ayo;
          return String(esAyo).toLowerCase() === 'true' || esAyo === 1 || esAyo === true;
        });

        this.ngZone.run(() => {
          if (this.students.length > 0) {
            this.currentStep = 2;
            if (this.students.length === 1) this.selectedStudent = this.students[0];
          } else if (allStudents.length > 0) {
            this.notificationService.showWarning('Atención', 'Los estudiantes asociados a este documento no pertenecen al programa AYO.');
          } else {
            this.notificationService.showWarning('Atención', 'No se encontraron estudiantes asociados a este documento.');
          }
        });
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoading = false;
        this.ngZone.run(() => {
          this.notificationService.showError('Error', 'Hubo un error al consultar la información del acudiente');
        });
        this.cdr.detectChanges();
      }
    });
  }

  onSelectStudent(student: any): void {
    this.selectedStudent = student;
    this.cdr.detectChanges();
  }

  /** Pide al servidor que envíe el código de 6 dígitos al correo registrado. */
  enviarCodigo(): void {
    if (!this.selectedStudent) {
      this.ngZone.run(() => this.notificationService.showWarning('Atención', 'Debe seleccionar un estudiante.'));
      return;
    }
    if (this.enviandoCodigo || this.segundosReenvio > 0) return;

    this.enviandoCodigo = true;
    const { tipo_documento, numero_documento } = this.selectedStudent;

    this.programaAyoService.enviarCodigoContrasena(tipo_documento, numero_documento).subscribe({
      next: (response) => {
        this.enviandoCodigo = false;
        const r = response?.data ?? response;
        this.ngZone.run(() => {
          if (r?.enviado) {
            this.correoOculto = r.correo || '';
            this.currentStep = 3;
            this.resetPasswordForm.reset({ codigo: '', password: '', confirmPassword: '' });
            this.iniciarReloj();
            this.notificationService.showSuccess('Código enviado', 'Revisa el correo registrado. El código vence en 5 minutos.');
          } else {
            this.notificationService.showError('No se pudo enviar el código', r?.message || 'Verifica los datos o comunícate con Thinking Mind.');
          }
        });
        this.cdr.detectChanges();
      },
      error: () => {
        this.enviandoCodigo = false;
        this.ngZone.run(() => {
          this.notificationService.showError('Error', 'No se pudo enviar el código. Intenta nuevamente.');
        });
        this.cdr.detectChanges();
      }
    });
  }

  onResetPassword(): void {
    if (this.resetPasswordForm.invalid) {
      this.resetPasswordForm.markAllAsTouched();
      return;
    }
    if (this.segundosVigencia <= 0) {
      this.ngZone.run(() => this.notificationService.showWarning('Código vencido', 'El código venció. Solicita uno nuevo.'));
      return;
    }

    this.isLoading = true;
    const { codigo, password } = this.resetPasswordForm.getRawValue();
    const { tipo_documento, numero_documento } = this.selectedStudent;

    this.programaAyoService.cambioContraseña(tipo_documento, numero_documento, String(codigo).trim(), password).subscribe({
      next: (response) => {
        this.isLoading = false;
        const r = response?.data ?? response;
        if (r?.ok) {
          this.detenerReloj();
          this.ngZone.run(() => {
            this.notificationService.showSuccess('Éxito', 'Contraseña restablecida correctamente. Ya puedes iniciar sesión.');
          });
          this.close.emit();
          return;
        }
        this.ngZone.run(() => {
          this.notificationService.showError('No se pudo cambiar la contraseña', r?.message || 'El código es incorrecto o venció.');
        });
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoading = false;
        this.ngZone.run(() => {
          this.notificationService.showError('Error', 'Hubo un error al restablecer la contraseña. Intenta nuevamente.');
        });
        this.cdr.detectChanges();
      }
    });
  }

  /** Vuelve al paso de elegir estudiante (por ejemplo, para pedir otro código). */
  cambiarEstudiante(): void {
    this.detenerReloj();
    this.segundosVigencia = 0;
    this.currentStep = 2;
    this.cdr.detectChanges();
  }

  private iniciarReloj(): void {
    this.detenerReloj();
    this.segundosVigencia = VIGENCIA_CODIGO_SEG;
    this.segundosReenvio = ESPERA_REENVIO_SEG;
    this.reloj = setInterval(() => {
      if (this.segundosVigencia > 0) this.segundosVigencia--;
      if (this.segundosReenvio > 0) this.segundosReenvio--;
      if (this.segundosVigencia <= 0 && this.segundosReenvio <= 0) this.detenerReloj();
      this.cdr.detectChanges();
    }, 1000);
  }

  private detenerReloj(): void {
    if (this.reloj) {
      clearInterval(this.reloj);
      this.reloj = null;
    }
  }

  onBack(): void {
    this.close.emit();
  }
}
