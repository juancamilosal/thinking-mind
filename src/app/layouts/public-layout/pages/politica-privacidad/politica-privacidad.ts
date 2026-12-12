import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { POLITICA_DATOS } from '../../../../core/const/PoliticaDatos';

/** Página pública con la Política de Tratamiento de Datos Personales (Ley 1581 de 2012). */
@Component({
  selector: 'app-politica-privacidad',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './politica-privacidad.html',
  styleUrls: ['./politica-privacidad.css']
})
export class PoliticaPrivacidad {
  readonly p = POLITICA_DATOS;

  readonly indice = [
    ['responsable', 'Responsable del tratamiento'],
    ['marco', 'Marco legal'],
    ['definiciones', 'Definiciones'],
    ['principios', 'Principios'],
    ['datos', 'Datos que tratamos'],
    ['finalidades', 'Finalidades del tratamiento'],
    ['menores', 'Datos de niños, niñas y adolescentes'],
    ['sensibles', 'Datos sensibles'],
    ['autorizacion', 'Autorización del titular'],
    ['derechos', 'Derechos de los titulares'],
    ['deberes', 'Deberes de Thinking Mind'],
    ['terceros', 'Encargados, transmisión y transferencia'],
    ['seguridad', 'Seguridad de la información'],
    ['consultas', 'Consultas y reclamos'],
    ['vigencia', 'Vigencia y cambios']
  ];

  ir(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  imprimir(): void {
    window.print();
  }
}
