import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, of, Subject, switchMap, tap, finalize } from 'rxjs';
import { User } from '../models/user.model';

export interface GuestUser {
  id?: number;
  email: string;
  full_name: string;
  avatar_url?: string;
  phone?: string;
  role: 'user';
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private apiUrl = '/api/auth';
  
  // Reactive user state for Lodge Administrator & Registered Users
  currentUserSignal = signal<User | null>(null);

  isLoggedIn = computed(() => !!this.currentUserSignal());
  canBook = computed(() => this.isAdmin() || this.currentUserSignal()?.role === 'staff');
  isAdmin = computed(() => this.currentUserSignal()?.role === 'admin');
  isUser = computed(() => this.currentUserSignal()?.role === 'user');
  currentUser = computed(() => this.currentUserSignal());

  // Reactive user state for Online Guests (Gmail Sign-In)
  currentGuestSignal = signal<GuestUser | null>(null);
  isGuestLoggedIn = computed(() => !!this.currentGuestSignal() || !!this.currentUserSignal());
  currentGuest = computed(() => {
    if (this.currentGuestSignal()) return this.currentGuestSignal();
    const u = this.currentUserSignal();
    if (u) {
      return {
        id: u.id,
        email: u.email || `${u.username}@gmail.com`,
        full_name: u.full_name,
        avatar_url: u.avatar_url,
        phone: u.phone,
        role: 'user' as const
      };
    }
    return null;
  });

  constructor(private http: HttpClient, private router: Router) {
    // Restore user session (admin or regular user)
    const savedUser = localStorage.getItem('lodge_user');
    if (savedUser) {
      try {
        const u = JSON.parse(savedUser);
        if (u && (u.role === 'admin' || u.role === 'user' || u.role === 'staff')) {
          this.currentUserSignal.set(u);
          if (u.role === 'user' && !localStorage.getItem('lodge_guest')) {
            const guest: GuestUser = {
              id: u.id,
              email: u.email || `${u.username}@gmail.com`,
              full_name: u.full_name,
              avatar_url: u.avatar_url,
              phone: u.phone,
              role: 'user'
            };
            this.currentGuestSignal.set(guest);
            localStorage.setItem('lodge_guest', JSON.stringify(guest));
          }
        } else {
          localStorage.removeItem('lodge_user');
        }
      } catch {
        localStorage.removeItem('lodge_user');
      }
    }

    // Restore guest Gmail session
    const savedGuest = localStorage.getItem('lodge_guest');
    if (savedGuest) {
      try {
        const g = JSON.parse(savedGuest);
        this.currentGuestSignal.set(g);
      } catch {
        localStorage.removeItem('lodge_guest');
      }
    }
  }

  checkAccount(identifier: string): Observable<{ exists: boolean; message: string; username?: string; email?: string; full_name?: string }> {
    return this.http.get<{ exists: boolean; message: string; username?: string; email?: string; full_name?: string }>(
      `${this.apiUrl}/check-account`,
      { params: { identifier } }
    );
  }


  otp = signal<{ challengeId: string; destination: string } | null>(null);
  verifying = signal(false);
  otpError = signal('');
  private result?: Subject<{ message: string; user: User }>;

  private authenticate(route: string, data: object) {
    return this.http.post<{ challengeId: string; destination: string } | { message: string; user: User }>(this.apiUrl + route, data).pipe(
      switchMap(challenge => {
        if ('user' in challenge) return of(challenge);
        this.cancelOtp();
        const result = new Subject<{ message: string; user: User }>();
        this.result = result;
        this.otpError.set('');
        this.otp.set(challenge);
        return result.pipe(finalize(() => {
          if (this.result === result) {
            this.result = undefined;
            this.otp.set(null);
            this.verifying.set(false);
          }
        }));
      }),
      tap(({ user }) => {
        this.logoutGuest();
        this.currentUserSignal.set(user);
        localStorage.setItem('lodge_user', JSON.stringify(user));
        if (user.role === 'user' && user.email) {
          const guest: GuestUser = { ...user, email: user.email, role: 'user' };
          this.currentGuestSignal.set(guest);
          localStorage.setItem('lodge_guest', JSON.stringify(guest));
        }
      })
    );
  }

  cancelOtp() {
    this.result?.error({ error: { error: 'Verification cancelled.' } });
  }

  verifyOtp(code: string) {
    const result = this.result;
    if (!result || this.verifying() || !/^[0-9]{6}$/.test(code)) return;
    this.verifying.set(true);
    this.http.post<{ challengeId: string; destination: string } | { message: string; user: User }>(this.apiUrl + '/verify-otp', {
      challengeId: this.otp()?.challengeId, code
    }).subscribe({
      next: response => {
        if (result !== this.result) return;
        if ('challengeId' in response) {
          this.verifying.set(false);
          this.otpError.set('');
          this.otp.set(response);
          return;
        }
        result.next(response);
        result.complete();
      },
      error: err => {
        if (result !== this.result) return;
        this.verifying.set(false);
        if (err.status === 401) this.otpError.set(err.error.error);
        else result.error(err);
      }
    });
  }

  editAccount(data: {username: string; email: string; currentPassword: string; newPassword: string; confirmPassword: string}) {
    return this.authenticate('/account', {...data, id: this.currentUser()?.id});
  }

  register(data: { full_name: string; username: string; email: string; phone?: string; password: string; confirmPassword: string }) {
    return this.authenticate('/register', data);
  }

  login(credentials: { username: string; password: string }) {
    return this.authenticate('/login', credentials);
  }

  loginWithGoogle(email: string, full_name?: string, avatar_url?: string, tokens?: {accessToken?: string; idToken?: string}) {
    return this.authenticate('/google-login', { email, full_name, avatar_url, ...tokens });
  }

  loginAdminWithGoogle(email: string, full_name?: string, avatar_url?: string, tokens?: {accessToken?: string; idToken?: string}) {
    return this.loginWithGoogle(email, full_name, avatar_url, tokens);
  }

  logoutGuest() {
    this.currentGuestSignal.set(null);
    this.currentUserSignal.set(null);
    localStorage.removeItem('lodge_guest');
    localStorage.removeItem('lodge_user');
  }

  logout() {
    this.currentUserSignal.set(null);
    this.currentGuestSignal.set(null);
    localStorage.removeItem('lodge_user');
    localStorage.removeItem('lodge_guest');
    this.router.navigate(['/login']);
  }
}
