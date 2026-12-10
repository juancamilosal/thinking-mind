import {Component, EventEmitter, Input, OnInit, Output, OnChanges, SimpleChanges} from '@angular/core';
import {FormBuilder, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {ClientService} from '../../../../../core/services/client.service';
import {Client} from '../../../../../core/models/Clients';
import {DOCUMENT_TYPE} from '../../../../../core/const/DocumentTypeConst';
import {NotificationService} from '../../../../../core/services/notification.service';
import { ConfirmationService } from '../../../../../core/services/confirmation.service';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef } from '@angular/core';
import { environment } from '../../../../../../environments/environment';
import { CambiarAcudienteComponent } from '../../../../../components/cambiar-acudiente/cambiar-acudiente';

@Component({
  selector: 'app-form-client',
  imports: [
    ReactiveFormsModule,
    CambiarAcudienteComponent
  ],
  templateUrl: './form-client.html',
  styles: [`
    .tm-form .tm-campo { width: 100%; padding: 10px 12px; font-size: 13.5px; }
    .tm-form .tm-campo.tm-campo-error { border-color: #FCA5A5; }
    .tm-etq { display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 6px; }
    .tm-etq i { color: #DC2626; font-style: normal; }
    .tm-err { font-size: 12px; color: #B91C1C; margin-top: 5px; }
    .tm-pie { display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap; padding: 14px 18px; border-top: 1px solid #E2E8F0; background: #F8FAFC; }
    .tm-giro { width: 15px; height: 15px; border-radius: 50%; border: 2px solid rgba(255,255,255,.45); border-top-color: #fff; animation: tm-giro .8s linear infinite; }
    @keyframes tm-giro { to { transform: rotate(360deg); } }
    @media (max-width: 640px) { .tm-pie .tm-btn { flex: 1; } }
    .fc-est { margin: 0 18px 18px; border: 1px solid #E2E8F0; border-radius: 14px; padding: 14px 16px; }
    .fc-est-cab { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
    .fc-est-cab h4 { font-size: 14.5px; font-weight: 600; }
    .fc-est-sub { font-size: 12.5px; color: #64748B; margin-top: 2px; }
    .fc-est-lista { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; }
    .fc-est-lista li { display: flex; flex-direction: column; gap: 1px; padding: 9px 0; border-top: 1px dashed #E2E8F0; min-width: 0; }
    .fc-est-lista b { font-size: 13.5px; font-weight: 600; }
    .fc-est-lista span { font-size: 12px; color: #64748B; overflow-wrap: anywhere; }
    .fc-est-vacio { font-size: 12.5px; color: #64748B; margin-top: 10px; }
  `]
})
export class FormClient implements OnInit, OnChanges {
  @Input() editMode: boolean = false;
  @Input() clientData: Client | null = null;
  @Output() goBack = new EventEmitter();
  @Output() searchClient = new EventEmitter();
  @Output() clientUpdated = new EventEmitter();
  clientForm!: FormGroup;
  DOCUMENT_TYPE = DOCUMENT_TYPE;
  isSubmitting = false;

  constructor(
    private fb: FormBuilder,
    private clientServices: ClientService,
    private notificationService: NotificationService,
    private confirmationService: ConfirmationService,
    private http: HttpClient,
    private cdr: ChangeDetectorRef
  ) {}

  /** Estudiantes que tienen a este cliente como acudiente. */
  estudiantes: any[] = [];
  cargandoEstudiantes = false;
  /** Solo el administrador puede asignar estudiantes a otro acudiente. */
  readonly esAdmin = CambiarAcudienteComponent.esAdministrador();
  asignandoEstudiante = false;

  ngOnInit(): void {
    this.initForm();
    this.cargarEstudiantes();
  }

  cargarEstudiantes(): void {
    const id = this.clientData?.id;
    if (!this.editMode || !id) { this.estudiantes = []; return; }
    this.cargandoEstudiantes = true;
    const params: any = { 'filter[acudiente][_eq]': String(id), fields: 'id,nombre,apellido,tipo_documento,numero_documento,grado,colegio_id.nombre', sort: 'nombre', limit: '-1' };
    this.http.get<any>(environment.students, { params }).subscribe({
      next: (r) => { this.estudiantes = r?.data || []; this.cargandoEstudiantes = false; this.cdr.detectChanges(); },
      error: () => { this.estudiantes = []; this.cargandoEstudiantes = false; this.cdr.detectChanges(); }
    });
  }

  onEstudianteAsignado(r: { estudiante: any; acudiente: any }): void {
    this.asignandoEstudiante = false;
    this.notificationService.showSuccess('Estudiante asignado', `${r.estudiante?.nombre || ''} ${r.estudiante?.apellido || ''} tiene ahora como acudiente a ${this.clientData?.nombre || ''} ${this.clientData?.apellido || ''}.`.replace(/\s+/g, ' ').trim());
    this.cargarEstudiantes();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['clientData'] && this.clientForm) {
      this.loadClientData();
      this.cargarEstudiantes();
    }
  }


  initForm=(): void => {
    this.clientForm = this.fb.group({
      documentType: ['CC', Validators.required],
      documentNumber: [null, Validators.required],
      firstName: [null, Validators.required],
      lastName: [null, Validators.required],
      phoneNumber: [null, [Validators.required, Validators.pattern('^[0-9]{10}$')]],
      email: [null, [Validators.required, Validators.email]],
      address: [null, Validators.required]
    });

    if (this.editMode && this.clientData) {
      this.loadClientData();
    }
  }

  loadClientData(): void {
    if (this.clientData) {
      this.clientForm.patchValue({
        documentType: this.clientData.tipo_documento,
        documentNumber: this.clientData.numero_documento,
        firstName: this.clientData.nombre,
        lastName: this.clientData.apellido,
        phoneNumber: this.clientData.celular,
        email: this.clientData.email,
        address: this.clientData.direccion
      });
    }
  }

  onSubmit=(): void => {
    if (this.clientForm.valid && !this.isSubmitting) {
      this.isSubmitting = true;
      if (this.editMode) {
        this.updateClient();
      } else {
        this.createClient();
      }
    } else {
      this.markFormGroupTouched(this.clientForm);
    }
  }

  private markFormGroupTouched=(formGroup:FormGroup): void => {
    Object.values(formGroup.controls).forEach(control => {
      control.markAsTouched();
    });
  }
  createClient() {
    const client = {
      tipo_documento: this.clientForm.get('documentType')?.value,
      numero_documento: this.clientForm.get('documentNumber')?.value,
      nombre: this.clientForm.get('firstName')?.value,
      apellido: this.clientForm.get('lastName')?.value,
      celular: this.clientForm.get('phoneNumber')?.value,
      email: this.clientForm.get('email')?.value,
      direccion: this.clientForm.get('address')?.value,
    }
    this.clientServices.createClient(client).subscribe({
      next: (): void => {
        this.isSubmitting = false;
        this.clientUpdated.emit();
        this.notificationService.showClientCreated(`${client.nombre} ${client.apellido}`);
      },
      error: (error) => {
        this.isSubmitting = false;
        const errorArray = error.errors || error.error;
        if (errorArray && Array.isArray(errorArray) && errorArray.length > 0) {
          const directusError = errorArray[0];
          if (directusError.extensions && directusError.extensions.code === 'RECORD_NOT_UNIQUE') {
            const duplicateValue = directusError.extensions.value;
            this.notificationService.showError('Cliente ya se encuentra creado', `Ya existe un cliente registrado con el número de documento ${duplicateValue}.`);
            return;
          }
        }

        if (error.status === 400) {
          this.notificationService.showError('Cliente ya se encuentra creado', `Ya existe un cliente registrado con el número de documento ${client.tipo_documento} ${client.numero_documento}.`);
        } else if (error.status === 409) {
          this.notificationService.showError('Cliente ya se encuentra creado', `Ya existe un cliente registrado con el número de documento ${client.tipo_documento} ${client.numero_documento}.`);
        } else if (error.status >= 500) {
          this.notificationService.showServerError();
        } else {
          this.notificationService.showError('Error', 'No se pudo crear el cliente. Inténtalo nuevamente.');
        }
      }
    });
  }

  updateClient() {
    if (this.clientForm.valid && this.clientData?.id) {
      const clientToUpdate = {
        tipo_documento: this.clientForm.get('documentType')?.value,
        numero_documento: this.clientForm.get('documentNumber')?.value,
        nombre: this.clientForm.get('firstName')?.value,
        apellido: this.clientForm.get('lastName')?.value,
        celular: this.clientForm.get('phoneNumber')?.value,
        email: this.clientForm.get('email')?.value,
        direccion: this.clientForm.get('address')?.value,
      };
      this.clientServices.updateClient(this.clientData.id, clientToUpdate).subscribe({
        next: (): void => {
          this.isSubmitting = false;
          this.clientUpdated.emit();
          this.notificationService.showSuccess('Cliente actualizado', 'La información del cliente ha sido actualizada exitosamente.');
        },
        error: (error) => {
          this.isSubmitting = false; // Asegurar que se resetee en error
          console.error('Error al actualizar cliente:', error);
          this.notificationService.showError('Error al actualizar', 'No se pudo actualizar el cliente. Inténtalo nuevamente.');
        }
      });
    }
  }

  deleteClient(): void {
    if (this.clientData?.id) {
      const clientName = `${this.clientData.nombre} ${this.clientData.apellido}`;
      this.confirmationService.showDeleteConfirmation(
        clientName,
        'cliente',
        () => {
          this.clientServices.deleteClient(this.clientData!.id).subscribe({
            next: (response) => {
              this.notificationService.showSuccess(
                'Cliente eliminado',
                `${clientName} ha sido eliminado exitosamente.`
              );
              this.clientUpdated.emit();
            },
            error: (error) => {
              // Verificar si es un error 500 que indica relaciones activas
              if (error.status === 500) {
                this.notificationService.showError(
                  'No se puede eliminar el cliente',
                  `No se puede eliminar a ${clientName} porque tiene cuentas por cobrar asociadas. Debe eliminar o transferir las cuentas por cobrar antes de eliminar el cliente.`
                );
              } else {
                this.notificationService.showError(
                  'Error al eliminar',
                  'No se pudo eliminar el cliente. Inténtalo nuevamente.'
                );
              }
            }
          });
        }
      );
    }
  }

  capitalizeText(text: string): string {
    if (!text) return '';
    return text.toLowerCase().split(' ').map(word => {
      if (word.length === 0) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join(' ');
  }

  onFirstNameChange(event: any): void {
    const value = event.target.value;
    const capitalizedValue = this.capitalizeText(value);
    this.clientForm.get('firstName')?.setValue(capitalizedValue, { emitEvent: false });
  }

  onLastNameChange(event: any): void {
    const value = event.target.value;
    const capitalizedValue = this.capitalizeText(value);
    this.clientForm.get('lastName')?.setValue(capitalizedValue, { emitEvent: false });
  }

  onAddressChange(event: any): void {
    const value = event.target.value;
    const capitalizedValue = this.capitalizeText(value);
    this.clientForm.get('address')?.setValue(capitalizedValue, { emitEvent: false });
  }
}
