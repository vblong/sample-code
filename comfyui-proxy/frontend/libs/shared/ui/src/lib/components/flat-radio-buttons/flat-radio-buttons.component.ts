import { Component, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export interface FlatRadio<T> {
  id: string | number;
  title: string;
  subtitle?: string;
  active?: boolean;
  topRightIcon?: string;
  topRightIconType?: 'material' | 'custom';
  icon?: string;
  iconType?: 'material' | 'custom';
  data: T;
}

/**
 * @deprecated Only used by the legacy pages. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'vui-flat-radio-button',
  imports: [MatIconModule],
  templateUrl: './flat-radio-buttons.component.html',
  styleUrl: './flat-radio-buttons.component.scss',
})
export class FlatRadioButtonComponent {
  buttons = input.required<FlatRadio<any>[]>();

  valueChanged = output<FlatRadio<any>>();

  onClicked(id: string | number) {
    for (const btn of this.buttons()) {
      btn.active = id === btn.id;
      if (id === btn.id) this.valueChanged.emit(btn);
    }
  }
}
