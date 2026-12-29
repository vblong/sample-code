import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FaceswapImgComponent } from './faceswap-img.component';

describe('FaceswapImgComponent', () => {
  let component: FaceswapImgComponent;
  let fixture: ComponentFixture<FaceswapImgComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FaceswapImgComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(FaceswapImgComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
