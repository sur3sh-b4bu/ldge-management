import { PaymentComponent } from '../payment.component';
import { AccountEditorComponent } from '../account-editor.component';
import { DiscountComponent } from '../discount.component';
import { Component, OnInit, AfterViewInit, signal, computed, NgZone, ChangeDetectorRef } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterModule } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notification.service';

declare const google: any;

interface BookedDateRange {
  check_in_date: string;
  check_out_date: string;
  status: string;
}

interface DeckRoom {
  id: number;
  room_number: string;
  room_type: string;
  lodge_title?: string;
  image_url?: string;
  rating?: number;
  review_count?: number;
  view_type?: string;
  is_ac: boolean;
  floor: number;
  base_price: number;
  cgst_rate: number;
  sgst_rate: number;
  total_price: number;
  max_occupancy: number;
  amenities: string[];
  maintenance_reason?: string;
  availability: 'available' | 'booked' | 'maintenance';
  is_selectable: boolean;
  booked_ranges?: BookedDateRange[];
  conflict_range?: BookedDateRange | null;
  next_available_date?: string | null;
  next_available_checkout?: string | null;
}

interface FloorGroup {
  floor_label: string;
  rooms: DeckRoom[];
}

interface ConfirmedBooking {
  payment_group?: string;
  id: number;
  booking_id: string;
  has_discount_request?: number;
  guest_name: string;
  phone: string;
  email?: string;
  room_number: string;
  room_type: string;
  is_ac: boolean;
  floor: number;
  check_in_date: string;
  check_out_date: string;
  nights: number;
  num_guests: number;
  has_extra_bed: boolean;
  base_amount: number;
  extra_bed_charge: number;
  subtotal: number;
  cgst_amount: number;
  sgst_amount: number;
  total_amount: number;
  status: string;
  created_at: string;
}

interface LodgeCategoryPreview {
  id: string;
  title: string;
  category: string;
  is_ac: boolean;
  max_guests: number;
  base_price: number;
  cgst: number;
  sgst: number;
  total_price: number;
  description: string;
  features: string[];
  image: string;
  view: string;
}

function toLocalDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr: string, days: number): string {
  if (!dateStr) return toLocalDateStr(new Date());
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toLocalDateStr(dt);
}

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
  selector: 'app-online-booking',
  standalone: true,
  imports: [PaymentComponent, AccountEditorComponent, DiscountComponent, CommonModule, FormsModule, ReactiveFormsModule, RouterModule, DatePipe, DecimalPipe],
  template: `
    <div class="lodge-booking-platform min-vh-100 d-flex flex-column">
      @if (editingAccount()) {
        <app-account-editor (closed)="editingAccount.set(false)" (saved)="accountUpdated()"></app-account-editor>
      }
      <!-- TOP NAV BAR (Deep Navy Brand #0f1d30) -->
      <header [attr.inert]="editingAccount() || authService.otp() ? '' : null" class="navbar navbar-expand-lg brand-header text-white sticky-top px-3 px-md-4 py-2 shadow-sm d-print-none">
        <div class="container-fluid px-0">
          <!-- Single Lodge Logo & Address Badge -->
          <div class="d-flex align-items-center gap-2" (click)="navigateToView('explore')" style="cursor: pointer;">
            <div class="brand-logo-box rounded-3 text-white d-flex align-items-center justify-content-center shadow-sm">
              <i class="bi bi-building-fill fs-5 text-warning"></i>
            </div>
            <div>
              <span class="fs-4 fw-bolder tracking-tight text-white">{{ brandShortName() }}</span>
              <span class="badge bg-warning text-dark ms-2 fw-bold d-none d-lg-inline-block" style="font-size: 0.68rem; letter-spacing: 0.5px;">
                {{ lodgeName() | uppercase }}
              </span>
            </div>
          </div>

          <!-- Navigation & Account Links -->
          <div class="d-flex align-items-center gap-2 gap-md-3">
            <!-- Member Navigation Switcher (ONLY Unlocked After Google Sign-In) -->
            @if (authService.isGuestLoggedIn()) {
              <div class="btn-group btn-group-sm p-1 bg-white bg-opacity-10 rounded-pill border border-white border-opacity-10 d-none d-xl-flex">
                <button class="btn btn-sm rounded-pill text-white px-3"
                        [class.bg-primary]="activeView() === 'explore'"
                        (click)="navigateToView('explore')">
                  <i class="bi bi-house-door me-1"></i> Lodge Overview
                </button>
                <button class="btn btn-sm rounded-pill text-white px-3"
                        [class.bg-primary]="activeView() === 'deck'"
                        (click)="navigateToView('deck')">
                  <i class="bi bi-grid-3x3-gap me-1"></i> Floor Deck
                </button>
                <button class="btn btn-sm rounded-pill text-white px-3"
                        [class.bg-primary]="activeView() === 'my-bookings'"
                        (click)="navigateToView('my-bookings')">
                  <i class="bi bi-journal-bookmark me-1"></i> My Reservations
                  @if (myBookingsList().length > 0) {
                    <span class="badge bg-warning text-dark ms-1">{{ myBookingsList().length }}</span>
                  }
                </button>
              </div>
            }

            <!-- Google User Account / Sign In CTA -->
            @if (authService.isGuestLoggedIn()) {
              <div class="dropdown">
                <button class="btn nav-user-pill btn-sm rounded-pill d-flex align-items-center gap-2 py-1 px-3 shadow-sm dropdown-toggle"
                        type="button" (click)="toggleUserDropdown()">
                  @if (authService.currentGuest()?.avatar_url) {
                    <img [src]="authService.currentGuest()?.avatar_url" class="google-avatar-img rounded-circle" alt="Google Profile">
                  } @else {
                    <div class="google-avatar-circle">
                      {{ getInitials(authService.currentGuest()?.full_name || 'G') }}
                    </div>
                  }
                  <div class="text-start d-none d-sm-block">
                    <div class="fw-bold small text-white lh-1">{{ authService.currentGuest()?.full_name }}</div>
                    <span class="badge bg-warning text-dark px-1 py-0" style="font-size: 0.6rem;">Guest</span>
                  </div>
                </button>
                @if (showUserMenu()) {
                  <div class="dropdown-menu dropdown-menu-end shadow-lg border-0 show mt-2 p-2 rounded-3" style="min-width: 250px; display: block;">
                    <div class="p-2 border-bottom mb-2 bg-light rounded-2">
                      <div class="fw-bold text-dark">{{ authService.currentGuest()?.full_name }}</div>
                      <div class="small text-muted text-truncate">{{ authService.currentGuest()?.email }}</div>
                      <div class="badge bg-success-subtle text-success border border-success-subtle mt-1 small">
                        <i class="bi bi-shield-check me-1"></i>Verified Guest Session
                      </div>
                    </div>
                    <button class="dropdown-item rounded-2 py-2 small" (click)="showUserMenu.set(false); editingAccount.set(true)">
                      <i class="bi bi-person-gear me-2 text-primary"></i>Edit account
                    </button>
                    @if (authService.isAdmin()) {
                      <a routerLink="/dashboard" class="dropdown-item rounded-2 py-2 small fw-bold text-primary border-bottom mb-1">
                        <i class="bi bi-speedometer2 me-2"></i>Admin Operations Dashboard &rarr;
                      </a>
                    }
                    <button class="dropdown-item rounded-2 py-2 small" (click)="navigateToView('deck'); showUserMenu.set(false)">
                      <i class="bi bi-grid-3x3-gap me-2 text-primary"></i>Interactive Floor Deck
                    </button>
                    <button class="dropdown-item rounded-2 py-2 small" (click)="navigateToView('my-bookings'); showUserMenu.set(false)">
                      <i class="bi bi-journal-text me-2 text-success"></i>My Reservations & Folios
                    </button>
                    <hr class="dropdown-divider my-1">
                    <button class="dropdown-item rounded-2 py-2 small text-danger" (click)="onLogoutGuest()">
                      <i class="bi bi-box-arrow-right me-2"></i>Sign Out
                    </button>
                  </div>
                }
              </div>
            } @else {
              <!-- Before Login: Prominent "Sign in with Google" -->
              <button class="btn btn-warning btn-sm rounded-pill d-flex align-items-center gap-2 px-3 py-1 shadow fw-bold text-dark"
                      (click)="triggerRealGoogleOAuth()">
                <svg width="16" height="16" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
                <span>Sign in<span class="d-none d-sm-inline"> with Google</span></span>
              </button>
            }

            <!-- Admin Link: If Admin, show Console button; else discrete login icon -->
            @if (authService.isAdmin()) {
              <a routerLink="/dashboard" class="btn btn-primary btn-sm rounded-pill px-3 py-1 shadow fw-bold d-flex align-items-center gap-1" title="Go to Admin Dashboard">
                <i class="bi bi-shield-lock-fill"></i>
                <span class="d-none d-md-inline">Admin Console</span>
              </a>
            } @else {
              <a routerLink="/login" class="btn nav-icon-pill btn-sm rounded-pill px-2 py-1" title="Administrator Login">
                <i class="bi bi-shield-lock"></i>
              </a>
            }
          </div>
        </div>
      </header>

      <!-- MEMBER WELCOME BANNER (Rendered ONLY After Login) -->
      @if (authService.isGuestLoggedIn()) {
        <div class="container my-3">
          <div class="card border-0 shadow-sm rounded-4 p-3 bg-gradient-navy text-white d-flex flex-row justify-content-between align-items-center flex-wrap gap-3">
            <div class="d-flex align-items-center gap-3">
              <div class="avatar-lg bg-warning text-dark fw-bold rounded-circle d-flex align-items-center justify-content-center shadow-sm">
                {{ getInitials(authService.currentGuest()?.full_name || 'G') }}
              </div>
              <div>
                <div class="d-flex align-items-center gap-2">
                  <h5 class="fw-bold mb-0 text-white">Welcome, {{ authService.currentGuest()?.full_name }}!</h5>
                  <span class="badge bg-warning text-dark fw-bold"><i class="bi bi-patch-check-fill me-1"></i>Verified Guest</span>
                </div>
                <small class="text-white-50">Signed in as {{ authService.currentGuest()?.email }} • Room Floor Deck & Live Availability Unlocked</small>
              </div>
            </div>

            <div class="d-flex align-items-center gap-2">
              <button class="btn btn-warning btn-sm rounded-pill px-3 fw-bold text-dark shadow-sm" (click)="navigateToView('deck')">
                <i class="bi bi-grid-3x3-gap-fill me-1"></i> Interactive Floor Deck
              </button>
              @if (myBookingsList().length > 0) {
                <button class="btn btn-outline-light btn-sm rounded-pill" (click)="navigateToView('my-bookings')">
                  My Reservations ({{ myBookingsList().length }})
                </button>
              }
            </div>
          </div>
        </div>
      }

      <!-- VIEW 1: SINGLE-LODGE OVERVIEW & DIRECT RESERVATION BAR -->
      @if (activeView() === 'explore') {
        <!-- HERO SECTION -->
        <div class="cinematic-hero text-white py-5 px-3 position-relative mb-4">
          <div class="hero-overlay"></div>
          <div class="container position-relative z-1 py-4 text-center" style="max-width: 900px;">
            <span class="badge bg-warning text-dark fw-bolder px-3 py-1 rounded-pill mb-3 shadow-sm">
              <i class="bi bi-geo-alt-fill me-1"></i>{{ lodgeAddress() }}
            </span>
            <h1 class="display-5 fw-bolder mb-2 text-white tracking-tight">
              {{ lodgeName() }}
            </h1>
            <p class="lead text-white-50 fs-6 mb-4">
              Select your check-in dates and party size to view live room availability across {{ availableFloorRangeLabel() }} with 5% GST-inclusive tariffs.
            </p>

            <!-- STREAMLINED SINGLE-LODGE BOOKING BAR (Only Needed Fields) -->
            <div class="card border-0 shadow-2xl p-3 p-md-4 text-dark rounded-4 text-start bg-white search-engine-box">
              <div class="row g-2 align-items-end">
                <div class="col-lg-3 col-md-6 col-6">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-calendar-check text-primary me-1"></i>Check-In Date *
                  </label>
                  <input type="date" class="form-control form-control-sm fw-semibold"
                         [value]="checkInDate()"
                         [min]="todayDateStr()"
                         (change)="onCheckInChange($event)">
                </div>

                <div class="col-lg-3 col-md-6 col-6">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-calendar-x text-primary me-1"></i>Check-Out Date *
                  </label>
                  <input type="date" class="form-control form-control-sm fw-semibold"
                         [value]="checkOutDate()"
                         [min]="minCheckOutDate()"
                         (change)="onCheckOutChange($event)">
                </div>

                <div class="col-lg-2 col-md-4 col-6">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-people-fill text-warning me-1"></i>Persons *
                  </label>
                  <div class="input-group input-group-sm">
                    <button type="button" class="btn btn-outline-warning text-dark fw-bold px-2"
                            (click)="adjustGuestCount(-1)" [disabled]="guestCount() <= 1">−</button>
                    <input type="number" class="form-control text-center fw-bold border-warning"
                           min="1" max="12"
                           [ngModel]="guestCount()" (ngModelChange)="onGuestCountChange($event)">
                    <button type="button" class="btn btn-outline-warning text-dark fw-bold px-2"
                            (click)="adjustGuestCount(1)">+</button>
                  </div>
                </div>

                <div class="col-lg-2 col-md-4 col-6">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-snow text-info me-1"></i>Room Type
                  </label>
                  <select class="form-select form-select-sm fw-semibold"
                          [ngModel]="filterAc()" (ngModelChange)="filterAc.set($event); onFilterChange()">
                    <option value="">All Rooms (AC & Non-AC)</option>
                    <option value="1">AC Only</option>
                    <option value="0">Non-AC Only</option>
                  </select>
                </div>

                <div class="col-lg-2 col-md-4 col-12">
                  <button type="button" class="btn btn-primary btn-sm w-100 rounded-3 py-2 fw-bold shadow-sm" (click)="navigateToView('deck')">
                    <i class="bi bi-grid-3x3-gap-fill me-1"></i> Check Rooms ({{ totalNights() }}N)
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="container my-4">
          <!-- SINGLE-LODGE ROOM CATEGORIES & TARIFFS -->
          <div class="mb-5">
            <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
              <div>
                <h4 class="fw-bolder text-dark mb-1">
                  <i class="bi bi-door-open-fill text-primary me-2"></i>Room Types & Standard Tariffs
                </h4>
                <p class="text-muted small mb-0">Official AC & Non-AC room tariffs at {{ lodgeName() }} (Extra bed available at ₹400/night).</p>
              </div>

              @if (authService.isGuestLoggedIn()) {
                <button class="btn btn-outline-primary btn-sm rounded-pill fw-semibold" (click)="navigateToView('deck')">
                  <i class="bi bi-grid-3x3-gap me-1"></i> Open Floor Deck
                </button>
              }
            </div>

            <div class="row g-4">
              @for (cat of categoryPreviews; track cat.id) {
                <div class="col-lg-6 col-xl-6">
                  <div class="card lodge-room-card h-100 border-0 shadow-sm rounded-4 overflow-hidden position-relative">
                    <div class="position-relative">
                      <img [src]="cat.image" class="card-img-top room-photo" [alt]="cat.title">

                      <!-- Climate Badge -->
                      <span class="badge position-absolute top-0 start-0 m-3 shadow-sm" [ngClass]="cat.is_ac ? 'badge-ac' : 'badge-non-ac'">
                        <i class="bi me-1" [ngClass]="cat.is_ac ? 'bi-snow' : 'bi-fan'"></i>
                        {{ cat.is_ac ? 'AIR CONDITIONED' : 'NON-AC (CEILING FAN)' }}
                      </span>
                    </div>

                    <div class="card-body p-4 d-flex flex-column justify-content-between">
                      <div>
                        <div class="d-flex justify-content-between align-items-center mb-1">
                          <span class="badge bg-primary-subtle text-primary border border-primary-subtle small px-2 py-1 fw-bold">
                            <i class="bi bi-people-fill me-1"></i>Max {{ cat.max_guests }} {{ cat.max_guests === 1 ? 'Person' : 'Persons' }}
                          </span>
                          <small class="text-muted fw-semibold">{{ cat.view }}</small>
                        </div>

                        <h5 class="fw-bold text-dark mb-1">{{ cat.title }}</h5>
                        <p class="text-secondary small mb-3">{{ cat.description }}</p>

                        <div class="d-flex flex-wrap gap-1 mb-3">
                          @for (f of cat.features; track f) {
                            <span class="badge bg-light text-secondary border small">{{ f }}</span>
                          }
                        </div>
                      </div>

                      <div class="pt-3 border-top d-flex justify-content-between align-items-center">
                        <div>
                          <small class="text-muted d-block">Base ₹{{ cat.base_price | number }} + 5% GST (₹{{ cat.cgst + cat.sgst }})</small>
                          <span class="fs-4 fw-bolder text-primary">₹{{ cat.total_price | number }}</span>
                          <small class="text-muted"> /night</small>
                        </div>

                        <button class="btn btn-primary btn-sm rounded-pill px-3 py-2 fw-bold shadow-sm"
                                (click)="navigateToView('deck')">
                          <i class="bi bi-grid-3x3-gap me-1"></i> Select Room
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              }
            </div>
          </div>

          <!-- SECTION: GOOGLE MAPS PINPOINT LOCATION & DIRECT GPS NAVIGATION -->
          <div class="card border-0 shadow-lg rounded-4 overflow-hidden mb-5 bg-white">
            <div class="card-header bg-gradient-navy text-white p-4 border-0">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-3">
                <div>
                  <span class="badge bg-warning text-dark px-3 py-1 rounded-pill mb-2 fw-bold">
                    <i class="bi bi-geo-alt-fill me-1"></i>PINPOINT LOCATION & DIRECT GPS NAVIGATION
                  </span>
                  <h4 class="fw-bolder text-white mb-1">
                    {{ lodgeName() }} Location & Directions
                  </h4>
                  <p class="text-white-50 small mb-0">
                    {{ lodgeAddress() }}
                  </p>
                </div>
                <a [href]="googleMapsDirectionsUrl()" target="_blank"
                   class="btn btn-warning btn-lg rounded-pill px-4 py-2 fw-bold text-dark shadow d-inline-flex align-items-center gap-2">
                  <i class="bi bi-compass-fill fs-5"></i>
                  <span>Direct Navigate with Google Maps</span>
                </a>
              </div>
            </div>

            <div class="card-body p-4 p-lg-5">
              <div class="row g-4 align-items-center">
                <!-- Interactive Embedded Google Map with Pinpoint -->
                <div class="col-lg-7">
                  <div class="rounded-4 overflow-hidden shadow-sm border bg-white">
                    <div class="ratio ratio-16x9">
                      @if (sanitizedMapUrl) {
                        <iframe [src]="sanitizedMapUrl"
                                class="w-100 h-100 border-0"
                                allowfullscreen=""
                                loading="lazy"
                                referrerpolicy="no-referrer-when-downgrade">
                        </iframe>
                      }
                    </div>
                    <div class="px-3 py-2 bg-light border-top d-flex flex-wrap align-items-center justify-content-between gap-2 small">
                      <div class="d-flex align-items-center gap-2">
                        <span class="spinner-grow spinner-grow-sm text-danger flex-shrink-0" role="status"></span>
                        <span class="fw-bold text-dark">Lodge Pinpoint: {{ mapCoordsLabel() }}</span>
                      </div>
                      <a [href]="googleMapsDirectionsUrl()" target="_blank" class="text-primary fw-semibold text-decoration-none">
                        Get Directions <i class="bi bi-box-arrow-up-right ms-1"></i>
                      </a>
                    </div>
                  </div>
                </div>

                <!-- Location Details & 1-Click Nearby Navigate Shortcuts -->
                <div class="col-lg-5">
                  <div class="p-3 bg-light rounded-4 border mb-3">
                    <div class="d-flex align-items-start gap-3">
                      <div class="bg-primary text-white rounded-3 p-2 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
                        <i class="bi bi-building fs-5"></i>
                      </div>
                      <div>
                        <div class="fw-bold text-dark">{{ lodgeName() }}</div>
                        <div class="text-muted small">{{ lodgeAddress() }}</div>
                        <div class="text-primary small fw-semibold mt-1">
                          <i class="bi bi-telephone-fill me-1"></i>
                          <a [href]="'tel:' + lodgePhone()" class="text-decoration-none">{{ lodgePhone() }}</a>
                          • {{ frontDeskHours() }}
                        </div>
                        <div class="text-muted small mt-1">
                          <i class="bi bi-envelope me-1"></i>{{ lodgeEmail() }}
                        </div>
                      </div>
                    </div>
                  </div>

                  <h6 class="fw-bold text-dark mb-2">
                    <i class="bi bi-signpost-split text-warning me-2"></i>Nearby Landmarks (1-Click Directions):
                  </h6>

                  <div class="list-group rounded-3 shadow-sm border mb-3">
                    @for (lm of nearbyLandmarks; track lm.name) {
                      <a [href]="lm.navigateUrl" target="_blank"
                         class="list-group-item list-group-item-action d-flex align-items-center justify-content-between py-2 px-3">
                        <div class="d-flex align-items-center gap-2">
                          <i class="bi text-primary" [ngClass]="lm.icon"></i>
                          <div>
                            <span class="fw-bold small text-dark d-block">{{ lm.name }}</span>
                            <small class="text-muted">{{ lm.distance }}</small>
                          </div>
                        </div>
                        <span class="badge bg-light text-primary border rounded-pill px-2 py-1 small">
                          <i class="bi bi-arrow-up-right me-1"></i>Navigate
                        </span>
                      </a>
                    }
                  </div>

                  <a [href]="googleMapsDirectionsUrl()" target="_blank"
                     class="btn btn-outline-primary w-100 rounded-pill py-2 fw-bold d-flex align-items-center justify-content-center gap-2">
                    <i class="bi bi-geo-alt-fill text-danger"></i>
                    <span>Open in Google Maps App</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- VIEW 2: INTERACTIVE FLOOR DECK (STRICTLY GATED: Rendered ONLY After Google Login) -->
      @if (activeView() === 'deck' && authService.isGuestLoggedIn()) {
        <div class="container my-4">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <button class="btn btn-outline-secondary btn-sm rounded-pill" (click)="navigateToView('explore')">
              <i class="bi bi-arrow-left me-1"></i> Back to Lodge Overview
            </button>
            <span class="badge bg-success-subtle text-success border border-success-subtle">
              <i class="bi bi-shield-check me-1"></i>Verified Member Access • {{ authService.currentGuest()?.email }}
            </span>
          </div>

          <!-- STEP 1: GUEST DETAILS & VISITOR COUNT (LOGICAL RESERVATION SETUP) -->
          <div class="card border-0 shadow-sm rounded-4 mb-4 bg-white overflow-hidden">
            <div class="bg-gradient-navy text-white px-4 py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div class="d-flex align-items-center gap-2">
                <span class="badge bg-warning text-dark fw-bold rounded-pill px-3 py-1">STEP 1</span>
                <h6 class="fw-bold mb-0 text-white">Guest Identity & Party Details</h6>
              </div>
              <div class="small text-white-50">
                <i class="bi bi-shield-check text-warning me-1"></i>Verified Session: <strong>{{ authService.currentGuest()?.email }}</strong>
              </div>
            </div>

            <div class="p-3 p-md-4">
              <!-- Primary Guest Form Fields -->
              <div class="row g-3 mb-3 pb-3 border-bottom" [formGroup]="guestForm">
                <div class="col-md-4">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-person-fill text-primary me-1"></i>Primary Guest Name *
                  </label>
                  <input type="text" class="form-control form-control-sm fw-semibold" formControlName="full_name" placeholder="Enter guest full name">
                </div>
                <div class="col-md-4">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-telephone-fill text-success me-1"></i>Mobile Number (10 Digits) *
                  </label>
                  <input type="tel" class="form-control form-control-sm fw-semibold" formControlName="phone" placeholder="9876543210" maxlength="10">
                </div>
                <div class="col-md-4">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-envelope-check-fill text-info me-1"></i>Verified Gmail
                  </label>
                  <input type="email" class="form-control form-control-sm bg-light fw-semibold" formControlName="email" readonly>
                </div>
              </div>

              <app-discount [group]="guestForm"></app-discount>
              <!-- Stay Dates, Visitor / People Count & Climate -->
              <div class="row g-3 align-items-end">
                <div class="col-lg-3 col-md-6 col-6">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-calendar-check text-primary me-1"></i>Check-In Date *
                  </label>
                  <input type="date" class="form-control form-control-sm fw-semibold"
                         [value]="checkInDate()" [min]="todayDateStr()" (change)="onCheckInChange($event)">
                </div>
                <div class="col-lg-3 col-md-6 col-6">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-calendar-x text-primary me-1"></i>Check-Out Date *
                  </label>
                  <input type="date" class="form-control form-control-sm fw-semibold"
                         [value]="checkOutDate()" [min]="minCheckOutDate()" (change)="onCheckOutChange($event)">
                </div>
                <div class="col-lg-3 col-md-6 col-12">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-people-fill text-warning me-1"></i>Persons (Visitors) *
                  </label>
                  <div class="input-group input-group-sm">
                    <button type="button" class="btn btn-outline-warning text-dark fw-bold px-3"
                            (click)="adjustGuestCount(-1)" [disabled]="guestCount() <= 1">−</button>
                    <input type="number" class="form-control text-center fw-bold border-warning"
                           min="1" max="12"
                           [ngModel]="guestCount()" (ngModelChange)="onGuestCountChange($event)">
                    <button type="button" class="btn btn-outline-warning text-dark fw-bold px-3"
                            (click)="adjustGuestCount(1)">+</button>
                  </div>
                </div>
                <div class="col-lg-3 col-md-6 col-12">
                  <label class="form-label small fw-bold text-muted mb-1">
                    <i class="bi bi-snow text-info me-1"></i>Climate / AC Option
                  </label>
                  <select class="form-select form-select-sm fw-semibold" [ngModel]="filterAc()" (ngModelChange)="filterAc.set($event); searchRooms()">
                    <option value="">All Rooms (AC & Non-AC)</option>
                    <option value="1">AC Only (₹1,890 / ₹2,415)</option>
                    <option value="0">Non-AC Only (₹1,050 / ₹1,680)</option>
                  </select>
                </div>
              </div>

              <!-- Quick Summary Strip -->
              <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-3 pt-2 border-top">
                <div class="d-flex align-items-center gap-2 flex-wrap">
                  <span class="badge bg-primary px-3 py-2">
                    <i class="bi bi-moon-stars me-1"></i>Stay: {{ totalNights() }} Night(s)
                  </span>
                  <span class="badge bg-dark px-3 py-2">
                    <i class="bi bi-people-fill me-1"></i>Party Size: {{ guestCount() }} {{ guestCount() === 1 ? 'Guest' : 'Guests' }}
                  </span>
                  @if (guestCount() === 3) {
                    <span class="badge bg-warning text-dark px-3 py-2">
                      <i class="bi bi-plus-circle-fill me-1"></i>Extra Bed Required for 3rd Person
                    </span>
                  }
                </div>
                <div class="small text-muted">
                  <i class="bi bi-shield-check text-success me-1"></i>Standard 5% GST Included in Tariffs
                </div>
              </div>
            </div>
          </div>

          <div class="row g-4">
            <!-- Left Column: Interactive Floor Deck Plan -->
            <div class="col-lg-8">
              <div class="card border-0 shadow-sm p-4 rounded-4 mb-4">
                <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
                  <div>
                    <div class="d-flex align-items-center gap-2 mb-1">
                      <span class="badge bg-primary text-white rounded-pill px-2 py-1">STEP 2</span>
                      <h5 class="fw-bolder text-dark mb-0">
                        <i class="bi bi-grid-3x3-gap-fill text-primary me-1"></i>Floor Deck & Smart Room Suggestions
                      </h5>
                    </div>
                    <p class="text-muted small mb-0">
                      {{ allRooms().length }} lodge rooms • Party of <strong>{{ guestCount() }} {{ guestCount() === 1 ? 'person' : 'people' }}</strong>.
                    </p>
                  </div>

                  <div class="d-flex flex-wrap align-items-center gap-2">
                    <button type="button" class="btn btn-warning btn-sm fw-bold text-dark rounded-pill px-3 shadow-sm"
                            (click)="autoAssignRooms()">
                      <i class="bi bi-magic me-1"></i>Auto-Pick Best Room(s)
                    </button>
                    <div class="btn-group btn-group-sm border rounded-pill p-1 bg-light">
                      <button type="button" class="btn btn-sm rounded-pill px-2"
                              [class.btn-primary]="deckViewMode() === 'rack'"
                              [class.text-white]="deckViewMode() === 'rack'"
                              (click)="setDeckViewMode('rack')">
                        <i class="bi bi-grid-3x3-gap me-1"></i>Compact Rack
                      </button>
                      <button type="button" class="btn btn-sm rounded-pill px-2"
                              [class.btn-primary]="deckViewMode() === 'cards'"
                              [class.text-white]="deckViewMode() === 'cards'"
                              (click)="setDeckViewMode('cards')">
                        <i class="bi bi-card-text me-1"></i>Cards
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Category Quick-Pick Cards (2x2 clean grid, zero truncation) -->
                @if (allRooms().length > 0) {
                  <div class="row g-2 mb-3">
                    @for (cat of deckCategorySummaries(); track cat.title) {
                      <div class="col-sm-6">
                        <div class="p-3 rounded-3 border h-100 d-flex flex-column justify-content-between"
                             [class.border-primary]="deckCategoryFilter() === cat.title"
                             [class.bg-primary-subtle]="deckCategoryFilter() === cat.title"
                             [class.bg-light]="deckCategoryFilter() !== cat.title">
                          <div>
                            <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
                              <span class="fw-bold text-dark small">{{ cat.title }}</span>
                              <span class="badge bg-success-subtle text-success border border-success-subtle flex-shrink-0" style="font-size: 0.7rem;">
                                {{ cat.freeCount }} Free
                              </span>
                            </div>
                            <div class="text-muted" style="font-size: 0.75rem;">
                              Max {{ cat.maxOcc }}P ({{ cat.maxOcc + 1 }}P w/ Bed) • ₹{{ cat.totalPrice | number }}/N
                            </div>
                          </div>
                          <div class="d-flex gap-2 mt-2">
                            <button type="button" class="btn btn-xs btn-outline-secondary bg-white flex-grow-1 py-1"
                                    (click)="toggleDeckCategoryFilter(cat.title)">
                              {{ deckCategoryFilter() === cat.title ? 'Show All' : 'Filter' }}
                            </button>
                            <button type="button" class="btn btn-xs btn-primary flex-grow-1 py-1 fw-semibold"
                                    [disabled]="cat.freeCount === 0"
                                    (click)="autoAssignRooms(cat.title)">
                              Auto-Pick
                            </button>
                          </div>
                        </div>
                      </div>
                    }
                  </div>
                }

                <!-- Smart Recommendation Highlight Banner -->
                <div class="alert alert-warning py-2 px-3 small rounded-3 mb-3 d-flex align-items-center gap-2 shadow-sm border-warning">
                  <i class="bi bi-lightbulb-fill text-warning fs-5"></i>
                  <div>
                    <strong>Recommendation for {{ guestCount() }} {{ guestCount() === 1 ? 'Guest' : 'Guests' }}:</strong>
                    {{ getSuggestionSummaryText() }}
                  </div>
                </div>

                <!-- Search, Available-Only & Floor Tabs -->
                <div class="p-3 bg-light rounded-3 border mb-3">
                  <div class="row g-2 align-items-center">
                    <div class="col-md-5">
                      <div class="input-group input-group-sm">
                        <span class="input-group-text bg-white"><i class="bi bi-search"></i></span>
                        <input type="text" class="form-control" placeholder="Jump to Room # (101–1050)"
                               [ngModel]="deckSearchTerm()" (ngModelChange)="onDeckSearchChange($event)">
                      </div>
                    </div>
                    <div class="col-md-4">
                      <div class="form-check form-switch mb-0">
                        <input class="form-check-input" type="checkbox" id="deckAvailOnly"
                               [checked]="deckAvailableOnly()" (change)="toggleDeckAvailOnly()">
                        <label class="form-check-label small fw-bold text-dark" for="deckAvailOnly">
                          Available Only
                        </label>
                      </div>
                    </div>
                    <div class="col-md-3 text-md-end">
                      <div class="form-check form-switch d-inline-block mb-0">
                        <input class="form-check-input" type="checkbox" id="showOnlyRec"
                               [checked]="showOnlyRecommended()" (change)="toggleShowOnlyRec()">
                        <label class="form-check-label small fw-bold text-dark" for="showOnlyRec">
                          Best Fit Only
                        </label>
                      </div>
                    </div>
                  </div>

                  @if (deckAvailableFloors().length > 1) {
                    <div class="d-flex flex-wrap gap-2 mt-3 pt-2 border-top">
                      <button type="button" class="btn btn-xs rounded-pill px-2 py-1"
                              [class.btn-dark]="selectedDeckFloor() === ''"
                              [class.btn-outline-secondary]="selectedDeckFloor() !== ''"
                              [class.bg-white]="selectedDeckFloor() !== ''"
                              (click)="selectDeckFloor('')">
                        All ({{ allRooms().length }})
                      </button>
                      @for (fl of deckAvailableFloors(); track fl) {
                        <button type="button" class="btn btn-xs rounded-pill px-2 py-1"
                                [class.btn-primary]="selectedDeckFloor() === fl"
                                [class.btn-outline-secondary]="selectedDeckFloor() !== fl"
                                [class.bg-white]="selectedDeckFloor() !== fl"
                                (click)="selectDeckFloor(fl)">
                          F{{ fl }} <span class="opacity-75">({{ deckFloorFreeCount(fl) }})</span>
                        </button>
                      }
                    </div>
                  }
                </div>

                @if (isLoadingRooms()) {
                  <div class="text-center py-5">
                    <div class="spinner-border text-primary" role="status"></div>
                    <div class="text-muted mt-2 small">Loading room availability...</div>
                  </div>
                } @else {
                  <div class="d-flex justify-content-between align-items-center mb-2 small text-muted">
                    <span>
                      @if (deckSearchTerm().trim()) {
                        Search results for "<strong>{{ deckSearchTerm().trim() }}</strong>": {{ filteredDeckRooms().length }} room(s)
                      } @else if (selectedDeckFloor()) {
                        <strong>Floor {{ selectedDeckFloor() }}</strong> • {{ filteredDeckRooms().length }} matching room(s)
                      } @else {
                        Showing {{ pagedDeckRooms().length }} of {{ filteredDeckRooms().length }} matching rooms
                      }
                    </span>
                    @if (deckTotalPages() > 1) {
                      <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-secondary" [disabled]="deckCardPage() <= 1" (click)="setDeckPage(deckCardPage() - 1)">
                          Prev
                        </button>
                        <span class="btn btn-light border disabled text-dark fw-semibold">
                          {{ deckCardPage() }} / {{ deckTotalPages() }}
                        </span>
                        <button type="button" class="btn btn-outline-secondary" [disabled]="deckCardPage() >= deckTotalPages()" (click)="setDeckPage(deckCardPage() + 1)">
                          Next
                        </button>
                      </div>
                    }
                  </div>

                  @if (deckViewMode() === 'rack') {
                    <!-- COMPACT RACK MATRIX (50 Rooms per Floor View — Clean for 500+ Rooms) -->
                    <div class="row g-2">
                      @for (room of pagedDeckRooms(); track room.id) {
                        <div class="col-6 col-sm-4 col-md-3 col-xl-2">
                          <div class="deck-room-card card h-100 p-2 position-relative text-start"
                               [class.selected]="isRoomSelected(room.id)"
                               [class.available]="room.availability === 'available'"
                               [class.booked]="room.availability === 'booked'"
                               [class.maintenance]="room.availability === 'maintenance'"
                               (click)="onSelectRoom(room)">
                            <div class="d-flex justify-content-between align-items-center">
                              <span class="fw-bolder fs-6 text-dark">{{ room.room_number }}</span>
                              <span class="badge" style="font-size: 0.62rem;" [ngClass]="room.is_ac ? 'badge-ac' : 'badge-non-ac'">
                                {{ room.is_ac ? 'AC' : 'Non' }}
                              </span>
                            </div>
                            <div class="text-muted text-truncate" style="font-size: 0.68rem;">
                              {{ (room.max_occupancy || 1) === 2 ? 'Double' : 'Single' }} • {{ room.max_occupancy || 1 }}P Max
                            </div>
                            <div class="d-flex justify-content-between align-items-center mt-1">
                              <span class="fw-bold text-primary" style="font-size: 0.76rem;">₹{{ room.total_price | number }}</span>
                              @if (room.availability === 'available') {
                                <span class="badge bg-success-subtle text-success px-1" style="font-size: 0.62rem;">Free</span>
                              } @else if (room.availability === 'booked') {
                                <span class="badge bg-danger-subtle text-danger px-1" style="font-size: 0.62rem;">Booked</span>
                              } @else {
                                <span class="badge bg-warning text-dark px-1" style="font-size: 0.62rem;">Repair</span>
                              }
                            </div>
                            @if (isRoomSelected(room.id)) {
                              <div class="selected-tick shadow-sm" style="width: 18px; height: 18px; top: -6px; right: -6px; font-size: 0.65rem;">
                                <i class="bi bi-check-lg"></i>
                              </div>
                            }
                          </div>
                        </div>
                      } @empty {
                        <div class="col-12 text-center py-4 text-muted small">
                          No rooms match the selected floor or filters.
                        </div>
                      }
                    </div>
                  } @else {
                    <!-- DETAILED CARDS MODE (Paginated 12 per page) -->
                    <div class="row g-3">
                      @for (room of pagedDeckRooms(); track room.id) {
                        <div class="col-sm-6 col-md-4">
                          <div class="deck-room-card card h-100 p-3 position-relative"
                               [class.selected]="isRoomSelected(room.id)"
                               [class.available]="room.availability === 'available'"
                               [class.booked]="room.availability === 'booked'"
                               [class.maintenance]="room.availability === 'maintenance'"
                               [class.recommended]="room.availability === 'available' && getRoomSuitability(room, guestCount()).isRecommended"
                               (click)="onSelectRoom(room)">

                            <!-- Smart Suitability Badge -->
                            @if (room.availability === 'available') {
                              <div class="mb-2 text-center">
                                <span class="badge py-1 px-2 w-100 text-truncate" [ngClass]="getRoomSuitability(room, guestCount()).badgeClass">
                                  {{ getRoomSuitability(room, guestCount()).badgeText }}
                                </span>
                              </div>
                            }

                            <div class="d-flex justify-content-between align-items-start mb-2">
                              <span class="badge" [ngClass]="room.is_ac ? 'badge-ac' : 'badge-non-ac'">
                                <i class="bi me-1" [ngClass]="room.is_ac ? 'bi-snow' : 'bi-fan'"></i>
                                {{ room.is_ac ? 'AC' : 'NON-AC' }}
                              </span>

                              @if (room.availability === 'available') {
                                <span class="badge bg-success-subtle text-success border border-success-subtle">
                                  Available
                                </span>
                              } @else if (room.availability === 'booked') {
                                <span class="badge bg-danger-subtle text-danger border border-danger-subtle fw-bold">
                                  Already Booked
                                </span>
                              } @else {
                                <span class="badge bg-warning text-dark fw-bold border">
                                  Repair
                                </span>
                              }
                            </div>

                            <div class="text-center my-2">
                              <div class="display-6 fw-bold text-dark mb-0">{{ room.room_number }}</div>
                              <div class="small fw-semibold text-secondary text-truncate">{{ room.lodge_title || room.room_type }}</div>
                              <small class="text-muted d-block mt-1">
                                <i class="bi bi-people me-1"></i>Max: {{ room.max_occupancy || 2 }} Persons ({{ (room.max_occupancy || 2) + 1 }} w/ Bed)
                              </small>
                            </div>

                            <div class="p-2 rounded-3 bg-light border mt-2 text-center">
                              <div class="text-muted small">
                                Base: ₹{{ room.base_price | number }} + 5% GST
                              </div>
                              <div class="fs-5 fw-bolder text-primary">
                                ₹{{ room.total_price | number }}
                                <span class="small fs-6 fw-normal text-muted">/night</span>
                              </div>
                            </div>

                            @if (room.amenities && room.amenities.length > 0) {
                              <div class="d-flex flex-wrap justify-content-center gap-1 mt-2">
                                @for (am of room.amenities.slice(0, 3); track am) {
                                  <span class="badge bg-white text-secondary border" style="font-size: 0.65rem;">{{ am }}</span>
                                }
                                @if (room.amenities.length > 3) {
                                  <span class="badge bg-white text-muted border" style="font-size: 0.65rem;">+{{ room.amenities.length - 3 }}</span>
                                }
                              </div>
                            }

                            <!-- Booked Date Range Info on Card -->
                            @if (room.availability === 'booked') {
                              <div class="mt-2 p-2 rounded-3 bg-danger-subtle border border-danger-subtle text-start booked-dates-box">
                                <div class="fw-bold text-danger d-flex align-items-center gap-1" style="font-size: 0.72rem;">
                                  <i class="bi bi-calendar-x-fill"></i>
                                  <span>Already Booked:</span>
                                </div>
                                @if (room.conflict_range) {
                                  <div class="fw-bold text-dark mt-1" style="font-size: 0.76rem;">
                                    {{ formatBookedDate(room.conflict_range.check_in_date) }} &rarr; {{ formatBookedDate(room.conflict_range.check_out_date) }}
                                  </div>
                                } @else if (room.booked_ranges && room.booked_ranges.length > 0) {
                                  <div class="fw-bold text-dark mt-1" style="font-size: 0.76rem;">
                                    {{ formatBookedDate(room.booked_ranges[0].check_in_date) }} &rarr; {{ formatBookedDate(room.booked_ranges[0].check_out_date) }}
                                  </div>
                                }
                                <div class="text-danger-emphasis mt-1" style="font-size: 0.69rem; line-height: 1.25;">
                                  Choose another date outside this booking for another reservation.
                                </div>
                                @if (room.next_available_date) {
                                  <button type="button"
                                          class="btn btn-xs btn-outline-danger bg-white fw-bold w-100 mt-2 py-1"
                                          (click)="applyNextAvailableDate(room, $event)">
                                    <i class="bi bi-calendar-plus me-1"></i>Free From {{ formatBookedDate(room.next_available_date) }} (Use)
                                  </button>
                                }
                              </div>
                            } @else if (room.availability === 'available' && room.booked_ranges && room.booked_ranges.length > 0) {
                              <div class="mt-2 p-2 rounded-3 bg-info-subtle border border-info-subtle text-start" style="font-size: 0.7rem;">
                                <div class="fw-bold text-info-emphasis">
                                  <i class="bi bi-calendar-event me-1"></i>Other Booked Dates:
                                </div>
                                @for (br of room.booked_ranges.slice(0, 2); track br.check_in_date + br.check_out_date) {
                                  <div class="text-dark fw-semibold">
                                    {{ formatBookedDate(br.check_in_date) }} &rarr; {{ formatBookedDate(br.check_out_date) }}
                                  </div>
                                }
                              </div>
                            }

                            @if (isRoomSelected(room.id)) {
                              <div class="selected-tick shadow-sm">
                                <i class="bi bi-check-lg"></i>
                              </div>
                            }
                          </div>
                        </div>
                      } @empty {
                        <div class="col-12 text-center py-4 text-muted small">
                          No rooms match the selected floor or filters.
                        </div>
                      }
                    </div>
                  }
                }
              </div>
            </div>

            <!-- Right Column: Live Fare Summary & Checkout Drawer -->
            <div class="col-lg-4">
              <div class="card border-0 shadow-lg rounded-4 p-4 sticky-top" style="top: 80px;">
                <div class="d-flex align-items-center gap-2 mb-3">
                  <span class="badge bg-primary text-white rounded-pill px-2 py-1">STEP 3</span>
                  <h5 class="fw-bolder text-dark mb-0">
                    <i class="bi bi-receipt-cutoff text-primary me-1"></i>Fare Summary & Reserve
                  </h5>
                </div>

                @if (selectedRoom(); as r) {
                  <!-- Selected Room(s) Card -->
                  @if (r.availability === 'booked') {
                    <div class="p-3 rounded-3 border mb-3 bg-danger-subtle border-danger-subtle">
                      <div class="d-flex justify-content-between align-items-start">
                        <div>
                          <span class="badge mb-1 bg-danger text-white">
                            Room {{ r.room_number }} • Booked
                          </span>
                          <div class="fw-bold text-dark">{{ r.lodge_title || r.room_type }}</div>
                          <div class="small text-muted">Floor {{ r.floor }} • {{ r.is_ac ? 'Air Conditioned' : 'Non-AC' }}</div>
                        </div>
                        <div class="text-end">
                          <div class="fs-5 fw-bold text-primary">₹{{ r.total_price | number }}</div>
                          <small class="text-muted">incl. tax/night</small>
                        </div>
                      </div>
                    </div>
                  } @else {
                    <div class="p-3 rounded-3 border mb-3 bg-primary-subtle border-primary-subtle">
                      <div class="d-flex justify-content-between align-items-center mb-2">
                        <span class="small fw-bold text-primary-emphasis text-uppercase">
                          <i class="bi bi-door-open-fill me-1"></i>
                          {{ selectedRooms().length === 1 ? 'Selected Room' : selectedRooms().length + ' Rooms Selected (Multi-Room)' }}
                        </span>
                        <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none text-danger fw-semibold"
                                (click)="clearRoomSelection()">
                          Clear
                        </button>
                      </div>

                      @for (rm of selectedRooms(); track rm.id) {
                        <div class="p-2 bg-white rounded-3 border mb-2 d-flex justify-content-between align-items-start gap-2">
                          <div>
                            <div class="d-flex flex-wrap align-items-center gap-1 mb-1">
                              <span class="badge bg-primary text-white">Room {{ rm.room_number }}</span>
                              <span class="badge bg-light text-dark border" style="font-size: 0.68rem;">
                                Max {{ rm.max_occupancy || 1 }}P ({{ (rm.max_occupancy || 1) + 1 }}P w/ Bed)
                              </span>
                            </div>
                            <div class="fw-bold text-dark small">{{ rm.lodge_title || rm.room_type }}</div>
                            <div class="text-muted" style="font-size: 0.72rem;">
                              Floor {{ rm.floor }} • {{ rm.is_ac ? 'Air Conditioned' : 'Non-AC' }}
                            </div>
                            @if (rm.amenities && rm.amenities.length > 0) {
                              <div class="d-flex flex-wrap gap-1 mt-1">
                                @for (am of rm.amenities.slice(0, 3); track am) {
                                  <span class="badge bg-light text-secondary border" style="font-size: 0.64rem;">{{ am }}</span>
                                }
                              </div>
                            }
                          </div>
                          <div class="text-end flex-shrink-0">
                            <div class="fw-bold text-primary">₹{{ rm.total_price | number }}</div>
                            <div class="text-muted" style="font-size: 0.68rem;">incl. tax/N</div>
                            @if (selectedRooms().length > 1) {
                              <button type="button" class="btn btn-xs btn-outline-danger mt-1 py-0 px-2"
                                      (click)="removeRoomFromSelection(rm.id)" title="Remove room">
                                <i class="bi bi-x-lg"></i> Remove
                              </button>
                            }
                          </div>
                        </div>
                      }

                      <!-- Party Capacity Match Bar -->
                      <div class="mt-2 pt-2 border-top border-primary-subtle small d-flex justify-content-between align-items-center flex-wrap gap-1">
                        <span>
                          <i class="bi bi-people-fill text-primary me-1"></i>
                          Party: <strong>{{ guestCount() }} {{ guestCount() === 1 ? 'Person' : 'Persons' }}</strong>
                        </span>
                        @if (capacityMet()) {
                          <span class="badge bg-success text-white">
                            <i class="bi bi-check-circle me-1"></i>Capacity OK ({{ totalAllowedCapacity() }} Max)
                          </span>
                        } @else {
                          <span class="badge bg-danger text-white">
                            <i class="bi bi-exclamation-octagon me-1"></i>Exceeds Max ({{ totalAllowedCapacity() }}/{{ guestCount() }}P)
                          </span>
                        }
                      </div>
                    </div>
                  }

                  <!-- Direct Date Inputs & Persons Input When Trying to Reserve -->
                  <div class="p-3 bg-light rounded-3 border mb-3">
                    <div class="small fw-bold text-dark mb-2">
                      <i class="bi bi-calendar2-week text-primary me-1"></i>Reservation Dates & Persons
                    </div>
                    <div class="row g-2">
                      <div class="col-6">
                        <label class="form-label small fw-semibold text-muted mb-1">Check-In *</label>
                        <input type="date" class="form-control form-control-sm fw-semibold"
                               [value]="checkInDate()" [min]="todayDateStr()" (change)="onCheckInChange($event)">
                      </div>
                      <div class="col-6">
                        <label class="form-label small fw-semibold text-muted mb-1">Check-Out *</label>
                        <input type="date" class="form-control form-control-sm fw-semibold"
                               [value]="checkOutDate()" [min]="minCheckOutDate()" (change)="onCheckOutChange($event)">
                      </div>
                      <div class="col-12">
                        <label class="form-label small fw-semibold text-muted mb-1">Number of Persons *</label>
                        <div class="input-group input-group-sm">
                          <button type="button" class="btn btn-outline-secondary fw-bold px-3"
                                  (click)="adjustGuestCount(-1)" [disabled]="guestCount() <= 1">−</button>
                          <input type="number" class="form-control text-center fw-bold"
                                 min="1" max="12"
                                 [ngModel]="guestCount()" (ngModelChange)="onGuestCountChange($event)">
                          <button type="button" class="btn btn-outline-secondary fw-bold px-3"
                                  (click)="adjustGuestCount(1)">+</button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- Room Booked Conflict Box -->
                  @if (r.availability === 'booked') {
                    <div class="alert alert-danger py-3 px-3 small rounded-3 mb-3 border-danger">
                      <div class="fw-bold d-flex align-items-center gap-1 mb-1">
                        <i class="bi bi-exclamation-octagon-fill"></i>
                        <span>Already Booked For Selected Dates</span>
                      </div>
                      @if (r.conflict_range) {
                        <div class="mb-2">
                          Room {{ r.room_number }} is already booked from
                          <strong>{{ formatBookedDate(r.conflict_range.check_in_date) }}</strong> to
                          <strong>{{ formatBookedDate(r.conflict_range.check_out_date) }}</strong>.
                        </div>
                      }
                      <div class="text-danger-emphasis mb-2">
                        Please choose another Check-In / Check-Out date above outside this range to create another booking.
                      </div>

                      @if (r.booked_ranges && r.booked_ranges.length > 0) {
                        <div class="p-2 bg-white bg-opacity-75 rounded-2 border border-danger-subtle mb-2">
                          <div class="fw-bold text-dark mb-1" style="font-size: 0.75rem;">Taken Dates for Room {{ r.room_number }}:</div>
                          @for (br of r.booked_ranges; track br.check_in_date + br.check_out_date) {
                            <div class="text-danger fw-semibold" style="font-size: 0.75rem;">
                              • {{ formatBookedDate(br.check_in_date) }} &rarr; {{ formatBookedDate(br.check_out_date) }}
                            </div>
                          }
                        </div>
                      }

                      @if (r.next_available_date) {
                        <button type="button" class="btn btn-danger btn-sm w-100 fw-bold mt-1"
                                (click)="applyNextAvailableDate(r, $event)">
                          <i class="bi bi-calendar-check me-1"></i>
                          Switch to Available: {{ formatBookedDate(r.next_available_date) }} &rarr; {{ formatBookedDate(r.next_available_checkout) }}
                        </button>
                      }
                    </div>

                    <button type="button" class="btn btn-secondary w-100 py-2 fw-bold" disabled>
                      Room Booked — Choose Another Date Above
                    </button>
                  } @else {
                    <!-- Strict Occupancy Capacity Blocker -->
                    @if (!capacityMet()) {
                      <div class="alert alert-danger py-2 px-3 small rounded-3 mb-3 border-danger">
                        <div class="fw-bold d-flex align-items-center gap-1 mb-1">
                          <i class="bi bi-shield-exclamation fs-6"></i>
                          <span>Cannot Exceed Room Occupancy Limit</span>
                        </div>
                        <div class="mb-2">
                          @if (selectedRooms().length === 1) {
                            Room {{ r.room_number }} allows at most
                            <strong>{{ r.max_occupancy || 1 }} guests</strong> base
                            (<strong>{{ (r.max_occupancy || 1) + 1 }} guests</strong> max with 1 Extra Bed),
                            so <strong>{{ guestCount() }} persons</strong> cannot fit in 1 room.
                          } @else {
                            Selected {{ selectedRooms().length }} rooms cover at most
                            <strong>{{ totalAllowedCapacity() }} guests</strong>
                            ({{ capacityShortfall() }} short for {{ guestCount() }} persons).
                          }
                        </div>
                        <div class="fw-semibold text-danger-emphasis mb-2">
                          <i class="bi bi-plus-circle me-1"></i>Click another <strong>Available Room</strong> on the Floor Deck to combine rooms (Multi-Room), or reduce Persons.
                        </div>
                        <button type="button" class="btn btn-sm btn-outline-danger bg-white fw-bold w-100"
                                (click)="fitPersonsToSelection()">
                          @if (guestCount() > maxPossibleWithAllBeds()) {
                            <i class="bi bi-people-fill me-1"></i>Use Max Room Capacity ({{ maxPossibleWithAllBeds() }} Persons w/ Extra Bed)
                          } @else {
                            <i class="bi bi-people-fill me-1"></i>Set Party to Current Capacity ({{ totalAllowedCapacity() }} Persons)
                          }
                        </button>
                      </div>
                    }

                    <!-- Extra Bed Option(s) (Handwritten rate: Extra Bed ₹400 / night per room) -->
                    <div class="mb-3">
                      @for (rm of selectedRooms(); track rm.id) {
                        <div class="form-check form-switch p-3 rounded-3 border mb-2"
                             [class.bg-warning-subtle]="isExtraBedEnabled(rm.id)"
                             [class.border-warning]="isExtraBedEnabled(rm.id)"
                             [class.bg-light]="!isExtraBedEnabled(rm.id)">
                          <input class="form-check-input ms-0 me-2" type="checkbox" [id]="'extraBedToggle_' + rm.id"
                                 [checked]="isExtraBedEnabled(rm.id)" (change)="toggleRoomExtraBed(rm.id)">
                          <label class="form-check-label fw-bold text-dark" [for]="'extraBedToggle_' + rm.id">
                            @if (selectedRooms().length === 1) {
                              Need Extra Bed? (+₹400 / night)
                            } @else {
                              Room {{ rm.room_number }} Extra Bed (+₹400 / night)
                            }
                          </label>
                          <div class="small text-muted ms-4">
                            @if (isExtraBedEnabled(rm.id)) {
                              <span class="text-warning-emphasis fw-semibold">+1 Guest capacity enabled (max {{ (rm.max_occupancy || 1) + 1 }} guests in Room {{ rm.room_number }}).</span>
                            } @else {
                              Includes rollaway bed &amp; coastal linen (+1 guest capacity, up to {{ (rm.max_occupancy || 1) + 1 }}).
                            }
                          </div>
                        </div>
                      }
                    </div>

                    <!-- Tariff Calculations -->
                    <div class="border-top border-bottom py-3 mb-3">
                      <div class="d-flex justify-content-between small text-muted mb-1">
                        @if (selectedRooms().length === 1) {
                          <span>Base Room Rent ({{ totalNights() }}N × ₹{{ r.base_price | number }}):</span>
                        } @else {
                          <span>Base Rent ({{ selectedRooms().length }} Rooms × {{ totalNights() }}N):</span>
                        }
                        <span class="fw-semibold text-dark">₹{{ calculatedBaseRent() | number }}</span>
                      </div>

                      @if (calculatedExtraBedCost() > 0) {
                        <div class="d-flex justify-content-between small text-muted mb-1">
                          <span>Extra Bed Charge ({{ totalExtraBedsCapacity() }} × {{ totalNights() }}N × ₹400):</span>
                          <span class="fw-semibold text-dark">+₹{{ calculatedExtraBedCost() | number }}</span>
                        </div>
                      }

                      <div class="d-flex justify-content-between small text-muted mb-1">
                        <span>Subtotal:</span>
                        <span class="fw-semibold text-dark">₹{{ calculatedSubtotal() | number }}</span>
                      </div>

                      <div class="d-flex justify-content-between small text-muted mb-1">
                        <span>CGST (2.5%):</span>
                        <span class="text-dark">₹{{ calculatedCgst() | number:'1.2-2' }}</span>
                      </div>

                      <div class="d-flex justify-content-between small text-muted mb-1">
                        <span>SGST (2.5%):</span>
                        <span class="text-dark">₹{{ calculatedSgst() | number:'1.2-2' }}</span>
                      </div>

                      <div class="d-flex justify-content-between fs-5 fw-bolder text-dark pt-2 border-top mt-2">
                        <span>Total Amount:</span>
                        <span class="text-primary">₹{{ calculatedGrandTotal() | number }}</span>
                      </div>
                    </div>

                    <div class="small rounded border p-2 mb-2">
                      <strong><i class="bi bi-qr-code me-1"></i>UPI or pay at the lodge</strong>
                      @if (paymentAddress()) {
                        <div>Reserve first, then scan the QR on your ticket or pay {{ paymentAddress() }}. Enter your sender details for admin verification.</div>
                      } @else {
                        <div>Sample UPI ID: sample@demo. No transfer required. Pay at the lodge.</div>
                      }
                    </div>
                    <!-- Reservation Confirmation & Final Action -->
                    <form [formGroup]="guestForm" (ngSubmit)="confirmOnlineBooking()">
                      <app-discount [group]="guestForm"></app-discount>
                      <div class="mb-2">
                        <label class="form-label small fw-bold text-muted mb-1">Primary Guest Full Name *</label>
                        <input type="text" class="form-control form-control-sm" formControlName="full_name" placeholder="Enter guest name">
                      </div>

                      <div class="mb-2">
                        <label class="form-label small fw-bold text-muted mb-1">Mobile Number (10 Digits) *</label>
                        <input type="tel" class="form-control form-control-sm" formControlName="phone" placeholder="9876543210" maxlength="10">
                      </div>

                      <div class="mb-3">
                        <label class="form-label small fw-bold text-muted mb-1">Gmail (Verified) *</label>
                        <input type="email" class="form-control form-control-sm bg-light" formControlName="email" readonly>
                      </div>

                      <button type="submit" class="btn w-100 py-2 fw-bold shadow-sm"
                              [ngClass]="!capacityMet() ? 'btn-danger' : 'btn-primary'"
                              [disabled]="guestForm.invalid || isSubmittingBooking() || !capacityMet()">
                        @if (isSubmittingBooking()) {
                          <span class="spinner-border spinner-border-sm me-1" role="status"></span>
                          <span>Confirming Reservation...</span>
                        } @else if (!capacityMet()) {
                          <i class="bi bi-lock-fill me-1"></i>
                          <span>Exceeds Room Capacity (Max {{ totalAllowedCapacity() }}P)</span>
                        } @else if (selectedRooms().length === 1) {
                          <span>Confirm &amp; Reserve Room {{ r.room_number }} ({{ guestCount() }} {{ guestCount() === 1 ? 'Person' : 'Persons' }})</span>
                        } @else {
                          <span>Confirm &amp; Reserve {{ selectedRooms().length }} Rooms ({{ guestCount() }} {{ guestCount() === 1 ? 'Person' : 'Persons' }})</span>
                        }
                      </button>
                    </form>
                  }
                } @else {
                  <div class="text-center py-5 text-muted">
                    <i class="bi bi-hand-index-thumb fs-1 d-block mb-2 text-primary opacity-50"></i>
                    <h6 class="fw-bold">No Room Selected</h6>
                    <small>Choose a room tile on the left deck to view booked dates, adjust stay dates/persons, and confirm your reservation.</small>
                  </div>
                }
              </div>
            </div>
          </div>
        </div>
      }

      <!-- VIEW 3: MY PRIVATE RESERVATIONS (Strict Privacy Isolation) -->
      @if (activeView() === 'my-bookings' && authService.isGuestLoggedIn()) {
        <div class="container my-5" style="max-width: 900px;">
          <div class="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
            <div>
              <h3 class="fw-bolder text-dark mb-1">
                <i class="bi bi-journal-bookmark text-primary me-2"></i>My Private Reservations
              </h3>
              <p class="text-muted small mb-0">
                Reservations booked under <strong class="text-dark">{{ authService.currentGuest()?.email }}</strong>.
              </p>
            </div>
            <div class="d-flex gap-2">
              <button class="btn btn-outline-primary btn-sm d-flex align-items-center gap-1" (click)="loadMyBookings()">
                <i class="bi bi-arrow-clockwise"></i> Refresh
              </button>
              <button class="btn btn-primary btn-sm d-flex align-items-center gap-1" (click)="navigateToView('deck')">
                <i class="bi bi-plus-circle"></i> Book Another Room
              </button>
            </div>
          </div>

          <div class="alert alert-light border border-info-subtle shadow-sm rounded-3 py-2 px-3 small mb-4 d-flex align-items-center gap-2">
            <i class="bi bi-shield-check text-success fs-5"></i>
            <div>
              <strong>Strict Privacy Isolation:</strong> Only reservations booked by your verified Gmail are visible. No other guest records are accessible.
            </div>
          </div>

          @if (isLoadingMyBookings()) {
            <div class="text-center py-5">
              <div class="spinner-border text-primary" role="status"></div>
              <div class="text-muted mt-2 small">Loading your reservations...</div>
            </div>
          } @else if (myBookingsList().length === 0) {
            <div class="card border-0 shadow-sm rounded-4 p-5 text-center">
              <i class="bi bi-calendar2-x fs-1 text-muted opacity-50 mb-3 d-block"></i>
              <h5 class="fw-bold text-dark">No Reservations Yet</h5>
              <p class="text-muted small mb-4">
                You haven't reserved any rooms with <strong>{{ authService.currentGuest()?.email }}</strong> yet.
              </p>
              <div>
                <button class="btn btn-primary px-4 py-2 fw-semibold" (click)="navigateToView('deck')">
                  <i class="bi bi-grid-3x3-gap-fill me-1"></i> Open Floor Deck to Reserve
                </button>
              </div>
            </div>
          } @else {
            <div class="row g-3">
              @for (bk of myBookingsList(); track bk.id) {
                <div class="col-12">
                  <div class="card border-0 shadow-sm rounded-4 p-4 hover-shadow transition">
                    <div class="d-flex flex-wrap justify-content-between align-items-start gap-3 border-bottom pb-3 mb-3">
                      <div>
                        <span class="badge bg-primary fs-6 px-3 py-1 mb-1">Ref: {{ bk.booking_id }}</span>
                        @if (bk.has_discount_request) { <span class="badge text-bg-warning">Discount requested</span> }
                        <h5 class="fw-bold text-dark mb-0">Room {{ bk.room_number }} • {{ bk.room_type }}</h5>
                        <small class="text-muted">Floor {{ bk.floor }} • {{ bk.is_ac ? 'Air Conditioned' : 'Non-AC' }}</small>
                      </div>
                      <div class="text-end">
                        <span class="badge" [ngClass]="getStatusBadge(bk.status)">
                          {{ bk.status | uppercase }}
                        </span>
                        <div class="fs-4 fw-bolder text-primary mt-1">₹{{ bk.total_amount | number }}</div>
                        <small class="text-muted">{{ bk.status === 'cancelled' ? 'Booking total' : bk.payment_group ? (bk.admin_confirmed ? '\u2713 Payment verified' : bk.upi_submitted ? 'UPI under review' : 'Payment pending') : 'Booking total' }}</small>
                      </div>
                    </div>

                    <div class="row g-3 align-items-center">
                      <div class="col-md-8">
                        <div class="row g-2 small text-muted">
                          <div class="col-6 col-sm-4">
                            <span class="fw-bold text-dark d-block">Check-In:</span>
                            {{ bk.check_in_date | date:'mediumDate' }} (12:00 PM)
                          </div>
                          <div class="col-6 col-sm-4">
                            <span class="fw-bold text-dark d-block">Check-Out:</span>
                            {{ bk.check_out_date | date:'mediumDate' }} (11:00 AM)
                          </div>
                          <div class="col-6 col-sm-4">
                            <span class="fw-bold text-dark d-block">Guest:</span>
                            {{ bk.guest_name }}
                          </div>
                        </div>
                      </div>

                      <div class="col-md-4 text-md-end d-flex flex-column align-items-md-end gap-2">
                        <button class="btn btn-outline-primary btn-sm px-3 py-2 fw-semibold d-inline-flex align-items-center gap-1 shadow-sm"
                                (click)="viewTicketFolio(bk)">
                          <i class="bi bi-printer"></i>
                          <span>{{ bk.payment_group && !bk.admin_confirmed && bk.status === 'confirmed' ? 'Payment & ticket' : 'View Digital Folio Pass' }}</span>
                        </button>
                        @if (bk.status === 'confirmed' && !bk.admin_confirmed && !bk.upi_submitted) {
                          <button type="button"
                                  class="btn btn-outline-danger btn-sm px-3 py-1 fw-semibold d-inline-flex align-items-center gap-1"
                                  (click)="openGuestCancelModal(bk)">
                            <i class="bi bi-x-circle"></i>
                            <span>{{ bk.payment_group ? 'Cancel reservation' : 'Cancel (Partial Refund)' }}</span>
                          </button>
                        } @else if (bk.admin_confirmed && (bk.status === 'confirmed' || bk.status === 'checked_in')) {
                          <span class="badge bg-dark text-white px-2 py-1" style="font-size: 0.72rem;">
                            <i class="bi bi-lock-fill me-1"></i>Admin Confirmed • Cannot Cancel
                          </span>
                        } @else if (bk.status === 'cancelled') {
                          <div class="text-danger small fw-semibold">
                            Fee Retained: ₹{{ bk.cancellation_fee || 0 | number }} • Refund: ₹{{ bk.refund_amount || 0 | number }}
                          </div>
                        }
                      </div>
                    </div>
                  </div>
                </div>
              }
            </div>
          }
        </div>
      }

      <!-- GUEST CANCELLATION & PARTIAL REFUND MODAL -->
      <div class="modal fade d-print-none" [class.show]="guestCancelTarget()" [style.display]="guestCancelTarget() ? 'block' : 'none'" tabindex="-1">
        @if (guestCancelTarget(); as target) {
          <div class="modal-dialog modal-dialog-centered">
            <div class="modal-content shadow-lg border-0 rounded-4">
              <div class="modal-header bg-danger text-white py-3">
                <h5 class="modal-title fw-bold">
                  <i class="bi bi-x-octagon-fill me-2"></i>Cancel Reservation &amp; Refund Policy
                </h5>
                <button type="button" class="btn-close btn-close-white" (click)="closeGuestCancelModal()"></button>
              </div>
              <div class="modal-body p-4">
                @if (isLoadingGuestCancelPreview()) {
                  <div class="text-center py-4">
                    <div class="spinner-border text-danger" role="status"></div>
                    <div class="small text-muted mt-2">Checking cancellation eligibility &amp; refund calculation...</div>
                  </div>
                } @else if (guestCancelPreview(); as pol) {
                  <div class="mb-3">
                    <div class="fw-bold text-dark">Ref: {{ target.booking_id }} • Room {{ target.room_number }}</div>
                    <div class="small text-muted">{{ target.check_in_date | date:'mediumDate' }} &rarr; {{ target.check_out_date | date:'mediumDate' }}</div>
                  </div>

                  @if (!pol.can_cancel) {
                    <div class="alert alert-dark mb-0">
                      <i class="bi bi-lock-fill me-1"></i>
                      <strong>Locked:</strong> {{ pol.lock_reason }}
                    </div>
                  } @else {
                    <div class="alert alert-warning small py-2 px-3 mb-3">
                      <strong>Cancellation Rule:</strong> {{ pol.policy_rule }}
                    </div>
                    <div class="p-3 bg-light rounded-3 border small mb-3">
                      <div class="d-flex justify-content-between mb-1">
                        <span>Total Booking Paid:</span>
                        <strong>₹{{ pol.paid_amount | number:'1.2-2' }}</strong>
                      </div>
                      <div class="d-flex justify-content-between text-danger mb-1">
                        <span>Cancellation Fee Deducted ({{ pol.retention_percent }}%):</span>
                        <strong>-₹{{ pol.cancellation_fee | number:'1.2-2' }}</strong>
                      </div>
                      <div class="d-flex justify-content-between text-success border-top pt-2 mt-2 fs-6">
                        <span class="fw-bold">Refund Amount ({{ pol.refund_percent }}%):</span>
                        <strong>₹{{ pol.refund_amount | number:'1.2-2' }}</strong>
                      </div>
                    </div>
                    <div>
                      <label class="form-label small fw-bold">Reason for Cancellation (Optional)</label>
                      <input type="text" class="form-control form-control-sm" [(ngModel)]="guestCancelReason"
                             placeholder="e.g. Change of travel date">
                    </div>
                  }
                }
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-light" (click)="closeGuestCancelModal()">Keep Booking</button>
                @if (guestCancelPreview()?.can_cancel) {
                  <button type="button" class="btn btn-danger fw-bold"
                          [disabled]="isSubmittingGuestCancel()"
                          (click)="confirmGuestCancel()">
                    {{ isSubmittingGuestCancel() ? 'Cancelling...' : 'Confirm Cancel (Refund ₹' + (guestCancelPreview()?.refund_amount | number:'1.2-2') + ')' }}
                  </button>
                }
              </div>
            </div>
          </div>
        }
      </div>
      @if (guestCancelTarget()) {
        <div class="modal-backdrop fade show d-print-none"></div>
      }

      <!-- REAL GOOGLE ACCOUNT CHOOSER SIGN-IN MODAL (Matches Chrome's logged-in Gmails) -->
      <div class="modal fade d-print-none" [class.show]="showGoogleModal()" [style.display]="showGoogleModal() ? 'block' : 'none'" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered" style="max-width: 480px;">
          <div class="modal-content border-0 shadow-2xl rounded-4 overflow-hidden">
            <div class="modal-header border-0 pb-0 px-4 pt-4 position-relative">
              <div class="w-100 text-center">
                <svg width="42" height="42" viewBox="0 0 24 24" class="mb-2">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
                <h5 class="fw-bold text-dark mb-1">Guest access</h5>
                <p class="text-muted small mb-0">Choose an account to continue to <strong>{{ lodgeName() }}</strong></p>
              </div>
              <button type="button" class="btn-close position-absolute top-0 end-0 m-3" (click)="showGoogleModal.set(false)"></button>
            </div>

            <div class="modal-body p-4">
              <!-- Official Google OAuth 2.0 Trigger -->
              <div class="mb-3">
                <button type="button" class="btn btn-outline-dark w-100 rounded-pill py-2 px-3 fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm border-2"
                        (click)="triggerRealGoogleOAuth()">
                  <svg width="20" height="20" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                  <span>Continue with Google</span>
                </button>

              </div>

              <div class="d-flex align-items-center my-3">
                <hr class="flex-grow-1 my-0">
                <span class="px-2 text-muted fw-semibold" style="font-size: 0.72rem; letter-spacing: 0.5px;">OR VERIFY EMAIL FOR FIRST SIGN-IN</span>
                <hr class="flex-grow-1 my-0">
              </div>

              <!-- Real Guest Email Input Form -->
              <div class="p-3 bg-light rounded-3 border mb-3">
                  <div class="mb-2">
                    <label class="form-label small fw-bold text-muted mb-1">Gmail Address *</label>
                    <input type="email" class="form-control form-control-sm" [(ngModel)]="googleEmailInput" name="googleEmail"
                           placeholder="username@gmail.com">
                  </div>
                  <div class="mb-2">
                    <label class="form-label small fw-bold text-muted mb-1">Full Name</label>
                    <input type="text" class="form-control form-control-sm" [(ngModel)]="googleNameInput" name="googleName"
                           placeholder="Enter your name">
                  </div>
                  <button type="button" class="btn btn-primary btn-sm w-100 fw-semibold"
                          [disabled]="!isGmailValid() || isGoogleLoggingIn()"
                          (click)="onSubmitCustomGoogleLogin()">
                    @if (isGoogleLoggingIn()) {
                      <span class="spinner-border spinner-border-sm me-1" role="status"></span>
                      <span>Signing In...</span>
                    } @else {
                      <span>Send first sign-in code</span>
                    }
                  </button>
                </div>

              <div class="text-center mt-2 pt-2 border-top text-muted small" style="font-size: 0.75rem;">
                <i class="bi bi-shield-check text-success me-1"></i>Protected by LodgePro Privacy Shield
              </div>
            </div>
          </div>
        </div>
      </div>
      @if (showGoogleModal()) {
        <div class="modal-backdrop fade show"></div>
      }

      <!-- E-TICKET CONFIRMATION MODAL -->
      <div class="modal fade e-ticket-modal" [class.show]="confirmedTicket()" [style.display]="confirmedTicket() ? 'block' : 'none'" tabindex="-1">
        @if (confirmedTicket(); as ticket) {
          <div class="modal-dialog modal-dialog-centered modal-lg">
            <div class="modal-content shadow-lg border-0 rounded-4">
              <div class="modal-header bg-success text-white py-3 d-print-none">
                <h5 class="modal-title fw-bold">
                  <i class="bi bi-patch-check-fill me-2"></i>
                  {{ confirmedMultiBookings().length > 1 ? confirmedMultiBookings().length + ' Rooms Reserved — Tuticorin Lodge Confirmed!' : 'Tuticorin Lodge Reservation Confirmed!' }}
                </h5>
                <button type="button" class="btn-close btn-close-white" (click)="closeTicketModal()"></button>
              </div>

              <div class="modal-body p-4" id="printableTicket">
                @if (ticket.payment_group && ticket.status !== 'cancelled' && ticket.status !== 'checked_out') {
                  <app-payment [group]="ticket.payment_group" (changed)="loadMyBookings()"></app-payment>
                }
                <!-- Official Print Banner (Only visible on Print / PDF) -->
                <div class="d-none d-print-flex justify-content-between align-items-center bg-success text-white px-3 py-2 rounded-2 mb-3">
                  <span class="fw-bold small">
                    <i class="bi bi-patch-check-fill me-1"></i>
                    OFFICIAL RESERVATION E-TICKET &amp; GST FOLIO
                  </span>
                  <span class="badge bg-white text-success fw-bold text-uppercase">{{ ticket.status || 'CONFIRMED' }}</span>
                </div>

                <div class="d-flex justify-content-between align-items-start gap-3 border-bottom pb-3 mb-3">
                  <div class="flex-grow-1">
                    <h4 class="fw-bolder text-primary mb-1">{{ lodgeName() | uppercase }}</h4>
                    <small class="text-muted d-block">{{ lodgeAddress() }}</small>
                  </div>
                  <div class="text-end flex-shrink-0">
                    @if (confirmedMultiBookings().length > 1) {
                      <span class="badge bg-primary fs-6 px-3 py-2">{{ confirmedMultiBookings().length }} Rooms Confirmed</span>
                      <div class="small text-dark fw-semibold mt-1">
                        Refs: @for (b of confirmedMultiBookings(); track b.booking_id; let last = $last) {
                          <span>{{ b.booking_id }}{{ !last ? ', ' : '' }}</span>
                        }
                      </div>
                    } @else {
                      <span class="badge bg-primary fs-6 px-3 py-2">Booking Ref: {{ ticket.booking_id }}</span>
                    }
                    <div class="small text-muted mt-1">Booked on: {{ ticket.created_at | date:'medium' }}</div>
                  </div>
                </div>

                <div class="row g-3 p-3 bg-light rounded-3 mb-3">
                  <div class="col-6">
                    <div class="small text-muted text-uppercase fw-bold">Guest Details</div>
                    <div class="fs-5 fw-bold text-dark">{{ ticket.guest_name }}</div>
                    <div class="small text-muted">
                      <i class="bi bi-telephone me-1"></i>{{ ticket.phone || 'Not provided' }}
                    </div>
                    @if (ticket.email) {
                      <div class="small text-muted"><i class="bi bi-envelope me-1"></i>{{ ticket.email }}</div>
                    }
                    <div class="small text-primary fw-semibold mt-1">
                      <i class="bi bi-people-fill me-1"></i>Party Size:
                      {{ confirmedMultiBookings().length > 1 ? multiTicketTotalGuests() : (ticket.num_guests || guestCount()) }} Guest(s)
                    </div>
                  </div>
                  <div class="col-6 text-end">
                    <div class="small text-muted text-uppercase fw-bold">Room(s) Assigned</div>
                    @if (confirmedMultiBookings().length > 1) {
                      @for (b of confirmedMultiBookings(); track b.booking_id) {
                        <div class="fw-bold text-primary">
                          Room {{ b.room_number }} <span class="text-dark fw-normal small">({{ b.num_guests }}P{{ b.has_extra_bed ? ' + Bed' : '' }})</span>
                        </div>
                      }
                    } @else {
                      <div class="fs-5 fw-bold text-primary">Room {{ ticket.room_number }}</div>
                      <div class="fw-medium text-dark">{{ ticket.room_type }} • Floor {{ ticket.floor }}</div>
                      <span class="badge" [ngClass]="ticket.is_ac ? 'badge-ac' : 'badge-non-ac'">
                        {{ ticket.is_ac ? 'Air Conditioned (AC)' : 'Non-AC' }}
                      </span>
                    }
                  </div>
                </div>

                <div class="row g-2 text-center p-3 border rounded-3 mb-3">
                  <div class="col-4 border-end">
                    <div class="small text-muted fw-bold">CHECK-IN</div>
                    <div class="fw-bold text-dark fs-6">{{ ticket.check_in_date | date:'mediumDate' }}</div>
                    <small class="text-muted">{{ checkInTime() }}</small>
                  </div>
                  <div class="col-4 border-end">
                    <div class="small text-muted fw-bold">CHECK-OUT</div>
                    <div class="fw-bold text-dark fs-6">{{ ticket.check_out_date | date:'mediumDate' }}</div>
                    <small class="text-muted">{{ checkOutTime() }}</small>
                  </div>
                  <div class="col-4">
                    <div class="small text-muted fw-bold">DURATION</div>
                    <div class="fw-bold text-primary fs-6">{{ ticket.nights }} Night(s)</div>
                    @if (confirmedMultiBookings().length > 1) {
                      <small class="text-muted">{{ confirmedMultiBookings().length }} Rooms</small>
                    } @else {
                      <small class="text-muted">{{ ticket.has_extra_bed ? '+ Extra Bed' : 'Standard' }}</small>
                    }
                  </div>
                </div>

                <table class="table table-sm border mb-3">
                  <thead class="table-light">
                    <tr>
                      <th>Description</th>
                      <th>Rate</th>
                      <th>Nights</th>
                      <th class="text-end">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    @if (confirmedMultiBookings().length > 1) {
                      @for (b of confirmedMultiBookings(); track b.booking_id) {
                        <tr>
                          <td>Room {{ b.room_number }}: {{ b.room_type }} ({{ b.is_ac ? 'AC' : 'Non-AC' }}) • {{ b.num_guests }}P [{{ b.booking_id }}]</td>
                          <td>₹{{ (b.base_amount / (b.nights || 1)) | number }}</td>
                          <td>{{ b.nights }}</td>
                          <td class="text-end fw-semibold">₹{{ b.base_amount | number }}</td>
                        </tr>
                        @if (b.has_extra_bed) {
                          <tr>
                            <td class="ps-4 text-muted">+ Extra Bed (Room {{ b.room_number }})</td>
                            <td>₹400</td>
                            <td>{{ b.nights }}</td>
                            <td class="text-end fw-semibold">₹{{ b.extra_bed_charge | number }}</td>
                          </tr>
                        }
                      }
                      <tr>
                        <td colspan="3" class="text-end text-muted">Combined Subtotal:</td>
                        <td class="text-end">₹{{ multiTicketSubtotal() | number }}</td>
                      </tr>
                      <tr>
                        <td colspan="3" class="text-end text-muted">CGST (2.5%):</td>
                        <td class="text-end">₹{{ multiTicketCgst() | number:'1.2-2' }}</td>
                      </tr>
                      <tr>
                        <td colspan="3" class="text-end text-muted">SGST (2.5%):</td>
                        <td class="text-end">₹{{ multiTicketSgst() | number:'1.2-2' }}</td>
                      </tr>
                      <tr class="table-primary">
                        <td colspan="3" class="text-end fw-bolder fs-6">Grand Total ({{ confirmedMultiBookings().length }} Rooms):</td>
                        <td class="text-end fw-bolder fs-6">₹{{ multiTicketGrandTotal() | number }}</td>
                      </tr>
                    } @else {
                      <tr>
                        <td>Room Stay: {{ ticket.room_type }} ({{ ticket.is_ac ? 'AC' : 'Non-AC' }})</td>
                        <td>₹{{ (ticket.base_amount / (ticket.nights || 1)) | number }}</td>
                        <td>{{ ticket.nights || 1 }}</td>
                        <td class="text-end fw-semibold">₹{{ ticket.base_amount | number }}</td>
                      </tr>
                      @if (ticket.has_extra_bed) {
                        <tr>
                          <td>Extra Bed Addon</td>
                          <td>₹400</td>
                          <td>{{ ticket.nights }}</td>
                          <td class="text-end fw-semibold">₹{{ ticket.extra_bed_charge | number }}</td>
                        </tr>
                      }
                      <tr>
                        <td colspan="3" class="text-end text-muted">Subtotal:</td>
                        <td class="text-end">₹{{ ticket.subtotal | number }}</td>
                      </tr>
                      <tr>
                        <td colspan="3" class="text-end text-muted">CGST (2.5%):</td>
                        <td class="text-end">₹{{ ticket.cgst_amount | number:'1.2-2' }}</td>
                      </tr>
                      <tr>
                        <td colspan="3" class="text-end text-muted">SGST (2.5%):</td>
                        <td class="text-end">₹{{ ticket.sgst_amount | number:'1.2-2' }}</td>
                      </tr>
                      <tr class="table-primary">
                        <td colspan="3" class="text-end fw-bolder fs-6">Grand Total:</td>
                        <td class="text-end fw-bolder fs-6">₹{{ ticket.total_amount | number }}</td>
                      </tr>
                    }
                  </tbody>
                </table>

                <div class="alert alert-info py-2 px-3 small mb-0">
                  <i class="bi bi-info-circle-fill me-1"></i>
                  Please present your Booking Reference (<strong>{{ ticket.booking_id }}</strong>) and original Government Photo ID upon arrival at {{ lodgeAddress() }}. Helpdesk: {{ lodgePhone() }}.
                </div>
              </div>

              <div class="modal-footer d-print-none">
                <button type="button" class="btn btn-outline-primary" (click)="printTicket()">
                  <i class="bi bi-printer me-1"></i> Print E-Ticket Folio
                </button>
                <button type="button" class="btn btn-success" (click)="closeTicketModal()">
                  Done
                </button>
              </div>
            </div>
          </div>
        }
      </div>
      @if (confirmedTicket()) {
        <div class="modal-backdrop fade show d-print-none"></div>
      }

      <!-- DYNAMIC ADMIN-CONTROLLED PORTAL FOOTER -->
      @if (footerEnabled()) {
        <footer class="lodge-portal-footer text-light mt-auto d-print-none">
          <div class="container py-5">
            <div class="row g-4">
              <!-- Column 1: Brand & About -->
              <div class="col-lg-4 col-md-6">
                <div class="d-flex align-items-center gap-2 mb-2">
                  <div class="brand-logo-box rounded-3 text-white d-flex align-items-center justify-content-center shadow-sm">
                    <i class="bi bi-building-fill fs-5 text-warning"></i>
                  </div>
                  <div>
                    <div class="fw-bolder fs-5 text-white">{{ lodgeName() }}</div>
                    <div class="small text-warning fw-semibold">{{ lodgeTagline() }}</div>
                  </div>
                </div>
                <p class="small text-white-50 mb-3">{{ footerAbout() }}</p>
                @if (footerShowGstin() && lodgeGstin()) {
                  <span class="badge bg-white bg-opacity-10 text-light border border-white border-opacity-25 font-monospace mb-2">
                    GSTIN: {{ lodgeGstin() }}
                  </span>
                }
                @if (footerShowSocial() && (websiteUrl() || facebookUrl() || instagramUrl())) {
                  <div class="d-flex gap-2 mt-2">
                    @if (websiteUrl()) {
                      <a [href]="websiteUrl()" target="_blank" class="btn btn-sm btn-outline-light rounded-pill px-3">
                        <i class="bi bi-globe me-1"></i>Website
                      </a>
                    }
                    @if (instagramUrl()) {
                      <a [href]="instagramUrl()" target="_blank" class="btn btn-sm btn-outline-light rounded-circle" title="Instagram">
                        <i class="bi bi-instagram"></i>
                      </a>
                    }
                    @if (facebookUrl()) {
                      <a [href]="facebookUrl()" target="_blank" class="btn btn-sm btn-outline-light rounded-circle" title="Facebook">
                        <i class="bi bi-facebook"></i>
                      </a>
                    }
                  </div>
                }
              </div>

              <!-- Column 2: Direct Contact Channels -->
              <div class="col-lg-4 col-md-6">
                <h6 class="fw-bold text-warning text-uppercase mb-3">Reservations &amp; Support Contacts</h6>
                @if (footerShowPhone()) {
                  <div class="mb-2">
                    <a [href]="'tel:' + lodgePhone()" class="text-white text-decoration-none fw-semibold d-flex align-items-center gap-2">
                      <i class="bi bi-telephone-fill text-warning"></i>
                      <span>{{ lodgePhone() }}</span>
                    </a>
                    @if (secondaryPhone()) {
                      <div class="small text-white-50 ms-4">Desk / Landline: {{ secondaryPhone() }}</div>
                    }
                  </div>
                }
                @if (footerShowEmail()) {
                  <div class="mb-2">
                    <a [href]="'mailto:' + lodgeEmail()" class="text-white text-decoration-none small d-flex align-items-center gap-2">
                      <i class="bi bi-envelope-fill text-warning"></i>
                      <span>{{ lodgeEmail() }}</span>
                    </a>
                    @if (supportEmail() && supportEmail() !== lodgeEmail()) {
                      <a [href]="'mailto:' + supportEmail()" class="text-white-50 text-decoration-none small ms-4 d-block">
                        Support: {{ supportEmail() }}
                      </a>
                    }
                  </div>
                }
                @if (footerShowWhatsapp() && whatsappNumber()) {
                  <a [href]="whatsappHref()" target="_blank"
                     class="btn btn-success btn-sm rounded-pill px-3 fw-semibold mt-2 d-inline-flex align-items-center gap-2">
                    <i class="bi bi-whatsapp"></i>
                    <span>Chat on WhatsApp ({{ whatsappNumber() }})</span>
                  </a>
                }
              </div>

              <!-- Column 3: Address, Front Desk Hours & Map Link -->
              <div class="col-lg-4 col-md-12">
                <h6 class="fw-bold text-warning text-uppercase mb-3">Location &amp; Front Desk Hours</h6>
                @if (footerShowMapLink()) {
                  <div class="small text-white-50 mb-2">
                    <i class="bi bi-geo-alt-fill text-warning me-2"></i>{{ lodgeAddress() }}
                  </div>
                  @if (lodgeLandmark()) {
                    <div class="small text-white-50 mb-2">
                      <i class="bi bi-signpost-2 text-warning me-2"></i>{{ lodgeLandmark() }}
                    </div>
                  }
                }
                <div class="small text-light fw-semibold mb-2">
                  <i class="bi bi-clock-fill text-warning me-2"></i>{{ frontDeskHours() }}
                </div>
                <div class="d-flex flex-wrap gap-2 mb-3">
                  <span class="badge bg-white bg-opacity-10 text-light border border-white border-opacity-25">
                    Check-In: {{ checkInTime() }}
                  </span>
                  <span class="badge bg-white bg-opacity-10 text-light border border-white border-opacity-25">
                    Check-Out: {{ checkOutTime() }}
                  </span>
                </div>
                @if (footerShowMapLink()) {
                  <a [href]="googleMapsDirectionsUrl()" target="_blank"
                     class="btn btn-outline-warning btn-sm rounded-pill px-3 fw-bold">
                    <i class="bi bi-compass-fill me-1"></i>Navigate with Google Maps
                  </a>
                }
              </div>
            </div>
          </div>

          <div class="border-top border-white border-opacity-10 py-3" style="background: rgba(0, 0, 0, 0.25);">
            <div class="container d-flex flex-wrap justify-content-between align-items-center gap-2 small text-white-50">
              <span>{{ footerCopyright() }}</span>
              <span class="text-white-50">{{ footerNotice() }}</span>
              <div class="d-flex flex-wrap gap-3">
                <a href="javascript:void(0)" (click)="navigateToView('explore')" class="text-white-50 text-decoration-none">Lodge Overview</a>
                @if (authService.isGuestLoggedIn()) {
                  <a href="javascript:void(0)" (click)="navigateToView('deck')" class="text-white-50 text-decoration-none">Floor Deck</a>
                  <a href="javascript:void(0)" (click)="navigateToView('my-bookings')" class="text-white-50 text-decoration-none">My Reservations</a>
                }
                @if (authService.isAdmin()) {
                  <a routerLink="/settings" [queryParams]="{ tab: 'footer' }" class="text-warning text-decoration-none fw-semibold">
                    <i class="bi bi-gear-fill me-1"></i>Edit Contacts
                  </a>
                }
              </div>
            </div>
          </div>
        </footer>
      }
    </div>
  `,
  styles: [`
    .brand-header {
      background-color: #0f1d30 !important;
    }
    .brand-logo-box {
      width: 38px;
      height: 38px;
      background: #003b95;
    }
    .cinematic-hero {
      background-image: url('https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1600&q=80');
      background-size: cover;
      background-position: center;
      min-height: 440px;
    }
    .hero-overlay {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: linear-gradient(180deg, rgba(15, 29, 48, 0.88) 0%, rgba(15, 29, 48, 0.68) 100%);
    }
    .search-engine-box {
      border: 3px solid #f59e0b !important;
    }
    .bg-gradient-navy {
      background: linear-gradient(135deg, #0f1d30 0%, #1e3a8a 100%);
    }
    .collection-card {
      height: 180px;
      cursor: pointer;
      transition: all 0.25s ease;
    }
    .collection-card:hover {
      transform: translateY(-4px);
      box-shadow: 0 12px 24px rgba(0,0,0,0.15) !important;
    }
    .collection-img {
      height: 100%;
      object-fit: cover;
    }
    .collection-overlay {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: linear-gradient(180deg, rgba(0,0,0,0.1) 0%, rgba(0,0,0,0.75) 100%);
    }
    .trust-icon-box {
      width: 48px;
      height: 48px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .lodge-room-card {
      transition: all 0.2s ease-in-out;
      background: #ffffff;
      border: 1px solid #e2e8f0 !important;
    }
    .lodge-room-card:hover {
      transform: translateY(-3px);
      box-shadow: 0 12px 24px rgba(0,0,0,0.08) !important;
    }
    .room-photo {
      height: 220px;
      object-fit: cover;
    }
    .status-ribbon {
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      padding: 7px;
      text-align: center;
      font-size: 0.8rem;
      font-weight: 700;
    }
    .deck-room-card {
      cursor: pointer;
      border-radius: 14px;
      transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
      border: 1.5px solid #e2e8f0;
      background: #ffffff;
    }
    .deck-room-card.available:hover {
      transform: translateY(-3px);
      box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
      border-color: #003b95;
    }
    .deck-room-card.selected {
      border: 2px solid #003b95 !important;
      background-color: #eef2ff !important;
      box-shadow: 0 0 0 4px rgba(0, 59, 149, 0.2) !important;
    }
    .deck-room-card.booked {
      background-color: #fff5f5;
      border-color: #fecaca;
      opacity: 0.96;
      cursor: pointer;
      border-style: dashed;
    }
    .deck-room-card.booked:hover {
      border-color: #ef4444;
      box-shadow: 0 6px 12px -2px rgba(239, 68, 68, 0.14);
    }
    .deck-room-card.maintenance {
      background-color: #fffbeb;
      border-color: #f59e0b;
      cursor: not-allowed;
    }
    .deck-room-card.recommended:not(.selected) {
      border: 1.5px solid #fcd34d !important;
      box-shadow: 0 2px 8px rgba(245, 158, 11, 0.12) !important;
    }
    .badge-recommended-best {
      background-color: #fef3c7;
      color: #92400e;
      border: 1px solid #fde68a;
      font-weight: 700;
      font-size: 0.72rem;
    }
    .badge-recommended-good {
      background-color: #dcfce7;
      color: #166534;
      border: 1px solid #bbf7d0;
      font-weight: 600;
      font-size: 0.72rem;
    }
    .badge-recommended-warn {
      background-color: #ffedd5;
      color: #9a3412;
      border: 1px solid #fed7aa;
      font-weight: 600;
      font-size: 0.72rem;
    }
    .badge-recommended-danger {
      background-color: #fee2e2;
      color: #991b1b;
      border: 1px solid #fecaca;
      font-weight: 600;
      font-size: 0.72rem;
    }
    .selected-tick {
      position: absolute;
      top: -8px;
      right: -8px;
      width: 24px;
      height: 24px;
      background: #003b95;
      color: #fff;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
    }
    .badge-ac {
      background-color: #dbeafe;
      color: #1e40af;
      border: 1px solid #bfdbfe;
    }
    .badge-non-ac {
      background-color: #f1f5f9;
      color: #475569;
      border: 1px solid #e2e8f0;
    }
    .google-avatar-circle {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.8rem;
      font-weight: 700;
      background: #4285F4;
      color: #fff;
    }
    .google-avatar-img {
      width: 30px;
      height: 30px;
      object-fit: cover;
    }
    .google-account-row {
      transition: background 0.15s ease;
    }
    .google-account-row:hover {
      background-color: #f8f9fa;
    }
    .avatar-lg {
      width: 52px;
      height: 52px;
      font-size: 1.25rem;
    }
    .transition {
      transition: all 0.2s ease-in-out;
    }
    .hover-shadow:hover {
      transform: translateY(-2px);
      box-shadow: 0 10px 20px rgba(0,0,0,0.08) !important;
    }
    .btn-xs {
      font-size: 0.78rem;
    }
    .lodge-portal-footer {
      background-color: #0f1d30;
      border-top: 3px solid #f59e0b;
    }
  `]
})
export class OnlineBookingComponent implements OnInit, AfterViewInit {
  activeView = signal<'explore' | 'deck' | 'my-bookings'>('explore');
  lodgeName = signal<string>('Pearl City Lodge • Tuticorin');
  brandShortName = signal<string>('PEARLCITY');
  lodgeTagline = signal<string>('Coastal Hospitality & Comfortable Stays near Pearl City Beach');
  lodgeAddress = signal<string>('12 Beach Road, Tuticorin - 628001');
  lodgePhone = signal<string>('+91 94431 23456');
  secondaryPhone = signal<string>('+91 461 232 4567');
  whatsappNumber = signal<string>('+91 94431 23456');
  lodgeEmail = signal<string>('reservations@tutylodges.com');
  supportEmail = signal<string>('support@tutylodges.com');
  frontDeskHours = signal<string>('24/7 Front Desk & Concierge');
  lodgeLandmark = signal<string>('Opposite Roche Park Promenade, 200m from Pearl City Beach, Tuticorin');
  lodgeGstin = signal<string>('33AAAAA1234A1Z5');
  checkInTime = signal<string>('12:00 PM');
  checkOutTime = signal<string>('11:00 AM');
  websiteUrl = signal<string>('');
  facebookUrl = signal<string>('');
  instagramUrl = signal<string>('');
  footerAbout = signal<string>('Clean coastal rooms, transparent 5% GST billing, and 24/7 front desk support near Pearl City Beach & Tuticorin Old Harbour.');
  footerNotice = signal<string>('Present your Booking Reference & original Government Photo ID upon arrival.');
  footerCopyright = signal<string>('© 2026 Pearl City Lodge • Tuticorin. All rights reserved.');
  footerEnabled = signal<boolean>(true);
  footerShowPhone = signal<boolean>(true);
  footerShowWhatsapp = signal<boolean>(true);
  footerShowEmail = signal<boolean>(true);
  footerShowMapLink = signal<boolean>(true);
  footerShowGstin = signal<boolean>(true);
  footerShowSocial = signal<boolean>(true);

  whatsappHref = computed(() => {
    const digits = (this.whatsappNumber() || this.lodgePhone() || '').replace(/\D/g, '');
    return digits ? `https://wa.me/${digits}` : '#';
  });

  availableFloorRangeLabel = computed(() => {
    const rooms = this.allRooms();
    if (!rooms || rooms.length === 0) return 'all active floors';
    const floors = Array.from(new Set(rooms.map(r => Number(r.floor)).filter(n => !isNaN(n) && n > 0))).sort((a, b) => a - b);
    if (floors.length === 0) return 'all active floors';
    if (floors.length === 1) return `Floor ${floors[0]}`;
    return `Floors ${floors[0]}–${floors[floors.length - 1]}`;
  });

  // Google OAuth 2.0 Client credentials (Connected from Google Cloud Console)
  readonly GOOGLE_CLIENT_ID = '317734376926-jdm0dkic0kce7pcrqc7q4dju5diem4pt.apps.googleusercontent.com';
  googleTokenClient: any = null;

  todayDateStr = signal<string>(toLocalDateStr(new Date()));
  checkInDate = signal<string>(toLocalDateStr(new Date()));
  checkOutDate = signal<string>(addDays(toLocalDateStr(new Date()), 1));

  minCheckOutDate = computed(() => addDays(this.checkInDate(), 1));

  filterAc = signal<string>('');
  filterType = signal<string>('');

  floorGroups = signal<FloorGroup[]>([]);
  allRooms = signal<DeckRoom[]>([]);
  isLoadingRooms = signal<boolean>(false);
  selectedRooms = signal<DeckRoom[]>([]);
  selectedRoom = computed(() => this.selectedRooms()[0] || null);
  extraBedRoomIds = signal<Set<number>>(new Set<number>());
  hasExtraBed = computed(() => this.extraBedRoomIds().size > 0);
  confirmedMultiBookings = signal<ConfirmedBooking[]>([]);

  // Strict capacity calculations across 1 or multiple selected rooms
  totalBaseCapacity = computed(() =>
    this.selectedRooms()
      .filter(r => r.availability === 'available')
      .reduce((sum, r) => sum + (r.max_occupancy || 1), 0)
  );
  totalExtraBedsCapacity = computed(() =>
    this.selectedRooms()
      .filter(r => r.availability === 'available' && this.extraBedRoomIds().has(r.id))
      .length
  );
  totalAllowedCapacity = computed(() => this.totalBaseCapacity() + this.totalExtraBedsCapacity());
  maxPossibleWithAllBeds = computed(() =>
    this.selectedRooms()
      .filter(r => r.availability === 'available')
      .reduce((sum, r) => sum + (r.max_occupancy || 1) + 1, 0)
  );
  capacityMet = computed(() => {
    const rooms = this.selectedRooms();
    return rooms.length > 0 && rooms.every(r => r.availability === 'available') && this.guestCount() <= this.totalAllowedCapacity();
  });
  capacityShortfall = computed(() => Math.max(0, this.guestCount() - this.totalAllowedCapacity()));

  // Logical Reservation State: Party / People Count & Recommendation Filtering
  guestCount = signal<number>(2);
  showOnlyRecommended = signal<boolean>(false);

  // Scalable 500+ Room Explorer Controls
  selectedDeckFloor = signal<string>('');
  deckSearchTerm = signal<string>('');
  deckAvailableOnly = signal<boolean>(false);
  deckCategoryFilter = signal<string>('ALL');
  deckViewMode = signal<'rack' | 'cards'>('rack');
  deckCardPage = signal<number>(1);
  private hasInitializedDeckScale = false;

  deckAvailableFloors = computed(() => {
    const set = new Set<number>();
    for (const r of this.allRooms()) {
      if (r.floor) set.add(Number(r.floor));
    }
    return Array.from(set).sort((a, b) => a - b).map(String);
  });

  deckCategorySummaries = computed(() => {
    const titles = ['AC Double Room', 'Non-AC Double Room', 'AC Single Room', 'Non-AC Single Room'];
    const rooms = this.allRooms();
    return titles.map(title => {
      const matching = rooms.filter(r => (r.lodge_title || `${r.is_ac ? 'AC' : 'Non-AC'} ${r.room_type}`) === title);
      const freeCount = matching.filter(r => r.availability === 'available').length;
      const sample = matching[0];
      return {
        title,
        freeCount,
        totalCount: matching.length,
        maxOcc: sample?.max_occupancy || (title.includes('Double') ? 2 : 1),
        totalPrice: sample?.total_price || 0
      };
    }).filter(c => c.totalCount > 0);
  });

  filteredDeckRooms = computed(() => {
    const rooms = this.allRooms();
    const search = this.deckSearchTerm().trim().toLowerCase();
    const fl = this.selectedDeckFloor();
    const cat = this.deckCategoryFilter();
    const availOnly = this.deckAvailableOnly();
    const onlyRec = this.showOnlyRecommended();
    const count = this.guestCount();

    return rooms.filter(r => {
      if (search && !String(r.room_number).toLowerCase().includes(search)) return false;
      if (!search && fl && String(r.floor) !== fl) return false;
      if (cat !== 'ALL') {
        const label = r.lodge_title || `${r.is_ac ? 'AC' : 'Non-AC'} ${r.room_type}`;
        if (label !== cat) return false;
      }
      if (availOnly && r.availability !== 'available') return false;
      if (onlyRec) {
        if (r.availability !== 'available') return false;
        const s = this.getRoomSuitability(r, count);
        if (count >= 4) return (r.max_occupancy || 1) >= 2;
        if (!s.canFit || (!s.isRecommended && s.badgeClass === 'badge-recommended-danger')) return false;
      }
      return true;
    });
  });

  deckPageSize = computed(() => this.deckViewMode() === 'rack' ? 50 : 12);
  deckTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredDeckRooms().length / this.deckPageSize())));
  pagedDeckRooms = computed(() => {
    const size = this.deckPageSize();
    const safePage = Math.min(this.deckCardPage(), this.deckTotalPages());
    const start = (safePage - 1) * size;
    return this.filteredDeckRooms().slice(start, start + size);
  });

  displayedFloorGroups = computed(() => {
    const groups = this.floorGroups();
    const count = this.guestCount();
    const onlyRec = this.showOnlyRecommended();

    if (!onlyRec) return groups;

    return groups.map(g => ({
      floor_label: g.floor_label,
      rooms: g.rooms.filter(r => {
        const s = this.getRoomSuitability(r, count);
        if (count >= 4) {
          return (r.max_occupancy || 1) >= 2;
        }
        return s.canFit && (s.isRecommended || s.badgeClass !== 'badge-recommended-danger');
      })
    })).filter(g => g.rooms.length > 0);
  });

  guestForm: FormGroup;
  isSubmittingBooking = signal<boolean>(false);
  confirmedTicket = signal<ConfirmedBooking | null>(null);

  // Single-Lodge Room Types & Standard GST Tariffs
  categoryPreviews: LodgeCategoryPreview[] = [
    {
      id: 'ac-double',
      title: 'AC Double Room',
      category: 'Double Room',
      is_ac: true,
      max_guests: 2,
      base_price: 2300,
      cgst: 57.50,
      sgst: 57.50,
      total_price: 2415,
      description: 'Spacious air-conditioned double room with King/Queen bed, attached bath, hot water & smart TV. Extra bed available (+₹400/night).',
      features: ['Air Conditioning', 'Double Bed', 'Attached Bath', 'Smart TV', 'Hot Shower'],
      image: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80',
      view: 'Floors 1–3 • AC Double'
    },
    {
      id: 'ac-single',
      title: 'AC Single Room',
      category: 'Single Room',
      is_ac: true,
      max_guests: 1,
      base_price: 1800,
      cgst: 45.00,
      sgst: 45.00,
      total_price: 1890,
      description: 'Comfortable air-conditioned single occupancy room with work desk, Wi-Fi, attached bath & TV.',
      features: ['Air Conditioning', 'Single Bed', 'Attached Bath', 'Free Wi-Fi', 'TV'],
      image: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80',
      view: 'Floors 1–3 • AC Single'
    },
    {
      id: 'non-ac-double',
      title: 'Non-AC Double Room',
      category: 'Double Room',
      is_ac: false,
      max_guests: 2,
      base_price: 1600,
      cgst: 40.00,
      sgst: 40.00,
      total_price: 1680,
      description: 'Well-ventilated Non-AC double room with ceiling fan, queen bed, attached bath & hot water. Extra bed available (+₹400/night).',
      features: ['Ceiling Fan', 'Queen Bed', 'Attached Bath', 'Hot Water'],
      image: 'https://images.unsplash.com/photo-1591088398332-8a7791972843?auto=format&fit=crop&w=800&q=80',
      view: 'Floors 1–2 • Non-AC Double'
    },
    {
      id: 'non-ac-single',
      title: 'Non-AC Single Room',
      category: 'Single Room',
      is_ac: false,
      max_guests: 1,
      base_price: 1000,
      cgst: 25.00,
      sgst: 25.00,
      total_price: 1050,
      description: 'Budget-friendly Non-AC single room with ceiling fan, attached bath & free Wi-Fi.',
      features: ['Ceiling Fan', 'Single Bed', 'Attached Bath', 'Free Wi-Fi'],
      image: 'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=800&q=80',
      view: 'Floors 1–2 • Non-AC Single'
    }
  ];

  // Google Login state
  showGoogleModal = signal<boolean>(false);
  editingAccount = signal(false);

  accountUpdated() {
    this.editingAccount.set(false);
    this.guestForm.patchValue({email: this.authService.currentUser()?.email});
    this.loadMyBookings();
    this.notification.success('Account updated.');
  }

  showUserMenu = signal<boolean>(false);
  isGoogleLoggingIn = signal<boolean>(false);
  googleEmailInput = '';
  googleNameInput = '';

  // My Bookings (strictly isolated)
  myBookingsList = signal<any[]>([]);
  isLoadingMyBookings = signal<boolean>(false);
  guestCancelTarget = signal<any>(null);
  guestCancelPreview = signal<any>(null);
  isLoadingGuestCancelPreview = signal<boolean>(false);
  isSubmittingGuestCancel = signal<boolean>(false);
  guestCancelReason = '';

  totalNights = computed(() => {
    const cin = this.checkInDate();
    const cout = this.checkOutDate();
    if (!cin || !cout) return 1;
    const [y1, m1, d1] = cin.split('-').map(Number);
    const [y2, m2, d2] = cout.split('-').map(Number);
    const t1 = new Date(y1, m1 - 1, d1).getTime();
    const t2 = new Date(y2, m2 - 1, d2).getTime();
    const diffDays = Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
    return Math.max(1, diffDays);
  });

  calculatedBaseRent = computed(() => {
    const nights = this.totalNights();
    return this.selectedRooms().reduce((sum, r) => sum + (r.base_price * nights), 0);
  });

  calculatedExtraBedCost = computed(() => {
    const nights = this.totalNights();
    const beds = this.selectedRooms().filter(r => this.extraBedRoomIds().has(r.id)).length;
    return beds * 400 * nights;
  });

  calculatedSubtotal = computed(() => {
    return this.calculatedBaseRent() + this.calculatedExtraBedCost();
  });

  calculatedCgst = computed(() => {
    return Math.round((this.calculatedSubtotal() * 0.025) * 100) / 100;
  });

  calculatedSgst = computed(() => {
    return Math.round((this.calculatedSubtotal() * 0.025) * 100) / 100;
  });

  calculatedGrandTotal = computed(() => {
    return Math.round((this.calculatedSubtotal() + this.calculatedCgst() + this.calculatedSgst()) * 100) / 100;
  });

  googleMapsDirectionsUrl = signal<string>('https://www.google.com/maps/dir/?api=1&destination=8.8053,78.1557');
  googleMapsEmbedUrl = signal<string>('https://maps.google.com/maps?q=8.8053,78.1557&hl=en&z=15&output=embed');
  mapCoordsLabel = signal<string>('8.8053° N, 78.1557° E');
  sanitizedMapUrl: SafeResourceUrl | null = null;

  nearbyLandmarks = [
    {
      name: 'Pearl City Beach & Roche Park',
      distance: '200m • 2 min walk',
      icon: 'bi-water',
      navigateUrl: 'https://www.google.com/maps/dir/?api=1&destination=8.8053,78.1557'
    },
    {
      name: 'Tuticorin Old Harbour & Sea Port',
      distance: '1.2 km • 4 min drive',
      icon: 'bi-anchor',
      navigateUrl: 'https://www.google.com/maps/dir/?api=1&destination=Tuticorin+Old+Harbour+Tamil+Nadu'
    },
    {
      name: 'Our Lady of Snows Golden Basilica',
      distance: '1.5 km • 5 min drive',
      icon: 'bi-bank',
      navigateUrl: 'https://www.google.com/maps/dir/?api=1&destination=Our+Lady+of+Snows+Basilica+Tuticorin'
    },
    {
      name: 'Tuticorin Central Railway Station',
      distance: '4.2 km • 10 min drive',
      icon: 'bi-train-front',
      navigateUrl: 'https://www.google.com/maps/dir/?api=1&destination=Tuticorin+Railway+Station'
    },
    {
      name: 'Tuticorin Domestic Airport (TCR)',
      distance: '14.8 km • 20 min drive',
      icon: 'bi-airplane',
      navigateUrl: 'https://www.google.com/maps/dir/?api=1&destination=Tuticorin+Airport+TCR'
    },
    {
      name: 'Hare Island Causeway Beach',
      distance: '8.5 km • 15 min drive',
      icon: 'bi-sunset',
      navigateUrl: 'https://www.google.com/maps/dir/?api=1&destination=Hare+Island+Tuticorin'
    }
  ];

  constructor(
    private http: HttpClient,
    private fb: FormBuilder,
    public authService: AuthService,
    private notification: NotificationService,
    private sanitizer: DomSanitizer,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef
  ) {
    this.guestForm = this.fb.group({
      discount: [null],
      full_name: ['', Validators.required],
      phone: ['', [Validators.required, Validators.pattern(/^\d{10}$/)]],
      aadhar_number: [''],
      email: ['', [Validators.required, Validators.email]]
    });

    const guest = this.authService.currentGuest();
    if (guest) {
      this.guestForm.patchValue({
        full_name: guest.full_name,
        email: guest.email,
        phone: guest.phone || ''
      });
    }
  }

  ngOnInit() {
    this.loadLocationSettings();
    if (this.authService.isGuestLoggedIn()) {
      this.searchRooms();
      this.loadMyBookings();
    } else {
      this.activeView.set('explore');
    }
  }

  paymentAddress = signal('');
  loadLocationSettings() {
    this.sanitizedMapUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.googleMapsEmbedUrl());
    this.http.get<any>('/api/settings').subscribe({
      next: (s) => {
        this.paymentAddress.set(s.upi_id || '');
        if (s.lodge_name) {
          this.lodgeName.set(String(s.lodge_name).replace('Lodges & Chalets', 'Lodge'));
        }
        if (s.brand_short_name) this.brandShortName.set(s.brand_short_name);
        if (s.lodge_tagline) this.lodgeTagline.set(s.lodge_tagline);
        if (s.address) {
          this.lodgeAddress.set(s.address);
        }
        if (s.phone) this.lodgePhone.set(s.phone);
        if (s.secondary_phone !== undefined) this.secondaryPhone.set(s.secondary_phone || '');
        if (s.whatsapp_number !== undefined) this.whatsappNumber.set(s.whatsapp_number || '');
        if (s.email) this.lodgeEmail.set(s.email);
        if (s.support_email !== undefined) this.supportEmail.set(s.support_email || '');
        if (s.front_desk_hours) this.frontDeskHours.set(s.front_desk_hours);
        if (s.google_maps_landmark) this.lodgeLandmark.set(s.google_maps_landmark);
        if (s.gstin !== undefined) this.lodgeGstin.set(s.gstin || '');
        if (s.check_in_time) this.checkInTime.set(s.check_in_time);
        if (s.check_out_time) this.checkOutTime.set(s.check_out_time);
        if (s.website_url !== undefined) this.websiteUrl.set(s.website_url || '');
        if (s.facebook_url !== undefined) this.facebookUrl.set(s.facebook_url || '');
        if (s.instagram_url !== undefined) this.instagramUrl.set(s.instagram_url || '');
        if (s.footer_about) this.footerAbout.set(s.footer_about);
        if (s.footer_notice) this.footerNotice.set(s.footer_notice);
        if (s.footer_copyright) this.footerCopyright.set(s.footer_copyright);
        if (s.footer_enabled !== undefined) this.footerEnabled.set(s.footer_enabled !== 'false');
        if (s.footer_show_phone !== undefined) this.footerShowPhone.set(s.footer_show_phone !== 'false');
        if (s.footer_show_whatsapp !== undefined) this.footerShowWhatsapp.set(s.footer_show_whatsapp !== 'false');
        if (s.footer_show_email !== undefined) this.footerShowEmail.set(s.footer_show_email !== 'false');
        if (s.footer_show_map_link !== undefined) this.footerShowMapLink.set(s.footer_show_map_link !== 'false');
        if (s.footer_show_gstin !== undefined) this.footerShowGstin.set(s.footer_show_gstin !== 'false');
        if (s.footer_show_social !== undefined) this.footerShowSocial.set(s.footer_show_social !== 'false');

        if (s.google_maps_directions_url) {
          this.googleMapsDirectionsUrl.set(s.google_maps_directions_url);
        }
        if (s.google_maps_latitude && s.google_maps_longitude) {
          this.mapCoordsLabel.set(`${s.google_maps_latitude}° N, ${s.google_maps_longitude}° E`);
        }
        if (s.google_maps_embed_url) {
          this.googleMapsEmbedUrl.set(s.google_maps_embed_url);
        } else if (s.google_maps_latitude && s.google_maps_longitude) {
          this.googleMapsEmbedUrl.set(`https://maps.google.com/maps?q=${s.google_maps_latitude},${s.google_maps_longitude}&hl=en&z=15&output=embed`);
        }
        this.sanitizedMapUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.googleMapsEmbedUrl());
      },
      error: () => {}
    });
  }

  ngAfterViewInit() {
    this.initGoogleIdentitySdk();
  }

  private initGoogleIdentitySdk(attempt = 1) {
    try {
      if (typeof google !== 'undefined') {
        // 1. Google Identity Services ID Token flow (GIS)
        if (google.accounts?.id) {
          google.accounts.id.initialize({
            client_id: this.GOOGLE_CLIENT_ID,
            callback: (res: any) => this.handleGoogleCredentialResponse(res),
            cancel_on_tap_outside: true,
            auto_select: false
          });
        }

        // 2. Google OAuth 2.0 Token Client (Popup flow for account selection)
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
      console.warn('Google Identity SDK initialization error:', err);
    }
  }

  handleGoogleOAuthToken(tokenResponse: any) {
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
                this.onSelectGoogleAccount(userInfo.email, userInfo.name || userInfo.email.split('@')[0], userInfo.picture, {accessToken: tokenResponse.access_token});
              } else {
                this.notification.error('Could not retrieve Google profile. Please try again.');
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
        console.error('Google OAuth error:', tokenResponse.error, tokenResponse.error_description);
        if (tokenResponse.error === 'access_denied') {
          this.notification.error('Google Sign-In: Access denied. Please ensure your Gmail is added as a Test User in Google Cloud Console.');
        } else if (tokenResponse.error === 'popup_closed_by_user') {
          this.notification.info('Sign-in popup closed.');
        } else {
          this.notification.error(`Google Sign-In: ${tokenResponse.error_description || tokenResponse.error}. Add ${location.origin} to Authorized JavaScript Origins in Google Cloud.`);
        }
        this.cdr.detectChanges();
      }
    });
  }

  triggerRealGoogleOAuth() {
    if (!this.googleTokenClient && typeof google !== 'undefined') {
      this.initGoogleIdentitySdk();
    }

    // Attempt 1: OAuth2 Token Client popup (authenticates and opens Google Account Chooser)
    if (this.googleTokenClient) {
      try {
        this.googleTokenClient.requestAccessToken({ prompt: 'select_account' });
        return;
      } catch (e) {
        console.warn('OAuth requestAccessToken error:', e);
      }
    }

    if (this.showGoogleModal()) {
      this.notification.info('Google sign-in is unavailable. Use the login page or try again later.');
      return;
    }
    // Attempt 2: Google One Tap / prompt
    if (typeof google !== 'undefined' && google?.accounts?.id) {
      try {
        google.accounts.id.prompt();
        return;
      } catch (e) {}
    }

    // Fallback: Open modal
    this.openGoogleLoginModal();
  }

  handleGoogleCredentialResponse(res: any) {
    this.ngZone.run(() => {
      if (!res || !res.credential) return;
      const payload = parseJwt(res.credential);
      if (!payload || !payload.email) return;

      this.onSelectGoogleAccount(payload.email, payload.name || payload.email.split('@')[0], payload.picture, {idToken: res.credential});
      this.cdr.detectChanges();
    });
  }

  onSelectGoogleAccount(email: string, name: string, picture?: string, tokens?: {accessToken?: string; idToken?: string}) {
    this.ngZone.run(() => {
      this.isGoogleLoggingIn.set(true);
      this.cdr.detectChanges();
      this.authService.loginWithGoogle(email, name, picture, tokens).subscribe({
        next: (result) => {
          this.ngZone.run(() => {
            this.isGoogleLoggingIn.set(false);
            this.showGoogleModal.set(false);
            this.guestForm.patchValue({
              full_name: result.user.full_name,
              email: result.user.email
            });
            this.notification.success(`Welcome, ${result.user.full_name}! Tuticorin room availability unlocked.`);
            this.activeView.set('deck');
            this.searchRooms();
            this.loadMyBookings();
            this.cdr.detectChanges();
          });
        },
        error: (err) => {
          this.ngZone.run(() => {
            this.isGoogleLoggingIn.set(false);
            this.notification.error(err?.error?.error || 'Google Sign-In failed.');
            this.cdr.detectChanges();
          });
        }
      });
    });
  }

  navigateToView(view: 'explore' | 'deck' | 'my-bookings') {
    if ((view === 'deck' || view === 'my-bookings') && !this.authService.isGuestLoggedIn()) {
      this.triggerRealGoogleOAuth();
      this.activeView.set('explore');
      return;
    }
    this.activeView.set(view);
    if (view === 'deck' && this.allRooms().length === 0) {
      this.searchRooms();
    }
    if (view === 'my-bookings') {
      this.loadMyBookings();
    }
  }

  onFilterChange() {
    if (this.authService.isGuestLoggedIn()) {
      this.searchRooms();
    }
  }

  onCheckInChange(event: Event) {
    const input = event.target as HTMLInputElement;
    const val = input.value;
    if (!val) return;

    if (val < this.todayDateStr()) {
      this.notification.error('Check-in date cannot be in the past.');
      input.value = this.todayDateStr();
      this.checkInDate.set(this.todayDateStr());
    } else {
      this.checkInDate.set(val);
    }

    if (this.checkOutDate() <= this.checkInDate()) {
      const nextDay = addDays(this.checkInDate(), 1);
      this.checkOutDate.set(nextDay);
    }

    if (this.authService.isGuestLoggedIn()) {
      this.searchRooms();
    }
  }

  onCheckOutChange(event: Event) {
    const input = event.target as HTMLInputElement;
    const val = input.value;
    if (!val) return;

    if (val <= this.checkInDate()) {
      this.notification.error('Check-out must be at least 1 day after check-in.');
      const nextDay = addDays(this.checkInDate(), 1);
      input.value = nextDay;
      this.checkOutDate.set(nextDay);
    } else {
      this.checkOutDate.set(val);
    }

    if (this.authService.isGuestLoggedIn()) {
      this.searchRooms();
    }
  }

  deckFloorFreeCount(fl: string): number {
    return this.allRooms().filter(r => String(r.floor) === fl && r.availability === 'available').length;
  }

  selectDeckFloor(fl: string) {
    this.selectedDeckFloor.set(fl || '');
    this.deckCardPage.set(1);
  }

  onDeckSearchChange(val: string) {
    this.deckSearchTerm.set(val || '');
    this.deckCardPage.set(1);
  }

  toggleDeckAvailOnly() {
    this.deckAvailableOnly.set(!this.deckAvailableOnly());
    this.deckCardPage.set(1);
  }

  toggleShowOnlyRec() {
    this.showOnlyRecommended.set(!this.showOnlyRecommended());
    this.deckCardPage.set(1);
  }

  setDeckViewMode(mode: 'rack' | 'cards') {
    this.deckViewMode.set(mode);
    this.deckCardPage.set(1);
  }

  setDeckPage(p: number) {
    this.deckCardPage.set(Math.max(1, Math.min(this.deckTotalPages(), p)));
  }

  toggleDeckCategoryFilter(catTitle: string) {
    this.deckCategoryFilter.set(this.deckCategoryFilter() === catTitle ? 'ALL' : catTitle);
    this.deckCardPage.set(1);
  }

  autoAssignRooms(categoryTitle?: string) {
    const count = this.guestCount();
    const candidates = this.allRooms()
      .filter(r => {
        if (r.availability !== 'available') return false;
        if (categoryTitle) {
          const label = r.lodge_title || `${r.is_ac ? 'AC' : 'Non-AC'} ${r.room_type}`;
          return label === categoryTitle;
        }
        return true;
      })
      .sort((a, b) => {
        if (count >= 2 && (a.max_occupancy || 1) !== (b.max_occupancy || 1)) {
          return (b.max_occupancy || 1) - (a.max_occupancy || 1);
        }
        return a.base_price - b.base_price || a.floor - b.floor || a.id - b.id;
      });

    const picked: DeckRoom[] = [];
    let coveredWithBeds = 0;
    for (const rm of candidates) {
      if (coveredWithBeds >= count) break;
      picked.push(rm);
      coveredWithBeds += (rm.max_occupancy || 1) + 1;
    }

    if (picked.length === 0 || coveredWithBeds < count) {
      this.notification.error(
        picked.length === 0
          ? `No available rooms found${categoryTitle ? ' in ' + categoryTitle : ''}.`
          : `Not enough available rooms in ${categoryTitle || 'selected dates'} for ${count} persons.`
      );
      return;
    }

    this.selectedRooms.set(picked);
    this.syncExtraBedsForGuestCount();
    if (picked[0]?.floor) {
      this.selectedDeckFloor.set(String(picked[0].floor));
    }
    this.notification.success(
      `Auto-selected ${picked.map(r => 'Room ' + r.room_number).join(', ')} for ${count} ${count === 1 ? 'person' : 'persons'}.`
    );
  }

  toggleUserDropdown() {
    this.showUserMenu.set(!this.showUserMenu());
  }

  isRoomSelected(roomId: number): boolean {
    return this.selectedRooms().some(r => r.id === roomId);
  }

  isExtraBedEnabled(roomId: number): boolean {
    return this.extraBedRoomIds().has(roomId);
  }

  toggleRoomExtraBed(roomId: number) {
    const next = new Set(this.extraBedRoomIds());
    if (next.has(roomId)) {
      next.delete(roomId);
    } else {
      next.add(roomId);
    }
    this.extraBedRoomIds.set(next);
  }

  removeRoomFromSelection(roomId: number) {
    const remaining = this.selectedRooms().filter(r => r.id !== roomId);
    this.selectedRooms.set(remaining);
    const nextBeds = new Set(this.extraBedRoomIds());
    nextBeds.delete(roomId);
    this.extraBedRoomIds.set(nextBeds);
    this.syncExtraBedsForGuestCount();
  }

  clearRoomSelection() {
    this.selectedRooms.set([]);
    this.extraBedRoomIds.set(new Set<number>());
  }

  fitPersonsToSelection() {
    const avail = this.selectedRooms().filter(r => r.availability === 'available');
    if (avail.length === 0) return;

    const maxBase = avail.reduce((s, r) => s + (r.max_occupancy || 1), 0);
    const maxWithBeds = avail.reduce((s, r) => s + (r.max_occupancy || 1) + 1, 0);

    // If user currently exceeded maxWithBeds, enable extra beds so they get maximum room capacity cleanly
    if (this.guestCount() > maxWithBeds) {
      const allBeds = new Set(avail.map(r => r.id));
      this.extraBedRoomIds.set(allBeds);
      this.guestCount.set(maxWithBeds);
    } else if (this.guestCount() > this.totalAllowedCapacity()) {
      this.guestCount.set(Math.min(maxBase, this.totalAllowedCapacity()));
    }
  }

  private syncExtraBedsForGuestCount() {
    const rooms = this.selectedRooms().filter(r => r.availability === 'available');
    const count = this.guestCount();
    if (rooms.length === 0) {
      this.extraBedRoomIds.set(new Set<number>());
      return;
    }

    const baseSum = rooms.reduce((sum, r) => sum + (r.max_occupancy || 1), 0);
    if (count <= baseSum) {
      this.extraBedRoomIds.set(new Set<number>());
      return;
    }

    const extraNeeded = count - baseSum;
    const nextBeds = new Set<number>();
    for (let i = 0; i < rooms.length && nextBeds.size < extraNeeded; i++) {
      nextBeds.add(rooms[i].id);
    }
    this.extraBedRoomIds.set(nextBeds);
  }

  adjustGuestCount(delta: number) {
    const nextVal = Math.max(1, Math.min(12, this.guestCount() + delta));
    this.onGuestCountChange(nextVal);
  }

  onGuestCountChange(countVal: any) {
    const parsed = parseInt(countVal, 10);
    const count = isNaN(parsed) || parsed < 1 ? 1 : Math.min(12, parsed);
    this.guestCount.set(count);
    this.syncExtraBedsForGuestCount();
  }

  formatBookedDate(dateStr?: string | null): string {
    if (!dateStr) return '';
    const clean = String(dateStr).slice(0, 10);
    const parts = clean.split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return clean;
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  applyNextAvailableDate(room: DeckRoom, event?: Event) {
    if (event) event.stopPropagation();
    const nextStart = room.next_available_date || room.conflict_range?.check_out_date;
    if (!nextStart) return;

    const nights = Math.max(1, this.totalNights());
    const nextEnd = room.next_available_checkout || addDays(nextStart, nights);

    this.checkInDate.set(nextStart);
    this.checkOutDate.set(nextEnd);
    this.selectedRooms.set([room]);

    if (this.authService.isGuestLoggedIn()) {
      this.searchRooms();
      this.notification.info(`Dates updated to ${this.formatBookedDate(nextStart)} → ${this.formatBookedDate(nextEnd)} for Room ${room.room_number}.`);
    }
  }

  getRoomSuitability(room: DeckRoom, count: number): {
    isRecommended: boolean;
    badgeText: string;
    badgeClass: string;
    canFit: boolean;
    needsExtraBed: boolean;
    message: string;
  } {
    const isDouble = (room.room_type || '').toLowerCase().includes('double');
    const isSingle = (room.room_type || '').toLowerCase().includes('single');
    const baseOcc = room.max_occupancy || (isDouble ? 2 : 1);
    const maxWithBed = baseOcc + 1;

    if (count === 1) {
      if (isSingle || baseOcc === 1) {
        return {
          isRecommended: true,
          badgeText: '★ Recommended for 1 (Max 1P)',
          badgeClass: 'badge-recommended-best',
          canFit: true,
          needsExtraBed: false,
          message: 'Ideal single occupancy room.'
        };
      }
      return {
        isRecommended: false,
        badgeText: `Spacious Fit (Max ${baseOcc}P)`,
        badgeClass: 'badge-recommended-good',
        canFit: true,
        needsExtraBed: false,
        message: 'Spacious double bed room for solo traveler.'
      };
    }

    if (count === 2) {
      if (baseOcc >= 2) {
        return {
          isRecommended: true,
          badgeText: `★ Recommended for 2 (Max ${baseOcc}P)`,
          badgeClass: 'badge-recommended-best',
          canFit: true,
          needsExtraBed: false,
          message: 'Comfortable double bed room for 2 guests.'
        };
      }
      return {
        isRecommended: false,
        badgeText: `Needs Extra Bed (Max ${maxWithBed}P w/ Bed)`,
        badgeClass: 'badge-recommended-warn',
        canFit: true,
        needsExtraBed: true,
        message: 'Single room requires an extra bed to fit 2 guests.'
      };
    }

    if (count === 3) {
      if (baseOcc >= 2) {
        return {
          isRecommended: true,
          badgeText: `★ Recommended (Extra Bed = ${maxWithBed}P)`,
          badgeClass: 'badge-recommended-best',
          canFit: true,
          needsExtraBed: true,
          message: `Double room with extra bed accommodates 3 guests.`
        };
      }
      return {
        isRecommended: false,
        badgeText: `Max ${maxWithBed}P w/ Bed (Pick 2+ Rooms)`,
        badgeClass: 'badge-recommended-danger',
        canFit: false,
        needsExtraBed: false,
        message: `Single room holds max ${baseOcc} (${maxWithBed} w/ Extra Bed). Select multiple rooms for 3 guests.`
      };
    }

    // count >= 4
    if (count <= baseOcc) {
      return {
        isRecommended: true,
        badgeText: `★ Fits ${count}P (Max ${baseOcc}P)`,
        badgeClass: 'badge-recommended-best',
        canFit: true,
        needsExtraBed: false,
        message: `Room accommodates ${count} guests.`
      };
    }
    if (count <= maxWithBed) {
      return {
        isRecommended: true,
        badgeText: `★ Fits ${count}P w/ Extra Bed`,
        badgeClass: 'badge-recommended-best',
        canFit: true,
        needsExtraBed: true,
        message: `Room accommodates ${count} guests with Extra Bed.`
      };
    }

    return {
      isRecommended: baseOcc >= 2,
      badgeText: `Max ${baseOcc}P (${maxWithBed}P w/ Bed) • Combine 2+ Rooms`,
      badgeClass: 'badge-recommended-warn',
      canFit: false,
      needsExtraBed: false,
      message: `Room holds max ${baseOcc} guests (${maxWithBed} w/ Extra Bed). Select multiple rooms on deck to combine capacity.`
    };
  }

  getSuggestionSummaryText(): string {
    const count = this.guestCount();
    if (count === 1) {
      return 'Single Rooms (Max 1 Person) are best value for 1 person. Double Rooms (Max 2 Persons) also available.';
    }
    if (count === 2) {
      return 'Double Rooms (Max 2 Persons) fit 2 persons without extra charges. Single Rooms fit 2 only with Extra Bed (+₹400/night).';
    }
    if (count === 3) {
      return 'Double Rooms with Extra Bed (+₹400/night) fit 3 persons. Single Rooms allow max 2 even with Extra Bed.';
    }
    return `No single room holds ${count} persons (Max capacity per room is 2 base, or 3 with Extra Bed). Click 2 or more available rooms on the Floor Deck to combine capacity, or reduce Persons to ≤3.`;
  }

  openGoogleLoginModal() {
    this.googleEmailInput = '';
    this.googleNameInput = '';
    this.showGoogleModal.set(true);
  }

  isGmailValid(): boolean {
    if (!this.googleEmailInput) return false;
    const clean = this.googleEmailInput.trim().toLowerCase();
    return clean.includes('@') && (clean.endsWith('@gmail.com') || clean.endsWith('@googlemail.com') || clean.includes('.'));
  }

  onSubmitCustomGoogleLogin() {
    if (!this.isGmailValid()) {
      this.notification.error('Please enter a valid Gmail address (e.g. name@gmail.com).');
      return;
    }

    const email = this.googleEmailInput.trim().toLowerCase();
    const name = this.googleNameInput.trim() || email.split('@')[0];
    this.onSelectGoogleAccount(email, name);
  }

  onLogoutGuest() {
    this.authService.logoutGuest();
    this.guestForm.get('discount')?.reset();
    this.guestForm.patchValue({ full_name: '', email: '', phone: '' });
    this.myBookingsList.set([]);
    this.floorGroups.set([]);
    this.allRooms.set([]);
    this.selectedRooms.set([]);
    this.extraBedRoomIds.set(new Set<number>());
    this.confirmedMultiBookings.set([]);
    this.showUserMenu.set(false);
    this.activeView.set('explore');
    try {
      if (typeof google !== 'undefined' && google?.accounts?.id?.disableAutoSelect) {
        google.accounts.id.disableAutoSelect();
      }
    } catch (e) {}
    this.cdr.detectChanges();
    this.notification.info('Signed out of session successfully.');
  }

  loadMyBookings() {
    const guest = this.authService.currentGuest();
    if (!guest || !guest.email) return;

    this.isLoadingMyBookings.set(true);
    this.http.get<any[]>('/api/public/my-bookings-by-email', {
      params: { email: guest.email }
    }).subscribe({
      next: (res) => {
        this.isLoadingMyBookings.set(false);
        this.myBookingsList.set(res || []);
      },
      error: () => {
        this.isLoadingMyBookings.set(false);
        this.myBookingsList.set([]);
      }
    });
  }

  searchRooms() {
    if (!this.authService.isGuestLoggedIn()) return;

    this.isLoadingRooms.set(true);
    let params: any = {
      check_in: this.checkInDate(),
      check_out: this.checkOutDate()
    };
    if (this.filterAc()) params.is_ac = this.filterAc();

    this.http.get<{ floors: FloorGroup[]; rooms: DeckRoom[] }>('/api/public/rooms', { params }).subscribe({
      next: (res) => {
        this.isLoadingRooms.set(false);
        this.floorGroups.set(res.floors || []);
        this.allRooms.set(res.rooms || []);

        if (!this.hasInitializedDeckScale && res.rooms && res.rooms.length > 0) {
          this.hasInitializedDeckScale = true;
          if (res.rooms.length > 24) {
            this.deckViewMode.set('rack');
            if (res.rooms[0]?.floor) this.selectedDeckFloor.set(String(res.rooms[0].floor));
          } else {
            this.deckViewMode.set('cards');
            this.selectedDeckFloor.set('');
          }
        }

        const currentSel = this.selectedRooms();
        if (currentSel.length > 0) {
          const refreshedList: DeckRoom[] = [];
          for (const prev of currentSel) {
            const match = res.rooms?.find(r => r.id === prev.id);
            if (match && match.availability !== 'maintenance') {
              refreshedList.push(match);
            }
          }
          this.selectedRooms.set(refreshedList);
          this.syncExtraBedsForGuestCount();
        }
      },
      error: () => {
        this.isLoadingRooms.set(false);
        this.notification.error('Unable to fetch live room deck.');
      }
    });
  }

  onSelectRoom(room: DeckRoom) {
    if (!this.authService.isGuestLoggedIn()) {
      this.triggerRealGoogleOAuth();
      return;
    }

    if (room.availability === 'maintenance') {
      this.notification.error(`Room ${room.room_number} is currently under routine maintenance.`);
      return;
    }

    if (room.availability === 'booked') {
      const range = room.conflict_range || room.booked_ranges?.[0];
      const rangeMsg = range
        ? ` from ${this.formatBookedDate(range.check_in_date)} to ${this.formatBookedDate(range.check_out_date)}`
        : '';
      this.notification.error(`Room ${room.room_number} is already booked${rangeMsg}. Please choose another date in the reservation panel!`);
      this.selectedRooms.set([room]);
      this.extraBedRoomIds.set(new Set<number>());
      return;
    }

    // Available room clicked: strip any previously inspected 'booked' placeholder
    const existingAvail = this.selectedRooms().filter(r => r.availability === 'available');
    const alreadyIdx = existingAvail.findIndex(r => r.id === room.id);

    if (alreadyIdx !== -1) {
      // Deselect room if clicked again
      this.removeRoomFromSelection(room.id);
    } else {
      // Determine whether to switch room (single-room flow) or add room (multi-room capacity builder)
      const currentAllowed = this.totalAllowedCapacity();
      if (existingAvail.length === 0 || currentAllowed >= this.guestCount()) {
        // Switching to a new primary room
        this.selectedRooms.set([room]);
      } else {
        // Existing room(s) don't cover full party yet -> add this room to combine capacity!
        this.selectedRooms.set([...existingAvail, room]);
      }
      this.syncExtraBedsForGuestCount();
    }

    // Ensure form has user contact from session if empty
    const guest = this.authService.currentGuest();
    if (guest) {
      if (!this.guestForm.get('full_name')?.value) {
        this.guestForm.patchValue({ full_name: guest.full_name });
      }
      if (!this.guestForm.get('email')?.value) {
        this.guestForm.patchValue({ email: guest.email });
      }
      if (guest.phone && !this.guestForm.get('phone')?.value) {
        this.guestForm.patchValue({ phone: guest.phone });
      }
    }
  }

  confirmOnlineBooking() {
    const rooms = this.selectedRooms();
    if (rooms.length === 0) return;

    if (rooms.some(r => r.availability !== 'available')) {
      this.notification.error('One or more selected rooms are already booked for these dates. Choose another date outside the booked range.');
      return;
    }

    if (!this.capacityMet()) {
      this.notification.error(`Room capacity limit exceeded! Max allowed capacity is ${this.totalAllowedCapacity()} person(s) for selected room(s), but ${this.guestCount()} person(s) requested.`);
      return;
    }

    if (!this.authService.isGuestLoggedIn()) {
      this.triggerRealGoogleOAuth();
      return;
    }

    if (this.guestForm.invalid) {
      this.notification.error('Please enter guest name and valid 10-digit mobile number.');
      return;
    }

    this.isSubmittingBooking.set(true);
    const val = this.guestForm.value;
    const guestEmail = this.authService.currentGuest()?.email || val.email;

    if (rooms.length === 1) {
      const room = rooms[0];
      const payload = {
        room_id: room.id,
        check_in_date: this.checkInDate(),
        check_out_date: this.checkOutDate(),
        num_guests: this.guestCount(),
        has_extra_bed: this.isExtraBedEnabled(room.id),
        full_name: val.full_name,
        phone: val.phone,
        email: guestEmail,
        discount: val.discount,
        aadhar_number: val.aadhar_number || ''
      };

      this.http.post<any>('/api/public/book', payload).subscribe({
        next: (res) => {
          this.isSubmittingBooking.set(false);
          const booked = res.booking || res.booking_details;
          this.guestForm.get('discount')?.reset();
          this.confirmedMultiBookings.set(booked ? [booked] : []);
          this.confirmedTicket.set(booked);
          this.clearRoomSelection();
          this.notification.success(`Reservation Confirmed! Ref: ${booked?.booking_id || ''}`);
          this.searchRooms();
          this.loadMyBookings();
        },
        error: (err) => {
          this.isSubmittingBooking.set(false);
          const errMsg = err.error?.error || 'Failed to complete reservation. Please check capacity or dates.';
          this.notification.error(errMsg);
        }
      });
    } else {
      // Multi-room allocation respecting each room's exact limit
      let remaining = this.guestCount();
      const bedsSet = this.extraBedRoomIds();
      const allocations = rooms.map((r, idx) => {
        const hasBed = bedsSet.has(r.id);
        const cap = (r.max_occupancy || 1) + (hasBed ? 1 : 0);
        const remainingRoomsCount = rooms.length - 1 - idx;
        const maxTake = Math.max(1, remaining - remainingRoomsCount);
        const assigned = Math.min(cap, maxTake);
        remaining -= assigned;
        return {
          room_id: r.id,
          num_guests: assigned,
          has_extra_bed: hasBed
        };
      });

      const payload = {
        rooms: allocations,
        check_in_date: this.checkInDate(),
        check_out_date: this.checkOutDate(),
        full_name: val.full_name,
        phone: val.phone,
        email: guestEmail,
        discount: val.discount,
        aadhar_number: val.aadhar_number || ''
      };

      this.http.post<any>('/api/public/book-multi', payload).subscribe({
        next: (res) => {
          this.isSubmittingBooking.set(false);
          const list = res.bookings || (res.booking_details ? [res.booking_details] : []);
          this.guestForm.get('discount')?.reset();
          this.confirmedMultiBookings.set(list);
          this.confirmedTicket.set(list[0] || null);
          this.clearRoomSelection();
          this.notification.success(`${list.length} Rooms Reserved Successfully!`);
          this.searchRooms();
          this.loadMyBookings();
        },
        error: (err) => {
          this.isSubmittingBooking.set(false);
          const errMsg = err.error?.error || 'Failed to complete multi-room reservation.';
          this.notification.error(errMsg);
        }
      });
    }
  }

  multiTicketTotalGuests = computed(() =>
    this.confirmedMultiBookings().reduce((s, b) => s + (b.num_guests || 1), 0)
  );
  multiTicketSubtotal = computed(() =>
    this.confirmedMultiBookings().reduce((s, b) => s + Number(b.subtotal || b.base_amount || 0), 0)
  );
  multiTicketCgst = computed(() =>
    Math.round(this.confirmedMultiBookings().reduce((s, b) => s + Number(b.cgst_amount || 0), 0) * 100) / 100
  );
  multiTicketSgst = computed(() =>
    Math.round(this.confirmedMultiBookings().reduce((s, b) => s + Number(b.sgst_amount || 0), 0) * 100) / 100
  );
  multiTicketGrandTotal = computed(() =>
    Math.round(this.confirmedMultiBookings().reduce((s, b) => s + Number(b.total_amount || 0), 0) * 100) / 100
  );

  closeTicketModal() {
    this.confirmedTicket.set(null);
    this.confirmedMultiBookings.set([]);
  }

  openGuestCancelModal(booking: any) {
    const email = this.authService.currentGuest()?.email;
    if (!email || !booking?.booking_id) return;
    this.guestCancelTarget.set(booking);
    this.guestCancelPreview.set(null);
    this.guestCancelReason = '';
    this.isLoadingGuestCancelPreview.set(true);

    this.http.get<any>(`/api/public/cancellation-preview/${encodeURIComponent(booking.booking_id)}`, {
      params: { email }
    }).subscribe({
      next: (pol) => {
        this.isLoadingGuestCancelPreview.set(false);
        this.guestCancelPreview.set(pol);
      },
      error: (err) => {
        this.isLoadingGuestCancelPreview.set(false);
        this.notification.error(err.error?.error || 'Could not load cancellation policy');
        this.closeGuestCancelModal();
      }
    });
  }

  closeGuestCancelModal() {
    this.guestCancelTarget.set(null);
    this.guestCancelPreview.set(null);
    this.guestCancelReason = '';
  }

  confirmGuestCancel() {
    const target = this.guestCancelTarget();
    const email = this.authService.currentGuest()?.email;
    if (!target || !email) return;

    this.isSubmittingGuestCancel.set(true);
    this.http.post<any>('/api/public/cancel-booking', {
      booking_id: target.booking_id,
      email,
      reason: this.guestCancelReason
    }).subscribe({
      next: (res) => {
        this.isSubmittingGuestCancel.set(false);
        this.notification.success(res.message || 'Reservation cancelled.');
        this.closeGuestCancelModal();
        this.loadMyBookings();
        this.searchRooms();
      },
      error: (err) => {
        this.isSubmittingGuestCancel.set(false);
        this.notification.error(err.error?.error || 'Cancellation rejected.');
      }
    });
  }

  private computeNights(checkIn: string, checkOut: string, rawNights?: any): number {
    const parsed = parseInt(rawNights, 10);
    if (!isNaN(parsed) && parsed > 0) return parsed;
    if (!checkIn || !checkOut) return 1;
    const [y1, m1, d1] = String(checkIn).slice(0, 10).split('-').map(Number);
    const [y2, m2, d2] = String(checkOut).slice(0, 10).split('-').map(Number);
    if (!y1 || !y2) return 1;
    const t1 = new Date(y1, m1 - 1, d1).getTime();
    const t2 = new Date(y2, m2 - 1, d2).getTime();
    return Math.max(1, Math.round((t2 - t1) / (1000 * 60 * 60 * 24)));
  }

  viewTicketFolio(booking: any) {
    this.confirmedMultiBookings.set([]);
    const baseAmt = parseFloat(booking.base_amount || 0);
    const extraBedAmt = parseFloat(booking.extra_bed_charge || 0);
    const nights = this.computeNights(booking.check_in_date, booking.check_out_date, booking.nights);
    const subtotal = parseFloat(booking.subtotal || (baseAmt + extraBedAmt));

    this.confirmedTicket.set({
      id: booking.id,
      payment_group: booking.payment_group,
      booking_id: booking.booking_id,
      guest_name: booking.guest_name,
      phone: booking.phone || booking.guest_phone || '',
      email: booking.email || booking.guest_email || '',
      room_number: booking.room_number,
      room_type: booking.room_type,
      is_ac: booking.is_ac === 1 || booking.is_ac === true,
      floor: booking.floor,
      check_in_date: booking.check_in_date,
      check_out_date: booking.check_out_date,
      nights,
      num_guests: booking.num_guests || 1,
      has_extra_bed: booking.has_extra_bed === 1 || booking.has_extra_bed === true,
      base_amount: baseAmt,
      extra_bed_charge: extraBedAmt,
      subtotal,
      cgst_amount: parseFloat(booking.cgst_amount || 0),
      sgst_amount: parseFloat(booking.sgst_amount || 0),
      total_amount: parseFloat(booking.total_amount || 0),
      status: booking.status,
      created_at: booking.created_at
    });
  }

  printTicket() {
    window.print();
  }

  getInitials(name: string): string {
    if (!name) return 'SB';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  getStatusBadge(status: string): string {
    switch (status) {
      case 'confirmed': return 'bg-success text-white';
      case 'checked_in': return 'bg-primary text-white';
      case 'checked_out': return 'bg-secondary text-white';
      case 'cancelled': return 'bg-danger text-white';
      default: return 'bg-info text-dark';
    }
  }
}
