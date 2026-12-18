import { Component, OnInit, signal, computed } from '@angular/core';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { RoomService } from '../../services/room.service';
import { SettingsService } from '../../services/settings.service';
import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notification.service';
import { Room, FloorConfig, ROOM_TYPES, ROOM_STATUSES, AMENITIES_LIST } from '../../models/room.model';
import { RoomTypeConfig, AmenityConfig } from '../../models/user.model';

@Component({
  selector: 'app-room-list',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, CurrencyPipe, DatePipe, RouterModule],
  template: `
    <div class="container-fluid px-0">
      <!-- Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-3">
        <div>
          <h2 class="fw-bold mb-1 text-dark tracking-tight">Room Management</h2>
          <p class="text-muted mb-0 small">Configure lodge rooms, pricing, amenities, and live availability across {{ rooms().length }} rooms.</p>
        </div>
        <div class="d-flex flex-wrap align-items-center gap-2">
          <!-- View switcher -->
          <div class="btn-group btn-group-sm border rounded-2 p-1 bg-white shadow-sm">
            <button class="btn btn-sm rounded" [class.btn-primary]="viewMode() === 'rack'" [class.text-white]="viewMode() === 'rack'" (click)="setViewMode('rack')">
              <i class="bi bi-grid-3x3-gap-fill me-1"></i>Compact Rack
            </button>
            <button class="btn btn-sm rounded" [class.btn-primary]="viewMode() === 'grid'" [class.text-white]="viewMode() === 'grid'" (click)="setViewMode('grid')">
              <i class="bi bi-grid-fill me-1"></i>Detailed Cards
            </button>
            <button class="btn btn-sm rounded" [class.btn-primary]="viewMode() === 'table'" [class.text-white]="viewMode() === 'table'" (click)="setViewMode('table')">
              <i class="bi bi-table me-1"></i>Table
            </button>
          </div>
          @if (authService.isAdmin()) {
            <button class="btn btn-outline-primary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="openRoomInfoModal('booked')">
              <i class="bi bi-printer-fill"></i> Room Info &amp; PDF
            </button>
            <button class="btn btn-outline-dark btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="openFloorsModal()">
              <i class="bi bi-layers-fill"></i> Manage Floors ({{ floorsList().length }})
            </button>
            <button class="btn btn-primary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="openAddModal()">
              <i class="bi bi-plus-lg"></i> Add New Room
            </button>
          }
        </div>
      </div>

      <!-- Clickable Inventory Summary Badges (Opens Info & PDF Print Report) -->
      <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
        <button type="button"
                class="btn btn-sm bg-white text-dark border px-3 py-1 shadow-sm rounded-3 fw-semibold"
                (click)="openRoomInfoModal('all')" title="View all rooms & print PDF">
          Total: <strong>{{ rooms().length }}</strong>
          <i class="bi bi-info-circle ms-1 text-primary"></i>
        </button>
        <button type="button"
                class="btn btn-sm badge-soft-success border px-3 py-1 rounded-3 fw-semibold"
                (click)="openRoomInfoModal('available')" title="View Available rooms info & print PDF">
          Available: <strong>{{ availableRoomsList().length }}</strong>
          <i class="bi bi-file-earmark-pdf ms-1"></i>
        </button>
        <button type="button"
                class="btn btn-sm badge-soft-danger border px-3 py-1 rounded-3 fw-semibold"
                (click)="openRoomInfoModal('booked')" title="View Booked & Occupied rooms info & print PDF">
          Booked / Occupied: <strong>{{ bookedRoomsList().length }}</strong>
          @if (countByStatus('occupied') !== bookedRoomsList().length) {
            <span class="opacity-75 ms-1">({{ countByStatus('occupied') }} In)</span>
          }
          <i class="bi bi-file-earmark-pdf ms-1"></i>
        </button>
        <button type="button"
                class="btn btn-sm badge-soft-warning border px-3 py-1 rounded-3 fw-semibold"
                (click)="openRoomInfoModal('maintenance')" title="View Maintenance rooms info & print PDF">
          Maintenance: <strong>{{ maintenanceRoomsList().length }}</strong>
          <i class="bi bi-file-earmark-pdf ms-1"></i>
        </button>
      </div>

      <!-- Filters Toolbar -->
      <div class="card border-0 shadow-sm mb-3">
        <div class="card-body p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-bold text-muted mb-1">Search Room #</label>
              <div class="input-group input-group-sm">
                <span class="input-group-text bg-light"><i class="bi bi-search"></i></span>
                <input type="text" class="form-control" placeholder="e.g. 101, 524, 1005..."
                       [ngModel]="searchRoomTerm()" (ngModelChange)="onRoomSearch($event)">
              </div>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-bold text-muted mb-1">Room Type</label>
              <select class="form-select form-select-sm" [(ngModel)]="filters.room_type" (change)="loadRooms()">
                <option value="">All Room Types</option>
                @for (t of roomTypes; track t) {
                  <option [value]="t">{{ t }}</option>
                }
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-bold text-muted mb-1">Status</label>
              <select class="form-select form-select-sm" [(ngModel)]="filters.status" (change)="loadRooms()">
                <option value="">All Statuses</option>
                @for (s of roomStatuses; track s) {
                  <option [value]="s">{{ s | titlecase }}</option>
                }
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-bold text-muted mb-1">Floor</label>
              <select class="form-select form-select-sm" [ngModel]="selectedFloorFilter()" (ngModelChange)="selectFloorTab($event)">
                <option value="">All Floors</option>
                @for (f of availableFloors(); track f) {
                  <option [value]="f">Floor {{ f }}</option>
                }
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-bold text-muted mb-1">Active State</label>
              <select class="form-select form-select-sm" [(ngModel)]="filters.is_active" (change)="loadRooms()">
                <option value="">All</option>
                <option value="1">Active Only</option>
                <option value="0">Inactive</option>
              </select>
            </div>
            <div class="col-md-1">
              <button type="button" class="btn btn-sm btn-outline-secondary w-100" (click)="resetAllFilters()">Reset</button>
            </div>
          </div>

          <!-- Dynamic Floor Selector Tabs (Includes Empty Configured Floors & Inline Floor Controls) -->
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 pt-3 border-top">
            <div class="d-flex flex-wrap gap-1 align-items-center">
              <button type="button" class="btn btn-sm rounded-pill px-3"
                      [class.btn-dark]="selectedFloorFilter() === ''"
                      [class.btn-outline-secondary]="selectedFloorFilter() !== ''"
                      (click)="selectFloorTab('')">
                All Floors ({{ rooms().length }})
              </button>
              @for (fl of availableFloors(); track fl) {
                <button type="button" class="btn btn-sm rounded-pill px-3"
                        [class.btn-primary]="selectedFloorFilter() === fl"
                        [class.btn-outline-secondary]="selectedFloorFilter() !== fl"
                        [class.opacity-75]="!isFloorActive(fl)"
                        (click)="selectFloorTab(fl)">
                  F{{ fl }} <span class="opacity-75">({{ floorRoomCount(fl) }})</span>
                  @if (!isFloorActive(fl)) {
                    <span class="badge bg-warning text-dark ms-1" style="font-size: 0.6rem;">Off</span>
                  }
                </button>
              }
              @if (authService.isAdmin()) {
                <button type="button" class="btn btn-sm btn-outline-success rounded-pill px-3 fw-semibold"
                        (click)="openFloorsModal()" title="Add a new floor">
                  <i class="bi bi-plus-lg me-1"></i>Add Floor
                </button>
              }
            </div>

            @if (authService.isAdmin() && selectedFloorConfig(); as selFl) {
              <div class="d-flex align-items-center gap-1">
                <span class="small text-muted fw-semibold me-1">{{ selFl.floor_name }}:</span>
                <button type="button" class="btn btn-xs btn-outline-secondary"
                        (click)="toggleFloorActiveState(selFl)"
                        [title]="selFl.is_active ? 'Deactivate Floor on Guest Portal' : 'Activate Floor on Guest Portal'">
                  <i class="bi" [ngClass]="selFl.is_active ? 'bi-toggle-on text-success' : 'bi-toggle-off text-muted'"></i>
                  {{ selFl.is_active ? 'Active' : 'Inactive' }}
                </button>
                <button type="button" class="btn btn-xs btn-outline-danger"
                        (click)="deleteFloorRecord(selFl)"
                        title="Move Floor & its rooms to Recycle Bin">
                  <i class="bi bi-trash me-1"></i>Delete F{{ selFl.floor_number }}
                </button>
              </div>
            }
          </div>
        </div>
      </div>

      <!-- Pagination Info & Top Controls -->
      @if (filteredRooms().length > 0) {
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2 small text-muted">
          <span>
            Showing <strong>{{ pageRangeStart() }}–{{ pageRangeEnd() }}</strong> of <strong>{{ filteredRooms().length }}</strong> matching rooms
            @if (selectedFloorFilter()) { on Floor {{ selectedFloorFilter() }} }
          </span>
          @if (totalPages() > 1) {
            <div class="btn-group btn-group-sm">
              <button type="button" class="btn btn-outline-secondary" [disabled]="currentPage() <= 1" (click)="goToPage(currentPage() - 1)">
                <i class="bi bi-chevron-left"></i> Prev
              </button>
              <span class="btn btn-light border disabled fw-bold text-dark">
                Page {{ currentPage() }} / {{ totalPages() }}
              </span>
              <button type="button" class="btn btn-outline-secondary" [disabled]="currentPage() >= totalPages()" (click)="goToPage(currentPage() + 1)">
                Next <i class="bi bi-chevron-right"></i>
              </button>
            </div>
          }
        </div>
      }

      <!-- COMPACT RACK VIEW (Optimized for 500+ Rooms: 50 Rooms per Screen) -->
      @if (viewMode() === 'rack') {
        <div class="row g-2 mb-4">
          @for (room of pagedRooms(); track room.id) {
            <div class="col-6 col-sm-4 col-md-3 col-lg-2">
              <div class="card h-100 shadow-sm border p-2 d-flex flex-column"
                   [class.border-success-subtle]="room.status === 'vacant'"
                   [class.bg-danger-subtle]="room.status === 'occupied'"
                   [class.border-danger]="room.status === 'occupied'"
                   [class.bg-warning-subtle]="room.status === 'maintenance'"
                   [class.border-warning]="room.status === 'maintenance'"
                   [class.opacity-50]="room.is_active === 0">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <span class="fw-bolder fs-5 text-dark">{{ room.room_number }}</span>
                  <span class="badge" style="font-size: 0.65rem;" [ngClass]="getStatusBadge(room.status || 'vacant')">
                    {{ (room.status || 'vacant') | titlecase }}
                  </span>
                </div>
                <div class="text-muted text-truncate" style="font-size: 0.72rem;">
                  Fl.{{ room.floor }} • {{ room.is_ac ? 'AC' : 'Non-AC' }} • {{ room.max_occupancy }}P
                </div>
                <div class="fw-bold text-primary small mt-1">
                  {{ room.price_per_night | currency:'INR':'symbol':'1.0-0' }}<span class="fw-normal text-muted">/N</span>
                </div>
                @if (room.booked_ranges && room.booked_ranges.length > 0) {
                  <div class="text-danger fw-semibold text-truncate mt-1" style="font-size: 0.68rem;" [title]="room.booked_ranges[0].check_in_date + ' to ' + room.booked_ranges[0].check_out_date">
                    <i class="bi bi-calendar-x me-1"></i>{{ room.booked_ranges[0].check_in_date | date:'dd MMM' }}
                  </div>
                }
                <div class="mt-auto pt-2 d-flex justify-content-between align-items-center gap-1">
                  <select class="form-select form-select-sm py-0 px-1" style="font-size: 0.7rem;"
                          [value]="room.status" [disabled]="!authService.isAdmin()" (change)="changeStatus(room, $event)">
                    @for (s of roomStatuses; track s) {
                      <option [value]="s">{{ s | titlecase }}</option>
                    }
                  </select>
                  <button type="button" class="btn btn-xs btn-outline-info py-0 px-1" (click)="openRoomQuickInfo(room)" title="Room Info">
                    <i class="bi bi-info-circle"></i>
                  </button>
                  @if (authService.isAdmin()) {
                    <button class="btn btn-xs btn-outline-primary py-0 px-1" (click)="openEditModal(room)" title="Edit Room">
                      <i class="bi bi-pencil"></i>
                    </button>
                  }
                </div>
              </div>
            </div>
          } @empty {
            <div class="col-12 text-center py-5 text-muted">
              <i class="bi bi-door-closed fs-1 opacity-25 d-block mb-2"></i>
              No rooms match your filter criteria.
            </div>
          }
        </div>
      }

      <!-- GRID VIEW (Paginated 24 per page) -->
      @if (viewMode() === 'grid') {
        <div class="row g-3 mb-4">
          @for (room of pagedRooms(); track room.id) {
            <div class="col-xl-3 col-lg-4 col-md-6">
              <div class="card h-100 shadow-sm border-0 position-relative">
                <div class="card-body p-3 d-flex flex-column">
                  <div class="d-flex justify-content-between align-items-start mb-2">
                    <span class="badge" [ngClass]="getStatusBadge(room.status || 'vacant')">
                      {{ (room.status || 'vacant') | titlecase }}
                    </span>
                    <div class="form-check form-switch mb-0" title="Toggle active status">
                      <input class="form-check-input" type="checkbox" role="switch"
                             [checked]="room.is_active === 1"
                             [disabled]="!authService.isAdmin()"
                             (change)="toggleActive(room)">
                    </div>
                  </div>

                  <div class="d-flex align-items-baseline gap-2 mb-1">
                    <h4 class="fw-bold mb-0 text-dark">Room {{ room.room_number }}</h4>
                    <span class="badge bg-light text-secondary border">Floor {{ room.floor }}</span>
                  </div>
                  <div class="text-muted small fw-medium mb-2">{{ room.room_type }} • Max {{ room.max_occupancy }} Guests</div>

                  <div class="fw-bolder fs-5 text-primary mb-3">
                    {{ room.price_per_night | currency:'INR':'symbol':'1.0-0' }}
                    <span class="text-muted fs-6 fw-normal">/night</span>
                  </div>

                  <!-- Maintenance details if active -->
                  @if (room.status === 'maintenance') {
                    <div class="alert alert-warning py-1 px-2 mb-2 small text-dark d-flex align-items-center justify-content-between">
                      <span class="text-truncate small fw-bold" [title]="room.maintenance_reason || 'Maintenance'"><i class="bi bi-tools me-1"></i>{{ room.maintenance_reason || 'Under Repair' }}</span>
                      @if (room.maintenance_ready_by) {
                        <span class="badge bg-white text-dark border ms-1">{{ room.maintenance_ready_by | date:'shortTime' }}</span>
                      }
                    </div>
                  }

                  <!-- Active / Upcoming Booked Dates -->
                  @if (room.booked_ranges && room.booked_ranges.length > 0) {
                    <div class="alert alert-danger py-2 px-2 mb-2 small border-danger-subtle">
                      <div class="fw-bold text-danger d-flex align-items-center gap-1" style="font-size: 0.76rem;">
                        <i class="bi bi-calendar-check-fill"></i>
                        <span>Already Booked:</span>
                      </div>
                      @for (br of room.booked_ranges.slice(0, 2); track br.check_in_date + br.check_out_date) {
                        <div class="fw-semibold text-dark mt-1" style="font-size: 0.76rem;">
                          {{ br.check_in_date | date:'mediumDate' }} &rarr; {{ br.check_out_date | date:'mediumDate' }}
                          @if (br.guest_name) {
                            <span class="text-muted">({{ br.guest_name }})</span>
                          }
                        </div>
                      }
                      <div class="text-muted mt-1" style="font-size: 0.7rem;">
                        Choose dates outside this range for another booking.
                      </div>
                    </div>
                  }

                  <!-- Amenities chips -->
                  <div class="d-flex flex-wrap gap-1 mb-3">
                    @for (a of getRoomAmenities(room); track a) {
                      <span class="badge bg-light text-dark border small">
                        <i class="bi me-1" [ngClass]="getAmenityIcon(a)"></i>{{ a }}
                      </span>
                    }
                  </div>

                  <div class="mt-auto pt-3 border-top d-flex justify-content-between align-items-center">
                    <select class="form-select form-select-sm w-auto py-1"
                            [value]="room.status"
                            [disabled]="!authService.isAdmin()"
                            (change)="changeStatus(room, $event)">
                      @for (s of roomStatuses; track s) {
                        <option [value]="s">{{ s | titlecase }}</option>
                      }
                    </select>

                    @if (authService.isAdmin()) {
                      <div class="d-flex gap-1">
                        <button class="btn btn-sm btn-outline-primary" (click)="openEditModal(room)">
                          <i class="bi bi-pencil-square me-1"></i>Edit
                        </button>
                        <button class="btn btn-sm btn-outline-danger" (click)="deleteRoom(room)" title="Move to Recycle Bin">
                          <i class="bi bi-trash"></i>
                        </button>
                      </div>
                    } @else {
                      <span class="badge bg-light text-muted border px-2 py-1">View Only</span>
                    }
                  </div>
                </div>
              </div>
            </div>
          } @empty {
            <div class="col-12 text-center py-5 text-muted">
              <i class="bi bi-door-closed fs-1 opacity-25 d-block mb-2"></i>
              No rooms match your filter criteria.
            </div>
          }
        </div>
      }

      <!-- TABLE VIEW -->
      @if (viewMode() === 'table') {
        <div class="card border-0 shadow-sm">
          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>Room #</th>
                    <th>Type</th>
                    <th>Floor</th>
                    <th>Price/Night</th>
                    <th>Max Guests</th>
                    <th>Amenities</th>
                    <th>Status</th>
                    <th>Active</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (room of pagedRooms(); track room.id) {
                    <tr>
                      <td class="fw-bold text-dark">Room {{ room.room_number }}</td>
                      <td><span class="badge bg-light text-dark border">{{ room.room_type }}</span></td>
                      <td>Floor {{ room.floor }}</td>
                      <td class="fw-bold text-primary">{{ room.price_per_night | currency:'INR':'symbol':'1.0-0' }}</td>
                      <td>{{ room.max_occupancy }} person(s)</td>
                      <td>
                        <div class="d-flex flex-wrap gap-1">
                          @for (a of getRoomAmenities(room).slice(0, 3); track a) {
                            <span class="badge bg-light text-secondary border small">
                              {{ a }}
                            </span>
                          }
                          @if (getRoomAmenities(room).length > 3) {
                            <span class="badge bg-light text-secondary border small">
                              +{{ getRoomAmenities(room).length - 3 }}
                            </span>
                          }
                        </div>
                      </td>
                      <td>
                        <select class="form-select form-select-sm" style="width: 130px;"
                                [value]="room.status"
                                [disabled]="!authService.isAdmin()"
                                (change)="changeStatus(room, $event)">
                          @for (s of roomStatuses; track s) {
                            <option [value]="s">{{ s | titlecase }}</option>
                          }
                        </select>
                      </td>
                      <td>
                        <div class="form-check form-switch">
                          <input class="form-check-input" type="checkbox" role="switch"
                                 [checked]="room.is_active === 1"
                                 [disabled]="!authService.isAdmin()"
                                 (change)="toggleActive(room)">
                        </div>
                      </td>
                      <td>
                        @if (authService.isAdmin()) {
                          <button class="btn btn-sm btn-outline-primary me-1" (click)="openEditModal(room)" title="Edit">
                            <i class="bi bi-pencil"></i>
                          </button>
                          <button class="btn btn-sm btn-outline-danger" (click)="deleteRoom(room)" title="Move to Recycle Bin">
                            <i class="bi bi-trash"></i>
                          </button>
                        } @else {
                          <span class="badge bg-light text-muted border">View Only</span>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="9" class="text-center text-muted py-5">No rooms found</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }

      <!-- Bottom Pagination Bar -->
      @if (totalPages() > 1) {
        <div class="d-flex justify-content-center align-items-center gap-2 mt-3 mb-4">
          <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="currentPage() <= 1" (click)="goToPage(currentPage() - 1)">
            <i class="bi bi-chevron-left"></i> Previous
          </button>
          <span class="small fw-semibold text-dark px-3">
            Page {{ currentPage() }} of {{ totalPages() }} ({{ filteredRooms().length }} Rooms)
          </span>
          <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="currentPage() >= totalPages()" (click)="goToPage(currentPage() + 1)">
            Next <i class="bi bi-chevron-right"></i>
          </button>
        </div>
      }
    </div>

    <!-- Room Modal -->
    @if (showModal()) {
      <div class="modal fade show" style="display: block;" tabindex="-1">
        <div class="modal-dialog modal-lg modal-dialog-centered">
          <div class="modal-content shadow-lg">
            <div class="modal-header">
              <h5 class="modal-title fw-bold">
                <i class="bi bi-door-open me-2 text-primary"></i>{{ editingRoom ? 'Edit Room #' + editingRoom.room_number : 'Add New Room' }}
              </h5>
              <button type="button" class="btn-close" (click)="closeModal()"></button>
            </div>
            <form [formGroup]="roomForm" (ngSubmit)="saveRoom()">
              <div class="modal-body">
                <div class="row g-3">
                  <div class="col-md-6">
                    <label class="form-label">Room Number *</label>
                    <input type="text" class="form-control" formControlName="room_number" placeholder="e.g. 101, 201">
                  </div>
                  <div class="col-md-6">
                    <div class="d-flex justify-content-between align-items-center mb-1">
                      <label class="form-label mb-0">Room Type *</label>
                      <a routerLink="/settings" class="text-primary small text-decoration-none fw-semibold">
                        <i class="bi bi-gear-fill me-1"></i>Manage in Settings
                      </a>
                    </div>
                    <select class="form-select" formControlName="room_type" (change)="onRoomTypeChange()">
                      <option value="">Select type</option>
                      @for (t of roomTypeConfigs(); track t.name) {
                        <option [value]="t.name">{{ t.name }} (AC: ₹{{ t.preset_ac_price | number }} / Non-AC: ₹{{ t.preset_non_ac_price | number }})</option>
                      }
                      @if (roomTypeConfigs().length === 0) {
                        @for (t of roomTypes; track t) {
                          <option [value]="t">{{ t }}</option>
                        }
                      }
                    </select>
                    @if (getSelectedRoomTypeConfig()) {
                      <div class="small text-muted mt-1 d-flex justify-content-between align-items-center">
                        <span>
                          <i class="bi bi-tag-fill text-warning me-1"></i>Preset:
                          <strong class="text-primary">₹{{ (selectedAmenities.includes('AC') ? getSelectedRoomTypeConfig()?.preset_ac_price : getSelectedRoomTypeConfig()?.preset_non_ac_price) | number }}</strong>
                          ({{ selectedAmenities.includes('AC') ? 'AC' : 'Non-AC' }})
                        </span>
                        <button type="button" class="btn btn-link btn-xs p-0 text-decoration-none fw-bold" (click)="applyPresetPrice()">
                          [Apply Preset]
                        </button>
                      </div>
                    }
                  </div>
                  <div class="col-md-4">
                    <div class="d-flex justify-content-between align-items-center mb-1">
                      <label class="form-label mb-0">Floor *</label>
                      @if (authService.isAdmin()) {
                        <button type="button" class="btn btn-link btn-xs p-0 text-decoration-none fw-semibold" (click)="closeModal(); openFloorsModal()">
                          + Manage Floors
                        </button>
                      }
                    </div>
                    @if (floorsList().length > 0) {
                      <select class="form-select" formControlName="floor">
                        @for (fl of floorsList(); track fl.id) {
                          <option [ngValue]="fl.floor_number">
                            Floor {{ fl.floor_number }} — {{ fl.floor_name }} ({{ fl.total_rooms || 0 }} rooms)
                          </option>
                        }
                      </select>
                    } @else {
                      <input type="number" class="form-control" formControlName="floor" min="1">
                    }
                  </div>
                  <div class="col-md-4">
                    <label class="form-label">Price per Night (₹) *</label>
                    <input type="number" class="form-control" formControlName="price_per_night" min="0">
                  </div>
                  <div class="col-md-4">
                    <label class="form-label">Max Occupancy</label>
                    <input type="number" class="form-control" formControlName="max_occupancy" min="1">
                  </div>
                  <div class="col-12">
                    <label class="form-label">Included Amenities</label>
                    <div class="p-3 bg-light rounded-3 border">
                      <div class="d-flex flex-wrap gap-2 mb-2">
                        @for (amenity of availableAmenityNames(); track amenity; let i = $index) {
                          <div class="form-check form-check-inline">
                            <input class="form-check-input" type="checkbox"
                                   [id]="'amenity-' + i"
                                   [checked]="selectedAmenities.includes(amenity)"
                                   (change)="toggleAmenity(amenity)">
                            <label class="form-check-label small fw-medium" [for]="'amenity-' + i">
                              <i class="bi me-1 text-primary" [ngClass]="getAmenityIcon(amenity)"></i>{{ amenity }}
                            </label>
                          </div>
                        }
                      </div>
                      @if (authService.isAdmin()) {
                        <div class="input-group input-group-sm pt-2 border-top">
                          <input type="text" class="form-control" [(ngModel)]="newRoomAmenityText" [ngModelOptions]="{standalone: true}"
                                 placeholder="Add custom amenity (e.g. Sea View, Geyser, Breakfast)..."
                                 (keyup.enter)="$event.preventDefault(); addCustomAmenityInRoomModal()">
                          <button type="button" class="btn btn-outline-primary fw-semibold" (click)="addCustomAmenityInRoomModal()">
                            <i class="bi bi-plus-lg me-1"></i>Add Custom Amenity
                          </button>
                        </div>
                      }
                    </div>
                  </div>
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-light" (click)="closeModal()">Cancel</button>
                <button type="submit" class="btn btn-primary" [disabled]="roomForm.invalid">
                  {{ editingRoom ? 'Save Changes' : 'Create Room' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show"></div>
    }

    <!-- Add & Manage Floors Modal (Zero-Loss Soft Delete Logic) -->
    @if (showFloorsModal()) {
      <div class="modal fade show" style="display: block;" tabindex="-1">
        <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content shadow-lg border-0 rounded-4">
            <div class="modal-header bg-dark text-white">
              <div>
                <h5 class="modal-title fw-bold mb-0">
                  <i class="bi bi-layers-fill text-warning me-2"></i>Floor Management (Add, Deactivate &amp; Soft-Delete)
                </h5>
                <small class="text-white-50">Zero-loss policy: deleted floors &amp; their non-booked rooms move safely to Recycle Bin and can be restored anytime.</small>
              </div>
              <button type="button" class="btn-close btn-close-white" (click)="showFloorsModal.set(false)"></button>
            </div>

            <div class="modal-body p-4">
              <!-- Create New Floor Card -->
              <div class="card bg-light border rounded-3 mb-4">
                <div class="card-body p-3">
                  <h6 class="fw-bold text-dark mb-3">
                    <i class="bi bi-plus-circle-fill text-success me-1"></i>Add New Floor
                  </h6>
                  <div class="row g-2 align-items-end">
                    <div class="col-md-2">
                      <label class="form-label small fw-bold text-muted mb-1">Floor # *</label>
                      <input type="number" class="form-control form-control-sm fw-bold"
                             min="1" max="99" [(ngModel)]="newFloorNumber"
                             (ngModelChange)="onNewFloorNumberChange($event)">
                    </div>
                    <div class="col-md-3">
                      <label class="form-label small fw-bold text-muted mb-1">Floor Label / Name *</label>
                      <input type="text" class="form-control form-control-sm"
                             [(ngModel)]="newFloorName" placeholder="e.g. Floor 11 - Executive">
                    </div>
                    <div class="col-md-2">
                      <label class="form-label small fw-bold text-muted mb-1">Starter Rooms</label>
                      <select class="form-select form-select-sm" [(ngModel)]="newFloorRoomsCount">
                        <option [ngValue]="0">0 (Empty Floor)</option>
                        <option [ngValue]="5">5 Rooms ({{ (newFloorNumber || 1) * 100 + 1 }}–{{ (newFloorNumber || 1) * 100 + 5 }})</option>
                        <option [ngValue]="10">10 Rooms ({{ (newFloorNumber || 1) * 100 + 1 }}–{{ (newFloorNumber || 1) * 100 + 10 }})</option>
                        <option [ngValue]="25">25 Rooms ({{ (newFloorNumber || 1) * 100 + 1 }}–{{ (newFloorNumber || 1) * 100 + 25 }})</option>
                        <option [ngValue]="50">50 Rooms ({{ (newFloorNumber || 1) * 100 + 1 }}–{{ (newFloorNumber || 1) * 100 + 50 }})</option>
                      </select>
                    </div>
                    <div class="col-md-2">
                      <label class="form-label small fw-bold text-muted mb-1">Room Type</label>
                      <select class="form-select form-select-sm" [(ngModel)]="newFloorRoomType" [disabled]="!newFloorRoomsCount">
                        @for (t of roomTypes; track t) {
                          <option [value]="t">{{ t }}</option>
                        }
                      </select>
                    </div>
                    <div class="col-md-1">
                      <label class="form-label small fw-bold text-muted mb-1">AC</label>
                      <select class="form-select form-select-sm" [(ngModel)]="newFloorIsAc" [disabled]="!newFloorRoomsCount">
                        <option [ngValue]="true">AC</option>
                        <option [ngValue]="false">Non-AC</option>
                      </select>
                    </div>
                    <div class="col-md-2">
                      <button type="button" class="btn btn-sm btn-success w-100 fw-bold"
                              [disabled]="isSavingFloor() || !newFloorNumber || newFloorNumber < 1"
                              (click)="createNewFloor()">
                        <i class="bi bi-plus-lg me-1"></i>{{ isSavingFloor() ? 'Saving...' : 'Create Floor' }}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Active Floors Table -->
              <div class="table-responsive border rounded-3">
                <table class="table table-hover align-middle mb-0">
                  <thead class="table-light">
                    <tr>
                      <th class="ps-3">Floor #</th>
                      <th>Floor Label / Name</th>
                      <th>Rooms Breakdown</th>
                      <th>Portal Visibility</th>
                      <th class="text-end pe-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (fl of floorsList(); track fl.id) {
                      <tr>
                        <td class="ps-3 fw-bolder text-dark">
                          <span class="badge bg-primary-subtle text-primary border border-primary-subtle fs-6 px-2">
                            F{{ fl.floor_number }}
                          </span>
                        </td>
                        <td>
                          <div class="input-group input-group-sm" style="max-width: 280px;">
                            <input type="text" class="form-control" [(ngModel)]="fl.floor_name">
                            <button type="button" class="btn btn-outline-primary" (click)="saveFloorName(fl)" title="Save Floor Name">
                              <i class="bi bi-check-lg"></i>
                            </button>
                          </div>
                        </td>
                        <td>
                          <div class="d-flex flex-wrap gap-1 small">
                            <span class="badge bg-light text-dark border">Total: {{ fl.total_rooms || 0 }}</span>
                            <span class="badge badge-soft-success">Vacant: {{ fl.vacant_rooms || 0 }}</span>
                            <span class="badge badge-soft-danger">Occupied: {{ fl.occupied_rooms || 0 }}</span>
                            @if ((fl.maintenance_rooms || 0) > 0) {
                              <span class="badge badge-soft-warning">Maint: {{ fl.maintenance_rooms }}</span>
                            }
                          </div>
                        </td>
                        <td>
                          <div class="form-check form-switch mb-0">
                            <input class="form-check-input" type="checkbox" role="switch"
                                   [checked]="fl.is_active"
                                   (change)="toggleFloorActiveState(fl)">
                            <span class="badge ms-1" [ngClass]="fl.is_active ? 'badge-soft-success' : 'badge-soft-danger'">
                              {{ fl.is_active ? 'Active' : 'Inactive' }}
                            </span>
                          </div>
                        </td>
                        <td class="text-end pe-3">
                          <div class="btn-group btn-group-sm">
                            <button type="button" class="btn btn-outline-primary"
                                    (click)="selectFloorTab(fl.floor_number + ''); showFloorsModal.set(false)"
                                    title="View rooms on this floor">
                              <i class="bi bi-eye"></i>
                            </button>
                            <button type="button" class="btn btn-outline-danger"
                                    (click)="deleteFloorRecord(fl)"
                                    title="Move Floor & its rooms to Recycle Bin">
                              <i class="bi bi-trash"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="5" class="text-center py-4 text-muted">No floors configured yet. Add your first floor above.</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>

            <div class="modal-footer bg-light">
              <button type="button" class="btn btn-secondary btn-sm" (click)="showFloorsModal.set(false)">Close</button>
            </div>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show"></div>
    }

    <!-- Single Room Quick Info Modal -->
    @if (selectedQuickRoom(); as qr) {
      <div class="modal fade show" style="display: block;" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content border-0 shadow-lg rounded-4">
            <div class="modal-header bg-dark text-white">
              <h5 class="modal-title fw-bold">
                <i class="bi bi-info-circle-fill text-info me-2"></i>Room {{ qr.room_number }} Info
              </h5>
              <button type="button" class="btn-close btn-close-white" (click)="selectedQuickRoom.set(null)"></button>
            </div>
            <div class="modal-body p-4">
              <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
                <div>
                  <span class="fw-bold fs-5 text-dark">Room {{ qr.room_number }}</span>
                  <div class="small text-muted">Floor {{ qr.floor }} • {{ qr.room_type }} • {{ qr.is_ac ? 'AC' : 'Non-AC' }} • Max {{ qr.max_occupancy }}P</div>
                </div>
                <div class="text-end">
                  <span class="badge" [ngClass]="getStatusBadge(qr.status || 'vacant')">{{ (qr.status || 'vacant') | titlecase }}</span>
                  <div class="fw-bold text-primary mt-1">{{ qr.price_per_night | currency:'INR':'symbol':'1.0-0' }}<small class="text-muted fw-normal">/night</small></div>
                </div>
              </div>

              @if (qr.status === 'maintenance') {
                <div class="alert alert-warning small">
                  <div class="fw-bold"><i class="bi bi-tools me-1"></i>Maintenance Info</div>
                  <div>Reason: {{ qr.maintenance_reason || 'Scheduled repair' }}</div>
                  @if (qr.maintenance_ready_by) {
                    <div>Expected Ready: {{ qr.maintenance_ready_by | date:'medium' }}</div>
                  }
                  @if (qr.maintenance_cost) {
                    <div>Cost Logged: ₹{{ qr.maintenance_cost }}</div>
                  }
                </div>
              }

              @if (qr.booked_ranges && qr.booked_ranges.length > 0) {
                <div class="mb-3">
                  <div class="small fw-bold text-danger mb-2">
                    <i class="bi bi-calendar-check-fill me-1"></i>Active / Upcoming Reservations ({{ qr.booked_ranges.length }})
                  </div>
                  @for (bk of qr.booked_ranges; track bk.booking_id) {
                    <div class="p-2 bg-light border rounded-3 small mb-2">
                      <div class="d-flex justify-content-between fw-bold text-dark">
                        <span>{{ bk.guest_name || 'Guest' }} ({{ bk.booking_id }})</span>
                        <span class="text-primary">₹{{ bk.total_amount || 0 }}</span>
                      </div>
                      <div class="text-muted">
                        {{ bk.check_in_date | date:'mediumDate' }} &rarr; {{ bk.check_out_date | date:'mediumDate' }} • {{ bk.num_guests || 1 }}P • {{ bk.status | uppercase }}
                      </div>
                      @if (bk.guest_phone) {
                        <div class="text-muted">Phone: {{ bk.guest_phone }}</div>
                      }
                    </div>
                  }
                </div>
              } @else {
                <div class="alert alert-success py-2 small">
                  <i class="bi bi-check-circle-fill me-1"></i>No active or upcoming reservations on this room.
                </div>
              }

              <div class="small text-muted">
                <strong>Amenities:</strong> {{ getRoomAmenities(qr).join(', ') || 'Standard fixtures' }}
              </div>
            </div>
            <div class="modal-footer bg-light">
              @if (qr.booked_ranges && qr.booked_ranges.length > 0) {
                <button type="button" class="btn btn-outline-primary btn-sm" (click)="selectedQuickRoom.set(null); openRoomInfoModal('booked')">
                  <i class="bi bi-printer me-1"></i>Booked Rooms PDF
                </button>
              } @else if (qr.status === 'maintenance') {
                <button type="button" class="btn btn-outline-warning btn-sm" (click)="selectedQuickRoom.set(null); openRoomInfoModal('maintenance')">
                  <i class="bi bi-printer me-1"></i>Maintenance PDF
                </button>
              } @else {
                <button type="button" class="btn btn-outline-success btn-sm" (click)="selectedQuickRoom.set(null); openRoomInfoModal('available')">
                  <i class="bi bi-printer me-1"></i>Available Rooms PDF
                </button>
              }
              <button type="button" class="btn btn-secondary btn-sm" (click)="selectedQuickRoom.set(null)">Close</button>
            </div>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show"></div>
    }

    <!-- ROOM INVENTORY INFO & A4 PDF PRINT MODAL (Booked / Available / Maintenance / All) -->
    @if (showRoomInfoModal()) {
      <div class="modal fade invoice-print-modal show" style="display: block;" tabindex="-1">
        <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content shadow-lg border-0 rounded-4">
            <div class="modal-header bg-primary text-white d-print-none">
              <div>
                <h5 class="modal-title fw-bold mb-0">
                  <i class="bi bi-file-earmark-bar-graph-fill me-2"></i>Rooms Status Information &amp; PDF Report
                </h5>
                <small class="text-white-50">Inspect Booked, Available &amp; Maintenance rooms cleanly or export to A4 PDF / CSV.</small>
              </div>
              <button type="button" class="btn-close btn-close-white" (click)="showRoomInfoModal.set(false)"></button>
            </div>

            <!-- Interactive Report Filter Bar (Hidden on Print) -->
            <div class="px-4 py-3 bg-light border-bottom d-print-none">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div class="btn-group btn-group-sm">
                  <button type="button" class="btn"
                          [class.btn-danger]="roomInfoTab() === 'booked'"
                          [class.btn-outline-danger]="roomInfoTab() !== 'booked'"
                          (click)="roomInfoTab.set('booked')">
                    Booked &amp; Occupied ({{ reportBookedRooms().length }})
                  </button>
                  <button type="button" class="btn"
                          [class.btn-success]="roomInfoTab() === 'available'"
                          [class.btn-outline-success]="roomInfoTab() !== 'available'"
                          (click)="roomInfoTab.set('available')">
                    Available Rooms ({{ reportAvailableRooms().length }})
                  </button>
                  <button type="button" class="btn"
                          [class.btn-warning]="roomInfoTab() === 'maintenance'"
                          [class.btn-outline-warning]="roomInfoTab() !== 'maintenance'"
                          (click)="roomInfoTab.set('maintenance')">
                    Maintenance ({{ reportMaintenanceRooms().length }})
                  </button>
                  <button type="button" class="btn"
                          [class.btn-dark]="roomInfoTab() === 'all'"
                          [class.btn-outline-dark]="roomInfoTab() !== 'all'"
                          (click)="roomInfoTab.set('all')">
                    All Rooms ({{ reportScopedRooms().length }})
                  </button>
                </div>

                <div class="d-flex align-items-center gap-2">
                  @if (selectedFloorFilter()) {
                    <div class="form-check form-switch mb-0 small">
                      <input class="form-check-input" type="checkbox" id="scopeFloorCheck"
                             [checked]="roomInfoOnlySelectedFloor()"
                             (change)="roomInfoOnlySelectedFloor.set(!roomInfoOnlySelectedFloor())">
                      <label class="form-check-label fw-semibold" for="scopeFloorCheck">
                        Floor {{ selectedFloorFilter() }} Only
                      </label>
                    </div>
                  }
                  <input type="text" class="form-control form-control-sm" style="width: 210px;"
                         placeholder="Filter room, guest, ref..."
                         [ngModel]="roomInfoSearch()" (ngModelChange)="roomInfoSearch.set($event)">
                </div>
              </div>
            </div>

            <!-- Printable Report Body -->
            <div class="modal-body p-4" id="printableRoomReport">
              <!-- Official Header -->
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
                  <span class="badge bg-primary fs-6 px-3 py-1">
                    @if (roomInfoTab() === 'booked') { Booked &amp; Occupied Rooms Report }
                    @else if (roomInfoTab() === 'available') { Available Rooms Report }
                    @else if (roomInfoTab() === 'maintenance') { Maintenance Rooms Report }
                    @else { Complete Rooms Inventory Report }
                  </span>
                  <div class="small text-muted mt-1">
                    Scope: {{ roomInfoOnlySelectedFloor() && selectedFloorFilter() ? 'Floor ' + selectedFloorFilter() : 'All Active Floors' }}
                    • Generated: {{ reportGeneratedAt() | date:'medium' }}
                  </div>
                </div>
              </div>

              <!-- 4-Card Summary Strip -->
              <div class="row g-2 mb-3">
                <div class="col-3">
                  <div class="p-2 border rounded-3 bg-light text-center">
                    <div class="small text-muted fw-bold">Total Rooms</div>
                    <div class="fs-5 fw-bolder text-dark">{{ reportScopedRooms().length }}</div>
                  </div>
                </div>
                <div class="col-3">
                  <div class="p-2 border rounded-3 bg-success-subtle text-center">
                    <div class="small text-success fw-bold">Available</div>
                    <div class="fs-5 fw-bolder text-success">{{ reportAvailableRooms().length }}</div>
                  </div>
                </div>
                <div class="col-3">
                  <div class="p-2 border rounded-3 bg-danger-subtle text-center">
                    <div class="small text-danger fw-bold">Booked / Occupied</div>
                    <div class="fs-5 fw-bolder text-danger">{{ reportBookedRooms().length }}</div>
                  </div>
                </div>
                <div class="col-3">
                  <div class="p-2 border rounded-3 bg-warning-subtle text-center">
                    <div class="small text-dark fw-bold">Maintenance</div>
                    <div class="fs-5 fw-bolder text-dark">{{ reportMaintenanceRooms().length }}</div>
                  </div>
                </div>
              </div>

              <!-- Tab 1: BOOKED & OCCUPIED ROOMS INFO -->
              @if (roomInfoTab() === 'booked') {
                <div class="table-responsive">
                  <table class="table table-sm table-bordered align-middle mb-0">
                    <thead class="table-light">
                      <tr>
                        <th>Room</th>
                        <th>Type / Floor</th>
                        <th>Live Status</th>
                        <th>Guest Name &amp; Phone</th>
                        <th>Booking Ref</th>
                        <th>Stay Dates</th>
                        <th class="text-end">Tariff / Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (r of filteredReportRows(); track r.id) {
                        <tr>
                          <td class="fw-bold text-dark">Room {{ r.room_number }}</td>
                          <td class="small">{{ r.room_type }} ({{ r.is_ac ? 'AC' : 'Non-AC' }}) • Fl.{{ r.floor }}</td>
                          <td>
                            <span class="badge" [ngClass]="r.status === 'occupied' ? 'bg-danger' : 'bg-warning text-dark'">
                              {{ r.status === 'occupied' ? 'Occupied Now' : 'Booked Upcoming' }}
                            </span>
                          </td>
                          <td class="small">
                            @if (r.current_booking) {
                              <div class="fw-semibold text-dark">{{ r.current_booking.guest_name || 'Guest' }}</div>
                              <div class="text-muted">{{ r.current_booking.guest_phone || '—' }}</div>
                            } @else {
                              <span class="text-muted">Walk-in / Occupied</span>
                            }
                          </td>
                          <td class="small font-monospace">
                            @if (r.current_booking?.booking_id) {
                              <span>{{ r.current_booking?.booking_id }}</span>
                              @if (r.current_booking?.admin_confirmed) {
                                <span class="badge bg-dark ms-1">Locked</span>
                              }
                            } @else { — }
                          </td>
                          <td class="small">
                            @if (r.booked_ranges && r.booked_ranges.length > 0) {
                              @for (br of r.booked_ranges; track br.booking_id) {
                                <div>{{ br.check_in_date | date:'dd MMM yy' }} &rarr; {{ br.check_out_date | date:'dd MMM yy' }} ({{ br.num_guests || 1 }}P)</div>
                              }
                            } @else {
                              <span class="text-muted">Physical Occupancy</span>
                            }
                          </td>
                          <td class="text-end small fw-bold text-primary">
                            @if (r.current_booking?.total_amount) {
                              ₹{{ r.current_booking?.total_amount | number }}
                            } @else {
                              ₹{{ r.price_per_night | number }}/N
                            }
                          </td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="7" class="text-center py-4 text-muted">No booked or occupied rooms match your filter.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }

              <!-- Tab 2: AVAILABLE ROOMS INFO -->
              @if (roomInfoTab() === 'available') {
                <div class="table-responsive">
                  <table class="table table-sm table-bordered align-middle mb-0">
                    <thead class="table-light">
                      <tr>
                        <th>Room #</th>
                        <th>Floor</th>
                        <th>Room Type &amp; Climate</th>
                        <th>Max Guests</th>
                        <th class="text-end">Base Tariff</th>
                        <th class="text-end">Total w/ 5% GST</th>
                        <th>Availability Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (r of filteredReportRows(); track r.id) {
                        <tr>
                          <td class="fw-bold text-dark">Room {{ r.room_number }}</td>
                          <td class="small">Floor {{ r.floor }}</td>
                          <td class="small">{{ r.room_type }} • {{ r.is_ac ? 'AC' : 'Non-AC' }}</td>
                          <td class="small">{{ r.max_occupancy }} Person(s)</td>
                          <td class="text-end small">₹{{ r.price_per_night | number }}</td>
                          <td class="text-end small fw-bold text-success">₹{{ (r.total_price || (r.price_per_night * 1.05)) | number }}</td>
                          <td class="small">
                            @if (r.booked_ranges && r.booked_ranges.length > 0) {
                              <span class="text-warning fw-semibold">
                                Free now • Booked from {{ r.booked_ranges[0].check_in_date | date:'dd MMM' }}
                              </span>
                            } @else {
                              <span class="text-success fw-semibold">Available Immediately (Conflict-Free)</span>
                            }
                          </td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="7" class="text-center py-4 text-muted">No available rooms match your filter.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }

              <!-- Tab 3: MAINTENANCE ROOMS INFO -->
              @if (roomInfoTab() === 'maintenance') {
                <div class="table-responsive">
                  <table class="table table-sm table-bordered align-middle mb-0">
                    <thead class="table-light">
                      <tr>
                        <th>Room #</th>
                        <th>Floor</th>
                        <th>Type &amp; Climate</th>
                        <th>Maintenance Issue / Reason</th>
                        <th>Scheduled Ready By</th>
                        <th class="text-end">Repair Cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (r of filteredReportRows(); track r.id) {
                        <tr>
                          <td class="fw-bold text-dark">Room {{ r.room_number }}</td>
                          <td class="small">Floor {{ r.floor }}</td>
                          <td class="small">{{ r.room_type }} • {{ r.is_ac ? 'AC' : 'Non-AC' }}</td>
                          <td class="small fw-semibold text-dark">{{ r.maintenance_reason || 'Scheduled Inspection / Repair' }}</td>
                          <td class="small text-muted">{{ r.maintenance_ready_by ? (r.maintenance_ready_by | date:'medium') : 'Not specified' }}</td>
                          <td class="text-end small fw-bold text-danger">₹{{ (r.maintenance_cost || 0) | number }}</td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="6" class="text-center py-4 text-muted">No rooms currently under maintenance.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }

              <!-- Tab 4: ALL ROOMS FLOOR MATRIX + INVENTORY -->
              @if (roomInfoTab() === 'all') {
                <h6 class="fw-bold text-dark mb-2">Floor-Wise Room Availability Breakdown</h6>
                <div class="table-responsive mb-3">
                  <table class="table table-sm table-bordered align-middle mb-0">
                    <thead class="table-light">
                      <tr>
                        <th>Floor</th>
                        <th class="text-center">Total</th>
                        <th class="text-center text-success">Vacant / Available</th>
                        <th class="text-center text-danger">Booked / Occupied</th>
                        <th class="text-center text-dark">Maintenance</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of floorSummaryRows(); track row.floor) {
                        <tr>
                          <td class="fw-bold">Floor {{ row.floor }}</td>
                          <td class="text-center fw-bold">{{ row.total }}</td>
                          <td class="text-center text-success fw-semibold">{{ row.vacant }}</td>
                          <td class="text-center text-danger fw-semibold">{{ row.booked }}</td>
                          <td class="text-center">{{ row.maintenance }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>

                <h6 class="fw-bold text-dark mb-2">Detailed Room Directory ({{ filteredReportRows().length }})</h6>
                <div class="table-responsive">
                  <table class="table table-sm table-bordered align-middle mb-0">
                    <thead class="table-light">
                      <tr>
                        <th>Room</th>
                        <th>Floor</th>
                        <th>Type</th>
                        <th>Rate/Night</th>
                        <th>Status</th>
                        <th>Current Notes / Booking</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (r of filteredReportRows(); track r.id) {
                        <tr>
                          <td class="fw-bold">{{ r.room_number }}</td>
                          <td class="small">F{{ r.floor }}</td>
                          <td class="small">{{ r.room_type }} ({{ r.is_ac ? 'AC' : 'Non-AC' }})</td>
                          <td class="small fw-semibold">₹{{ r.price_per_night | number }}</td>
                          <td class="small">{{ (r.status || 'vacant') | titlecase }}</td>
                          <td class="small text-muted">
                            @if (r.status === 'maintenance') {
                              {{ r.maintenance_reason || 'Maintenance' }}
                            } @else if (r.current_booking) {
                              {{ r.current_booking.guest_name || 'Booked' }} ({{ r.current_booking.check_in_date }} → {{ r.current_booking.check_out_date }})
                            } @else {
                              Available
                            }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </div>

            <div class="modal-footer bg-light d-print-none">
              <button type="button" class="btn btn-outline-secondary btn-sm" (click)="exportRoomReportCSV()">
                <i class="bi bi-download me-1"></i>Export Current Info CSV
              </button>
              <button type="button" class="btn btn-primary btn-sm fw-bold" (click)="printRoomReport()">
                <i class="bi bi-printer-fill me-1"></i>Print / Save PDF
              </button>
              <button type="button" class="btn btn-light btn-sm" (click)="showRoomInfoModal.set(false)">Close</button>
            </div>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show d-print-none"></div>
    }
  `
})
export class RoomListComponent implements OnInit {
  rooms = signal<Room[]>([]);
  floorsList = signal<FloorConfig[]>([]);
  roomTypes = ROOM_TYPES;
  roomTypeConfigs = signal<RoomTypeConfig[]>([]);
  masterAmenities = signal<AmenityConfig[]>([]);
  roomStatuses = ROOM_STATUSES;
  amenitiesList = AMENITIES_LIST;
  selectedAmenities: string[] = [];
  newRoomAmenityText = '';

  // Floor Management modal state
  showFloorsModal = signal<boolean>(false);
  isSavingFloor = signal<boolean>(false);
  newFloorNumber = 11;
  newFloorName = 'Floor 11';
  newFloorRoomsCount = 0;
  newFloorRoomType = 'Double Room';
  newFloorIsAc = true;

  // Room Info & PDF Report modal state
  selectedQuickRoom = signal<Room | null>(null);
  showRoomInfoModal = signal<boolean>(false);
  roomInfoTab = signal<'booked' | 'available' | 'maintenance' | 'all'>('booked');
  roomInfoOnlySelectedFloor = signal<boolean>(false);
  roomInfoSearch = signal<string>('');
  reportGeneratedAt = signal<Date>(new Date());

  availableRoomsList = computed(() => this.rooms().filter(r => (r.status || 'vacant') === 'vacant'));
  bookedRoomsList = computed(() =>
    this.rooms().filter(r => r.status === 'occupied' || (r.booked_ranges && r.booked_ranges.length > 0))
  );
  maintenanceRoomsList = computed(() => this.rooms().filter(r => r.status === 'maintenance'));

  reportScopedRooms = computed(() => {
    const fl = this.selectedFloorFilter();
    const list = this.rooms();
    if (this.roomInfoOnlySelectedFloor() && fl) {
      return list.filter(r => String(r.floor) === fl);
    }
    return list;
  });

  reportAvailableRooms = computed(() => this.reportScopedRooms().filter(r => (r.status || 'vacant') === 'vacant'));
  reportBookedRooms = computed(() =>
    this.reportScopedRooms().filter(r => r.status === 'occupied' || (r.booked_ranges && r.booked_ranges.length > 0))
  );
  reportMaintenanceRooms = computed(() => this.reportScopedRooms().filter(r => r.status === 'maintenance'));

  filteredReportRows = computed(() => {
    const tab = this.roomInfoTab();
    let list = this.reportScopedRooms();
    if (tab === 'booked') list = this.reportBookedRooms();
    else if (tab === 'available') list = this.reportAvailableRooms();
    else if (tab === 'maintenance') list = this.reportMaintenanceRooms();

    const term = this.roomInfoSearch().trim().toLowerCase();
    if (!term) return list;

    return list.filter(r =>
      String(r.room_number).toLowerCase().includes(term) ||
      (r.room_type && r.room_type.toLowerCase().includes(term)) ||
      (r.maintenance_reason && r.maintenance_reason.toLowerCase().includes(term)) ||
      (r.current_booking?.guest_name && r.current_booking.guest_name.toLowerCase().includes(term)) ||
      (r.current_booking?.booking_id && r.current_booking.booking_id.toLowerCase().includes(term)) ||
      (r.current_booking?.guest_phone && r.current_booking.guest_phone.includes(term))
    );
  });

  floorSummaryRows = computed(() => {
    const map = new Map<number, { floor: number; total: number; vacant: number; booked: number; maintenance: number }>();
    for (const r of this.reportScopedRooms()) {
      const fl = Number(r.floor || 1);
      if (!map.has(fl)) map.set(fl, { floor: fl, total: 0, vacant: 0, booked: 0, maintenance: 0 });
      const row = map.get(fl)!;
      row.total++;
      if ((r.status || 'vacant') === 'vacant') row.vacant++;
      if (r.status === 'occupied' || (r.booked_ranges && r.booked_ranges.length > 0)) row.booked++;
      if (r.status === 'maintenance') row.maintenance++;
    }
    return Array.from(map.values()).sort((a, b) => a.floor - b.floor);
  });

  availableAmenityNames = computed(() => {
    const dbNames = this.masterAmenities().map(a => a.name);
    const base = dbNames.length > 0 ? [...dbNames] : [...this.amenitiesList];
    for (const sel of this.selectedAmenities) {
      if (sel && !base.includes(sel)) base.push(sel);
    }
    return base;
  });
  showModal = signal<boolean>(false);
  editingRoom: Room | null = null;
  viewMode = signal<'rack' | 'grid' | 'table'>('grid');

  searchRoomTerm = signal<string>('');
  selectedFloorFilter = signal<string>('');
  currentPage = signal<number>(1);
  hasInitializedScaleView = false;

  availableFloors = computed(() => {
    const set = new Set<number>();
    for (const fl of this.floorsList()) {
      if (fl.floor_number) set.add(Number(fl.floor_number));
    }
    for (const r of this.rooms()) {
      if (r.floor) set.add(Number(r.floor));
    }
    return Array.from(set).sort((a, b) => a - b).map(String);
  });

  selectedFloorConfig = computed(() => {
    const fl = this.selectedFloorFilter();
    if (!fl) return null;
    return this.floorsList().find(f => String(f.floor_number) === fl) || null;
  });

  filteredRooms = computed(() => {
    const search = this.searchRoomTerm().trim().toLowerCase();
    const fl = this.selectedFloorFilter();
    return this.rooms().filter(r => {
      if (search && !String(r.room_number).toLowerCase().includes(search)) return false;
      if (fl && String(r.floor) !== fl) return false;
      return true;
    });
  });

  pageSize = computed(() => {
    const mode = this.viewMode();
    if (mode === 'rack') return 50;
    if (mode === 'grid') return 24;
    return 25;
  });

  totalPages = computed(() => Math.max(1, Math.ceil(this.filteredRooms().length / this.pageSize())));

  pagedRooms = computed(() => {
    const list = this.filteredRooms();
    const size = this.pageSize();
    const safePage = Math.min(this.currentPage(), this.totalPages());
    const start = (safePage - 1) * size;
    return list.slice(start, start + size);
  });

  pageRangeStart = computed(() => {
    if (this.filteredRooms().length === 0) return 0;
    const safePage = Math.min(this.currentPage(), this.totalPages());
    return (safePage - 1) * this.pageSize() + 1;
  });

  pageRangeEnd = computed(() => Math.min(this.filteredRooms().length, Math.min(this.currentPage(), this.totalPages()) * this.pageSize()));

  filters: any = { room_type: '', status: '', floor: '', is_active: '' };
  roomForm: FormGroup;

  constructor(
    public authService: AuthService,
    private roomService: RoomService,
    public settingsService: SettingsService,
    private notification: NotificationService,
    private fb: FormBuilder
  ) {
    this.roomForm = this.fb.group({
      room_number: ['', Validators.required],
      room_type: ['', Validators.required],
      floor: [1, [Validators.required, Validators.min(1)]],
      price_per_night: [1500, [Validators.required, Validators.min(1)]],
      max_occupancy: [2, [Validators.required, Validators.min(1)]]
    });
  }

  ngOnInit() {
    this.settingsService.loadSharedSettings();
    this.loadFloors();
    this.loadRooms();
    this.loadRoomTypes();
    this.loadMasterAmenities();
  }

  openRoomQuickInfo(room: Room) {
    this.selectedQuickRoom.set(room);
  }

  openRoomInfoModal(tab: 'booked' | 'available' | 'maintenance' | 'all') {
    this.roomInfoTab.set(tab);
    this.roomInfoSearch.set('');
    this.roomInfoOnlySelectedFloor.set(!!this.selectedFloorFilter());
    this.reportGeneratedAt.set(new Date());
    this.showRoomInfoModal.set(true);
  }

  printRoomReport() {
    this.reportGeneratedAt.set(new Date());
    setTimeout(() => window.print(), 50);
  }

  exportRoomReportCSV() {
    const rowsData = this.filteredReportRows();
    if (!rowsData.length) {
      this.notification.error('No rooms in current view to export.');
      return;
    }
    const headers = ['Room', 'Floor', 'Type', 'AC', 'Status', 'Rate', 'Guest', 'Booking Ref', 'Dates', 'Maintenance Reason'];
    const csvRows = rowsData.map(r => [
      r.room_number,
      r.floor,
      `"${r.room_type}"`,
      r.is_ac ? 'AC' : 'Non-AC',
      r.status || 'vacant',
      r.price_per_night,
      `"${r.current_booking?.guest_name || ''}"`,
      `"${r.current_booking?.booking_id || ''}"`,
      `"${r.current_booking ? `${r.current_booking.check_in_date} -> ${r.current_booking.check_out_date}` : ''}"`,
      `"${r.maintenance_reason || ''}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...csvRows.map(x => x.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `rooms_${this.roomInfoTab()}_info_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.notification.success(`Exported ${rowsData.length} room records to CSV`);
  }

  loadFloors() {
    this.roomService.getFloors().subscribe({
      next: (floors) => {
        this.floorsList.set(floors || []);
        const maxFloor = (floors || []).reduce((m, f) => Math.max(m, Number(f.floor_number || 0)), 0);
        this.newFloorNumber = maxFloor + 1;
        this.newFloorName = `Floor ${this.newFloorNumber}`;
      },
      error: () => {}
    });
  }

  isFloorActive(flNumStr: string): boolean {
    const found = this.floorsList().find(f => String(f.floor_number) === flNumStr);
    return found ? found.is_active : true;
  }

  openFloorsModal() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required.');
      return;
    }
    const maxFloor = this.floorsList().reduce((m, f) => Math.max(m, Number(f.floor_number || 0)), 0);
    this.newFloorNumber = maxFloor + 1;
    this.newFloorName = `Floor ${this.newFloorNumber}`;
    this.newFloorRoomsCount = 0;
    this.loadFloors();
    this.showFloorsModal.set(true);
  }

  onNewFloorNumberChange(val: number) {
    const n = parseInt(String(val || '0'), 10);
    if (n > 0) {
      this.newFloorName = `Floor ${n}`;
    }
  }

  createNewFloor() {
    if (!this.authService.isAdmin()) return;
    if (!this.newFloorNumber || this.newFloorNumber < 1) {
      this.notification.error('Enter a valid floor number (1 or higher).');
      return;
    }
    this.isSavingFloor.set(true);
    this.roomService.createFloor({
      floor_number: Number(this.newFloorNumber),
      floor_name: this.newFloorName?.trim() || `Floor ${this.newFloorNumber}`,
      initial_rooms_count: Number(this.newFloorRoomsCount || 0),
      room_type: this.newFloorRoomType,
      is_ac: this.newFloorIsAc
    }).subscribe({
      next: (res) => {
        this.isSavingFloor.set(false);
        this.notification.success(res.message);
        const createdFloorNum = String(res.floor?.floor_number || this.newFloorNumber);
        this.loadFloors();
        this.loadRooms();
        this.selectedFloorFilter.set(createdFloorNum);
      },
      error: (err) => {
        this.isSavingFloor.set(false);
        this.notification.error(err.error?.error || 'Failed to add floor');
      }
    });
  }

  saveFloorName(fl: FloorConfig) {
    if (!this.authService.isAdmin()) return;
    this.roomService.updateFloor(fl.id, { floor_name: fl.floor_name }).subscribe({
      next: () => {
        this.notification.success(`Saved Floor ${fl.floor_number} label.`);
        this.loadFloors();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to rename floor')
    });
  }

  toggleFloorActiveState(fl: FloorConfig) {
    if (!this.authService.isAdmin()) return;
    this.roomService.toggleFloorActive(fl.id).subscribe({
      next: (res) => {
        fl.is_active = res.is_active;
        this.notification.success(res.message);
        this.loadFloors();
        this.loadRooms();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to toggle floor status')
    });
  }

  deleteFloorRecord(fl: FloorConfig) {
    if (!this.authService.isAdmin()) return;
    const roomCount = fl.total_rooms ?? this.floorRoomCount(String(fl.floor_number));
    const msg = roomCount > 0
      ? `Move Floor ${fl.floor_number} (${fl.floor_name}) and its ${roomCount} room(s) to Recycle Bin?\n\n(Allowed only when no active bookings exist; can be restored anytime from Settings → Recycle Bin.)`
      : `Move Floor ${fl.floor_number} (${fl.floor_name}) to Recycle Bin?`;
    if (!confirm(msg)) return;

    this.roomService.deleteFloor(fl.id).subscribe({
      next: (res) => {
        this.notification.success(res.message);
        if (this.selectedFloorFilter() === String(fl.floor_number)) {
          this.selectedFloorFilter.set('');
        }
        this.loadFloors();
        this.loadRooms();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to delete floor')
    });
  }

  loadMasterAmenities() {
    this.settingsService.getAmenities().subscribe({
      next: (list) => this.masterAmenities.set(list || []),
      error: () => this.masterAmenities.set([])
    });
  }

  addCustomAmenityInRoomModal() {
    const trimmed = this.newRoomAmenityText.trim();
    if (!trimmed) return;
    this.settingsService.createAmenity({ name: trimmed }).subscribe({
      next: (created) => {
        this.newRoomAmenityText = '';
        this.loadMasterAmenities();
        if (!this.selectedAmenities.includes(created.name)) {
          this.selectedAmenities.push(created.name);
        }
        this.notification.success(`Added & selected "${created.name}"!`);
      },
      error: (err) => {
        if (err.status === 409) {
          if (!this.selectedAmenities.includes(trimmed)) {
            this.selectedAmenities.push(trimmed);
          }
          this.newRoomAmenityText = '';
          this.notification.info(`"${trimmed}" is already available and has been checked.`);
        } else {
          this.notification.error(err.error?.error || 'Failed to add amenity');
        }
      }
    });
  }

  countByStatus(st: string): number {
    return this.rooms().filter(r => (r.status || 'vacant') === st).length;
  }

  floorRoomCount(fl: string): number {
    return this.rooms().filter(r => String(r.floor) === fl).length;
  }

  setViewMode(mode: 'rack' | 'grid' | 'table') {
    this.viewMode.set(mode);
    this.currentPage.set(1);
  }

  onRoomSearch(val: string) {
    this.searchRoomTerm.set(val || '');
    this.currentPage.set(1);
  }

  selectFloorTab(fl: string) {
    this.selectedFloorFilter.set(fl || '');
    this.currentPage.set(1);
  }

  goToPage(p: number) {
    const bounded = Math.max(1, Math.min(this.totalPages(), p));
    this.currentPage.set(bounded);
  }

  resetAllFilters() {
    this.searchRoomTerm.set('');
    this.selectedFloorFilter.set('');
    this.filters = { room_type: '', status: '', floor: '', is_active: '' };
    this.currentPage.set(1);
    this.loadRooms();
  }

  loadRoomTypes() {
    this.settingsService.getRoomTypes().subscribe({
      next: (types) => {
        if (types && types.length > 0) {
          this.roomTypeConfigs.set(types);
          this.roomTypes = types.map(t => t.name);
        } else {
          this.setDefaultRoomTypeConfigs();
        }
      },
      error: () => {
        this.setDefaultRoomTypeConfigs();
      }
    });
  }

  private setDefaultRoomTypeConfigs() {
    const defaults: RoomTypeConfig[] = [
      { id: 1, name: 'Single', preset_ac_price: 1800, preset_non_ac_price: 1000, default_occupancy: 1, default_amenities: ['AC', 'TV', 'Hot Water'] },
      { id: 2, name: 'Double', preset_ac_price: 2300, preset_non_ac_price: 1600, default_occupancy: 2, default_amenities: ['AC', 'TV', 'WiFi', 'Hot Water'] },
      { id: 3, name: 'Suite', preset_ac_price: 3500, preset_non_ac_price: 2800, default_occupancy: 3, default_amenities: ['AC', 'TV', 'WiFi', 'Mini Bar', 'Balcony', 'Hot Water'] },
      { id: 4, name: 'Deluxe', preset_ac_price: 2800, preset_non_ac_price: 2200, default_occupancy: 2, default_amenities: ['AC', 'TV', 'WiFi', 'Balcony', 'Hot Water'] }
    ];
    this.roomTypeConfigs.set(defaults);
    this.roomTypes = defaults.map(d => d.name);
  }

  loadRooms() {
    this.roomService.getRooms(this.filters).subscribe({
      next: (rooms) => {
        this.rooms.set(rooms);
        this.currentPage.set(1);
        if (!this.hasInitializedScaleView) {
          this.hasInitializedScaleView = true;
          if (rooms.length > 30) {
            this.viewMode.set('rack');
            const firstFloor = rooms[0]?.floor ? String(rooms[0].floor) : '';
            if (firstFloor) this.selectedFloorFilter.set(firstFloor);
          }
        }
      },
      error: () => this.notification.error('Failed to load rooms')
    });
  }

  getSelectedRoomTypeConfig(): RoomTypeConfig | undefined {
    const selected = this.roomForm.get('room_type')?.value;
    if (!selected) return undefined;
    return this.roomTypeConfigs().find(c => c.name.toLowerCase() === selected.toLowerCase());
  }

  applyPresetPrice() {
    const cfg = this.getSelectedRoomTypeConfig();
    if (cfg) {
      const isAc = this.selectedAmenities.includes('AC');
      const preset = isAc ? cfg.preset_ac_price : cfg.preset_non_ac_price;
      this.roomForm.patchValue({ price_per_night: preset });
      this.notification.info(`Preset applied: ₹${preset} (${isAc ? 'AC' : 'Non-AC'})`);
    }
  }

  onRoomTypeChange() {
    const selected = this.roomForm.get('room_type')?.value;
    if (!selected) return;
    const cfg = this.roomTypeConfigs().find(c => c.name.toLowerCase() === selected.toLowerCase());
    if (cfg) {
      const isAc = this.selectedAmenities.includes('AC');
      const presetPrice = isAc ? cfg.preset_ac_price : cfg.preset_non_ac_price;
      this.roomForm.patchValue({
        price_per_night: presetPrice,
        max_occupancy: cfg.default_occupancy
      });

      // If adding a room, preset default amenities
      if (!this.editingRoom && cfg.default_amenities && cfg.default_amenities.length > 0) {
        this.selectedAmenities = [...cfg.default_amenities];
      }
    }
  }

  getRoomAmenities(room: Room): string[] {
    if (Array.isArray(room.amenities)) return room.amenities;
    if (typeof room.amenities === 'string') {
      try { return JSON.parse(room.amenities); } catch { return []; }
    }
    return [];
  }

  getAmenityIcon(name: string): string {
    const dbMatch = this.masterAmenities().find(a => a.name.toLowerCase() === name.toLowerCase());
    if (dbMatch?.icon) return dbMatch.icon;
    const lower = name.toLowerCase();
    if (lower.includes('wifi') || lower.includes('wi-fi')) return 'bi-wifi';
    if (lower.includes('ac')) return 'bi-snow';
    if (lower.includes('tv')) return 'bi-tv';
    if (lower.includes('geyser') || lower.includes('water') || lower.includes('sea')) return 'bi-water';
    if (lower.includes('service')) return 'bi-bell';
    if (lower.includes('balcony')) return 'bi-house-heart';
    if (lower.includes('mini bar') || lower.includes('breakfast')) return 'bi-cup-straw';
    if (lower.includes('fan')) return 'bi-fan';
    if (lower.includes('bed')) return 'bi-moon-stars';
    if (lower.includes('bath')) return 'bi-droplet';
    if (lower.includes('desk')) return 'bi-laptop';
    if (lower.includes('park')) return 'bi-p-circle';
    return 'bi-check-circle';
  }

  getStatusBadge(status: string): string {
    switch (status) {
      case 'vacant': return 'badge-soft-success';
      case 'occupied': return 'badge-soft-danger';
      case 'maintenance': return 'badge-soft-warning';
      case 'cleaning': return 'badge-soft-primary';
      default: return 'badge-soft-secondary';
    }
  }

  openAddModal() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to add rooms.');
      return;
    }
    this.editingRoom = null;
    this.selectedAmenities = ['WiFi', 'TV'];
    const defaultFloor = this.selectedFloorFilter()
      ? Number(this.selectedFloorFilter())
      : (this.floorsList()[0]?.floor_number || 1);
    this.roomForm.reset({ floor: defaultFloor, max_occupancy: 2, price_per_night: 1500 });
    this.showModal.set(true);
  }

  openEditModal(room: Room) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to edit rooms.');
      return;
    }
    this.editingRoom = room;
    this.roomForm.patchValue({
      room_number: room.room_number,
      room_type: room.room_type,
      floor: room.floor,
      price_per_night: room.price_per_night,
      max_occupancy: room.max_occupancy
    });
    this.selectedAmenities = this.getRoomAmenities(room);
    this.showModal.set(true);
  }

  closeModal() {
    this.showModal.set(false);
    this.editingRoom = null;
  }

  toggleAmenity(amenity: string) {
    const idx = this.selectedAmenities.indexOf(amenity);
    if (idx > -1) {
      this.selectedAmenities.splice(idx, 1);
    } else {
      this.selectedAmenities.push(amenity);
    }

    // Automatically adapt price per night to preset if AC is toggled
    if (amenity === 'AC') {
      const cfg = this.getSelectedRoomTypeConfig();
      if (cfg) {
        const isAc = this.selectedAmenities.includes('AC');
        const preset = isAc ? cfg.preset_ac_price : cfg.preset_non_ac_price;
        this.roomForm.patchValue({ price_per_night: preset });
      }
    }
  }

  saveRoom() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to save rooms.');
      return;
    }
    if (this.roomForm.invalid) return;
    const data = {
      ...this.roomForm.value,
      amenities: this.selectedAmenities
    };

    if (this.editingRoom) {
      this.roomService.updateRoom(this.editingRoom.id!, data).subscribe({
        next: () => {
          this.notification.success('Room updated successfully');
          this.closeModal();
          this.loadFloors();
          this.loadRooms();
        },
        error: () => this.notification.error('Failed to update room')
      });
    } else {
      this.roomService.createRoom(data).subscribe({
        next: () => {
          this.notification.success('Room added successfully');
          this.closeModal();
          this.loadFloors();
          this.loadRooms();
        },
        error: (err) => this.notification.error(err.error?.error || 'Failed to add room')
      });
    }
  }

  changeStatus(room: Room, event: Event) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to modify status.');
      return;
    }
    const status = (event.target as HTMLSelectElement).value;
    this.roomService.updateStatus(room.id!, status).subscribe({
      next: () => {
        this.notification.success('Room status updated to ' + status);
        this.loadRooms();
      },
      error: () => this.notification.error('Failed to update status')
    });
  }

  toggleActive(room: Room) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to toggle active status.');
      return;
    }
    this.roomService.toggleActive(room.id!).subscribe({
      next: () => {
        this.notification.success('Room active status toggled');
        this.loadRooms();
      },
      error: () => this.notification.error('Failed to toggle active status')
    });
  }

  deleteRoom(room: Room) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to delete rooms.');
      return;
    }
    if (confirm(`Move Room ${room.room_number} to Recycle Bin? (It can be restored anytime from Settings & Trash)`)) {
      this.roomService.deleteRoom(room.id!).subscribe({
        next: () => {
          this.notification.success(`Room ${room.room_number} moved to Recycle Bin`);
          this.loadFloors();
          this.loadRooms();
        },
        error: () => this.notification.error('Failed to move room to recycle bin')
      });
    }
  }
}
