import { Component, inject, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AuthService,
  BasePageComponent,
  NotificationService,
  VuiModule,
} from '@vui/ui';
import { safeReturnUrl } from '../../return-url';
@Component({
  selector: 'lib-login',
  standalone: true,
  imports: [VuiModule, BasePageComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent implements OnInit {
  authService = inject(AuthService);
  fb = inject(FormBuilder);
  router = inject(Router);
  route = inject(ActivatedRoute);
  notification = inject(NotificationService);

  loginForm: FormGroup;

  /** Where the user was heading when they were asked to log in, the front page by default. */
  returnUrl = safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));

  constructor() {
    this.loginForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(3)]],
    });
  }

  ngOnInit() {
    if (this.authService.isAuthenticated()) {
      this.router.navigateByUrl(this.returnUrl);
    }
  }

  onRegister() {
    // Keeps the way back, so a new account lands on the page they came from.
    this.router.navigate(['/register'], {
      queryParams: this.returnUrl === '/' ? {} : { returnUrl: this.returnUrl },
    });
  }

  onSubmit(): void {
    if (this.loginForm.valid) {
      const { email, password } = this.loginForm.value;
      // Simulating login API call
      this.authService.login(email, password).subscribe(
        () => {
          this.router.navigateByUrl(this.returnUrl);
        },
        (err) => this.notification.showHttpErrorResponse(err)
      );
    }
  }
}
