import { AfterViewInit, Component, Input } from '@angular/core';
import { VuiModule } from '../../modules/vui.module';

@Component({
  selector: 'vui-before-after-slider',
  standalone: true,
  imports: [VuiModule],
  templateUrl: './before-after-slider.component.html',
  styleUrl: './before-after-slider.component.scss',
})
export class BeforeAfterSliderComponent implements AfterViewInit {
  sliderValue = 50;
  sliderButtonLeft = 'calc(50% - 18px)';
  @Input() beforeImageUrl = '';
  @Input() afterImageUrl = '';
  ngAfterViewInit(): void {
    const slider = document.getElementById('sliderInput') as HTMLInputElement;
    const afterImage = document.querySelector('.after-image') as HTMLElement;

    slider.addEventListener('input', () => {
      this.sliderValue = Number(slider.value);
      this.sliderButtonLeft = `calc(${this.sliderValue}% - 18px)`;
      afterImage.style.clipPath = `inset(0 ${
        100 - Number(this.sliderValue)
      }% 0 0)`;
    });
  }
}
