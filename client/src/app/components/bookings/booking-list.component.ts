import { PaymentComponent } from '../payment.component';
import { DiscountComponent, DiscountReviewComponent } from '../discount.component';
import { Component, OnInit, signal, computed } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe, DecimalPipe } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { BookingService } from '../../services/booking.service';
import { RoomService } from '../../services/room.service';
import { GuestService } from '../../services/guest.service';
import { AuthService } from '../../services/auth.service';
import { SettingsService } from '../../services/settings.service';
import { NotificationService } from '../../services/notification.service';
import { Booking } from '../../models/booking.model';
import { Room, RoomBookingRange } from '../../models/room.model';
import { Guest } from '../../models/guest.model';

@Component({
  selector: 'app-booking-list',
  standalone: true,
  imports: [PaymentComponent, DiscountComponent, DiscountReviewComponent, CommonModule, FormsModule, ReactiveFormsModule, DatePipe, CurrencyPipe, DecimalPipe],
  template: `
    <div class="container-fluid px-0">
      @if (reviewGroup(); as group) {
        <div class="modal d-block bg-dark bg-opacity-50" role="dialog" aria-modal="true">
          <div class="modal-dialog modal-dialog-centered"><div class="modal-content">
            <div class="modal-header"><h5 class="mb-0">Payment review</h5>
              <button class="btn-close" aria-label="Close" (click)="reviewGroup.set('')"></button>
            </div>
            <div class="modal-body"><app-payment [group]="group" [admin]="true" (changed)="loadBookings()"></app-payment></div>
          </div></div>
        </div>
      }
      <!-- Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
        <div>
          <h2 class="fw-bold mb-1 text-dark tracking-tight">Booking Management</h2>
          <p class="text-muted mb-0 small">Create, check-in, check-out, and track reservations across the lodge.</p>
        </div>
        <div class="d-flex gap-2">
          <button class="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="exportBookingsCSV()">
            <i class="bi bi-download"></i> Export CSV
          </button>
          @if (authService.canBook()) {
            <button class="btn btn-primary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="openAddModal()">
              <i class="bi bi-calendar-plus"></i> New Reservation
            </button>
          }
        </div>
      </div>

      <!-- Filter Tabs & Search Bar Toolbar -->
      <div class="card border-0 shadow-sm mb-4">
        <div class="card-body p-3 d-flex flex-wrap justify-content-between align-items-center gap-3">
          <ul class="nav nav-pills gap-1">
            @for (tab of statusTabs(); track tab.value) {
              <li class="nav-item">
                <button class="nav-link py-2 px-3 fw-semibold small d-flex align-items-center gap-2 rounded-3"
                        [class.active]="activeTab() === tab.value"
                        (click)="filterByStatus(tab.value)">
                  {{ tab.label }}
                  <span class="badge" [ngClass]="activeTab() === tab.value ? 'bg-white text-primary' : 'bg-light text-secondary border'">
                    {{ tab.count }}
                  </span>
                </button>
              </li>
            }
          </ul>

          <div class="input-group input-group-sm" style="max-width: 280px;">
            <span class="input-group-text bg-light border-end-0 text-muted"><i class="bi bi-search"></i></span>
            <input type="text" class="form-control border-start-0 ps-0"
                   placeholder="Search guest, ID, or room..."
                   [ngModel]="searchTerm()" (ngModelChange)="searchTerm.set($event)">
            @if (searchTerm()) {
              <button class="btn btn-outline-secondary" (click)="searchTerm.set('')">
                <i class="bi bi-x-lg"></i>
              </button>
            }
          </div>
        </div>
      </div>

      <!-- Highlighted New Booking Banner (From Notification Click) -->
      @if (highlightedBookingId()) {
        <div class="alert alert-primary d-flex justify-content-between align-items-center py-2 px-3 mb-3 shadow-sm">
          <span class="small fw-semibold">
            <i class="bi bi-bell-fill me-2"></i>
            Showing booking <strong>{{ highlightedBookingId() }}</strong> from notification.
          </span>
          <button type="button" class="btn btn-sm btn-outline-primary bg-white py-0 px-2" (click)="highlightedBookingId.set(null)">
            Clear Highlight
          </button>
        </div>
      }

      <!-- Bookings Table -->
      <div class="card border-0 shadow-sm">
        <div class="card-body p-0">
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th class="ps-4">Booking Reference</th>
                  <th>Guest Details</th>
                  <th>Room Assigned</th>
                  <th>Stay Dates</th>
                  <th>Total Nights</th>
                  <th class="text-end pe-4">Amount</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (booking of filteredBookings(); track booking.id) {
                  <tr [id]="'booking-row-' + booking.booking_id"
                      [class.table-warning]="highlightedBookingId() === booking.booking_id">
                    <td class="ps-4">
                      <div class="fw-bold text-dark d-flex align-items-center gap-1">
                        <span>{{ booking.booking_id }}</span>
                        @if (booking.has_discount_request) { <app-discount-review [id]="booking.id"></app-discount-review> }
                        @if (highlightedBookingId() === booking.booking_id) {
                          <span class="badge bg-primary" style="font-size: 0.65rem;">SELECTED</span>
                        }
                      </div>
                      <small class="text-muted">{{ booking.created_at | date:'shortDate' }} • {{ booking.source === 'online' ? 'Online' : 'Front Desk' }}</small>
                    </td>
                    <td>
                      <div class="fw-semibold text-dark">{{ booking.guest_name || booking.guest?.full_name || 'N/A' }}</div>
                      @if (booking.guest_phone) {
                        <div class="small text-muted">
                          <i class="bi bi-telephone me-1"></i>{{ booking.guest_phone }}
                        </div>
                      }
                    </td>
                    <td>
                      <span class="badge bg-light text-dark border">
                        Room {{ booking.room_number || booking.room?.room_number || 'N/A' }}
                      </span>
                      <div class="small text-muted">{{ booking.room_type || booking.room?.room_type }}</div>
                    </td>
                    <td>
                      <div class="small fw-semibold text-dark">
                        {{ booking.check_in_date | date:'mediumDate' }} → {{ booking.check_out_date | date:'mediumDate' }}
                      </div>
                      @if (booking.actual_check_in) {
                        <div class="small text-muted">
                          In: {{ booking.actual_check_in | date:'shortTime' }}
                        </div>
                      }
                    </td>
                    <td>
                      <span class="badge bg-light text-secondary border">
                        {{ getNights(booking.check_in_date, booking.check_out_date) }} night(s)
                      </span>
                    </td>
                    <td class="text-end pe-4">
                      <div class="fw-bold text-dark">{{ booking.total_amount | currency:'INR':'symbol':'1.0-0' }}</div>
                      @if (booking.payment_group && booking.status !== 'cancelled' && (booking.status !== 'checked_out' || booking.admin_confirmed) && authService.isAdmin()) {
                        <button class="btn btn-sm btn-outline-primary" (click)="reviewGroup.set(booking.payment_group)">
                          {{ booking.admin_confirmed ? '\u2713 Verified' : booking.upi_submitted ? 'Review UPI' : 'Collect payment' }}
                        </button>
                      }
                      @if (+booking.advance_paid! > 0) {
                        <span class="badge badge-soft-success small">
                          Paid: ₹{{ booking.advance_paid }}
                        </span>
                      }
                    </td>
                    <td>
                      <span class="badge" [ngClass]="getStatusBadge(booking.status)">
                        {{ formatStatus(booking.status) }}
                      </span>
                      @if (booking.admin_confirmed) {
                        <div class="mt-1">
                          <span class="badge bg-dark text-white" style="font-size: 0.65rem;">
                            <i class="bi bi-lock-fill me-1"></i>Admin Confirmed • No Cancel
                          </span>
                        </div>
                      } @else if (booking.status === 'cancelled' && (booking.cancellation_fee || booking.refund_amount)) {
                        <div class="text-muted mt-1" style="font-size: 0.7rem;">
                          Fee: ₹{{ booking.cancellation_fee || 0 | number }} • Refund: ₹{{ booking.refund_amount || 0 | number }}
                        </div>
                      }
                    </td>
                    <td>
                      <div class="btn-group btn-group-sm">
                        <button class="btn btn-outline-secondary" (click)="openReceiptModal(booking)" title="Print Invoice / Receipt">
                          <i class="bi bi-receipt"></i>
                        </button>
                        @if (authService.isAdmin()) {
                          @if (!booking.payment_group && !booking.admin_confirmed && (booking.status === 'confirmed' || booking.status === 'checked_in')) {
                            <button class="btn btn-outline-primary" (click)="adminConfirmBooking(booking)" title="Confirm & Lock from Admin (Never Cancel)">
                              <i class="bi bi-shield-lock-fill me-1"></i>Lock
                            </button>
                          }
                          @if (booking.status === 'confirmed' && (!booking.payment_group || booking.admin_confirmed)) {
                            <button class="btn btn-success" (click)="checkIn(booking)" title="Check In Now">
                              <i class="bi bi-box-arrow-in-right me-1"></i>Check In
                            </button>
                          }
                          @if (booking.status === 'checked_in') {
                            <button class="btn btn-primary" (click)="checkOut(booking)" title="Check Out Guest">
                              <i class="bi bi-box-arrow-right me-1"></i>Check Out
                            </button>
                          }
                          @if (booking.status === 'confirmed' || booking.status === 'checked_in') {
                            <button class="btn"
                                    [ngClass]="booking.admin_confirmed ? 'btn-secondary disabled opacity-50' : 'btn-outline-danger'"
                                    [disabled]="!!booking.admin_confirmed"
                                    (click)="openCancelPreviewModal(booking)"
                                    [title]="booking.admin_confirmed ? 'Locked: Admin-confirmed bookings cannot be cancelled' : 'Cancel Reservation (Partial Refund Policy)'">
                              <i class="bi" [ngClass]="booking.admin_confirmed ? 'bi-lock-fill' : 'bi-x-circle'"></i>
                            </button>
                          }
                          <button class="btn btn-outline-secondary text-danger" (click)="trashBooking(booking)" title="Move to Recycle Bin">
                            <i class="bi bi-trash"></i>
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="8" class="text-center text-muted py-5">
                      <i class="bi bi-calendar-x fs-1 opacity-25 d-block mb-2"></i>
                      No reservations found matching your criteria
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- Booking Modal -->
    <div class="modal fade" [class.show]="showModal()" [style.display]="showModal() ? 'block' : 'none'" tabindex="-1">
      <div class="modal-dialog modal-lg modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title fw-bold">
              <i class="bi bi-calendar2-check text-primary me-2"></i>Create New Booking
            </h5>
            <button type="button" class="btn-close" (click)="closeModal()"></button>
          </div>
          <form [formGroup]="bookingForm" (ngSubmit)="saveBooking()">
            <div class="modal-body">
              <div class="row g-3">
                <!-- Guest Selection -->
                <div class="col-12">
                  <label class="form-label">Search & Select Guest *</label>
                  @if (!selectedGuest()) {
                    <div class="input-group">
                      <span class="input-group-text bg-light"><i class="bi bi-search"></i></span>
                      <input type="text" class="form-control" placeholder="Type guest name or phone to select..."
                             [ngModel]="guestSearchTerm()" [ngModelOptions]="{standalone: true}"
                             (ngModelChange)="onGuestSearchInput($event)">
                    </div>
                  }

                  @if (guestResults().length > 0 && !selectedGuest()) {
                    <div class="list-group mt-1 shadow-sm border">
                      @for (g of guestResults(); track g.id) {
                        <button type="button" class="list-group-item list-group-item-action d-flex justify-content-between align-items-center"
                                (click)="selectGuest(g)">
                          <div>
                            <strong>{{ g.full_name }}</strong>
                            <span class="text-muted ms-2 small">({{ g.phone }})</span>
                          </div>
                          <span class="badge bg-light text-dark border">Select</span>
                        </button>
                      }
                    </div>
                  }

                  @if (selectedGuest(); as g) {
                    <div class="p-3 bg-light rounded-3 border d-flex justify-content-between align-items-center">
                      <div class="d-flex align-items-center">
                        <div class="avatar-circle bg-white text-primary border me-3">
                          {{ g.full_name.charAt(0) }}
                        </div>
                        <div>
                          <div class="fw-bold text-dark">{{ g.full_name }}</div>
                          <div class="small text-muted">{{ g.phone }} • Aadhar: {{ g.aadhar_number }}</div>
                        </div>
                      </div>
                      <button type="button" class="btn btn-sm btn-outline-secondary" (click)="clearGuest()">Change</button>
                    </div>
                  }
                </div>

                <!-- Room Selection -->
                <div class="col-md-6">
                  <label class="form-label">Select Room *</label>
                  <select class="form-select" formControlName="room_id" (change)="onRoomChange()">
                    <option value="">Choose a room</option>
                    @for (room of vacantRooms(); track room.id) {
                      <option [value]="room.id">
                        Room {{ room.room_number }} - {{ room.room_type }} (Max {{ room.max_occupancy }}P • ₹{{ room.price_per_night }}/N){{ room.booked_ranges?.length ? ' • Has Bookings' : '' }}
                      </option>
                    }
                  </select>
                </div>

                <div class="col-md-6">
                  <label class="form-label">Number of Persons / Guests *</label>
                  <input type="number" class="form-control" formControlName="num_guests" min="1" (input)="calculateAmount()">
                </div>

                <div class="col-md-6">
                  <label class="form-label">Check-in Date *</label>
                  <input type="date" class="form-control" formControlName="check_in_date" (change)="calculateAmount()">
                </div>

                <div class="col-md-6">
                  <label class="form-label">Check-out Date *</label>
                  <input type="date" class="form-control" formControlName="check_out_date" (change)="calculateAmount()">
                </div>

                <div class="col-12">
                  <div class="form-check form-switch p-2 px-3 bg-light rounded-3 border">
                    <input class="form-check-input ms-0 me-2" type="checkbox" id="adminExtraBed" formControlName="has_extra_bed" (change)="calculateAmount()">
                    <label class="form-check-label small fw-bold" for="adminExtraBed">
                      Include Extra Bed (+₹400/night • Allows +1 guest)
                    </label>
                  </div>
                </div>

                @if (selectedModalRoom(); as modalRoom) {
                  @if (bookingCapacityError(); as capErr) {
                    <div class="col-12">
                      <div class="alert alert-danger py-2 px-3 small mb-0">
                        <i class="bi bi-exclamation-octagon-fill me-1"></i>
                        <strong>Room Capacity Exceeded:</strong> {{ capErr }}
                      </div>
                    </div>
                  }

                  @if (bookingDateConflict(); as conflict) {
                    <div class="col-12">
                      <div class="alert alert-danger py-2 px-3 small mb-0 d-flex flex-wrap justify-content-between align-items-center gap-2">
                        <div>
                          <i class="bi bi-calendar-x-fill me-1"></i>
                          <strong>Room {{ modalRoom.room_number }} Already Booked:</strong>
                          {{ conflict.check_in_date | date:'mediumDate' }} &rarr; {{ conflict.check_out_date | date:'mediumDate' }}.
                          Choose another date outside this booking!
                        </div>
                        <button type="button" class="btn btn-sm btn-outline-danger bg-white fw-bold"
                                (click)="useDateAfterConflict(conflict.check_out_date)">
                          Use Dates From {{ conflict.check_out_date }}
                        </button>
                      </div>
                    </div>
                  } @else if (modalRoom.booked_ranges && modalRoom.booked_ranges.length > 0) {
                    <div class="col-12">
                      <div class="alert alert-info py-2 px-3 small mb-0">
                        <i class="bi bi-calendar-event me-1"></i>
                        <strong>Room {{ modalRoom.room_number }} Upcoming Booked Dates:</strong>
                        @for (br of modalRoom.booked_ranges; track br.check_in_date + br.check_out_date; let last = $last) {
                          <span class="fw-semibold">{{ br.check_in_date | date:'mediumDate' }} &rarr; {{ br.check_out_date | date:'mediumDate' }}</span>{{ !last ? ', ' : '' }}
                        }
                      </div>
                    </div>
                  }
                }

                <!-- Price Breakdown Box -->
                @if (nightsCount() > 0 && selectedRoomPrice() > 0) {
                  <div class="col-12">
                    <div class="p-3 bg-primary-subtle rounded-3 border border-primary-subtle d-flex justify-content-between align-items-center">
                      <div>
                        <div class="fw-bold text-primary">Calculated Rate:</div>
                        <small class="text-muted">{{ nightsCount() }} night(s) × ₹{{ selectedRoomPrice() | number }}/night{{ bookingForm.get('has_extra_bed')?.value ? ' + ₹400/N Extra Bed' : '' }}</small>
                      </div>
                      <div class="fs-4 fw-bolder text-primary">
                        ₹{{ (nightsCount() * (selectedRoomPrice() + (bookingForm.get('has_extra_bed')?.value ? 400 : 0))) | number }}
                      </div>
                    </div>
                  </div>
                }

                <div class="col-md-6">
                  <label class="form-label">Purpose of Visit</label>
                  <input type="text" class="form-control" formControlName="purpose_of_visit" placeholder="e.g. Vacation, Business">
                </div>

                <div class="col-md-6">
                  <label class="form-label">Advance Payment (₹)</label>
                  <input type="number" class="form-control" formControlName="advance_paid" min="0">
                </div>

                <div class="col-12">
                  <div class="form-check form-switch p-3 bg-light rounded-3 border mb-2">
                    <input class="form-check-input ms-0 me-2" type="checkbox" id="checkInNow" formControlName="check_in_now">
                    <label class="form-check-label fw-bold" for="checkInNow">
                      Check-in Guest Immediately (Room will be marked Occupied now)
                    </label>
                  </div>
                  <div class="form-check form-switch p-3 bg-primary-subtle rounded-3 border border-primary-subtle">
                    <input class="form-check-input ms-0 me-2" type="checkbox" id="adminLockSwitch" formControlName="admin_confirmed">
                    <label class="form-check-label fw-bold text-primary-emphasis" for="adminLockSwitch">
                      Confirm &amp; Lock from Admin Side (Non-Cancellable)
                    </label>
                    <div class="small text-muted ms-4">Admin-granted reservations are locked against cancellation. Uncheck only if this booking may still be cancelled with partial fee.</div>
                  </div>
                </div>

                <div class="col-12">
                  <label class="form-label">Notes & Requests</label>
                  <textarea class="form-control" formControlName="notes" rows="2" placeholder="Special requests, luggage, etc."></textarea>
                  <app-discount [group]="bookingForm"></app-discount>
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-light" (click)="closeModal()">Cancel</button>
              <button type="submit" class="btn btn-primary" [disabled]="bookingForm.invalid || !selectedGuest() || !!bookingDateConflict() || !!bookingCapacityError()">
                Confirm Reservation
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
    @if (showModal()) {
      <div class="modal-backdrop fade show"></div>
    }

    <!-- Booking Invoice / Receipt Modal -->
    <div class="modal fade invoice-print-modal" [class.show]="selectedReceiptBooking()" [style.display]="selectedReceiptBooking() ? 'block' : 'none'" tabindex="-1">
      @if (selectedReceiptBooking(); as b) {
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header bg-light">
              <h5 class="modal-title fw-bold text-dark">
                <i class="bi bi-receipt text-primary me-2"></i>Booking Invoice & Folio
              </h5>
              <button type="button" class="btn-close" (click)="selectedReceiptBooking.set(null)"></button>
            </div>
            <div class="modal-body p-4" id="printableInvoice">
              <div class="d-flex justify-content-between align-items-start border-bottom pb-3 mb-3">
                <div>
                  <h4 class="fw-bolder text-primary mb-0">{{ settingsService.settings()?.lodge_name || 'Pearl City Lodge • Tuticorin' }}</h4>
                  <small class="text-muted d-block">{{ settingsService.settings()?.address || '12 Beach Road, Tuticorin' }}</small>
                  <small class="text-muted">
                    {{ settingsService.settings()?.phone || '+91 94431 23456' }}
                    @if (settingsService.settings()?.gstin) {
                      • GSTIN: {{ settingsService.settings()?.gstin }}
                    }
                  </small>
                </div>
                <div class="text-end">
                  <span class="badge bg-light text-dark border">Ref: {{ b.booking_id }}</span>
                  <div class="small text-muted mt-1">{{ b.created_at | date:'mediumDate' }}</div>
                </div>
              </div>

              <div class="row g-2 mb-3">
                <div class="col-6">
                  <div class="small text-muted text-uppercase fw-bold">Guest Information</div>
                  <div class="fw-bold">{{ b.guest_name || 'N/A' }}</div>
                  <div class="small text-muted">{{ b.guest_phone || 'No phone' }}</div>
                </div>
                <div class="col-6 text-end">
                  <div class="small text-muted text-uppercase fw-bold">Room Assigned</div>
                  <div class="fw-bold">Room {{ b.room_number }}</div>
                  <div class="small text-muted">{{ b.room_type }}</div>
                </div>
              </div>

              <table class="table table-sm border mb-3">
                <thead class="table-light">
                  <tr>
                    <th>Description</th>
                    <th>Dates</th>
                    <th class="text-end">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Room Stay ({{ getNights(b.check_in_date, b.check_out_date) }} night(s))</td>
                    <td>{{ b.check_in_date }} → {{ b.check_out_date }}</td>
                    <td class="text-end fw-bold">₹{{ b.total_amount | number }}</td>
                  </tr>
                </tbody>
              </table>

              <div class="d-flex justify-content-between align-items-center p-3 bg-light rounded-3">
                <span class="fw-bold text-dark">Total Amount Due/Paid:</span>
                <span class="fs-4 fw-bolder text-primary">₹{{ b.total_amount | number }}</span>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-outline-primary" (click)="printInvoice()">
                <i class="bi bi-printer me-1"></i> Print Receipt
              </button>
              <button type="button" class="btn btn-light" (click)="selectedReceiptBooking.set(null)">Close</button>
            </div>
          </div>
        </div>
      }
    </div>
    @if (selectedReceiptBooking()) {
      <div class="modal-backdrop fade show"></div>
    }

    <!-- Cancellation Policy & Partial Refund Modal -->
    <div class="modal fade" [class.show]="cancelModalBooking()" [style.display]="cancelModalBooking() ? 'block' : 'none'" tabindex="-1">
      @if (cancelModalBooking(); as cb) {
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content shadow-lg border-0">
            <div class="modal-header bg-danger text-white">
              <h5 class="modal-title fw-bold">
                <i class="bi bi-x-octagon-fill me-2"></i>Cancel Reservation &amp; Partial Refund
              </h5>
              <button type="button" class="btn-close btn-close-white" (click)="closeCancelModal()"></button>
            </div>
            <div class="modal-body p-4">
              @if (isLoadingCancelPreview()) {
                <div class="text-center py-4">
                  <div class="spinner-border text-danger" role="status"></div>
                  <div class="small text-muted mt-2">Calculating cancellation charge &amp; refund policy...</div>
                </div>
              } @else if (cancelPreviewPolicy(); as pol) {
                <div class="mb-3">
                  <div class="fw-bold text-dark">{{ cb.booking_id }} • Room {{ cb.room_number }}</div>
                  <div class="small text-muted">Guest: {{ cb.guest_name }} ({{ cb.check_in_date }} &rarr; {{ cb.check_out_date }})</div>
                </div>

                @if (!pol.can_cancel) {
                  <div class="alert alert-dark mb-0">
                    <i class="bi bi-lock-fill me-1"></i>
                    <strong>Cannot Cancel:</strong> {{ pol.lock_reason }}
                  </div>
                } @else {
                  <div class="alert alert-warning small py-2 px-3 mb-3">
                    <strong>Policy Applied:</strong> {{ pol.policy_rule }}
                  </div>
                  <div class="border rounded-3 p-3 bg-light small space-y-1 mb-3">
                    <div class="d-flex justify-content-between mb-1">
                      <span>Booking Total:</span>
                      <strong>₹{{ pol.total_amount | number:'1.2-2' }}</strong>
                    </div>
                    <div class="d-flex justify-content-between mb-1">
                      <span>Amount Settled / Paid:</span>
                      <strong>₹{{ pol.paid_amount | number:'1.2-2' }}</strong>
                    </div>
                    <div class="d-flex justify-content-between text-danger mb-1">
                      <span>Cancellation Fee Retained ({{ pol.retention_percent }}%):</span>
                      <strong>₹{{ pol.cancellation_fee | number:'1.2-2' }}</strong>
                    </div>
                    <div class="d-flex justify-content-between text-success border-top pt-2 mt-2 fs-6">
                      <span class="fw-bold">Net Refund Amount ({{ pol.refund_percent }}%):</span>
                      <strong>₹{{ pol.refund_amount | number:'1.2-2' }}</strong>
                    </div>
                  </div>
                  <div>
                    <label class="form-label small fw-bold">Cancellation Reason</label>
                    <input type="text" class="form-control form-control-sm" [(ngModel)]="cancelReason"
                           placeholder="e.g. Guest changed travel plans">
                  </div>
                }
              }
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-light" (click)="closeCancelModal()">Close</button>
              @if (cancelPreviewPolicy()?.can_cancel) {
                <button type="button" class="btn btn-danger fw-bold" (click)="confirmCancelBooking()">
                  Confirm Cancel (Refund ₹{{ cancelPreviewPolicy()?.refund_amount | number:'1.2-2' }})
                </button>
              }
            </div>
          </div>
        </div>
      }
    </div>
    @if (cancelModalBooking()) {
      <div class="modal-backdrop fade show"></div>
    }
  `
})
export class BookingListComponent implements OnInit {
  bookings = signal<Booking[]>([]);
  searchTerm = signal<string>('');
  activeTab = signal<string>('');
  showModal = signal<boolean>(false);
  selectedReceiptBooking = signal<Booking | null>(null);
  highlightedBookingId = signal<string | null>(null);
  cancelModalBooking = signal<Booking | null>(null);
  cancelPreviewPolicy = signal<any>(null);
  isLoadingCancelPreview = signal<boolean>(false);
  cancelReason = '';

  vacantRooms = signal<Room[]>([]);
  selectedModalRoom = signal<Room | null>(null);
  bookingDateConflict = signal<RoomBookingRange | null>(null);
  bookingCapacityError = signal<string | null>(null);
  guestResults = signal<Guest[]>([]);
  selectedGuest = signal<Guest | null>(null);
  guestSearchTerm = signal<string>('');
  selectedRoomPrice = signal<number>(0);
  nightsCount = signal<number>(1);

  // Computed filtered list
  filteredBookings = computed(() => {
    let list = this.bookings();
    const tab = this.activeTab();
    const term = this.searchTerm().trim().toLowerCase();

    if (tab) {
      list = list.filter(b => b.status === tab);
    }
    if (term) {
      list = list.filter(b =>
        (b.booking_id && b.booking_id.toLowerCase().includes(term)) ||
        (b.guest_name && b.guest_name.toLowerCase().includes(term)) ||
        (b.room_number && b.room_number.includes(term)) ||
        (b.guest_phone && b.guest_phone.includes(term))
      );
    }
    return list;
  });

  // Computed status counts
  statusTabs = computed(() => {
    const list = this.bookings();
    return [
      { label: 'All', value: '', count: list.length },
      { label: 'Confirmed', value: 'confirmed', count: list.filter(b => b.status === 'confirmed').length },
      { label: 'Checked In', value: 'checked_in', count: list.filter(b => b.status === 'checked_in').length },
      { label: 'Checked Out', value: 'checked_out', count: list.filter(b => b.status === 'checked_out').length },
      { label: 'Cancelled', value: 'cancelled', count: list.filter(b => b.status === 'cancelled').length }
    ];
  });

  reviewGroup = signal('');
  bookingForm: FormGroup;
  private searchTimeout: any;

  constructor(
    public authService: AuthService,
    public settingsService: SettingsService,
    private bookingService: BookingService,
    private roomService: RoomService,
    private guestService: GuestService,
    private notification: NotificationService,
    private fb: FormBuilder,
    private route: ActivatedRoute
  ) {
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

    this.bookingForm = this.fb.group({
      discount: [null],
      room_id: ['', Validators.required],
      check_in_date: [today, Validators.required],
      check_out_date: [tomorrow, Validators.required],
      num_guests: [1, [Validators.required, Validators.min(1)]],
      has_extra_bed: [false],
      total_amount: [0],
      advance_paid: [0],
      purpose_of_visit: [''],
      check_in_now: [false],
      admin_confirmed: [true],
      notes: ['']
    });
  }

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      if (params['highlight']) {
        this.highlightedBookingId.set(params['highlight']);
        this.activeTab.set('');
        this.searchTerm.set('');
        setTimeout(() => {
          const el = document.getElementById(`booking-row-${params['highlight']}`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 350);
      }
    });
    this.loadBookings();
    this.settingsService.loadSharedSettings();
  }

  loadBookings() {
    this.bookingService.getBookings().subscribe({
      next: (bookings) => this.bookings.set(bookings),
      error: () => this.notification.error('Failed to load bookings')
    });
  }

  filterByStatus(status: string) {
    this.activeTab.set(status);
  }

  getNights(checkIn: string, checkOut: string): number {
    if (!checkIn || !checkOut) return 1;
    const diff = new Date(checkOut).getTime() - new Date(checkIn).getTime();
    return Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }

  openAddModal() {
    if (!this.authService.canBook()) {
      this.notification.error('Unauthorized: Administrator privileges required to create reservations.');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

    this.bookingForm.reset({
      check_in_date: today,
      check_out_date: tomorrow,
      num_guests: 1,
      has_extra_bed: false,
      total_amount: 0,
      advance_paid: 0,
      check_in_now: false,
      admin_confirmed: true
    });
    this.selectedGuest.set(null);
    this.selectedModalRoom.set(null);
    this.bookingDateConflict.set(null);
    this.bookingCapacityError.set(null);
    this.guestSearchTerm.set('');
    this.guestResults.set([]);
    this.selectedRoomPrice.set(0);
    this.nightsCount.set(1);
    this.showModal.set(true);

    this.roomService.getRooms({ is_active: '1' }).subscribe({
      next: (rooms) => this.vacantRooms.set((rooms || []).filter(r => r.status !== 'maintenance')),
      error: () => this.vacantRooms.set([])
    });
  }

  closeModal() {
    this.showModal.set(false);
  }

  onGuestSearchInput(term: string) {
    this.guestSearchTerm.set(term);
    clearTimeout(this.searchTimeout);
    this.searchTimeout = setTimeout(() => {
      if (term && term.length >= 2) {
        this.guestService.searchGuests(term).subscribe({
          next: (guests) => this.guestResults.set(guests),
          error: () => this.guestResults.set([])
        });
      } else {
        this.guestResults.set([]);
      }
    }, 300);
  }

  selectGuest(guest: Guest) {
    this.selectedGuest.set(guest);
    this.guestResults.set([]);
    this.guestSearchTerm.set(guest.full_name);
  }

  clearGuest() {
    this.selectedGuest.set(null);
    this.guestSearchTerm.set('');
    this.guestResults.set([]);
  }

  onRoomChange() {
    const roomId = +this.bookingForm.get('room_id')?.value;
    const room = this.vacantRooms().find(r => r.id === roomId) || null;
    this.selectedModalRoom.set(room);
    this.selectedRoomPrice.set(room ? room.price_per_night : 0);
    this.calculateAmount();
  }

  calculateAmount() {
    const checkIn = this.bookingForm.get('check_in_date')?.value;
    const checkOut = this.bookingForm.get('check_out_date')?.value;
    const hasExtraBed = !!this.bookingForm.get('has_extra_bed')?.value;
    if (checkIn && checkOut) {
      const nights = this.getNights(checkIn, checkOut);
      this.nightsCount.set(nights);
      if (this.selectedRoomPrice() > 0) {
        this.bookingForm.patchValue({
          total_amount: nights * (this.selectedRoomPrice() + (hasExtraBed ? 400 : 0))
        });
      }
    }
    this.checkBookingDateConflict();
    this.checkBookingCapacity();
  }

  checkBookingCapacity() {
    const room = this.selectedModalRoom();
    const numGuests = parseInt(this.bookingForm.get('num_guests')?.value || '1', 10);
    const hasExtraBed = !!this.bookingForm.get('has_extra_bed')?.value;
    if (!room) {
      this.bookingCapacityError.set(null);
      return;
    }

    const baseMax = room.max_occupancy || 2;
    const allowedMax = baseMax + (hasExtraBed ? 1 : 0);
    if (numGuests > allowedMax) {
      this.bookingCapacityError.set(
        hasExtraBed
          ? `Room ${room.room_number} allows max ${allowedMax} person(s) even with Extra Bed. Reduce persons or create a second booking.`
          : `Room ${room.room_number} allows max ${baseMax} person(s) (${baseMax + 1} with Extra Bed). Enable Extra Bed or reduce persons.`
      );
    } else {
      this.bookingCapacityError.set(null);
    }
  }

  checkBookingDateConflict() {
    const room = this.selectedModalRoom();
    const checkIn = this.bookingForm.get('check_in_date')?.value;
    const checkOut = this.bookingForm.get('check_out_date')?.value;
    if (!room || !checkIn || !checkOut) {
      this.bookingDateConflict.set(null);
      return;
    }

    const ranges = room.booked_ranges || [];
    const conflict = ranges.find(b => b.check_in_date < checkOut && b.check_out_date > checkIn) || null;
    this.bookingDateConflict.set(conflict);
  }

  useDateAfterConflict(endDate: string) {
    if (!endDate) return;
    const nights = Math.max(1, this.nightsCount());
    const [y, m, d] = endDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + nights);
    const nextOut = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    this.bookingForm.patchValue({
      check_in_date: endDate,
      check_out_date: nextOut
    });
    this.calculateAmount();
  }

  saveBooking() {
    if (!this.authService.canBook()) {
      this.notification.error('Unauthorized: Administrator privileges required.');
      return;
    }
    const guest = this.selectedGuest();
    if (this.bookingForm.invalid || !guest) return;
    const data = {
      ...this.bookingForm.value,
      guest_id: guest.id,
      room_id: +this.bookingForm.value.room_id
    };

    this.bookingService.createBooking(data).subscribe({
      next: () => {
        this.notification.success('Booking confirmed successfully!');
        this.closeModal();
        this.loadBookings();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to create booking')
    });
  }

  checkIn(booking: Booking) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required.');
      return;
    }
    this.bookingService.checkIn(booking.id!).subscribe({
      next: () => {
        this.notification.success(`Checked in Room ${booking.room_number || ''}`);
        this.loadBookings();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to check in')
    });
  }

  checkOut(booking: Booking) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required.');
      return;
    }
    this.bookingService.checkOut(booking.id!).subscribe({
      next: () => {
        this.notification.success(`Checked out Room ${booking.room_number || ''}`);
        this.loadBookings();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to check out')
    });
  }

  adminConfirmBooking(booking: Booking) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required.');
      return;
    }
    if (confirm(`Confirm & lock booking ${booking.booking_id} from Admin side? Once confirmed, this booking can NEVER be cancelled.`)) {
      const adminName = this.authService.currentUser()?.full_name || 'Administrator';
      this.bookingService.adminConfirmLock(booking.id!, adminName).subscribe({
        next: (res) => {
          this.notification.success(res.message || 'Booking confirmed & locked!');
          this.loadBookings();
        },
        error: (err) => this.notification.error(err.error?.error || 'Failed to confirm & lock booking')
      });
    }
  }

  openCancelPreviewModal(booking: Booking) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required.');
      return;
    }
    if (booking.admin_confirmed) {
      this.notification.error('Admin-confirmed reservations are locked and can never be cancelled.');
      return;
    }
    this.cancelModalBooking.set(booking);
    this.cancelPreviewPolicy.set(null);
    this.cancelReason = '';
    this.isLoadingCancelPreview.set(true);
    this.bookingService.getCancelPreview(booking.id!).subscribe({
      next: (pol) => {
        this.isLoadingCancelPreview.set(false);
        this.cancelPreviewPolicy.set(pol);
      },
      error: (err) => {
        this.isLoadingCancelPreview.set(false);
        this.notification.error(err.error?.error || 'Failed to load cancellation policy');
        this.closeCancelModal();
      }
    });
  }

  closeCancelModal() {
    this.cancelModalBooking.set(null);
    this.cancelPreviewPolicy.set(null);
    this.cancelReason = '';
  }

  confirmCancelBooking() {
    const b = this.cancelModalBooking();
    if (!b) return;
    this.bookingService.cancelBooking(b.id!, this.cancelReason).subscribe({
      next: (res) => {
        this.notification.success(res.message || 'Booking cancelled');
        this.closeCancelModal();
        this.loadBookings();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to cancel booking')
    });
  }

  trashBooking(booking: Booking) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required.');
      return;
    }
    if (confirm(`Move reservation ${booking.booking_id} to Recycle Bin? (It can be restored anytime from Settings & Trash)`)) {
      this.bookingService.trashBooking(booking.id!).subscribe({
        next: () => {
          this.notification.success(`Reservation ${booking.booking_id} moved to Recycle Bin`);
          this.loadBookings();
        },
        error: () => this.notification.error('Failed to move reservation to recycle bin')
      });
    }
  }

  openReceiptModal(booking: Booking) {
    this.selectedReceiptBooking.set(booking);
  }

  printInvoice() {
    window.print();
  }

  exportBookingsCSV() {
    const list = this.filteredBookings();
    if (!list.length) {
      this.notification.error('No bookings to export.');
      return;
    }
    const headers = ['Booking ID', 'Guest Name', 'Phone', 'Room', 'Check-In', 'Check-Out', 'Status', 'Amount'];
    const rows = list.map(b => [
      b.booking_id,
      `"${b.guest_name || ''}"`,
      b.guest_phone || '',
      b.room_number || '',
      b.check_in_date,
      b.check_out_date,
      b.status,
      b.total_amount
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `all_bookings_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.notification.success('Bookings exported to CSV');
  }

  getStatusBadge(status: string): string {
    switch (status) {
      case 'confirmed': return 'badge-soft-primary';
      case 'checked_in': return 'badge-soft-success';
      case 'checked_out': return 'badge-soft-secondary';
      case 'cancelled': return 'badge-soft-danger';
      default: return 'badge-soft-secondary';
    }
  }

  formatStatus(status: string): string {
    return status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }
}
