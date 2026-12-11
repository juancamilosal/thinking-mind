import { ChangeDetectorRef, Component, NgZone, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { StorageServices } from '../../../../core/services/storage.services';

/** Mismas reglas que exige el servidor: 8 caracteres o más, con letras y números. */
const claveSegura = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '');
  return v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v) ? null : { debil: true };
};

@Component({
  selector: 'app-cambiar-clave',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <div class="tm-pagina">
      <div class="cc-caja">
        <div class="tm-migas">Mi cuenta</div>
        <div class="tm-titulo"><div><h1>Cambiar contraseña</h1><p>Crea una contraseña que solo tú conozcas.</p></div></div>

        @if (obligatorio) {
          <div class="cc-aviso" role="status">
            <b>Estás usando una contraseña temporal.</b>
            <span>Para continuar, crea tu propia contraseña.</span>
          </div>
        }

        <form class="tm-tarjeta" [formGroup]="form" (ngSubmit)="guardar()" novalidate>
          <div class="tm-tarjeta-cuerpo cc-cuerpo">
            <label class="cc-lbl" for="cc-nueva">Nueva contraseña
              <input id="cc-nueva" class="tm-campo" [type]="ver ? 'text' : 'password'" formControlName="nueva" autocomplete="new-password">
            </label>
            <ul class="cc-reglas">
              <li [class.ok]="largo">{{ largo ? '✓' : '•' }} Mínimo 8 caracteres</li>
              <li [class.ok]="letrasYNumeros">{{ letrasYNumeros ? '✓' : '•' }} Letras y números</li>
            </ul>
            <label class="cc-lbl" for="cc-confirmar">Repite la contraseña
              <input id="cc-confirmar" class="tm-campo" [type]="ver ? 'text' : 'password'" formControlName="confirmar" autocomplete="new-password">
            </label>
            @if (form.get('confirmar')?.touched && !coinciden) {
              <p class="cc-err">Las contraseñas no coinciden</p>
            }
            <label class="cc-check"><input type="checkbox" [checked]="ver" (change)="ver = !ver"> Mostrar contraseña</label>
            @if (error) { <p class="cc-msg cc-msg-mal" role="alert">{{ error }}</p> }
            @if (listo) { <p class="cc-msg cc-msg-ok" role="status">Tu contraseña se actualizó.</p> }
            <button type="submit" class="tm-btn tm-btn-prim cc-boton" [disabled]="guardando">
              {{ guardando ? 'Guardando…' : 'Guardar contraseña' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  `,
  styles: [`
    .cc-caja { max-width: 460px; margin: 0 auto; }
    .cc-aviso { display: flex; flex-direction: column; gap: 2px; background: #FFFBEB; border: 1px solid #FDE68A; color: #92400E; border-radius: 14px; padding: 12px 14px; font-size: 13.5px; margin-bottom: 14px; }
    .cc-cuerpo { display: flex; flex-direction: column; gap: 12px; }
    .cc-lbl { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; font-weight: 600; color: #334155; }
    .cc-lbl .tm-campo { width: 100%; font-size: 14px; padding: 10px 12px; }
    .cc-reglas { list-style: none; margin: -4px 0 0; padding: 0; font-size: 12.5px; color: var(--tm-gris); display: flex; gap: 14px; flex-wrap: wrap; }
    .cc-reglas .ok { color: #047857; font-weight: 600; }
    .cc-err { color: var(--tm-rojo); font-size: 12.5px; margin: -6px 0 0; }
    .cc-check { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #475569; cursor: pointer; }
    .cc-check input { width: 16px; height: 16px; accent-color: var(--tm-azul); }
    .cc-msg { border-radius: 11px; padding: 10px 12px; font-size: 13px; margin: 0; }
    .cc-msg-mal { background: #FEF2F2; color: #B91C1C; border: 1px solid #FECACA; }
    .cc-msg-ok { background: #ECFDF5; color: #047857; border: 1px solid #A7F3D0; }
    .cc-boton { width: 100%; }
  `],
})
export class CambiarClave {
  private http = inject(HttpClient);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private zone = inject(NgZone);

  ver = false;
  guardando = false;
  listo = false;
  error = '';
  obligatorio = StorageServices.getCurrentUser()?.debe_cambiar_clave === true;
  form = this.fb.group({
    nueva: ['', [Validators.required, claveSegura]],
    confirmar: ['', Validators.required],
  });

  constructor() {
    this.form.valueChanges.subscribe(() => this.cdr.detectChanges());
  }

  private get valor(): string { return String(this.form.value.nueva ?? ''); }
  get largo(): boolean { return this.valor.length >= 8; }
  get letrasYNumeros(): boolean { return /[A-Za-z]/.test(this.valor) && /\d/.test(this.valor); }
  get coinciden(): boolean { return this.form.value.nueva === this.form.value.confirmar; }

  guardar(): void {
    this.form.markAllAsTouched();
    this.error = '';
    this.listo = false;
    if (this.form.get('nueva')?.invalid) {
      this.error = 'La contraseña debe tener al menos 8 caracteres, con letras y números.';
      return;
    }
    if (this.form.invalid || !this.coinciden) return;
    this.guardando = true;
    // El servidor cambia la clave del usuario que inició sesión y quita la marca de clave temporal
    this.http.post(`${environment.willGo}/cambiar-clave`, { nueva: this.valor }).subscribe({
      next: () => {
        this.zone.run(() => {
          this.guardando = false;
          this.listo = true;
          const usuario = StorageServices.getCurrentUser();
          if (usuario) StorageServices.setUserData({ ...usuario, debe_cambiar_clave: false });
          this.form.reset();
          if (this.obligatorio) {
            this.obligatorio = false;
            this.router.navigateByUrl('/private');
          }
          this.cdr.detectChanges();
        });
      },
      error: (e) => {
        this.zone.run(() => {
          this.guardando = false;
          this.error = e?.error?.errors?.[0]?.message || 'No se pudo cambiar la contraseña. Intenta de nuevo.';
          this.cdr.detectChanges();
        });
      },
    });
  }
}
