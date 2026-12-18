import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SettingsService } from '../../services/settings.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <nav class="sidebar d-flex flex-column shadow" [class.collapsed]="isCollapsed">
      <!-- Brand Header -->
      <div class="sidebar-header d-flex align-items-center justify-content-between px-3 py-3 border-bottom border-light border-opacity-10">
        @if (!isCollapsed) {
          <div class="d-flex align-items-center gap-2 overflow-hidden">
            <div class="brand-icon rounded-3 bg-primary text-white d-flex align-items-center justify-content-center shadow-sm">
              <i class="bi bi-building"></i>
            </div>
            <span class="brand-text fw-bold text-white fs-5 letter-spacing-tight">Lodge<span class="text-primary-light">Pro</span></span>
          </div>
        }
        <button class="btn btn-link text-white-50 p-1 border-0 hover-light d-lg-none" (click)="toggleSidebar()" title="Close sidebar">
          <i class="bi fs-5 bi-x-lg"></i>
        </button>
      </div>

      <!-- Navigation Links -->
      <ul class="nav flex-column flex-nowrap mt-3 flex-grow-1 px-2 gap-1">
        @for (item of menuItems; track item.route) {
          <li class="nav-item">
            <a class="nav-link d-flex align-items-center px-3 py-2 rounded-3"
               [routerLink]="item.route"
               routerLinkActive="active"
               [title]="isCollapsed ? item.label : ''">
              <i class="bi fs-5" [ngClass]="item.icon" [class.me-3]="!isCollapsed"></i>
              @if (!isCollapsed) {
                <span class="nav-text fw-medium flex-grow-1">{{ item.label }}</span>
                @if (item.route === '/bookings' && unreadBookingsCount > 0) {
                  <span class="badge bg-danger rounded-pill px-2">{{ unreadBookingsCount }}</span>
                }
              } @else if (item.route === '/bookings' && unreadBookingsCount > 0) {
                <span class="badge bg-danger rounded-pill position-absolute top-0 end-0" style="font-size: 0.65rem;">{{ unreadBookingsCount }}</span>
              }
            </a>
          </li>
        }
      </ul>

      <!-- Footer Info -->
      @if (!isCollapsed) {
        <div class="sidebar-footer p-3 border-top border-light border-opacity-10 small">
          <div class="d-flex align-items-center justify-content-between text-white-50 mb-1">
            <span class="d-flex align-items-center gap-2">
              <span class="status-indicator bg-success"></span>
              <span>System Online • v1.0</span>
            </span>
            <a [routerLink]="['/settings']" [queryParams]="{ tab: 'footer' }"
               class="text-warning text-decoration-none" title="Edit Portal Footer & Contacts">
              <i class="bi bi-sliders2"></i>
            </a>
          </div>
          @if (settingsService.settings()?.phone; as ph) {
            <div class="text-white-50 text-truncate" style="font-size: 0.72rem;" [title]="ph">
              <i class="bi bi-telephone me-1 text-warning"></i>{{ ph }}
            </div>
          }
        </div>
      }
    </nav>
  `,
  styles: [`
    .sidebar {
      width: 250px;
      height: 100vh;
      height: 100dvh;
      overflow-y:auto;
      max-width:90vw;
      background: #0f172a;
      transition: width 0.25s cubic-bezier(0.4, 0, 0.2, 1);
      position: fixed;
      left: 0;
      top: 0;
      z-index: 1000;
    }
    .sidebar.collapsed {
      width: 68px;
    }
    .brand-icon {
      width: 34px;
      height: 34px;
      min-width: 34px;
      background: #4361ee !important;
    }
    .text-primary-light {
      color: #818cf8;
    }
    .letter-spacing-tight {
      letter-spacing: -0.5px;
    }
    .nav-link {
      color: #94a3b8;
      font-size: 0.9rem;
      transition: all 0.2s ease;
      position: relative;
    }
    .nav-link:hover {
      color: #ffffff;
      background: rgba(255, 255, 255, 0.06);
    }
    .nav-link.active {
      color: #ffffff;
      background: #4361ee;
      font-weight: 600;
      box-shadow: 0 4px 10px rgba(67, 97, 238, 0.35);
    }
    .nav-link i {
      width: 24px;
      text-align: center;
    }
    .status-indicator {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      display: inline-block;
    }
    .hover-light:hover {
      color: #ffffff !important;
    }
  `]
})
export class SidebarComponent {
  @Input() isCollapsed = false;
  @Input() unreadBookingsCount = 0;
  @Output() toggle = new EventEmitter<void>();

  constructor(public settingsService: SettingsService) {}

  menuItems = [
    { label: 'Dashboard', route: '/dashboard', icon: 'bi-grid-1x2' },
    { label: 'Rooms Rack', route: '/rooms', icon: 'bi-door-closed' },
    { label: 'Guest Book', route: '/guests', icon: 'bi-people' },
    { label: 'Bookings', route: '/bookings', icon: 'bi-calendar-check' },
    { label: 'Day Book', route: '/daybook', icon: 'bi-journal-text' },
    { label: 'Finance & P&L', route: '/finance', icon: 'bi-graph-up-arrow' },
    { label: 'Settings & Trash', route: '/settings', icon: 'bi-gear' }
  ];

  toggleSidebar() {
    this.toggle.emit();
  }
}
