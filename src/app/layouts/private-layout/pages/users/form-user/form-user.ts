import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators, AbstractControl } from '@angular/forms';
import { UserService } from '../../../../../core/services/user.service';
import { SchoolService } from '../../../../../core/services/school.service';
import { NotificationService } from '../../../../../core/services/notification.service';
import { User } from '../../../../../core/models/User';
import { School } from '../../../../../core/models/School';
import { Role } from '../../../../../core/services/role.service';
import {Roles} from '../../../../../core/const/Roles';

@Component({
  selector: 'app-form-user',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './form-user.html',
  styles: [`
    .fu-temporal { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 12px 14px; border: 1px dashed var(--tm-borde); border-radius: 14px; background: #F8FAFC; margin-bottom: 14px; }
    .fu-temporal-txt { flex: 1; min-width: 220px; display: flex; flex-direction: column; gap: 2px; font-size: 13px; color: var(--tm-gris); }
    .fu-temporal-txt b { color: var(--tm-noche); font-size: 13.5px; }
    .fu-clave { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 14px; border-radius: 14px; background: #ECFDF5; border: 1px solid #A7F3D0; margin-bottom: 14px; }
    .fu-clave > div { flex: 1; display: flex; flex-direction: column; }
    .fu-clave-eti { font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #047857; }
    .fu-clave code { font-size: 22px; font-weight: 700; letter-spacing: .04em; color: #064E3B; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .fu-clave p { flex-basis: 100%; margin: 0; font-size: 12.5px; color: #047857; }
    .tm-form { display: flex; flex-direction: column; gap: 16px; }
    .tm-form .tm-campo { width: 100%; padding: 10px 12px; font-size: 13.5px; }
    .tm-form .tm-campo.tm-campo-error { border-color: #FCA5A5; }
    .tm-etq { display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 6px; }
    .tm-etq i { color: #DC2626; font-style: normal; }
    .tm-err { font-size: 12px; color: #B91C1C; margin-top: 5px; }
    .tm-ayuda { font-size: 12px; color: #64748B; margin-top: 5px; }
    .tm-ojo { position: absolute; top: 0; bottom: 0; right: 0; padding: 0 12px; display: flex; align-items: center; color: #94A3B8; }
    .tm-ojo svg { width: 18px; height: 18px; }
    .tm-lista-col { position: absolute; z-index: 10; left: 0; right: 0; margin-top: 4px; background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; box-shadow: 0 16px 32px -16px rgba(15,23,42,.25); max-height: 240px; overflow-y: auto; }
    .tm-lista-col button { display: block; width: 100%; text-align: left; padding: 10px 14px; border-bottom: 1px solid #EEF2F7; }
    .tm-lista-col button:last-child { border-bottom: 0; }
    .tm-lista-col button:hover, .tm-lista-col button:focus { background: #EFF6FF; outline: none; }
    .tm-lista-col .tm-aviso { padding: 12px 14px; font-size: 13px; color: #64748B; display: flex; align-items: center; gap: 8px; justify-content: center; }
    .tm-elegido { display: flex; align-items: center; justify-content: space-between; gap: 10px; border: 1px solid #A7F3D0; background: #ECFDF5; color: #047857; border-radius: 11px; padding: 10px 12px; font-size: 13.5px; font-weight: 600; }
    .tm-alerta { border: 1px solid #FECACA; background: #FEF2F2; color: #B91C1C; border-radius: 12px; padding: 12px 14px; font-size: 13px; }
    .tm-pie { display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap; }
    .tm-giro { width: 15px; height: 15px; border-radius: 50%; border: 2px solid rgba(255,255,255,.45); border-top-color: #fff; animation: tm-giro .8s linear infinite; }
    .tm-giro-azul { border-color: #DBEAFE; border-top-color: #2563EB; }
    @keyframes tm-giro { to { transform: rotate(360deg); } }
    .tm-fondo-modal { position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(15, 23, 42, .45); backdrop-filter: blur(2px); }
    .tm-modal { background: #fff; border-radius: 18px; width: 100%; max-width: 440px; padding: 22px; box-shadow: 0 30px 60px -20px rgba(15, 23, 42, .35); }
    .fu-cuenta { margin-top: 18px; padding-top: 16px; border-top: 1px dashed #E2E8F0; }
    .fu-cuenta-cab { margin-bottom: 12px; }
    .fu-cuenta-cab h4 { font-size: 13.5px; font-weight: 600; color: #0F172A; }
    .fu-cuenta-cab span { font-size: 12px; color: #64748B; }
    .fu-bancos { display: grid; grid-template-columns: repeat(3, minmax(0, 140px)); gap: 8px; }
    .fu-banco { height: 42px; padding: 0 4px; border: 1px solid #E2E8F0; border-radius: 10px; background: #fff; font-size: 13px; font-weight: 600; color: #334155; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; transition: border-color .15s, background .15s; }
    .fu-banco:hover { border-color: #94A3B8; }
    .fu-banco-sel { border: 2px solid #2563EB; background: #EFF6FF; color: #1D4ED8; }
    .fu-banco-viejo { margin: 0 0 12px; padding: 8px 12px; border-radius: 8px; background: #FFFBEB; border: 1px solid #FDE68A; color: #92400E; font-size: 12.5px; }
    @media (max-width: 640px) { .tm-pie .tm-btn { flex: 1; } }
  `]
})
export class FormUser implements OnInit {
  @Input() editMode: boolean = false;
  @Input() userData: User | null = null;
  @Input() selectedRole: Role | null = null;
  @Output() userCreated = new EventEmitter<User>();
  @Output() userUpdated = new EventEmitter<User>();
  @Output() userDeleted = new EventEmitter<User>();
  @Output() cancel = new EventEmitter<void>();

  userForm!: FormGroup;
  isSubmitting = false;
  showPassword = false;
  showConfirmPassword = false;
  errorMessage = '';
  showDeleteModal = false;
  isDeleting = false;
  schools: School[] = [];
  filteredSchools: School[] = [];
  isLoadingSchools = false;
  isSchoolSelected = false;
  protected readonly roles = Roles;
  /** Medios de pago permitidos para la nómina (los mismos que ve el docente en AYO). */
  readonly bancos = ['Bancolombia', 'Nequi', 'Llave'];
  cargandoCuenta = false;
  /** En edición, la cuenta solo se muestra y se guarda si se pudo leer (no todos los roles tienen permiso). */
  cuentaDisponible = true;
  private searchTimeout: any;
  /** Clave temporal generada aquí: al guardar, el usuario deberá crear la suya al entrar. */
  claveTemporal: string | null = null;
  claveCopiada = false;

  constructor(
    private fb: FormBuilder,
    private userService: UserService,
    private schoolService: SchoolService,
    private notificationService: NotificationService,
    private cdr: ChangeDetectorRef
  ) {
    this.initializeForm();
  }

  ngOnInit(): void {
    this.loadSchools();
    if (this.editMode && this.userData) {
      this.loadUserData();
      if (this.esDocente) { this.cuentaDisponible = false; this.cargarCuentaBancaria(); }
    }
  }

  /** Los colaboradores de AYO (docentes) tienen valor por hora y cuenta bancaria. */
  get esDocente(): boolean {
    const n = this.selectedRole?.name?.toLowerCase() || '';
    return this.selectedRole?.id === Roles.TEACHER || n.includes('docente') || n.includes('teacher');
  }

  /** Banco elegido en el formulario. */
  get bancoSel(): string { return String(this.userForm.get('banco')?.value ?? '').trim(); }

  /** Banco guardado antes que ya no está entre las opciones (p. ej. BBVA Colombia). */
  get bancoAnterior(): string | null {
    const b = this.bancoSel;
    return b && !this.bancos.includes(b) ? b : null;
  }

  /** Solo Bancolombia (y bancos anteriores) llevan tipo de cuenta. */
  get pideTipoCuenta(): boolean { return this.bancoSel === 'Bancolombia' || !!this.bancoAnterior; }

  get etiquetaNumero(): string {
    return this.bancoSel === 'Nequi' ? 'Número de celular Nequi' : this.bancoSel === 'Llave' ? 'Llave' : 'Número de cuenta';
  }

  get ayudaNumero(): string {
    if (this.bancoSel === 'Nequi') return 'Celular de 10 dígitos que empiece por 3.';
    if (this.bancoSel === 'Llave') return 'Llave Bre-B: celular, cédula, correo o @llave.';
    if (this.bancoSel === 'Bancolombia') return 'Solo números, entre 9 y 12 dígitos.';
    return 'Solo números, entre 6 y 20 dígitos.';
  }

  /** Mismas reglas que valida el flujo del docente. */
  private static numeroValido(banco: string, numero: string): boolean {
    const n = numero.replace(/[\s-]/g, '');
    if (banco === 'Bancolombia') return /^\d{9,12}$/.test(n);
    if (banco === 'Nequi') return /^3\d{9}$/.test(n);
    if (banco === 'Llave') return /^[A-Za-z0-9@._+-]{3,60}$/.test(n);
    return /^\d{6,20}$/.test(n);
  }

  /** Si se diligencia algún dato de la cuenta: banco y número siempre, y tipo solo para Bancolombia. */
  private static cuentaCompleta(g: AbstractControl) {
    const v = (k: string) => String(g.get(k)?.value ?? '').trim();
    const banco = v('banco'), tipo = v('tipoCuenta'), numero = v('numeroCuenta');
    if (!banco && !tipo && !numero) return null;
    const conTipo = banco !== 'Nequi' && banco !== 'Llave';
    if (!banco || !numero || (conTipo && !tipo)) return { cuentaIncompleta: true };
    return FormUser.numeroValido(banco, numero) ? null : { numeroCuentaInvalido: true };
  }

  elegirBanco(banco: string): void {
    if (this.bancoSel === banco) return;
    this.userForm.patchValue({ banco, tipoCuenta: '', numeroCuenta: '' });
  }

  private cargarCuentaBancaria(): void {
    if (!this.userData?.id) return;
    this.cargandoCuenta = true;
    this.userService.getDatosBancarios([this.userData.id]).subscribe({
      next: (r) => {
        const u = r.data?.[0];
        this.cuentaDisponible = true;
        this.userForm.patchValue({ banco: u?.banco || '', tipoCuenta: u?.tipo_cuenta_bancaria || '', numeroCuenta: u?.numero_cuenta_bancaria || '' });
        this.cargandoCuenta = false;
      },
      error: () => { this.cargandoCuenta = false; this.cuentaDisponible = false; }
    });
  }

  /** Datos de la cuenta bancaria para guardar (vacíos se guardan como null). */
  private datosCuenta(): any {
    const t = (k: string) => String(this.userForm.get(k)?.value ?? '').trim() || null;
    const banco = t('banco');
    const numero = t('numeroCuenta');
    return {
      banco,
      tipo_cuenta_bancaria: this.pideTipoCuenta ? t('tipoCuenta') : null,
      numero_cuenta_bancaria: numero && banco !== 'Llave' ? numero.replace(/[\s-]/g, '') : numero
    };
  }

  private cuentaInvalida(): boolean {
    ['banco', 'tipoCuenta', 'numeroCuenta'].forEach(k => this.userForm.get(k)?.markAsTouched());
    if (this.userForm.errors?.['cuentaIncompleta']) {
      this.errorMessage = 'Complete los datos de la cuenta bancaria, o déjelos vacíos.';
      return true;
    }
    if (this.userForm.errors?.['numeroCuentaInvalido'] || this.userForm.get('banco')?.invalid) {
      this.errorMessage = 'Revise los datos de la cuenta bancaria.';
      return true;
    }
    return false;
  }

  private initializeForm(): void {
    // Definir validadores según el modo
    const requiredValidators = this.editMode ? [] : [Validators.required];
    const emailValidators = this.editMode ? [Validators.email] : [Validators.required, Validators.email];
    const phoneValidators = this.editMode ? [Validators.pattern(/^[0-9]{10}$/)] : [Validators.required, Validators.pattern(/^[0-9]{10}$/)];
    const passwordValidators = this.editMode ? [Validators.minLength(6)] : [Validators.required, Validators.minLength(6)];

    this.userForm = this.fb.group({
      firstName: ['', requiredValidators],
      lastName: ['', requiredValidators],
      email: ['', emailValidators],
      phone: ['', phoneValidators],
      schoolId: [''],
      schoolSearchTerm: [''],
      password: ['', passwordValidators],
      confirmPassword: ['', this.editMode ? [] : [Validators.required]],
      valorHora: ['', [Validators.min(0)]],
      banco: ['', [Validators.maxLength(100)]],
      tipoCuenta: [''],
      numeroCuenta: ['', [Validators.maxLength(60)]]
    }, { validators: [this.createPasswordMatchValidator(), FormUser.cuentaCompleta] });

    // Hacer el campo de colegio requerido solo para ciertos roles
    this.updateSchoolValidation();
  }

  private updateSchoolValidation(): void {
    const schoolControl = this.userForm.get('schoolId');
    if (this.selectedRole?.name?.toLowerCase().includes('rector') ||
        this.selectedRole?.name?.toLowerCase().includes('director')) {
      schoolControl?.setValidators([Validators.required]);
    } else {
      schoolControl?.clearValidators();
    }
    schoolControl?.updateValueAndValidity();
  }

  private loadSchools(): void {
    // Ya no necesitamos cargar todos los colegios al inicio
    // La búsqueda se hará dinámicamente cuando el usuario escriba
    this.isLoadingSchools = false;
  }

  onSchoolSearch(): void {
    const searchTerm = this.userForm.get('schoolSearchTerm')?.value || '';
    this.isSchoolSelected = false;
    // Limpiar el valor de colegio seleccionado mientras escribe
    this.userForm.get('schoolId')?.setValue('');

    const trimmed = searchTerm.trim();
    if (!trimmed || trimmed.length < 2) {
      this.filteredSchools = [];
      this.isLoadingSchools = false;
      return;
    }

    // Buscar inmediatamente para evitar demoras por timers
    this.searchSchools(trimmed);
  }

  private searchSchools(searchTerm: string): void {
    this.isLoadingSchools = true;
    this.schoolService.searchSchool(searchTerm, 1, 10).subscribe({
      next: (response) => {
        this.filteredSchools = response.data || [];
        this.isLoadingSchools = false;
      },
      error: (error) => {
        console.error('Error searching schools:', error);
        this.filteredSchools = [];
        this.isLoadingSchools = false;
      }
    });
  }

  selectSchool(school: School): void {
    this.userForm.patchValue({
      schoolId: school.id,
      schoolSearchTerm: `${school.nombre} (${school.ciudad})`
    });
    this.isSchoolSelected = true;
    this.filteredSchools = [];
  }

  clearSchoolSelection(): void {
    this.userForm.patchValue({
      schoolId: '',
      schoolSearchTerm: ''
    });
    this.isSchoolSelected = false;
    this.filteredSchools = [];
  }

  private createPasswordMatchValidator() {
    return (control: AbstractControl): { [key: string]: any } | null => {
      const password = control.get('password');
      const confirmPassword = control.get('confirmPassword');

      // Solo validar si ambos campos tienen valores
      if (password?.value && confirmPassword?.value && password.value !== confirmPassword.value) {
        return { passwordMismatch: true };
      }

      // En modo edición, si solo uno de los campos tiene valor, es un error
      if (this.editMode && ((password?.value && !confirmPassword?.value) || (!password?.value && confirmPassword?.value))) {
        return { passwordMismatch: true };
      }

      return null;
    };
  }

  private passwordMatchValidator(control: AbstractControl): { [key: string]: any } | null {
    const password = control.get('password');
    const confirmPassword = control.get('confirmPassword');

    // Solo validar si ambos campos tienen valores
    if (password?.value && confirmPassword?.value && password.value !== confirmPassword.value) {
      return { passwordMismatch: true };
    }

    return null;
  }

  private loadUserData(): void {
    if (this.userData) {
      this.userForm.patchValue({
        firstName: this.userData.first_name,
        lastName: this.userData.last_name,
        email: this.userData.email,
        phone: this.userData.celular,
        valorHora: this.userData.valor_hora
      });

      if (this.userData.colegio_id) {
        const school = this.schools.find(s => s.id === this.userData!.colegio_id.id);
        if (school) {
          this.selectSchool(school);
        }
      }
    }
  }

  onSubmit(): void {
    // En modo edición, permitir envío incluso si el formulario no es válido
    // En modo creación, requerir que el formulario sea válido
    if (!this.editMode && this.userForm.invalid) {
      this.errorMessage = 'Por favor, complete todos los campos requeridos.';
      return;
    }

    this.errorMessage = '';
    if (this.esDocente && this.cuentaDisponible && this.cuentaInvalida()) {
      this.notificationService.showError('Cuenta bancaria incompleta', this.errorMessage);
      return;
    }
    this.isSubmitting = true;

    if (this.editMode) {
      this.updateUser();
    } else {
      this.createUser();
    }
  }

  private createUser(): void {
    const userData: any = {
      first_name: this.userForm.get('firstName')?.value,
      last_name: this.userForm.get('lastName')?.value,
      email: this.userForm.get('email')?.value,
      celular: this.userForm.get('phone')?.value,
      password: this.userForm.get('password')?.value,
      role: this.selectedRole?.id
    };
    if (this.usaClaveTemporal) userData.debe_cambiar_clave = true;

    // Solo agregar colegio_id si se seleccionó uno
    const schoolId = this.userForm.get('schoolId')?.value;
    if (schoolId) {
      userData.colegio_id = schoolId;
    }

    // Solo agregar valor_hora si se proporcionó (para docentes)
    const valorHora = this.userForm.get('valorHora')?.value;
    if (valorHora !== null && valorHora !== undefined && valorHora !== '') {
      userData.valor_hora = parseFloat(valorHora);
    }

    if (this.esDocente && this.cuentaDisponible) Object.assign(userData, this.datosCuenta());

    this.userService.createUser(userData).subscribe({
      next: (response) => {
        this.notificationService.showSuccess('Éxito', `${this.selectedRole?.name || 'Usuario'} creado exitosamente.${this.avisoClave()}`);
        this.userCreated.emit(response.data);
        this.resetForm();
        this.isSubmitting = false;
      },
      error: (error) => {
        console.error('Error creating user:', error);
        this.errorMessage = `Error al crear el ${this.selectedRole?.name?.toLowerCase() || 'usuario'}. Por favor, intente nuevamente.`;
        this.notificationService.showError('Error', this.errorMessage);
        this.isSubmitting = false;
      }
    });
  }

  private updateUser(): void {
    if (!this.userData?.id) return;

    const userData: any = {};

    // Solo agregar campos que tengan valores
    const firstName = this.userForm.get('firstName')?.value?.trim();
    if (firstName) {
      userData.first_name = firstName;
    }

    const lastName = this.userForm.get('lastName')?.value?.trim();
    if (lastName) {
      userData.last_name = lastName;
    }

    const email = this.userForm.get('email')?.value?.trim();
    if (email) {
      userData.email = email;
    }

    const phone = this.userForm.get('phone')?.value?.trim();
    if (phone) {
      userData.celular = phone;
    }

    // Solo agregar colegio_id si se seleccionó uno
    const schoolId = this.userForm.get('schoolId')?.value;
    if (schoolId) {
      userData.colegio_id = schoolId;
    }

    // Solo agregar password si se proporcionó
    const password = this.userForm.get('password')?.value?.trim();
    if (password) {
      userData.password = password;
      if (this.usaClaveTemporal) userData.debe_cambiar_clave = true;
    }

    // Solo agregar valor_hora si se proporcionó (para docentes)
    const valorHora = this.userForm.get('valorHora')?.value;
    if (valorHora !== null && valorHora !== undefined && valorHora !== '') {
      userData.valor_hora = parseFloat(valorHora);
    }

    if (this.esDocente && this.cuentaDisponible) Object.assign(userData, this.datosCuenta());

    // Verificar que al menos un campo tenga valor
    if (Object.keys(userData).length === 0) {
      this.errorMessage = 'Debe proporcionar al menos un campo para actualizar.';
      this.notificationService.showError('Error', this.errorMessage);
      this.isSubmitting = false;
      return;
    }

    this.userService.updateUser(this.userData.id, userData).subscribe({
      next: (response) => {
        this.notificationService.showSuccess('Éxito', `${this.selectedRole?.name || 'Usuario'} actualizado exitosamente.${this.avisoClave()}`);
        this.userUpdated.emit(response.data);
        this.isSubmitting = false;
      },
      error: (error) => {
        console.error('Error updating user:', error);
        this.errorMessage = `Error al actualizar el ${this.selectedRole?.name?.toLowerCase() || 'usuario'}. Por favor, intente nuevamente.`;
        this.notificationService.showError('Error', this.errorMessage);
        this.isSubmitting = false;
      }
    });
  }

  deleteUser(): void {
    if (this.userData?.id) {
      this.showDeleteModal = true;
    }
  }

  confirmDelete(): void {
    if (this.userData?.id) {
      this.isDeleting = true;
      this.userService.deleteUser(this.userData.id).subscribe({
        next: () => {
          this.notificationService.showSuccess('Éxito', `${this.selectedRole?.name || 'Usuario'} eliminado exitosamente`);
          this.userDeleted.emit(this.userData!);
          this.isDeleting = false;
          this.showDeleteModal = false;
        },
        error: (error) => {
          console.error('Error deleting user:', error);
          this.notificationService.showError('Error', `Error al eliminar el ${this.selectedRole?.name?.toLowerCase() || 'usuario'}`);
          this.isDeleting = false;
        }
      });
    }
  }

  cancelDelete(): void {
    this.showDeleteModal = false;
  }

  onCancel(): void {
    this.cancel.emit();
  }

  /** Clave fácil de dictar (sin 0/O ni 1/l/I), por ejemplo «KmPa-4827». */
  generarClaveTemporal(): void {
    const letras = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
    const numeros = '23456789';
    const elegir = (texto: string, n: number) =>
      Array.from(crypto.getRandomValues(new Uint32Array(n)), (v) => texto[v % texto.length]).join('');
    const clave = `${elegir(letras, 4)}-${elegir(numeros, 4)}`;
    this.claveTemporal = clave;
    this.claveCopiada = false;
    this.userForm.patchValue({ password: clave, confirmPassword: clave });
    this.userForm.get('password')?.markAsTouched();
    this.userForm.get('confirmPassword')?.markAsTouched();
    this.cdr.detectChanges();
  }

  copiarClaveTemporal(): void {
    if (!this.claveTemporal) return;
    const listo = () => { this.claveCopiada = true; this.cdr.detectChanges(); };
    navigator.clipboard?.writeText(this.claveTemporal).then(listo).catch(() => {});
  }

  /** La clave del formulario sigue siendo la temporal generada (no la cambiaron a mano). */
  private get usaClaveTemporal(): boolean {
    return !!this.claveTemporal && this.userForm.get('password')?.value === this.claveTemporal;
  }

  private avisoClave(): string {
    return this.usaClaveTemporal ? ` Clave temporal: ${this.claveTemporal}` : '';
  }

  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
  }

  toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword = !this.showConfirmPassword;
  }

  onFirstNameInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const capitalizedValue = this.capitalizeWords(input.value);
    this.userForm.get('firstName')?.setValue(capitalizedValue, { emitEvent: false });
    input.value = capitalizedValue;
  }

  onLastNameInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const capitalizedValue = this.capitalizeWords(input.value);
    this.userForm.get('lastName')?.setValue(capitalizedValue, { emitEvent: false });
    input.value = capitalizedValue;
  }

  private capitalizeWords(text: string): string {
    if (!text) return text;

    return text
      .toLowerCase()
      .split(' ')
      .map(word => {
        if (word.length === 0) return word;
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }

  private resetForm(): void {
    this.userForm.reset();
    this.claveTemporal = null;
    this.isSchoolSelected = false;
    this.filteredSchools = this.schools;
    this.errorMessage = '';
  }

  // Getters para validación
  get firstName() { return this.userForm.get('firstName'); }
  get lastName() { return this.userForm.get('lastName'); }
  get email() { return this.userForm.get('email'); }
  get phone() { return this.userForm.get('phone'); }
  get schoolId() { return this.userForm.get('schoolId'); }
  get password() { return this.userForm.get('password'); }
  get confirmPassword() { return this.userForm.get('confirmPassword'); }
  get valorHora() { return this.userForm.get('valorHora'); }
  get numeroCuenta() { return this.userForm.get('numeroCuenta'); }
}
