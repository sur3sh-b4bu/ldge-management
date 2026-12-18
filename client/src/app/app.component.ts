import { Component, HostListener, signal, inject, OnDestroy } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { RouterOutlet, Router, NavigationEnd, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { filter } from 'rxjs/operators';
import { SidebarComponent } from './components/sidebar/sidebar.component';
import { ToastComponent } from './components/toast/toast.component';
import { AuthService } from './services/auth.service';
import { NotificationService } from './services/notification.service';
import { BookingService } from './services/booking.service';
import { SettingsService } from './services/settings.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterModule, SidebarComponent, ToastComponent, DatePipe, DecimalPipe],
  template: `
    <app-toast class="d-print-none"></app-toast>
    @if (authService.otp(); as otp) {
      <div class="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center bg-dark bg-opacity-75 p-3" style="z-index: 100000">
        <form role="dialog" aria-modal="true" aria-labelledby="otp-title"
              class="bg-white rounded-4 shadow p-4 w-100" style="max-width: 410px"
              (ngSubmit)="authService.verifyOtp(code.value); code.value = ''">
          <h2 id="otp-title" class="h4">Check your email</h2>
          <p>Enter the six-digit code sent to {{ otp.destination }}. It expires in 5 minutes.</p>
          <label for="otp" class="form-label">Verification code</label>
          <input #code id="otp" class="form-control form-control-lg text-center" required
                 autocomplete="one-time-code" inputmode="numeric" maxlength="6" pattern="[0-9]{6}">
          <div role="alert" class="text-danger mt-2">{{ authService.otpError() }}</div>
          <button class="btn btn-primary w-100 my-2" [disabled]="authService.verifying()">
            {{ authService.verifying() ? 'Verifying?' : 'Verify and continue' }}
          </button>
          <button type="button" class="btn btn-link w-100" [disabled]="authService.verifying()"
                  (click)="authService.cancelOtp()">Cancel</button>
        </form>
      </div>
    }

    <!-- If on Public Pages (/login or /online-booking), render clean full-width without sidebar -->
    @if (isPublicRoute()) {
      <div class="public-container min-vh-100">
        <router-outlet></router-outlet>
      </div>
    } @else {
      <!-- Internal Administrative Layout (Admin Only) -->
      <div class="d-flex min-vh-100">
        @if (menuOpen()) {
          <button class="menu-shade d-lg-none" aria-label="Close menu" (click)="toggleSidebar()"></button>
        }
        <app-sidebar class="d-print-none" [class.menu-open]="menuOpen()"
                     [isCollapsed]="isSidebarCollapsed()"
                     [unreadBookingsCount]="unreadBookingsCount()"
                     (toggle)="toggleSidebar()"></app-sidebar>
        <main class="main-content flex-grow-1" [class.collapsed]="isSidebarCollapsed()">
          <!-- Top App Bar -->
          <header class="top-header d-print-none d-flex justify-content-between align-items-center px-4 py-3 bg-white border-bottom shadow-sm">
            <div class="d-flex align-items-center gap-3">
              <button class="btn btn-sm btn-light border d-lg-none" aria-label="Navigation menu" [attr.aria-expanded]="menuOpen()" (click)="toggleSidebar()">
                <i class="bi bi-list fs-5"></i>
              </button>
              <div class="d-none d-md-flex align-items-center gap-2">
                <span class="badge bg-dark text-white px-2 py-1">
                  <i class="bi bi-shield-lock-fill me-1"></i>Admin Console
                </span>
                <span class="text-dark small fw-bold d-none d-xxl-block">{{ settingsService.settings()?.lodge_name || 'Pearl City LodgePro • Tuticorin' }} Operations</span>
              </div>
            </div>

            <div class="d-flex align-items-center gap-2 gap-md-3">
              <!-- Live Timestamp -->
              <div class="text-muted small fw-medium d-none d-xxl-flex align-items-center gap-2">
                <i class="bi bi-clock text-primary"></i>
                <span>{{ currentDateTime() }}</span>
              </div>
              
              <div class="vr mx-1 d-none d-lg-block"></div>

              @if (authService.isAdmin()) {
                <a routerLink="/settings" [queryParams]="{ tab: 'footer' }"
                   class="btn btn-sm btn-outline-dark d-none d-xxl-flex align-items-center gap-1 shadow-sm"
                   title="Control Guest Portal Footer & Contact Details">
                  <i class="bi bi-telephone-inbound-fill text-primary"></i>
                  <span>Footer &amp; Contacts</span>
                </a>
              }

              <!-- Quick Link to Public Online Booking -->
              <a routerLink="/online-booking" class="btn btn-sm btn-outline-primary d-none d-md-flex align-items-center gap-1 shadow-sm" target="_blank" title="View Guest Online Reservation Portal">
                <i class="bi bi-box-arrow-up-right"></i>
                <span>Guest Booking Portal</span>
              </a>

              <!-- New Booking Notification Bell (Click & Navigate) -->
              @if (authService.isAdmin()) {
                <div class="position-relative">
                  <button type="button"
                          class="btn btn-sm btn-light border position-relative d-flex align-items-center gap-1 px-2 py-1 shadow-sm"
                          (click)="toggleNotificationsDropdown()"
                          title="New Reservation Notifications">
                    <i class="bi bi-bell-fill fs-6" [class.text-danger]="unreadBookingsCount() > 0" [class.text-secondary]="unreadBookingsCount() === 0"></i>
                    @if (unreadBookingsCount() > 0) {
                      <span class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger" style="font-size: 0.65rem;">
                        {{ unreadBookingsCount() }}
                      </span>
                    }
                  </button>

                  @if (showNotificationsDropdown()) {
                    <div class="dropdown-menu dropdown-menu-end show shadow-lg border-0 mt-2 p-0 rounded-4 overflow-hidden"
                         style="width: 340px; right: 0; position: absolute; z-index: 1050;">
                      <div class="px-3 py-2 bg-dark text-white d-flex justify-content-between align-items-center">
                        <span class="fw-bold small">
                          <i class="bi bi-bell-fill text-warning me-1"></i>
                          Booking Alerts ({{ unreadBookingsCount() }} new)
                        </span>
                        @if (unreadBookingsCount() > 0) {
                          <button type="button" class="btn btn-link btn-sm text-warning p-0 text-decoration-none fw-semibold" style="font-size: 0.75rem;"
                                  (click)="markAllNotificationsRead()">
                            Mark all read
                          </button>
                        }
                      </div>

                      <div style="max-height: 320px; overflow-y: auto;">
                        @for (item of notificationItems(); track item.id) {
                          <button type="button"
                                  class="dropdown-item px-3 py-2 border-bottom text-wrap text-start"
                                  [class.bg-primary-subtle]="item.admin_seen === 0 || item.admin_seen === false"
                                  (click)="onClickBookingNotification(item)">
                            <div class="d-flex justify-content-between align-items-center gap-1">
                              <span class="fw-bold text-dark small">
                                Room {{ item.room_number }} • {{ item.guest_name || 'Guest' }}
                              </span>
                              @if (item.admin_seen === 0 || item.admin_seen === false) {
                                <span class="badge bg-danger" style="font-size: 0.62rem;">NEW</span>
                              }
                            </div>
                            <div class="text-muted mt-0.5" style="font-size: 0.74rem;">
                              Ref: <strong>{{ item.booking_id }}</strong> • {{ item.check_in_date | date:'dd MMM' }} &rarr; {{ item.check_out_date | date:'dd MMM' }}
                            </div>
                            <div class="d-flex justify-content-between align-items-center mt-1" style="font-size: 0.72rem;">
                              <span class="fw-bold text-primary">₹{{ item.total_amount | number }}</span>
                              <span class="text-secondary">
                                {{ item.admin_confirmed ? 'Admin Locked' : 'Click to review →' }}
                              </span>
                            </div>
                          </button>
                        } @empty {
                          <div class="p-4 text-center text-muted small">
                            No recent reservations found.
                          </div>
                        }
                      </div>

                      <div class="p-2 bg-light text-center border-top">
                        <button type="button" class="btn btn-sm btn-link text-primary fw-bold text-decoration-none p-0"
                                (click)="goToAllBookings()">
                          Open Booking Management &rarr;
                        </button>
                      </div>
                    </div>
                  }
                </div>
              }

              <!-- Admin Profile & Logout -->
              @if (authService.currentUser(); as user) {
                <div class="d-flex align-items-center gap-2">
                  <div class="avatar-circle fw-bold text-white bg-primary shadow-sm"
                       style="width: 34px; height: 34px; font-size: 0.8rem;">
                    AD
                  </div>
                  <div class="profile-name d-flex flex-column text-start">
                    <span class="small fw-bold text-dark lh-1">{{ user.full_name }}</span>
                    <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-1 py-0 mt-1"
                          style="font-size: 0.65rem; width: fit-content;">
                      Administrator
                    </span>
                  </div>

                  <!-- Sign Out Button -->
                  <button class="btn btn-sm btn-outline-danger py-1 px-2 ms-2" (click)="authService.logout()" title="Logout Administrator">
                    <i class="bi bi-box-arrow-right me-1"></i>
                    <span class="d-none d-sm-inline">Sign Out</span>
                  </button>
                </div>
              }
            </div>
          </header>

          <!-- Dynamic Content Body -->
          <div class="content-area p-2 p-sm-3 p-xl-4">
            <router-outlet></router-outlet>
          </div>
        </main>
      </div>
    }
  `,
  styles: [`
    .menu-shade { position:fixed; inset:0; z-index:999; background:#0f172a88; border:0; }
    .profile-name { max-width: 10rem; overflow-wrap:anywhere; }
    @media (max-width: 991.98px) {
      main.main-content, main.main-content.collapsed { margin-left:0; }
      app-sidebar:not(.menu-open) { display:none; }
      .top-header .dropdown-menu { position:fixed !important; top:64px; right:8px !important; max-width:calc(100vw - 16px); }
    }
    @media (max-width: 575.98px) { .top-header .profile-name { display:none !important; } }
    .main-content {
      min-width:0;
      margin-left: 250px;
      min-height: 100vh;
      background-color: #f1f5f9;
      transition: margin-left 0.25s cubic-bezier(0.4, 0, 0.2, 1);
    }
    .main-content.collapsed {
      margin-left: 68px;
    }
    .top-header {
      position: sticky;
      top: 0;
      z-index: 990;
      background: #ffffff;
    }
    .avatar-circle {
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
    }
  `]
})
export class AppComponent implements OnDestroy {
  menuOpen = signal(false);
  isSidebarCollapsed = signal<boolean>(false);
  isPublicRoute = signal<boolean>(false);
  currentDateTime = signal<string>('');
  unreadBookingsCount = signal<number>(0);
  notificationItems = signal<any[]>([]);
  showNotificationsDropdown = signal<boolean>(false);
  private lastKnownUnread = -1;
  private clockTimer: any = null;
  private notifTimer: any = null;

  constructor(
    private router: Router,
    public authService: AuthService,
    private notification: NotificationService,
    private bookingService: BookingService,
    public settingsService: SettingsService
  ) {
    this.settingsService.loadSharedSettings();
    this.updateTimestamp();
    this.clockTimer = setInterval(() => this.updateTimestamp(), 1000);
    this.pollBookingNotifications();
    this.notifTimer = setInterval(() => this.pollBookingNotifications(), 8000);

    // Track active route
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: any) => {
      const url = event.urlAfterRedirects || event.url;
      const isPublic = url.startsWith('/login') || url.startsWith('/online-booking') || url === '/';
      this.menuOpen.set(false);
      this.isPublicRoute.set(isPublic);
      this.showNotificationsDropdown.set(false);
      if (!isPublic && this.authService.isAdmin()) {
        this.pollBookingNotifications();
      }
    });
  }

  ngOnDestroy() {
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this.notifTimer) clearInterval(this.notifTimer);
  }

  pollBookingNotifications() {
    if (this.isPublicRoute() || !this.authService.isAdmin()) return;
    this.bookingService.getNotifications().subscribe({
      next: (res) => {
        const count = res?.unreadCount || 0;
        const items = res?.items || [];
        if (this.lastKnownUnread !== -1 && count > this.lastKnownUnread) {
          const newest = items.find(i => i.admin_seen === 0 || i.admin_seen === false) || items[0];
          this.notification.info(
            newest
              ? `New Booking: Room ${newest.room_number} by ${newest.guest_name || 'Guest'} (${newest.booking_id}). Click the Bell icon to open!`
              : 'New room booking received!'
          );
        }
        this.lastKnownUnread = count;
        this.unreadBookingsCount.set(count);
        this.notificationItems.set(items);
      },
      error: () => {}
    });
  }

  toggleNotificationsDropdown() {
    this.showNotificationsDropdown.set(!this.showNotificationsDropdown());
  }

  onClickBookingNotification(item: any) {
    this.showNotificationsDropdown.set(false);
    if (item && (item.admin_seen === 0 || item.admin_seen === false)) {
      this.bookingService.markNotificationsRead(item.id).subscribe({
        next: () => this.pollBookingNotifications()
      });
    }
    this.router.navigate(['/bookings'], { queryParams: { highlight: item.booking_id } });
  }

  markAllNotificationsRead() {
    this.bookingService.markNotificationsRead().subscribe({
      next: () => {
        this.unreadBookingsCount.set(0);
        this.lastKnownUnread = 0;
        this.pollBookingNotifications();
      }
    });
  }

  goToAllBookings() {
    this.showNotificationsDropdown.set(false);
    this.router.navigate(['/bookings']);
  }

  @HostListener('document:keydown.escape')
  closeMenu() { this.menuOpen.set(false); }

  toggleSidebar() {
    if (window.innerWidth < 992) {
      this.menuOpen.update(open => !open);
      return;
    }
    this.isSidebarCollapsed.set(!this.isSidebarCollapsed());
  }

  private updateTimestamp() {
    const now = new Date();
    const options: Intl.DateTimeFormatOptions = {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    };
    this.currentDateTime.set(now.toLocaleDateString('en-GB', options));
  }
}
