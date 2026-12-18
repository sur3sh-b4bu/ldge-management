import { DayBookComponent } from './components/daybook.component';
import { inject } from '@angular/core';
import { AuthService } from './services/auth.service';
import { Routes } from '@angular/router';
import { LoginComponent } from './components/login/login.component';
import { OnlineBookingComponent } from './components/online-booking/online-booking.component';
import { DashboardComponent } from './components/dashboard/dashboard.component';
import { RoomListComponent } from './components/rooms/room-list.component';
import { GuestListComponent } from './components/guests/guest-list.component';
import { BookingListComponent } from './components/bookings/booking-list.component';
import { FinanceComponent } from './components/finance/finance.component';
import { SettingsComponent } from './components/settings/settings.component';
import { adminGuard } from './guards/auth.guard';

export const routes: Routes = [
  // First load default: Administrator & Manager Login (Normal + Gmail Login)
  { path: '', redirectTo: '/login', pathMatch: 'full' },
  
  // Administrator & Operations Sign-In
  { path: 'login', component: LoginComponent },

  // Public Customer / Guest Portal
  { path: 'online-booking', component: OnlineBookingComponent },

  // Administrative Console - Strictly Restricted to Admin Role Only
  { path: 'dashboard', component: DashboardComponent, canActivate: [adminGuard] },
  { path: 'rooms', component: RoomListComponent, canActivate: [adminGuard] },
  { path: 'guests', component: GuestListComponent, canActivate: [adminGuard] },
  { path: 'bookings', component: BookingListComponent, canActivate: [(route, state) => inject(AuthService).canBook() || adminGuard(route, state)] },
  { path: 'daybook', component: DayBookComponent, canActivate: [adminGuard] },
  { path: 'finance', component: FinanceComponent, canActivate: [adminGuard] },
  { path: 'settings', component: SettingsComponent, canActivate: [adminGuard] },

  // Fallback route
  { path: '**', redirectTo: '/login' }
];
