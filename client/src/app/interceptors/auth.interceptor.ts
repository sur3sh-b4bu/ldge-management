import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';

/**
 * Authentication and RBAC Interceptor:
 * Automatically appends x-user-role, x-user-id, and x-user-name headers
 * to all outgoing API requests so backend middleware can enforce permissions.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  // Angular's development server runs separately. The built app uses its own origin.
  const url = location.port === '4200' ? location.protocol + '//' + location.hostname + ':3000' + req.url : req.url;
  const authService = inject(AuthService);
  const user = authService.currentUser();
  const guest = authService.currentGuest();

  // Determine user role
  const role = user?.role || (guest ? 'user' : 'anonymous');
  const userId = user?.id?.toString() || guest?.id?.toString() || '';
  const userName = user?.username || user?.email || guest?.email || '';

  const cloned = req.clone({
    url,
    setHeaders: {
      ...(user?.deskToken && (req.url.startsWith('/api/settings') || req.url.startsWith('/api/payments/') || req.url.endsWith('/admin-confirm'))
        ? {Authorization: 'Bearer ' + user.deskToken} : {}),
      'x-user-role': role,
      'x-user-id': userId,
      'x-user-name': userName
    }
  });

  return next(cloned);
};
