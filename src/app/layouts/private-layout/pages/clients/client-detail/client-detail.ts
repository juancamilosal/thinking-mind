import { Component, Input, Output, EventEmitter } from '@angular/core';

import { Client } from '../../../../../core/models/Clients';

@Component({
  selector: 'app-client-detail',
  standalone: true,
  imports: [],
  templateUrl: './client-detail.html',
  styles: [`
    .tm-fondo-modal { position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(15, 23, 42, .45); backdrop-filter: blur(2px); }
    .tm-modal { background: #fff; border-radius: 18px; width: 100%; max-width: 640px; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 30px 60px -20px rgba(15, 23, 42, .35); }
    .tm-modal-cuerpo { padding: 6px 20px 18px; overflow-y: auto; }
    .tm-modal-cab { display: flex; align-items: center; gap: 12px; padding: 18px 20px; border-bottom: 1px solid #E2E8F0; }
    .tm-modal-cab h2 { font-size: 16px; font-weight: 700; color: #0F172A; }
    .tm-modal-cab p { font-size: 12.5px; color: #64748B; }
    .tm-modal-pie { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 20px; border-top: 1px solid #E2E8F0; background: #F8FAFC; }
    .tm-seccion { font-size: 11.5px; letter-spacing: .06em; text-transform: uppercase; color: #64748B; font-weight: 600; margin: 16px 0 2px; }
    .tm-hijo { border: 1px solid #E2E8F0; border-radius: 12px; padding: 10px 12px; margin-top: 8px; }
    .tm-hijo b { display: block; font-size: 13.5px; font-weight: 600; color: #0F172A; }
    .tm-hijo span { display: block; font-size: 12px; color: #64748B; }
  `]
})
export class ClientDetail {
  @Input() client: Client | null = null;
  @Output() close = new EventEmitter<void>();
  @Output() edit = new EventEmitter<Client>();

  onClose() {
    this.close.emit();
  }

  onEdit() {
    if (this.client) {
      this.edit.emit(this.client);
    }
  }
}