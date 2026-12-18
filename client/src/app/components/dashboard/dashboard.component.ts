import { DayBookComponent } from '../daybook.component';
import { DiscountComponent } from '../discount.component';
import { Component, OnInit, signal, computed } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe, DecimalPipe } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { DashboardService } from '../../services/dashboard.service';
import { RoomService } from '../../services/room.service';
import { GuestService } from '../../services/guest.service';
import { BookingService } from '../../services/booking.service';
import { NotificationService } from '../../services/notification.service';
import { DashboardStats, RoomOverview } from '../../models/dashboard.model';
import { Booking } from '../../models/booking.model';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DayBookComponent, DiscountComponent, CommonModule, RouterModule, FormsModule, ReactiveFormsModule, DatePipe, CurrencyPipe, DecimalPipe],
  template: `
    <div class="container-fluid px-0">
      <!-- Top Welcome Banner & Quick Actions -->
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
        <div>
          <h2 class="fw-bold mb-1 text-dark tracking-tight">Tuticorin Operations Dashboard</h2>
          <p class="text-muted mb-0 small">Real-time status of Pearl City Beach & Harbour lodge rooms, active bookings, and guest arrivals in Thoothukudi.</p>
        </div>
        <div class="d-flex flex-wrap gap-2">
          <button class="btn btn-outline-primary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="loadDashboard()">
            <i class="bi bi-arrow-clockwise"></i> Refresh
          </button>
          <button class="btn btn-success btn-sm d-flex align-items-center gap-1 shadow-sm text-white" (click)="openQuickWalkInModal()">
            <i class="bi bi-lightning-charge-fill"></i> Quick Walk-In
          </button>
          <a routerLink="/bookings" class="btn btn-primary btn-sm d-flex align-items-center gap-1 shadow-sm">
            <i class="bi bi-plus-circle"></i> New Booking
          </a>
          <a routerLink="/rooms" class="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1 shadow-sm">
            <i class="bi bi-door-open"></i> Rooms
          </a>
        </div>
      </div>

      <!-- Stats Cards -->
      <div class="row g-3 mb-4">
        @for (card of statsCards(); track card.label) {
          <div class="col-xl-3 col-md-6">
            <div class="card stat-card border-0 h-100">
              <div class="card-body p-3 d-flex align-items-center">
                <div class="icon-box me-3 rounded-4 d-flex align-items-center justify-content-center shadow-sm"
                     [style.background]="card.bgColor" [style.color]="card.iconColor">
                  <i class="bi fs-4" [ngClass]="card.icon"></i>
                </div>
                <div class="flex-grow-1">
                  <div class="text-muted small fw-medium text-uppercase letter-spacing-1">{{ card.label }}</div>
                  <div class="fw-bolder fs-4 mt-1 text-dark">{{ card.value }}</div>
                </div>
                @if (card.badge) {
                  <span class="badge" [ngClass]="card.badgeClass">
                    {{ card.badge }}
                  </span>
                }
              </div>
            </div>
          </div>
        }
      </div>

      <app-daybook [compact]="true" [revision]="dayBookRevision"></app-daybook>

      <!-- Visual Occupancy Breakdown Progress Bar -->
      <div class="card border-0 shadow-sm mb-4">
        <div class="card-body p-4">
          <div class="d-flex flex-wrap justify-content-between align-items-center mb-2">
            <div>
              <span class="fw-bold text-dark me-2">Room Capacity & Occupancy Breakdown</span>
              <small class="text-muted">Total: {{ roomOverview().length }} Rooms</small>
            </div>
            <div class="small fw-semibold">
              <span class="text-danger me-3"><i class="bi bi-circle-fill me-1 small"></i>Occupied: {{ occupiedPercent() }}% ({{ countByStatus('occupied') }})</span>
              <span class="text-success me-3"><i class="bi bi-circle-fill me-1 small"></i>Vacant: {{ vacantPercent() }}% ({{ countByStatus('vacant') }})</span>
              <span class="text-warning text-dark"><i class="bi bi-circle-fill me-1 small"></i>Maintenance: {{ maintenancePercent() }}% ({{ countByStatus('maintenance') }})</span>
            </div>
          </div>
          <!-- Multi-segment progress bar -->
          <div class="progress" style="height: 12px; border-radius: 6px;">
            <div class="progress-bar bg-danger" [style.width.%]="occupiedPercent()" title="Occupied"></div>
            <div class="progress-bar bg-success" [style.width.%]="vacantPercent()" title="Vacant"></div>
            <div class="progress-bar bg-warning" [style.width.%]="maintenancePercent()" title="Maintenance"></div>
          </div>
        </div>
      </div>

      <!-- Room Overview Grid -->
      <div class="card border-0 shadow-sm mb-4">
        <div class="card-header bg-white border-0 pt-4 pb-2 px-4 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <h5 class="mb-1 fw-bold text-dark"><i class="bi bi-grid-3x3-gap-fill text-primary me-2"></i>Live Room Rack</h5>
            <small class="text-muted">Interactive room tiles — click any room for quick actions ({{ filteredRooms().length }} matching)</small>
          </div>
          <div class="d-flex flex-wrap align-items-center gap-2">
            <input type="text" class="form-control form-control-sm" style="width: 155px;" placeholder="Find Room #..."
                   [ngModel]="roomSearchTerm()" (ngModelChange)="onRackSearch($event)">
            <!-- Room Filter Pills -->
            <div class="btn-group btn-group-sm p-1 bg-light rounded-3 border">
              <button class="btn btn-sm rounded-2" [class.btn-white]="roomFilter() === 'all'" [class.shadow-sm]="roomFilter() === 'all'" (click)="setRoomFilter('all')">
                All ({{ roomOverview().length }})
              </button>
              <button class="btn btn-sm rounded-2 text-success" [class.btn-white]="roomFilter() === 'vacant'" [class.shadow-sm]="roomFilter() === 'vacant'" (click)="setRoomFilter('vacant')">
                Vacant ({{ countByStatus('vacant') }})
              </button>
              <button class="btn btn-sm rounded-2 text-danger" [class.btn-white]="roomFilter() === 'occupied'" [class.shadow-sm]="roomFilter() === 'occupied'" (click)="setRoomFilter('occupied')">
                Occupied ({{ countByStatus('occupied') }})
              </button>
              <button class="btn btn-sm rounded-2 text-warning" [class.btn-white]="roomFilter() === 'maintenance'" [class.shadow-sm]="roomFilter() === 'maintenance'" (click)="setRoomFilter('maintenance')">
                Maint. ({{ countByStatus('maintenance') }})
              </button>
            </div>
          </div>
        </div>

        <!-- Floor Tabs for 500+ Rooms Scalability -->
        @if (availableFloors().length > 1) {
          <div class="px-4 pb-2 d-flex flex-wrap gap-1">
            <button type="button" class="btn btn-xs rounded-pill px-2 py-1 border"
                    [class.btn-dark]="selectedRackFloor() === ''"
                    [class.btn-light]="selectedRackFloor() !== ''"
                    (click)="selectRackFloor('')">
              All Floors
            </button>
            @for (fl of availableFloors(); track fl) {
              <button type="button" class="btn btn-xs rounded-pill px-2 py-1 border"
                      [class.btn-primary]="selectedRackFloor() === fl"
                      [class.btn-light]="selectedRackFloor() !== fl"
                      (click)="selectRackFloor(fl)">
                F{{ fl }}
              </button>
            }
          </div>
        }

        <div class="card-body px-4 pb-4 pt-2">
          <div class="row g-3">
            @for (room of pagedRooms(); track room.id) {
              <div class="col-xl-2 col-lg-3 col-md-4 col-sm-6">
                <div class="room-card card h-100 p-3"
                     style="cursor: pointer;"
                     [ngClass]="getRoomBorderClass(room)"
                     (click)="openRoomModal(room)">
                  <div class="d-flex justify-content-between align-items-start mb-2">
                    <span class="badge rounded-pill" [ngClass]="getRoomStatusBadge(room)">
                      {{ room.status | titlecase }}
                    </span>
                    <small class="text-muted fw-semibold">Fl. {{ room.floor }}</small>
                  </div>
                  
                  <div class="text-center my-2">
                    <div class="fs-3 fw-bold tracking-tight">{{ room.room_number }}</div>
                    <div class="small fw-medium opacity-75">{{ room.room_type }}</div>
                    @if (room.status !== 'maintenance') {
                      <div class="small fw-bold mt-1 text-primary">
                        ₹{{ (room.price_per_night || 0) | number }}/night
                      </div>
                    } @else {
                      <div class="small fw-bold mt-1 text-dark">
                        Under Repair
                      </div>
                    }
                  </div>

                  <!-- Occupied indicator (Protected Privacy: Guest name hidden) -->
                  @if (room.status === 'occupied') {
                    <div class="mt-auto pt-2 border-top text-center">
                      <div class="d-flex align-items-center justify-content-center gap-1 small text-danger fw-semibold">
                        <i class="bi bi-door-closed-fill"></i>
                        <span>Occupied</span>
                      </div>
                    </div>
                  }
                  <!-- Vacant indicator -->
                  @if (room.status === 'vacant') {
                    <div class="mt-auto pt-2 border-top text-center small">
                      <span class="text-success small fw-medium"><i class="bi bi-check2-circle me-1"></i>Available</span>
                    </div>
                  }
                  <!-- Maintenance indicator -->
                  @if (room.status === 'maintenance') {
                    <div class="mt-auto pt-2 border-top text-center small text-dark">
                      <div class="fw-bold small text-truncate" [title]="room.maintenance_reason || 'Under Repair'">
                        <i class="bi bi-tools me-1"></i>{{ room.maintenance_reason || 'Under Repair' }}
                      </div>
                      @if (room.maintenance_ready_by) {
                        <div class="small mt-1">
                          <span class="badge bg-warning-subtle text-dark border border-warning-subtle">
                            <i class="bi bi-clock me-1"></i>Ready: {{ room.maintenance_ready_by | date:'shortTime' }}
                          </span>
                        </div>
                      }
                    </div>
                  }
                </div>
              </div>
            } @empty {
              <div class="col-12 text-center py-4 text-muted">
                <i class="bi bi-door-closed fs-1 text-secondary opacity-50 mb-2 d-block"></i>
                No rooms match the selected filter.
              </div>
            }
          </div>

          @if (totalRackPages() > 1) {
            <div class="d-flex justify-content-between align-items-center mt-3 pt-3 border-top small">
              <span class="text-muted">Page {{ rackPage() }} of {{ totalRackPages() }} ({{ filteredRooms().length }} rooms)</span>
              <div class="btn-group btn-group-sm">
                <button type="button" class="btn btn-outline-secondary" [disabled]="rackPage() <= 1" (click)="setRackPage(rackPage() - 1)">
                  <i class="bi bi-chevron-left"></i> Prev
                </button>
                <button type="button" class="btn btn-outline-secondary" [disabled]="rackPage() >= totalRackPages()" (click)="setRackPage(rackPage() + 1)">
                  Next <i class="bi bi-chevron-right"></i>
                </button>
              </div>
            </div>
          }
        </div>
      </div>

      <!-- Recent Bookings Table with Search & Export -->
      <div class="card border-0 shadow-sm">
        <div class="card-header bg-white border-0 py-3 px-4 d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div>
            <h5 class="mb-0 fw-bold text-dark"><i class="bi bi-clock-history text-primary me-2"></i>Recent Bookings</h5>
          </div>

          <div class="d-flex flex-wrap align-items-center gap-2">
            <div class="input-group input-group-sm" style="width: 230px;">
              <span class="input-group-text bg-light border-end-0 text-muted"><i class="bi bi-search"></i></span>
              <input type="text" class="form-control border-start-0 ps-0"
                     placeholder="Filter by guest or ID..."
                     [ngModel]="bookingSearchTerm()"
                     (ngModelChange)="bookingSearchTerm.set($event)">
            </div>
            <button class="btn btn-sm btn-outline-secondary d-flex align-items-center gap-1" (click)="exportRecentBookingsCSV()" title="Export CSV">
              <i class="bi bi-download"></i> Export
            </button>
            <a routerLink="/bookings" class="btn btn-sm btn-link text-primary text-decoration-none fw-semibold">
              View All <i class="bi bi-arrow-right"></i>
            </a>
          </div>
        </div>

        <div class="card-body p-0">
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th class="ps-4">Booking ID</th>
                  <th>Guest</th>
                  <th>Room</th>
                  <th>Check-In</th>
                  <th>Check-Out</th>
                  <th>Status</th>
                  <th class="text-end pe-4">Amount</th>
                </tr>
              </thead>
              <tbody>
                @for (booking of filteredBookings(); track booking.id) {
                  <tr>
                    <td class="fw-bold text-dark ps-4">
                      <span class="badge bg-light text-dark border">{{ booking.booking_id }}</span>
                    </td>
                    <td>
                      <div class="d-flex align-items-center">
                        <div class="avatar-circle bg-light text-primary border me-2">
                          {{ getInitials(booking.guest_name || booking.guest?.full_name || 'G') }}
                        </div>
                        <div>
                          <div class="fw-semibold text-dark">{{ booking.guest_name || booking.guest?.full_name || 'N/A' }}</div>
                          @if (booking.guest_phone) {
                            <div class="small text-muted">{{ booking.guest_phone }}</div>
                          }
                        </div>
                      </div>
                    </td>
                    <td>
                      <span class="fw-bold">Room {{ booking.room_number || booking.room?.room_number || 'N/A' }}</span>
                      <span class="text-muted small ms-1">({{ booking.room_type || booking.room?.room_type }})</span>
                    </td>
                    <td>{{ booking.check_in_date | date:'mediumDate' }}</td>
                    <td>{{ booking.check_out_date | date:'mediumDate' }}</td>
                    <td>
                      <span class="badge" [ngClass]="getStatusBadge(booking.status)">
                        {{ formatStatus(booking.status) }}
                      </span>
                    </td>
                    <td class="text-end pe-4 fw-bold text-dark">
                      {{ booking.total_amount | currency:'INR':'symbol':'1.0-0' }}
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="7" class="text-center text-muted py-5">
                      <i class="bi bi-calendar-x fs-1 opacity-25 d-block mb-2"></i>
                      No bookings found
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- Quick Room Interactive Action Modal -->
    @if (selectedRoomModal(); as room) {
      <div class="modal fade show" style="display: block;" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content shadow-lg">
            <div class="modal-header">
              <div>
                <h5 class="modal-title fw-bold text-dark mb-0">
                  <i class="bi bi-door-open-fill text-primary me-2"></i>Room {{ room.room_number }}
                </h5>
                <small class="text-muted">{{ room.room_type }} • Floor {{ room.floor }}</small>
              </div>
              <button type="button" class="btn-close" (click)="selectedRoomModal.set(null)"></button>
            </div>
            <div class="modal-body">
              <!-- Current Status Banner -->
              <div class="d-flex justify-content-between align-items-center p-3 rounded-3 mb-3"
                   [ngClass]="getRoomBorderClass(room)">
                <div>
                  <span class="text-muted small text-uppercase fw-bold">Current Status:</span>
                  <div class="fw-bold fs-5">{{ room.status | titlecase }}</div>
                </div>
                <span class="badge fs-6 rounded-pill" [ngClass]="getRoomStatusBadge(room)">
                  {{ room.status | titlecase }}
                </span>
              </div>

              <!-- Details if Occupied -->
              @if (room.status === 'occupied') {
                <div class="card bg-light border p-3 mb-3">
                  <div class="d-flex align-items-center mb-2">
                    <div class="avatar-circle bg-white text-danger border me-2">
                      <i class="bi bi-person-fill"></i>
                    </div>
                    <div>
                      <div class="fw-bold text-dark">{{ room.guest_name || 'Guest' }}</div>
                      @if (room.guest_phone) {
                        <div class="small text-muted">
                          <i class="bi bi-telephone me-1"></i>{{ room.guest_phone }}
                        </div>
                      }
                    </div>
                  </div>
                  @if (room.check_in_date) {
                    <div class="small text-muted mt-2 border-top pt-2">
                      <strong>Stay Period:</strong> {{ room.check_in_date | date:'mediumDate' }} → {{ room.check_out_date | date:'mediumDate' }}
                    </div>
                  }
                </div>
              }

              <!-- Details if in Maintenance -->
              @if (room.status === 'maintenance') {
                <div class="card bg-warning-subtle border-warning p-3 mb-3">
                  <div class="fw-bold text-dark mb-1"><i class="bi bi-tools text-warning me-2"></i>Under Maintenance / Repair</div>
                  <div class="small text-dark mb-1"><strong>Issue:</strong> {{ room.maintenance_reason || 'General maintenance' }}</div>
                  @if (room.maintenance_ready_by) {
                    <div class="small text-dark mb-1">
                      <strong>Expected Ready:</strong> {{ room.maintenance_ready_by | date:'medium' }}
                    </div>
                  }
                  @if (room.maintenance_cost) {
                    <div class="small text-dark">
                      <strong>Repair Cost:</strong> ₹{{ room.maintenance_cost | number }} (Logged in P&L)
                    </div>
                  }
                </div>
              }

              <!-- Schedule Maintenance Sub-form -->
              @if (showMaintenanceScheduler()) {
                <div class="card p-3 border border-warning bg-light mb-3">
                  <h6 class="fw-bold text-dark mb-2"><i class="bi bi-clock-history text-warning me-1"></i>Set Maintenance & Ready Time</h6>
                  <div class="mb-2">
                    <label class="form-label small fw-bold">Repair Reason / Issue Description *</label>
                    <input type="text" class="form-control form-control-sm" [(ngModel)]="maintenanceReason" placeholder="e.g. AC Filter Repair, Geyser fix, Painting">
                  </div>
                  <div class="mb-2">
                    <label class="form-label small fw-bold">When will room be ready? (Expected Ready Time) *</label>
                    <input type="datetime-local" class="form-control form-control-sm" [(ngModel)]="maintenanceReadyBy">
                  </div>
                  <div class="mb-3">
                    <label class="form-label small fw-bold">Estimated Cost (₹) (Recorded to Operating Expenses)</label>
                    <input type="number" class="form-control form-control-sm" [(ngModel)]="maintenanceCost" placeholder="0">
                  </div>
                  <div class="d-flex gap-2">
                    <button class="btn btn-sm btn-warning text-dark flex-grow-1" (click)="confirmMaintenance(room)">
                      <i class="bi bi-check2 me-1"></i>Confirm & Set Maintenance
                    </button>
                    <button class="btn btn-sm btn-light" (click)="showMaintenanceScheduler.set(false)">Cancel</button>
                  </div>
                </div>
              }

              <!-- Room Rate & Specs -->
              <div class="row g-2 text-center mb-3">
                <div class="col-6">
                  <div class="p-2 border rounded-2 bg-light">
                    <div class="small text-muted">Nightly Rate</div>
                    <div class="fw-bold text-primary">₹{{ (room.price_per_night || 0) | number }}</div>
                  </div>
                </div>
                <div class="col-6">
                  <div class="p-2 border rounded-2 bg-light">
                    <div class="small text-muted">Max Occupancy</div>
                    <div class="fw-bold text-dark">{{ room.max_occupancy || 2 }} Person(s)</div>
                  </div>
                </div>
              </div>

              <!-- Quick Action Buttons -->
              <div class="d-grid gap-2">
                @if (room.status === 'vacant' && !showMaintenanceScheduler()) {
                  <button class="btn btn-outline-success" (click)="goToNewBooking(room)">
                    <i class="bi bi-calendar-plus me-1"></i> Book / Check-In This Room
                  </button>
                  <button class="btn btn-warning text-dark" (click)="startMaintenanceScheduler()">
                    <i class="bi bi-tools me-1"></i> Schedule Maintenance & Set Ready Time
                  </button>
                }

                @if (room.status === 'maintenance') {
                  <button class="btn btn-success" (click)="updateRoomStatus(room, 'vacant')">
                    <i class="bi bi-check-circle me-1"></i> Mark as Repaired & Ready (Vacant)
                  </button>
                }
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-light" (click)="selectedRoomModal.set(null)">Close</button>
            </div>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show"></div>
    }

    <!-- Quick Walk-In Check-In Modal -->
    @if (showWalkInModal()) {
      <div class="modal fade show" style="display: block;" tabindex="-1">
        <div class="modal-dialog modal-lg modal-dialog-centered">
          <div class="modal-content shadow-lg">
            <div class="modal-header bg-success text-white">
              <h5 class="modal-title fw-bold">
                <i class="bi bi-lightning-charge-fill me-2"></i>Express Walk-In Check-In
              </h5>
              <button type="button" class="btn-close btn-close-white" (click)="showWalkInModal.set(false)"></button>
            </div>
            <form [formGroup]="walkInForm" (ngSubmit)="submitWalkIn()">
              <div class="modal-body">
                <div class="alert alert-light border small text-muted mb-3">
                  <i class="bi bi-info-circle me-1 text-primary"></i>
                  This single screen registers the guest, assigns an available room, and completes check-in immediately.
                </div>
                <div class="row g-3">
                  <div class="col-md-6">
                    <label class="form-label">Guest Full Name *</label>
                    <input type="text" class="form-control" formControlName="full_name" placeholder="Full name">
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Phone Number (10 Digits) *</label>
                    <input type="text" class="form-control" formControlName="phone" maxlength="10" placeholder="e.g. 9876543210">
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Aadhar Number (12 Digits) *</label>
                    <input type="text" class="form-control" formControlName="aadhar_number" maxlength="12" placeholder="e.g. 123456789012">
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Assign Available Room *</label>
                    <select class="form-select" formControlName="room_id" (change)="onWalkInRoomChange()">
                      <option value="">Select vacant room</option>
                      @for (room of vacantRoomsList; track room.id) {
                        <option [value]="room.id">
                          Room {{ room.room_number }} - {{ room.room_type }} (₹{{ room.price_per_night }}/night)
                        </option>
                      }
                    </select>
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Stay Duration (Nights)</label>
                    <input type="number" class="form-control" formControlName="nights" min="1" (change)="calcWalkInTotal()">
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Total Amount Payable</label>
                    <div class="input-group">
                      <span class="input-group-text">₹</span>
                      <input type="number" class="form-control fw-bold" formControlName="total_amount" readonly>
                    </div>
                    <app-discount [group]="walkInForm"></app-discount>
                  </div>
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-light" (click)="showWalkInModal.set(false)">Cancel</button>
                <button type="submit" class="btn btn-success text-white" [disabled]="walkInForm.invalid">
                  <i class="bi bi-check-lg me-1"></i> Confirm & Check-In Now
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show"></div>
    }
  `,
  styles: [`
    .icon-box {
      width: 52px;
      height: 52px;
      min-width: 52px;
    }
    .letter-spacing-1 {
      letter-spacing: 0.5px;
    }
    .btn-white {
      background: #ffffff !important;
      font-weight: 600;
    }
  `]
})
export class DashboardComponent implements OnInit {
  stats = signal<DashboardStats | null>(null);
  roomOverview = signal<RoomOverview[]>([]);
  recentBookings = signal<Booking[]>([]);
  roomFilter = signal<'all' | 'vacant' | 'occupied' | 'maintenance'>('all');
  roomSearchTerm = signal<string>('');
  selectedRackFloor = signal<string>('');
  rackPage = signal<number>(1);
  private hasInitFloorDefault = false;
  bookingSearchTerm = signal<string>('');
  selectedRoomModal = signal<RoomOverview | null>(null);

  showWalkInModal = signal<boolean>(false);
  showMaintenanceScheduler = signal<boolean>(false);
  maintenanceReason = '';
  maintenanceReadyBy = '';
  maintenanceCost = 0;

  walkInForm: FormGroup;
  vacantRoomsList: RoomOverview[] = [];

  availableFloors = computed(() => {
    const set = new Set<number>();
    for (const r of this.roomOverview()) {
      if (r.floor) set.add(Number(r.floor));
    }
    return Array.from(set).sort((a, b) => a - b).map(String);
  });

  // Computed signals
  filteredRooms = computed(() => {
    const filter = this.roomFilter();
    const search = this.roomSearchTerm().trim().toLowerCase();
    const fl = this.selectedRackFloor();
    return this.roomOverview().filter(r => {
      if (filter !== 'all' && r.status !== filter) return false;
      if (search && !String(r.room_number).toLowerCase().includes(search)) return false;
      if (!search && fl && String(r.floor) !== fl) return false;
      return true;
    });
  });

  totalRackPages = computed(() => Math.max(1, Math.ceil(this.filteredRooms().length / 24)));

  pagedRooms = computed(() => {
    const safePage = Math.min(this.rackPage(), this.totalRackPages());
    const start = (safePage - 1) * 24;
    return this.filteredRooms().slice(start, start + 24);
  });

  filteredBookings = computed(() => {
    const term = this.bookingSearchTerm().toLowerCase().trim();
    const bookings = this.recentBookings();
    if (!term) return bookings;
    return bookings.filter(b =>
      (b.booking_id && b.booking_id.toLowerCase().includes(term)) ||
      (b.guest_name && b.guest_name.toLowerCase().includes(term)) ||
      (b.room_number && b.room_number.includes(term))
    );
  });

  occupiedPercent = computed(() => {
    const total = this.roomOverview().length;
    if (!total) return 0;
    const occupied = this.roomOverview().filter(r => r.status === 'occupied').length;
    return Math.round((occupied / total) * 100);
  });

  vacantPercent = computed(() => {
    const total = this.roomOverview().length;
    if (!total) return 0;
    const vacant = this.roomOverview().filter(r => r.status === 'vacant').length;
    return Math.round((vacant / total) * 100);
  });

  maintenancePercent = computed(() => {
    const total = this.roomOverview().length;
    if (!total) return 0;
    const maint = this.roomOverview().filter(r => r.status === 'maintenance').length;
    return Math.round((maint / total) * 100);
  });

  statsCards = computed(() => {
    const s = this.stats();
    if (!s) return [];
    return [
      {
        label: 'Total Rooms',
        value: s.totalRooms,
        icon: 'bi-door-open-fill',
        bgColor: '#e0e7ff',
        iconColor: '#4361ee',
        badge: `${s.activeRooms} Active`,
        badgeClass: 'badge-soft-primary'
      },
      {
        label: 'Occupancy Rate',
        value: (s.occupancyRate || 0).toFixed(0) + '%',
        icon: 'bi-pie-chart-fill',
        bgColor: '#fef3c7',
        iconColor: '#212529',
        badge: `${s.occupiedRooms}/${s.activeRooms || 0} Rooms`,
        badgeClass: 'badge-soft-warning'
      },
      {
        label: "Today's Check-ins",
        value: s.todayCheckIns,
        icon: 'bi-box-arrow-in-right',
        bgColor: '#ecfeff',
        iconColor: '#0891b2',
        badge: 'Arrivals',
        badgeClass: 'badge-soft-primary'
      },
      {
        label: 'Total Revenue',
        value: '₹' + (s.totalRevenue || 0).toLocaleString(),
        icon: 'bi-currency-rupee',
        bgColor: '#d1fae5',
        iconColor: '#059669',
        badge: 'Earnings',
        badgeClass: 'badge-soft-success'
      }
    ];
  });

  constructor(
    private dashboardService: DashboardService,
    private roomService: RoomService,
    private guestService: GuestService,
    private bookingService: BookingService,
    private notification: NotificationService,
    private fb: FormBuilder,
    private router: Router
  ) {
    this.walkInForm = this.fb.group({
      discount: [null],
      full_name: ['', Validators.required],
      phone: ['', [Validators.required, Validators.pattern(/^\d{10}$/)]],
      aadhar_number: ['', [Validators.required, Validators.pattern(/^\d{12}$/)]],
      room_id: ['', Validators.required],
      nights: [1, [Validators.required, Validators.min(1)]],
      total_amount: [0]
    });
  }

  ngOnInit() {
    this.loadDashboard();
  }

  dayBookRevision = 0;

  loadDashboard() {
    this.dayBookRevision++;
    this.dashboardService.getStats().subscribe({
      next: (stats) => this.stats.set(stats),
      error: () => this.stats.set({ totalRooms: 0, activeRooms: 0, occupiedRooms: 0, vacantRooms: 0, maintenanceRooms: 0, todayCheckIns: 0, todayCheckOuts: 0, totalGuests: 0, totalRevenue: 0, occupancyRate: 0 })
    });

    this.dashboardService.getRoomOverview().subscribe({
      next: (rooms) => {
        this.roomOverview.set(rooms);
        this.vacantRoomsList = rooms.filter(r => r.status === 'vacant' && r.is_active === 1);
        if (!this.hasInitFloorDefault) {
          this.hasInitFloorDefault = true;
          if (rooms.length > 30 && rooms[0]?.floor) {
            this.selectedRackFloor.set(String(rooms[0].floor));
          }
        }
      },
      error: () => {
        this.roomOverview.set([]);
        this.vacantRoomsList = [];
      }
    });

    this.dashboardService.getRecentBookings().subscribe({
      next: (bookings) => this.recentBookings.set(bookings),
      error: () => this.recentBookings.set([])
    });
  }

  setRoomFilter(filter: 'all' | 'vacant' | 'occupied' | 'maintenance') {
    this.roomFilter.set(filter);
    this.rackPage.set(1);
  }

  selectRackFloor(fl: string) {
    this.selectedRackFloor.set(fl || '');
    this.rackPage.set(1);
  }

  onRackSearch(term: string) {
    this.roomSearchTerm.set(term || '');
    this.rackPage.set(1);
  }

  setRackPage(page: number) {
    this.rackPage.set(Math.max(1, Math.min(this.totalRackPages(), page)));
  }

  countByStatus(status: string): number {
    return this.roomOverview().filter(r => r.status === status).length;
  }

  getRoomBorderClass(room: RoomOverview): string {
    if (!room.is_active) return 'border-secondary-subtle bg-light';
    switch (room.status) {
      case 'occupied': return 'border-danger-subtle bg-danger-subtle bg-opacity-10';
      case 'maintenance': return 'room-maintenance-card';
      default: return 'border-success-subtle bg-success-subtle bg-opacity-10';
    }
  }

  getRoomStatusBadge(room: RoomOverview): string {
    if (!room.is_active) return 'badge-soft-secondary';
    switch (room.status) {
      case 'occupied': return 'badge-soft-danger';
      case 'maintenance': return 'badge-soft-warning';
      default: return 'badge-soft-success';
    }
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

  getInitials(name: string): string {
    return name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase();
  }

  openRoomModal(room: RoomOverview) {
    this.selectedRoomModal.set(room);
    this.showMaintenanceScheduler.set(false);
  }

  startMaintenanceScheduler() {
    this.showMaintenanceScheduler.set(true);
    this.maintenanceReason = 'General Room Servicing';
    const fourHoursLater = new Date(Date.now() + 4 * 3600000);
    this.maintenanceReadyBy = fourHoursLater.toISOString().slice(0, 16);
    this.maintenanceCost = 500;
  }

  confirmMaintenance(room: RoomOverview) {
    if (!this.maintenanceReason) {
      this.notification.error('Please enter a maintenance reason');
      return;
    }
    this.roomService.updateStatus(room.id, 'maintenance', {
      maintenance_reason: this.maintenanceReason,
      maintenance_ready_by: this.maintenanceReadyBy,
      maintenance_cost: this.maintenanceCost
    }).subscribe({
      next: () => {
        this.notification.success(`Room ${room.room_number} scheduled for maintenance!`);
        this.selectedRoomModal.set(null);
        this.showMaintenanceScheduler.set(false);
        this.loadDashboard();
      },
      error: () => this.notification.error('Failed to set room to maintenance')
    });
  }

  updateRoomStatus(room: RoomOverview, newStatus: string) {
    this.roomService.updateStatus(room.id, newStatus).subscribe({
      next: () => {
        this.notification.success(`Room ${room.room_number} status updated to ${newStatus}`);
        this.selectedRoomModal.set(null);
        this.loadDashboard();
      },
      error: () => this.notification.error('Failed to update room status')
    });
  }

  goToNewBooking(room: RoomOverview) {
    this.selectedRoomModal.set(null);
    this.router.navigate(['/bookings']);
  }

  openQuickWalkInModal() {
    this.walkInForm.reset({ nights: 1, total_amount: 0 });
    this.showWalkInModal.set(true);
  }

  onWalkInRoomChange() {
    this.calcWalkInTotal();
  }

  calcWalkInTotal() {
    const roomId = +this.walkInForm.get('room_id')?.value;
    const nights = +this.walkInForm.get('nights')?.value || 1;
    const room = this.vacantRoomsList.find(r => r.id === roomId);
    if (room && room.price_per_night) {
      this.walkInForm.patchValue({ total_amount: nights * room.price_per_night });
    }
  }

  submitWalkIn() {
    if (this.walkInForm.invalid) return;
    const val = this.walkInForm.value;

    this.guestService.createGuest({
      full_name: val.full_name,
      phone: val.phone,
      aadhar_number: val.aadhar_number,
      nationality: 'Indian'
    }).subscribe({
      next: (guest) => {
        this.createWalkInBooking(guest.id!, val);
      },
      error: (err) => {
        if (err.status === 409) {
          this.guestService.searchGuests(val.aadhar_number).subscribe({
            next: (res) => {
              if (res.length > 0) {
                this.createWalkInBooking(res[0].id!, val);
              } else {
                this.notification.error('Guest with this Aadhar already exists.');
              }
            }
          });
        } else {
          this.notification.error('Failed to register walk-in guest.');
        }
      }
    });
  }

  private createWalkInBooking(guestId: number, val: any) {
    const today = new Date().toISOString().slice(0, 10);
    const checkoutDate = new Date(Date.now() + val.nights * 86400000).toISOString().slice(0, 10);

    this.bookingService.createBooking({
      discount: val.discount,
      guest_id: guestId,
      room_id: +val.room_id,
      check_in_date: today,
      check_out_date: checkoutDate,
      num_guests: 1,
      total_amount: val.total_amount,
      advance_paid: val.total_amount,
      status: 'checked_in',
      check_in_now: true,
      purpose_of_visit: 'Walk-in'
    }).subscribe({
      next: () => {
        this.notification.success('Express Walk-In Check-In completed!');
        this.showWalkInModal.set(false);
        this.loadDashboard();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to complete check-in')
    });
  }

  exportRecentBookingsCSV() {
    const bookings = this.recentBookings();
    if (!bookings.length) {
      this.notification.error('No bookings to export.');
      return;
    }
    const headers = ['Booking ID', 'Guest Name', 'Phone', 'Room', 'Check-In', 'Check-Out', 'Status', 'Amount'];
    const rows = bookings.map(b => [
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
    link.setAttribute('download', `bookings_export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.notification.success('Bookings exported to CSV');
  }
}
