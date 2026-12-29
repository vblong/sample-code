import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FlatRadioButtonComponent } from './flat-radio-buttons.component';

describe('FlatRadioButtonComponent', () => {
  let component: FlatRadioButtonComponent;
  let fixture: ComponentFixture<FlatRadioButtonComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlatRadioButtonComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(FlatRadioButtonComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
