import { PasswordHintComponent, strongPassword } from '../password-hint.component';
import { RecoveryComponent } from '../recovery.component';
import { Component, OnInit, AfterViewInit, signal, NgZone, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { SettingsService } from '../../services/settings.service';
import { NotificationService } from '../../services/notification.service';

declare const google: any;

function parseJwt(token: string): any {
  try {
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [RecoveryComponent, PasswordHintComponent, CommonModule, FormsModule, ReactiveFormsModule, RouterModule],
  template: `
    @if (recovery(); as mode) {
      <app-recovery [locked]="mode === 'locked'" [identifier]="loginForm.value.username || ''"
                    (closed)="recovery.set(null)" (saved)="recovered($event)"></app-recovery>
    }
    <div [attr.inert]="recovery() || authService.otp() ? '' : null" class="login-wrapper d-flex align-items-center justify-content-center min-vh-100 p-3">
      <div class="login-container card border-0 shadow-lg rounded-4 overflow-hidden w-100" style="max-width: 980px;">
        <div class="row g-0">
          
          <!-- Left Hero Branding Column -->
          <div class="col-lg-5 d-none d-lg-flex flex-column justify-content-between p-5 text-white hero-bg">
            <div>
              <div class="d-flex align-items-center gap-2 mb-4">
                <div class="brand-badge rounded-3 bg-white text-primary d-flex align-items-center justify-content-center shadow-sm">
                  <i class="bi bi-building fs-4"></i>
                </div>
                <h4 class="fw-bolder mb-0 text-white tracking-tight">Lodge<span class="text-warning">Pro</span></h4>
              </div>

              <span class="badge bg-warning text-dark fw-bold text-uppercase px-2 py-1 mb-2" style="font-size: 0.68rem; letter-spacing: 0.5px;">
                Tuticorin Coastal Edition
              </span>
              <h3 class="fw-bold lh-sm mb-3">Lodge Operations & Management</h3>
              <p class="text-white-50 small mb-4">
                Production-grade portal for lodge room inventory, live tariff controls, financial reporting, and guest check-ins on Beach Road, Tuticorin.
              </p>
            </div>

            <!-- Real Features Overview -->
            <div class="d-flex flex-column gap-3">
              <div class="d-flex align-items-center gap-3">
                <div class="icon-circle bg-white bg-opacity-10 text-white">
                  <i class="bi bi-shield-check"></i>
                </div>
                <div>
                  <div class="small fw-bold">Secure Access</div>
                  <div class="small text-white-50">Authorized management credentials & Google Sign-In</div>
                </div>
              </div>

              <div class="d-flex align-items-center gap-3">
                <div class="icon-circle bg-white bg-opacity-10 text-white">
                  <i class="bi bi-speedometer2"></i>
                </div>
                <div>
                  <div class="small fw-bold">Executive Operations Desk</div>
                  <div class="small text-white-50">Floor occupancy, room statuses & live revenue KPIs</div>
                </div>
              </div>

              <div class="d-flex align-items-center gap-3">
                <div class="icon-circle bg-white bg-opacity-10 text-white">
                  <i class="bi bi-geo-alt-fill"></i>
                </div>
                <div>
                  <div class="small fw-bold">Tuticorin Location & GPS</div>
                  <div class="small text-white-50">Pinpoint Beach Road directions & turn-by-turn routing</div>
                </div>
              </div>
            </div>

            <div class="pt-4 border-top border-white border-opacity-10 text-white-50 small d-flex justify-content-between align-items-center">
              <span>LodgePro Hospitality</span>
              <span class="text-success fw-bold"><i class="bi bi-circle-fill me-1 small"></i>System Active</span>
            </div>
          </div>

          <!-- Right Authentication Form Column -->
          <div class="col-lg-7 p-4 p-md-5 bg-white d-flex flex-column justify-content-between">
            <div>
              
              <!-- Header -->
              <div class="d-flex justify-content-between align-items-center mb-3">
                <div>
                  <h3 class="fw-bolder text-dark mb-1">
                    {{ activeTab() === 'signin' ? 'Sign In to Dashboard' : 'Create Account' }}
                  </h3>
                  <p class="text-muted small mb-0">
                    {{ activeTab() === 'signin' ? 'Access your Tuticorin lodge operations dashboard' : 'Register a new lodge account' }}
                  </p>
                </div>
                <div class="d-lg-none brand-badge rounded-3 bg-primary text-white d-flex align-items-center justify-content-center shadow-sm">
                  <i class="bi bi-building fs-5"></i>
                </div>
              </div>

              <!-- ================= GOOGLE SIGN-IN ================= -->
              <div class="google-login-box mb-3">
                <button type="button" class="btn btn-white border w-100 py-2 d-flex align-items-center justify-content-center gap-2 rounded-pill shadow-sm fw-semibold text-dark hover-shadow"
                        (click)="triggerRealGoogleOAuth()" [disabled]="isGoogleLoggingIn()">
                  @if (isGoogleLoggingIn()) {
                    <span class="spinner-border spinner-border-sm text-primary" role="status"></span>
                    <span class="small">Signing in with Google...</span>
                  } @else {
                    <svg width="18" height="18" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                    </svg>
                    <span>Sign in with Google</span>
                  }
                </button>
              </div>

              <!-- ================= DIVIDER ================= -->
              <div class="d-flex align-items-center my-3">
                <hr class="flex-grow-1 my-0">
                <span class="px-3 text-muted fw-bold" style="font-size: 0.68rem; letter-spacing: 0.8px;">OR SIGN IN WITH PASSWORD</span>
                <hr class="flex-grow-1 my-0">
              </div>

              <!-- ================= TABS: SIGN IN vs SIGN UP ================= -->
              <ul class="nav nav-pills nav-fill mb-3 bg-light p-1 rounded-pill border">
                <li class="nav-item">
                  <button type="button" class="nav-link rounded-pill py-1 fw-bold small"
                          [class.active]="activeTab() === 'signin'"
                          (click)="setTab('signin')">
                    <i class="bi bi-box-arrow-in-right me-1"></i>Sign In
                  </button>
                </li>
                <li class="nav-item">
                  <button type="button" class="nav-link rounded-pill py-1 fw-bold small"
                          [class.active]="activeTab() === 'signup'"
                          (click)="setTab('signup')">
                    <i class="bi bi-person-plus me-1"></i>Sign Up (New Account)
                  </button>
                </li>
              </ul>

              <!-- ================= ACCOUNT ALREADY EXISTS ALERT BANNER ================= -->
              @if (accountExistsAlert(); as alert) {
                <div class="alert alert-warning border-warning shadow-sm rounded-3 d-flex align-items-center justify-content-between p-3 mb-3">
                  <div class="d-flex align-items-start gap-2">
                    <i class="bi bi-exclamation-triangle-fill text-warning fs-5 mt-1"></i>
                    <div>
                      <div class="fw-bold text-dark">Account Already Exists!</div>
                      <div class="small text-secondary">{{ alert.message }}</div>
                    </div>
                  </div>
                  <button type="button" class="btn btn-warning btn-sm fw-bold px-3 py-1 shadow-sm text-nowrap ms-2"
                          (click)="switchToSignInWithEmail(alert.email)">
                    Sign In Now &rarr;
                  </button>
                </div>
              }

              <!-- ================= NO ACCOUNT FOUND ALERT BANNER ================= -->
              @if (accountNotFoundAlert(); as alert) {
                <div class="alert alert-info border-info shadow-sm rounded-3 d-flex align-items-center justify-content-between p-3 mb-3">
                  <div class="d-flex align-items-start gap-2">
                    <i class="bi bi-info-circle-fill text-info fs-5 mt-1"></i>
                    <div>
                      <div class="fw-bold text-dark">No Account Found</div>
                      <div class="small text-secondary">{{ alert.message }}</div>
                    </div>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm fw-bold px-3 py-1 shadow-sm text-nowrap ms-2"
                          (click)="switchToSignUpWithEmail(alert.identifier)">
                    Create Account &rarr;
                  </button>
                </div>
              }

              <!-- TAB 1: REAL SIGN IN FORM -->
              @if (activeTab() === 'signin') {
                <form [formGroup]="loginForm" (ngSubmit)="onLogin()">
                  <div class="mb-3">
                    <label class="form-label fw-semibold text-secondary small mb-1">Username or Registered Gmail *</label>
                    <div class="input-group">
                      <span class="input-group-text bg-light border-end-0 text-muted"><i class="bi bi-person"></i></span>
                      <input type="text" class="form-control border-start-0 ps-0" formControlName="username"
                             placeholder="e.g. admin or sureshbabu.time@gmail.com" autocomplete="username">
                    </div>
                  </div>

                  <div class="mb-3">
                    <label class="form-label fw-semibold text-secondary small mb-1">Password *</label>
                    <div class="input-group">
                      <span class="input-group-text bg-light border-end-0 text-muted"><i class="bi bi-key"></i></span>
                      <input [type]="showPassword() ? 'text' : 'password'" class="form-control border-start-0 border-end-0 ps-0"
                             formControlName="password" placeholder="Enter your password" autocomplete="current-password">
                      <button class="btn btn-light border border-start-0 text-muted" type="button" (click)="togglePassword()">
                        <i class="bi" [ngClass]="showPassword() ? 'bi-eye-slash' : 'bi-eye'"></i>
                      </button>
                    </div>
                  </div>

                  <div class="d-flex justify-content-between align-items-center mb-3">
                    <div class="form-check">
                      <input class="form-check-input" type="checkbox" id="rememberMe" checked>
                      <label class="form-check-label small text-muted" for="rememberMe">Remember me</label>
                    </div>
                    <button type="button" class="btn btn-link btn-sm p-0" [disabled]="isLoading()"
                            (click)="recovery.set('forgot')">Forgot password?</button>
                  </div>

                  <button type="submit" class="btn btn-primary w-100 py-2 fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm rounded-pill"
                          [disabled]="loginForm.invalid || isLoading()">
                    @if (isLoading()) {
                      <span class="spinner-border spinner-border-sm" role="status"></span>
                      <span>Verifying Credentials...</span>
                    } @else {
                      <i class="bi bi-box-arrow-in-right fs-5"></i>
                      <span>Sign In to Dashboard</span>
                    }
                  </button>
                </form>
              }

              <!-- TAB 2: REAL SIGN UP (REGISTRATION) FORM -->
              @if (activeTab() === 'signup') {
                <form [formGroup]="registerForm" (ngSubmit)="onRegister()">
                  <div class="row g-2 mb-2">
                    <div class="col-md-6">
                      <label class="form-label fw-semibold text-secondary small mb-1">Full Name *</label>
                      <input type="text" class="form-control" formControlName="full_name"
                             placeholder="e.g. Suresh Babu" autocomplete="name">
                    </div>
                    <div class="col-md-6">
                      <label class="form-label fw-semibold text-secondary small mb-1">Mobile Phone *</label>
                      <input type="tel" class="form-control" formControlName="phone"
                             placeholder="10-digit number" maxlength="10">
                    </div>
                  </div>

                  <div class="row g-2 mb-2">
                    <div class="col-md-6">
                      <label class="form-label fw-semibold text-secondary small mb-1">Gmail / Email *</label>
                      <input type="email" class="form-control" formControlName="email"
                             (input)="onEmailInput()"
                             (blur)="checkEmailAvailability()"
                             [class.is-valid]="emailStatus().state === 'available'"
                             [class.is-invalid]="emailStatus().state === 'taken'"
                             placeholder="name@gmail.com" autocomplete="email">
                      @if (emailStatus().state === 'checking') {
                        <div class="small text-muted mt-1 d-flex align-items-center gap-1" style="font-size: 0.75rem;">
                          <span class="spinner-border spinner-border-sm text-secondary" style="width: 12px; height: 12px;"></span>
                          <span>Checking email...</span>
                        </div>
                      }
                      @if (emailStatus().state === 'available') {
                        <div class="small text-success mt-1 d-flex align-items-center gap-1 fw-semibold" style="font-size: 0.75rem;">
                          <i class="bi bi-check-circle-fill"></i>
                          <span>Email available!</span>
                        </div>
                      }
                      @if (emailStatus().state === 'taken') {
                        <div class="small text-danger mt-1 d-flex align-items-center gap-1 fw-semibold" style="font-size: 0.75rem;">
                          <i class="bi bi-x-circle-fill"></i>
                          <span>Email already exists!</span>
                        </div>
                      }
                    </div>
                    <div class="col-md-6">
                      <label class="form-label fw-semibold text-secondary small mb-1">Choose Username *</label>
                      <input type="text" class="form-control" formControlName="username"
                             (input)="onUsernameInput()"
                             (blur)="checkUsernameAvailability()"
                             [class.is-valid]="usernameStatus().state === 'available'"
                             [class.is-invalid]="usernameStatus().state === 'taken'"
                             placeholder="e.g. sureshbabu" autocomplete="username">
                      @if (usernameStatus().state === 'checking') {
                        <div class="small text-muted mt-1 d-flex align-items-center gap-1" style="font-size: 0.75rem;">
                          <span class="spinner-border spinner-border-sm text-secondary" style="width: 12px; height: 12px;"></span>
                          <span>Checking availability...</span>
                        </div>
                      }
                      @if (usernameStatus().state === 'available') {
                        <div class="small text-success mt-1 d-flex align-items-center gap-1 fw-semibold" style="font-size: 0.75rem;">
                          <i class="bi bi-check-circle-fill"></i>
                          <span>Username available!</span>
                        </div>
                      }
                      @if (usernameStatus().state === 'taken') {
                        <div class="small text-danger mt-1 d-flex align-items-center gap-1 fw-semibold" style="font-size: 0.75rem;">
                          <i class="bi bi-x-circle-fill"></i>
                          <span>Username already taken!</span>
                        </div>
                      }
                    </div>
                  </div>

                  <div class="row g-2 mb-3">
                    <div class="col-md-6">
                      <label class="form-label fw-semibold text-secondary small mb-1">New password *</label>
                      <input [type]="showPassword() ? 'text' : 'password'" class="form-control"
                             formControlName="password" placeholder="Create password">
                    </div>
                    <div class="col-md-6">
                      <label class="form-label fw-semibold text-secondary small mb-1">Confirm Password *</label>
                      <input [type]="showPassword() ? 'text' : 'password'" class="form-control"
                             formControlName="confirm_password" placeholder="Re-enter password">
                    </div>
                  </div>

                  <app-password-hint [password]="registerForm.value.password" [confirmation]="registerForm.value.confirm_password"></app-password-hint>
                  <button type="submit" class="btn btn-success w-100 py-2 fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm rounded-pill"
                          [disabled]="registerForm.invalid || !strong(registerForm.value.password) || registerForm.value.password !== registerForm.value.confirm_password || isLoading() || usernameStatus().state === 'taken' || emailStatus().state === 'taken'">
                    @if (isLoading()) {
                      <span class="spinner-border spinner-border-sm" role="status"></span>
                      <span>Creating Account...</span>
                    } @else {
                      <i class="bi bi-person-check fs-5"></i>
                      <span>Create Account & Continue</span>
                    }
                  </button>
                </form>
              }

              <!-- Guest Online Booking Portal Link -->
              <div class="mt-3 pt-3 border-top text-center">
                <span class="text-muted small">Are you a guest booking a room? </span>
                <a routerLink="/online-booking" class="text-primary fw-bold small text-decoration-none ms-1">
                  Go to Guest Booking Portal <i class="bi bi-arrow-right"></i>
                </a>
              </div>
            </div>

            <div class="mt-3 text-center text-muted" style="font-size: 0.72rem;">
              {{ settingsService.settings()?.footer_copyright || '© 2026 Pearl City Lodge • Tuticorin. All rights reserved.' }}
              @if (settingsService.settings()?.phone) {
                <span class="ms-2">• Helpdesk: {{ settingsService.settings()?.phone }}</span>
              }
            </div>
          </div>

        </div>
      </div>
    </div>
  `,
  styles: [`
    .login-wrapper {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
    }
    .hero-bg {
      background: linear-gradient(135deg, #1e3a8a 0%, #1e40af 100%);
    }
    .brand-badge {
      width: 44px;
      height: 44px;
    }
    .icon-circle {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .form-control:focus {
      box-shadow: none;
      border-color: #4361ee;
    }
    .input-group-text {
      background-color: #f8fafc;
    }
    .btn-white {
      background-color: #ffffff;
    }
    .hover-shadow:hover {
      box-shadow: 0 .5rem 1rem rgba(0,0,0,.15)!important;
    }
    .nav-pills .nav-link {
      color: #64748b;
    }
    .nav-pills .nav-link.active {
      background-color: #1e40af;
      color: #ffffff;
    }
  `]
})
export class LoginComponent implements OnInit, AfterViewInit {
  readonly GOOGLE_CLIENT_ID = '317734376926-jdm0dkic0kce7pcrqc7q4dju5diem4pt.apps.googleusercontent.com';

  activeTab = signal<'signin' | 'signup'>('signin');
  loginForm: FormGroup;
  registerForm: FormGroup;
  isLoading = signal<boolean>(false);
  isGoogleLoggingIn = signal<boolean>(false);
  showPassword = signal<boolean>(false);

  // Proactive Account Existence / Not Found alerts
  accountExistsAlert = signal<{ message: string; email?: string } | null>(null);
  accountNotFoundAlert = signal<{ message: string; identifier?: string } | null>(null);

  // Real-time username & email availability signals
  usernameStatus = signal<{ state: 'idle' | 'checking' | 'available' | 'taken'; message?: string; email?: string }>({ state: 'idle' });
  emailStatus = signal<{ state: 'idle' | 'checking' | 'available' | 'taken'; message?: string }>({ state: 'idle' });

  private usernameCheckTimer: any = null;
  private emailCheckTimer: any = null;
  private googleTokenClient: any = null;

  constructor(
    private fb: FormBuilder,
    public authService: AuthService,
    public settingsService: SettingsService,
    private router: Router,
    private notification: NotificationService,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef
  ) {
    // Real Sign In form
    this.loginForm = this.fb.group({
      username: ['', Validators.required],
      password: ['', Validators.required]
    });

    // Real Sign Up (Registration) form
    this.registerForm = this.fb.group({
      full_name: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      username: ['', [Validators.required, Validators.minLength(3)]],
      phone: ['', [Validators.required, Validators.pattern(/^\d{10}$/)]],
      password: ['', [Validators.required, Validators.minLength(12)]],
      confirm_password: ['', Validators.required]
    });
  }

  ngOnInit() {
    this.settingsService.loadSharedSettings();
    if (this.authService.isLoggedIn()) {
      if (this.authService.currentUser()?.role === 'staff') {
        this.router.navigate(['/bookings']);
      } else if (this.authService.isAdmin()) {
        this.router.navigate(['/dashboard']);
      } else {
        this.router.navigate(['/online-booking']);
      }
    }
  }

  ngAfterViewInit() {
    this.initGoogleIdentitySdk();
  }

  setTab(tab: 'signin' | 'signup') {
    this.activeTab.set(tab);
    this.accountExistsAlert.set(null);
    this.accountNotFoundAlert.set(null);
    this.usernameStatus.set({ state: 'idle' });
    this.emailStatus.set({ state: 'idle' });
  }

  switchToSignInWithEmail(email?: string) {
    this.activeTab.set('signin');
    if (email) {
      this.loginForm.patchValue({ username: email });
    }
    this.accountExistsAlert.set(null);
    this.accountNotFoundAlert.set(null);
    this.usernameStatus.set({ state: 'idle' });
    this.emailStatus.set({ state: 'idle' });
  }

  switchToSignUpWithEmail(identifier?: string) {
    this.activeTab.set('signup');
    if (identifier) {
      if (identifier.includes('@')) {
        this.registerForm.patchValue({ email: identifier });
      } else {
        this.registerForm.patchValue({ username: identifier });
      }
    }
    this.accountExistsAlert.set(null);
    this.accountNotFoundAlert.set(null);
    this.usernameStatus.set({ state: 'idle' });
    this.emailStatus.set({ state: 'idle' });
  }

  onUsernameInput() {
    this.accountExistsAlert.set(null);
    clearTimeout(this.usernameCheckTimer);

    const username = (this.registerForm.get('username')?.value || '').trim();
    if (!username || username.length < 3) {
      this.usernameStatus.set({ state: 'idle' });
      return;
    }

    this.usernameStatus.set({ state: 'checking' });
    this.usernameCheckTimer = setTimeout(() => {
      this.checkUsernameAvailability();
    }, 280);
  }

  checkUsernameAvailability() {
    const username = (this.registerForm.get('username')?.value || '').trim();
    if (!username || username.length < 3) {
      this.usernameStatus.set({ state: 'idle' });
      return;
    }

    this.authService.checkAccount(username).subscribe({
      next: (res) => {
        if (res.exists) {
          this.usernameStatus.set({
            state: 'taken',
            message: `Username "${username}" is already taken.`,
            email: res.email
          });
          this.accountExistsAlert.set({
            message: `Username "${username}" is already registered. Please choose another username or sign in.`,
            email: res.email
          });
        } else {
          this.usernameStatus.set({
            state: 'available',
            message: `Username "${username}" is available!`
          });
          if (this.emailStatus().state !== 'taken') {
            this.accountExistsAlert.set(null);
          }
        }
      },
      error: () => {
        this.usernameStatus.set({ state: 'idle' });
      }
    });
  }

  onEmailInput() {
    this.accountExistsAlert.set(null);
    clearTimeout(this.emailCheckTimer);

    const email = (this.registerForm.get('email')?.value || '').trim();
    if (!email || !email.includes('@') || email.length < 5) {
      this.emailStatus.set({ state: 'idle' });
      return;
    }

    this.emailStatus.set({ state: 'checking' });
    this.emailCheckTimer = setTimeout(() => {
      this.checkEmailAvailability();
    }, 280);
  }

  checkEmailAvailability() {
    const email = (this.registerForm.get('email')?.value || '').trim();
    if (!email || !email.includes('@')) {
      this.emailStatus.set({ state: 'idle' });
      return;
    }

    this.authService.checkAccount(email).subscribe({
      next: (res) => {
        if (res.exists) {
          this.emailStatus.set({
            state: 'taken',
            message: `Account with email "${email}" already exists.`
          });
          this.accountExistsAlert.set({
            message: `An account already exists for "${email}". You can sign in directly with your password or Google.`,
            email: email
          });
        } else {
          this.emailStatus.set({
            state: 'available',
            message: `Email "${email}" is available!`
          });
          if (this.usernameStatus().state !== 'taken') {
            this.accountExistsAlert.set(null);
          }
        }
      },
      error: () => {
        this.emailStatus.set({ state: 'idle' });
      }
    });
  }

  togglePassword() {
    this.showPassword.set(!this.showPassword());
  }

  private initGoogleIdentitySdk(attempt = 1) {
    try {
      if (typeof google !== 'undefined') {
        // 1. Google Identity Services ID Token flow
        if (google.accounts?.id) {
          google.accounts.id.initialize({
            client_id: this.GOOGLE_CLIENT_ID,
            callback: (res: any) => this.handleGoogleCredentialResponse(res),
            cancel_on_tap_outside: true,
            auto_select: false
          });
        }

        // 2. Google OAuth 2.0 Token Client (Popup flow for real account selection)
        if (google.accounts?.oauth2) {
          this.googleTokenClient = google.accounts.oauth2.initTokenClient({
            client_id: this.GOOGLE_CLIENT_ID,
            scope: 'email profile openid',
            callback: (tokenResponse: any) => this.handleGoogleOAuthToken(tokenResponse)
          });
        }
      } else if (attempt < 10) {
        setTimeout(() => this.initGoogleIdentitySdk(attempt + 1), 300);
      }
    } catch (err) {
      console.warn('Google Identity SDK initialization error in LoginComponent:', err);
    }
  }

  triggerRealGoogleOAuth() {
    if (!this.googleTokenClient && typeof google !== 'undefined') {
      this.initGoogleIdentitySdk();
    }

    if (this.googleTokenClient) {
      try {
        this.googleTokenClient.requestAccessToken({ prompt: 'select_account' });
        return;
      } catch (e) {
        console.warn('OAuth requestAccessToken error:', e);
      }
    }

    if (typeof google !== 'undefined' && google?.accounts?.id) {
      try {
        google.accounts.id.prompt();
      } catch (e) {}
    }
  }

  private handleGoogleOAuthToken(tokenResponse: any) {
    this.ngZone.run(() => {
      if (tokenResponse && tokenResponse.access_token) {
        this.isGoogleLoggingIn.set(true);
        fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${tokenResponse.access_token}` }
        })
          .then(res => res.json())
          .then(userInfo => {
            this.ngZone.run(() => {
              this.isGoogleLoggingIn.set(false);
              if (userInfo && userInfo.email) {
                this.executeRealGoogleLogin(userInfo.email, userInfo.name || userInfo.email.split('@')[0], userInfo.picture, {accessToken: tokenResponse.access_token});
              } else {
                this.notification.error('Could not retrieve Google profile data.');
              }
              this.cdr.detectChanges();
            });
          })
          .catch(err => {
            this.ngZone.run(() => {
              this.isGoogleLoggingIn.set(false);
              console.error('Error fetching Google userinfo:', err);
              this.notification.error('Failed to retrieve Google profile data.');
              this.cdr.detectChanges();
            });
          });
      } else if (tokenResponse && tokenResponse.error) {
        this.isGoogleLoggingIn.set(false);
        if (tokenResponse.error === 'access_denied') {
          this.notification.error('Access denied. Please ensure your Gmail is added in Google Cloud Test Users.');
        } else if (tokenResponse.error !== 'popup_closed_by_user') {
          this.notification.error(`Google Sign-In: ${tokenResponse.error_description || tokenResponse.error}`);
        }
        this.cdr.detectChanges();
      }
    });
  }

  private handleGoogleCredentialResponse(res: any) {
    this.ngZone.run(() => {
      if (!res || !res.credential) return;
      const payload = parseJwt(res.credential);
      if (!payload || !payload.email) return;

      this.executeRealGoogleLogin(payload.email, payload.name || payload.email.split('@')[0], payload.picture, {idToken: res.credential});
      this.cdr.detectChanges();
    });
  }

  private executeRealGoogleLogin(email: string, name: string, picture?: string, tokens?: {accessToken?: string; idToken?: string}) {
    this.ngZone.run(() => {
      this.isGoogleLoggingIn.set(true);
      this.cdr.detectChanges();

      this.authService.loginAdminWithGoogle(email, name, picture, tokens).subscribe({
        next: (res) => {
          this.ngZone.run(() => {
            this.isGoogleLoggingIn.set(false);
            if (res.user.role === 'staff') {
              this.router.navigate(['/bookings']);
            } else if (res.user.role === 'admin') {
              this.notification.success(`Welcome, ${res.user.full_name}! Administrator access granted.`);
              this.router.navigate(['/dashboard']);
            } else {
              this.notification.success(`Welcome, ${res.user.full_name}! Guest booking portal ready.`);
              this.router.navigate(['/online-booking']);
            }
            this.cdr.detectChanges();
          });
        },
        error: (err) => {
          this.ngZone.run(() => {
            this.isGoogleLoggingIn.set(false);
            this.notification.error(err.error?.error || 'Google authentication failed.');
            this.cdr.detectChanges();
          });
        }
      });
    });
  }

  // Real Sign In submission against MySQL database
  strong = strongPassword;
  recovery = signal<'forgot'|'locked'|null>(null);
  recovered(identifier: string) {
    this.recovery.set(null);
    this.loginForm.patchValue({username:identifier,password:''});
    this.notification.success('Password updated. Sign in with your new password.');
  }

  onLogin() {
    if (this.loginForm.invalid) return;

    this.isLoading.set(true);
    this.accountNotFoundAlert.set(null);
    this.accountExistsAlert.set(null);

    this.authService.login(this.loginForm.value).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        if (res.user.role === 'staff') {
          this.router.navigate(['/bookings']);
        } else if (res.user.role === 'admin') {
          this.notification.success(`Welcome back, ${res.user.full_name}! (Administrator)`);
          this.router.navigate(['/dashboard']);
        } else {
          this.notification.success(`Welcome back, ${res.user.full_name}! Guest portal ready.`);
          this.router.navigate(['/online-booking']);
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        const errData = err.error;
        if (errData?.code === 'OTP_REQUIRED') {
          this.loginForm.patchValue({password:''});
          this.recovery.set('locked');
          return;
        }
        if (err.status === 404 || errData?.code === 'ACCOUNT_NOT_FOUND') {
          this.accountNotFoundAlert.set({
            message: errData?.error || 'No account found with this username or Gmail. Please create an account in Sign Up.',
            identifier: this.loginForm.value.username
          });
        } else if (err.status === 401 || errData?.code === 'INCORRECT_PASSWORD') {
          this.notification.error(errData?.error || 'Incorrect password. Please verify and try again.');
        } else {
          this.notification.error(errData?.error || 'Invalid credentials. Please verify your username/email and password.');
        }
      }
    });
  }

  // Real Sign Up (Registration) submission to MySQL database
  onRegister() {
    if (this.registerForm.invalid) return;

    const val = this.registerForm.value;
    if (val.password !== val.confirm_password) {
      this.notification.error('Passwords do not match. Please re-type password.');
      return;
    }

    this.isLoading.set(true);
    this.accountExistsAlert.set(null);
    this.accountNotFoundAlert.set(null);

    this.authService.register({
      full_name: val.full_name,
      username: val.username,
      email: val.email,
      phone: val.phone,
      password: val.password,
      confirmPassword: val.confirm_password
    }).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        if (res.user.role === 'staff') {
          this.router.navigate(['/bookings']);
        } else if (res.user.role === 'admin') {
          this.notification.success(`Administrator account created! Welcome, ${res.user.full_name}.`);
          this.router.navigate(['/dashboard']);
        } else {
          this.notification.success(`Account created! Welcome, ${res.user.full_name}. Guest portal unlocked.`);
          this.router.navigate(['/online-booking']);
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        const errData = err.error;
        if (err.status === 409 || errData?.code === 'ACCOUNT_EXISTS') {
          this.accountExistsAlert.set({
            message: errData?.error || 'An account with this email/username already exists. Please Sign In.',
            email: val.email
          });
        } else {
          this.notification.error(errData?.error || 'Failed to create account. Please try again.');
        }
      }
    });
  }
}
