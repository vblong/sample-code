import {
  HttpHandlerFn,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '@vui/ui';
export const authInterceptor: HttpInterceptorFn = (
  req: HttpRequest<any>,
  next: HttpHandlerFn
) => {
  const token = inject(AuthService).getToken();

  // Clone the request and add the Authorization header if token exists
  if (token) {
    const newReq = req.clone({
      headers: req.headers.append('authorization', token),
    });
    return next(newReq);
  }

  // If no token, pass the request as is
  return next(req);
};
