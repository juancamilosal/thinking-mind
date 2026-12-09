import { Component, Input, Output, EventEmitter } from '@angular/core';

import { School } from '../../../../../core/models/School';

@Component({
  selector: 'app-school-detail',
  standalone: true,
  imports: [],
  templateUrl: './school-detail.html',
  styleUrls: ['../../students/tm-comun.css']
})
export class SchoolDetail {
  @Input() school: School | null = null;
  @Output() close = new EventEmitter<void>();
  @Output() edit = new EventEmitter<School>();

  onClose() {
    this.close.emit();
  }

  onEdit() {
    if (this.school) {
      this.edit.emit(this.school);
    }
  }
}