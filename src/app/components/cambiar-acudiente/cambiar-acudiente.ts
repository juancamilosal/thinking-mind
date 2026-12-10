import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { DOCUMENT_TYPE } from '../../core/const/DocumentTypeConst';
import { Roles } from '../../core/const/Roles';

/**
 * Cambia el acudiente de un estudiante (solo administrador).
 * - modo «acudiente»: desde el estudiante, se busca el nuevo acudiente por documento; si no existe se crea
 *   con los mismos datos que pide el registro de pagos.
 * - modo «estudiante»: desde el acudiente, se busca un estudiante por documento y se le asigna este acudiente.
 */
@Component({
  selector: 'app-cambiar-acudiente',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './cambiar-acudiente.html',
  styleUrls: ['./cambiar-acudiente.css']
})
export class CambiarAcudienteComponent implements OnInit {
  @Input() modo: 'acudiente' | 'estudiante' = 'acudiente';
  /** Estudiante al que se le cambia el acudiente (modo «acudiente»). */
  @Input() estudiante: any = null;
  /** Acudiente al que se le asigna un estudiante (modo «estudiante»). */
  @Input() acudiente: any = null;
  @Output() cerrar = new EventEmitter<void>();
  @Output() cambiado = new EventEmitter<{ estudiante: any; acudiente: any }>();

  readonly TIPOS = DOCUMENT_TYPE;
  busqueda!: FormGroup;
  nuevo!: FormGroup;

  paso: 'buscar' | 'confirmar' | 'crear' = 'buscar';
  buscando = false;
  guardando = false;
  error = '';
  /** Resultado de la búsqueda: acudiente (modo acudiente) o estudiante (modo estudiante). */
  encontrado: any = null;

  constructor(private fb: FormBuilder, private http: HttpClient, private cdr: ChangeDetectorRef) {}

  static esAdministrador(): boolean {
    try {
      const u = JSON.parse(sessionStorage.getItem('current_user') || 'null');
      return u?.role === Roles.ADMIN;
    } catch {
      return false;
    }
  }

  ngOnInit(): void {
    this.busqueda = this.fb.group({
      tipo: [this.modo === 'acudiente' ? 'CC' : 'TI', Validators.required],
      numero: ['', [Validators.required, Validators.minLength(6), Validators.pattern(/^[0-9]+$/)]]
    });
    this.nuevo = this.fb.group({
      nombre: ['', [Validators.required, Validators.minLength(2)]],
      apellido: ['', [Validators.required, Validators.minLength(2)]],
      celular: ['', [Validators.required, Validators.pattern(/^[0-9]{10}$/)]],
      email: ['', [Validators.required, Validators.email]],
      direccion: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(80)]]
    });
  }

  nombre(o: any): string {
    return `${o?.nombre || ''} ${o?.apellido || ''}`.replace(/\s+/g, ' ').trim();
  }

  get acudienteActual(): any {
    const a = this.modo === 'acudiente' ? this.estudiante?.acudiente : this.encontrado?.acudiente;
    return a && typeof a === 'object' ? a : null;
  }

  /** El resultado ya es el acudiente actual: no hay nada que cambiar. */
  get sinCambio(): boolean {
    if (!this.encontrado) return false;
    if (this.modo === 'acudiente') {
      const actual = this.estudiante?.acudiente;
      const id = actual && typeof actual === 'object' ? actual.id : actual;
      return !!id && id === this.encontrado.id;
    }
    const a = this.encontrado.acudiente;
    const id = a && typeof a === 'object' ? a.id : a;
    return !!id && id === this.acudiente?.id;
  }

  buscar(): void {
    if (this.busqueda.invalid || this.buscando) { this.busqueda.markAllAsTouched(); return; }
    const { tipo, numero } = this.busqueda.value;
    this.buscando = true;
    this.error = '';
    this.encontrado = null;
    this.cdr.detectChanges();
    const params: any = { 'filter[tipo_documento][_eq]': tipo, 'filter[numero_documento][_eq]': String(numero).trim(), limit: '1' };
    let url: string;
    if (this.modo === 'acudiente') {
      url = environment.clients;
      params.fields = 'id,tipo_documento,numero_documento,nombre,apellido,celular,email,direccion';
    } else {
      url = environment.students;
      params.fields = 'id,tipo_documento,numero_documento,nombre,apellido,grado,colegio_id.nombre,acudiente.id,acudiente.nombre,acudiente.apellido,acudiente.tipo_documento,acudiente.numero_documento';
    }
    this.http.get<any>(url, { params }).subscribe({
      next: (r) => {
        this.buscando = false;
        this.encontrado = (r?.data || [])[0] || null;
        if (this.encontrado) this.paso = 'confirmar';
        else if (this.modo === 'acudiente') this.paso = 'crear';
        else this.error = 'No existe un estudiante con ese documento. Verifique el tipo y el número de documento.';
        this.cdr.detectChanges();
      },
      error: () => {
        this.buscando = false;
        this.error = 'No se pudo realizar la búsqueda. Intente de nuevo.';
        this.cdr.detectChanges();
      }
    });
  }

  volver(): void {
    this.paso = 'buscar';
    this.encontrado = null;
    this.error = '';
    this.cdr.detectChanges();
  }

  /** Confirma el cambio con un acudiente o estudiante que ya existe. */
  confirmar(): void {
    if (!this.encontrado || this.sinCambio || this.guardando) return;
    if (this.modo === 'acudiente') this.asignar(this.estudiante, this.encontrado);
    else this.asignar(this.encontrado, this.acudiente);
  }

  /** Crea el acudiente nuevo y lo asigna al estudiante. */
  crearYAsignar(): void {
    if (this.nuevo.invalid || this.guardando) { this.nuevo.markAllAsTouched(); return; }
    const v = this.nuevo.value;
    const limpio = (x: any) => String(x ?? '').trim();
    const cliente = {
      tipo_documento: this.busqueda.value.tipo,
      numero_documento: limpio(this.busqueda.value.numero),
      nombre: limpio(v.nombre),
      apellido: limpio(v.apellido),
      celular: limpio(v.celular),
      email: limpio(v.email),
      direccion: limpio(v.direccion)
    };
    this.guardando = true;
    this.error = '';
    this.cdr.detectChanges();
    this.http.post<any>(environment.clients, cliente).subscribe({
      next: (r) => {
        this.guardando = false;
        this.asignar(this.estudiante, r?.data || cliente);
      },
      error: (e) => {
        this.guardando = false;
        this.error = e?.error?.errors?.[0]?.extensions?.code === 'RECORD_NOT_UNIQUE'
          ? 'Ya existe un acudiente con ese documento. Vuelva a buscarlo.'
          : 'No se pudo crear el acudiente. Revise los datos e intente de nuevo.';
        this.cdr.detectChanges();
      }
    });
  }

  private asignar(estudiante: any, acudiente: any): void {
    if (!estudiante?.id || !acudiente?.id) { this.error = 'Faltan datos para realizar el cambio.'; return; }
    this.guardando = true;
    this.error = '';
    this.cdr.detectChanges();
    this.http.patch<any>(`${environment.students}/${estudiante.id}`, { acudiente: acudiente.id }).subscribe({
      next: () => {
        this.guardando = false;
        this.cambiado.emit({ estudiante, acudiente });
      },
      error: () => {
        this.guardando = false;
        this.error = 'No se pudo cambiar el acudiente. Intente de nuevo.';
        this.cdr.detectChanges();
      }
    });
  }

  invalido(form: FormGroup, campo: string): boolean {
    const c = form.get(campo);
    return !!c && c.invalid && c.touched;
  }
}
