import { Component } from '@angular/core';
import { VuiModule } from '../../modules/vui.module';

/**
 * @deprecated Only used by the legacy pages. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'vui-tutorial',
  standalone: true,
  imports: [VuiModule],
  templateUrl: './tutorial.component.html',
  styleUrl: './tutorial.component.scss',
})
export class TutorialComponent {
  isLinear = false;
  notShowAgain = false;

  onNotShowAgain() {
    if (this.notShowAgain) {
      localStorage.setItem('showTutorial', '0');
    } else {
      localStorage.removeItem('showTutorial');
    }
  }
}
