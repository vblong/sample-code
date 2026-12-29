import { Component, forwardRef, Input } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { VuiModule } from '../../modules/vui.module';

/**
 * @deprecated Only used by the legacy pages. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'vui-slide-toggle',
  imports: [VuiModule],
  templateUrl: './slide-toggle.component.html',
  styleUrl: './slide-toggle.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SlideToggleComponent),
      multi: true,
    },
  ],
})
export class SlideToggleComponent implements ControlValueAccessor {
  @Input() label = 'Slide me';

  value = false;
  onChange = (_: boolean) => {
    return;
  };
  onTouched = () => {
    return;
  };

  writeValue(obj: boolean): void {
    this.value = !!obj;
  }
  registerOnChange(fn: (val: boolean) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState?(_: boolean): void {
    return;
  }

  onToggle(): void {
    this.onChange(this.value);
  }
}
