import { Component, inject, OnInit } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AuthService,
  BasePageComponent,
  NotificationService,
  VuiModule,
} from '@vui/ui';
import { safeReturnUrl } from '../../return-url';

@Component({
  selector: 'lib-register',
  standalone: true,
  imports: [VuiModule, BasePageComponent],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent implements OnInit {
  authService = inject(AuthService);
  fb = inject(FormBuilder);
  router = inject(Router);
  route = inject(ActivatedRoute);
  notification = inject(NotificationService);

  registerForm: FormGroup;

  /** Where the user was heading when they were asked to log in, the front page by default. */
  returnUrl = safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));

  constructor() {
    this.registerForm = this.fb.group(
      {
        email: ['', [Validators.required, Validators.email]],
        password: ['', [Validators.required, Validators.minLength(3)]],
        repeatPassword: ['', [Validators.required]],
      },
      { validators: this.passwordsMatchValidator } // Attach custom validator here
    );
  }

  ngOnInit() {
    if (this.authService.isAuthenticated()) {
      this.router.navigateByUrl(this.returnUrl);
    }
  }

  get email() {
    return this.registerForm.get('email')!;
  }

  get password() {
    return this.registerForm.get('password')!;
  }

  get repeatPassword() {
    return this.registerForm.get('repeatPassword')!;
  }

  passwordsMatchValidator(
    form: AbstractControl
  ): { [key: string]: boolean } | null {
    const password = form.get('password')?.value;
    const repeatPassword = form.get('repeatPassword')?.value;

    if (password && repeatPassword && password !== repeatPassword) {
      return { passwordsMismatch: true };
    }
    return null;
  }

  onLogin() {
    this.router.navigate(['/login'], {
      queryParams: this.returnUrl === '/' ? {} : { returnUrl: this.returnUrl },
    });
  }

  onSubmit(): void {
    if (this.registerForm.valid) {
      const { email, password } = this.registerForm.value;
      // Simulating login API call
      this.authService.register(email, password).subscribe(
        (_) => {
          this.authService.login(email, password).subscribe(
            () => {
              this.router.navigateByUrl(this.returnUrl);
            },
            (err) => this.notification.showHttpErrorResponse(err)
          );
        },
        (err) => {
          this.notification.showHttpErrorResponse(err);
        }
      );
    }
  }
}
