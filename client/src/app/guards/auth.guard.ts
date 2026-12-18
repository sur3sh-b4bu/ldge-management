import { inject } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';

/**
 * Production-grade Administrative Guard:
 * Strictly restricts access to internal management routes (/dashboard, /rooms, /guests, /bookings, /finance, /settings).
 * ONLY verified administrators (role === 'admin') can enter.
 * Any guest or customer who attempts to access admin routes is immediately bounced to /online-booking.
 * Unauthenticated users are redirected to /login.
 */
export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const notification = inject(NotificationService);

  if (auth.isLoggedIn() && auth.isAdmin()) {
    return true;
  }

  // If a guest/customer is logged in, restrict them exclusively to the online booking portal
  if (auth.isGuestLoggedIn() || auth.currentUser()?.role === 'user') {
    notification.warning('Access restricted: Only administrators can access internal management desk.');
    router.navigate(['/online-booking']);
    return false;
  }

  // Unauthenticated user
  router.navigate(['/login']);
  return false;
};

// authGuard delegates directly to adminGuard for absolute route safety
export const authGuard: CanActivateFn = adminGuard;
