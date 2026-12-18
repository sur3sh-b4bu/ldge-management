import { Component, OnInit, signal, computed } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { GuestService } from '../../services/guest.service';
import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notification.service';
import { Guest } from '../../models/guest.model';

@Component({
  selector: 'app-guest-list',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, ReactiveFormsModule, DatePipe, CurrencyPipe],
  template: `
    <div class="container-fluid px-0">
      <!-- Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
        <div>
          <h2 class="fw-bold mb-1 text-dark tracking-tight">Guest Directory</h2>
          <p class="text-muted mb-0 small">Manage guest records, identity verification, contact information, and history.</p>
        </div>
        <div class="d-flex gap-2">
          <button class="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="exportGuestsCSV()">
            <i class="bi bi-download"></i> Export CSV
          </button>
          @if (authService.isAdmin()) {
            <button class="btn btn-primary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="openAddModal()">
              <i class="bi bi-person-plus-fill"></i> Register New Guest
            </button>
          }
        </div>
      </div>

      <!-- Search Toolbar -->
      <div class="card border-0 shadow-sm mb-4">
        <div class="card-body p-3">
          <div class="row align-items-center">
            <div class="col-md-6">
              <div class="input-group">
                <span class="input-group-text bg-light border-end-0 text-muted"><i class="bi bi-search"></i></span>
                <input type="text" class="form-control border-start-0 ps-0"
                       placeholder="Search guests by name, phone, email, or Aadhar..."
                       [ngModel]="searchTerm()" (ngModelChange)="onSearchChange($event)">
                @if (searchTerm()) {
                  <button class="btn btn-outline-secondary" (click)="clearSearch()">
                    <i class="bi bi-x-lg"></i>
                  </button>
                }
              </div>
            </div>
            <div class="col-md-6 text-md-end mt-2 mt-md-0">
              <span class="text-muted small">Total Registered Guests: <strong class="text-dark">{{ guests().length }}</strong></span>
            </div>
          </div>
        </div>
      </div>

      <!-- Guests Table -->
      <div class="card border-0 shadow-sm">
        <div class="card-body p-0">
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th class="ps-4">Guest Name</th>
                  <th>ID Proof (Aadhar)</th>
                  <th>Contact Info</th>
                  <th>Location</th>
                  <th>Gender & Nat.</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (guest of guests(); track guest.id) {
                  <tr>
                    <td class="ps-4">
                      <div class="d-flex align-items-center">
                        <div class="avatar-circle me-3 border" [ngStyle]="{'background-color': getAvatarColor(guest.full_name)}">
                          {{ getInitials(guest.full_name) }}
                        </div>
                        <div>
                          <div class="fw-bold text-dark">{{ guest.full_name }}</div>
                          <div class="text-muted small">ID: #GST-{{ guest.id }}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div class="d-flex align-items-center gap-1">
                        <span class="badge bg-light text-dark border font-monospace">
                          {{ showFullAadharId() === guest.id ? guest.aadhar_number : maskAadhar(guest.aadhar_number) }}
                        </span>
                        <button class="btn btn-sm btn-link text-muted p-0 ms-1" (click)="toggleAadhar(guest.id!)"
                                [title]="showFullAadharId() === guest.id ? 'Hide' : 'Reveal'">
                          <i class="bi" [ngClass]="showFullAadharId() === guest.id ? 'bi-eye-slash' : 'bi-eye'"></i>
                        </button>
                      </div>
                    </td>
                    <td>
                      <div class="d-flex flex-column small">
                        <a [href]="'tel:' + guest.phone" class="text-decoration-none text-dark fw-semibold">
                          <i class="bi bi-telephone-fill text-primary me-1 small"></i>{{ guest.phone }}
                        </a>
                        @if (guest.email) {
                          <a [href]="'mailto:' + guest.email" class="text-decoration-none text-muted">
                            <i class="bi bi-envelope text-secondary me-1 small"></i>{{ guest.email }}
                          </a>
                        }
                      </div>
                    </td>
                    <td>
                      <div class="small">
                        <div class="fw-medium text-dark">{{ guest.city || '—' }}, {{ guest.state || '' }}</div>
                        @if (guest.pincode) {
                          <div class="text-muted">Pin: {{ guest.pincode }}</div>
                        }
                      </div>
                    </td>
                    <td>
                      <span class="badge bg-light text-secondary border me-1">{{ guest.gender || 'Not specified' }}</span>
                      <span class="badge bg-light text-secondary border">{{ guest.nationality || 'Indian' }}</span>
                    </td>
                    <td>
                      <div class="d-flex gap-1">
                        <button class="btn btn-sm btn-outline-info" (click)="viewStayHistory(guest)" title="View Stay History">
                          <i class="bi bi-clock-history"></i>
                        </button>
                        @if (authService.isAdmin()) {
                          <button class="btn btn-sm btn-outline-primary" (click)="openEditModal(guest)" title="Edit Guest">
                            <i class="bi bi-pencil"></i>
                          </button>
                        }
                        <a routerLink="/bookings" class="btn btn-sm btn-outline-success" title="New Booking for this guest">
                          <i class="bi bi-calendar-plus"></i>
                        </a>
                        @if (authService.isAdmin()) {
                          <button class="btn btn-sm btn-outline-danger" (click)="deleteGuest(guest)" title="Move to Recycle Bin">
                            <i class="bi bi-trash"></i>
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="text-center text-muted py-5">
                      <i class="bi bi-people fs-1 opacity-25 d-block mb-2"></i>
                      No guests found
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- Guest Modal -->
    @if (showModal()) {
      <div class="modal fade show" style="display: block;" tabindex="-1">
        <div class="modal-dialog modal-lg modal-dialog-centered">
          <div class="modal-content shadow-lg">
            <div class="modal-header">
              <h5 class="modal-title fw-bold">
                <i class="bi bi-person-badge text-primary me-2"></i>{{ editingGuest ? 'Edit Guest Profile' : 'Register New Guest' }}
              </h5>
              <button type="button" class="btn-close" (click)="closeModal()"></button>
            </div>
            <form [formGroup]="guestForm" (ngSubmit)="saveGuest()">
              <div class="modal-body">
                <div class="row g-3">
                  <div class="col-md-6">
                    <label class="form-label">Full Legal Name *</label>
                    <input type="text" class="form-control" formControlName="full_name" placeholder="First and last name">
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Aadhar Number (12 Digits) *</label>
                    <input type="text" class="form-control" formControlName="aadhar_number" maxlength="12" placeholder="123456789012">
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Phone Number *</label>
                    <input type="text" class="form-control" formControlName="phone" maxlength="10" placeholder="10-digit mobile number">
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Email Address</label>
                    <input type="email" class="form-control" formControlName="email" placeholder="email@example.com">
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Gender</label>
                    <select class="form-select" formControlName="gender">
                      <option value="">Select Gender</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Nationality</label>
                    <input type="text" class="form-control" formControlName="nationality">
                  </div>
                  <div class="col-12">
                    <label class="form-label">Permanent Address</label>
                    <input type="text" class="form-control" formControlName="address" placeholder="Street / House #">
                  </div>
                  <div class="col-md-4">
                    <label class="form-label">City</label>
                    <input type="text" class="form-control" formControlName="city">
                  </div>
                  <div class="col-md-4">
                    <label class="form-label">State</label>
                    <input type="text" class="form-control" formControlName="state">
                  </div>
                  <div class="col-md-4">
                    <label class="form-label">Pincode</label>
                    <input type="text" class="form-control" formControlName="pincode" maxlength="6">
                  </div>
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-light" (click)="closeModal()">Cancel</button>
                <button type="submit" class="btn btn-primary" [disabled]="guestForm.invalid">
                  {{ editingGuest ? 'Save Changes' : 'Register Guest' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show"></div>
    }

    <!-- Stay History Modal -->
    @if (selectedGuestHistory(); as guest) {
      <div class="modal fade show" style="display: block;" tabindex="-1">
        <div class="modal-dialog modal-lg modal-dialog-centered">
          <div class="modal-content shadow-lg">
            <div class="modal-header bg-light">
              <div>
                <h5 class="modal-title fw-bold text-dark mb-0">
                  <i class="bi bi-clock-history text-primary me-2"></i>Stay History: {{ guest.full_name }}
                </h5>
                <small class="text-muted">Aadhar: {{ guest.aadhar_number }} • Phone: {{ guest.phone }}</small>
              </div>
              <button type="button" class="btn-close" (click)="selectedGuestHistory.set(null)"></button>
            </div>
            <div class="modal-body p-0">
              <div class="table-responsive">
                <table class="table table-hover align-middle mb-0">
                  <thead class="table-light">
                    <tr>
                      <th class="ps-3">Booking ID</th>
                      <th>Room</th>
                      <th>Dates</th>
                      <th>Status</th>
                      <th class="text-end pe-3">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (h of guestHistoryList(); track h.id) {
                      <tr>
                        <td class="ps-3 fw-bold">{{ h.booking_id }}</td>
                        <td>Room {{ h.room_number }} ({{ h.room_type }})</td>
                        <td>{{ h.check_in_date | date:'mediumDate' }} → {{ h.check_out_date | date:'mediumDate' }}</td>
                        <td><span class="badge bg-light text-dark border">{{ h.status | uppercase }}</span></td>
                        <td class="text-end pe-3 fw-bold text-primary">{{ h.total_amount | currency:'INR':'symbol':'1.0-0' }}</td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="5" class="text-center text-muted py-4">No past bookings found for this guest.</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-light" (click)="selectedGuestHistory.set(null)">Close</button>
            </div>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show"></div>
    }
  `
})
export class GuestListComponent implements OnInit {
  guests = signal<Guest[]>([]);
  searchTerm = signal<string>('');
  showModal = signal<boolean>(false);
  showFullAadharId = signal<number | null>(null);
  editingGuest: Guest | null = null;
  guestForm: FormGroup;
  selectedGuestHistory = signal<Guest | null>(null);
  guestHistoryList = signal<any[]>([]);
  private searchTimeout: any;

  constructor(
    public authService: AuthService,
    private guestService: GuestService,
    private notification: NotificationService,
    private fb: FormBuilder
  ) {
    this.guestForm = this.fb.group({
      full_name: ['', Validators.required],
      aadhar_number: ['', [Validators.required, Validators.pattern(/^\d{12}$/)]],
      phone: ['', [Validators.required, Validators.pattern(/^\d{10}$/)]],
      email: [''],
      gender: [''],
      nationality: ['Indian'],
      address: [''],
      city: [''],
      state: [''],
      pincode: ['']
    });
  }

  ngOnInit() {
    this.loadGuests();
  }

  loadGuests() {
    this.guestService.getGuests(this.searchTerm() || undefined).subscribe({
      next: (guests) => this.guests.set(guests),
      error: () => this.notification.error('Failed to load guests')
    });
  }

  onSearchChange(term: string) {
    this.searchTerm.set(term);
    clearTimeout(this.searchTimeout);
    this.searchTimeout = setTimeout(() => {
      if (term && term.length >= 2) {
        this.guestService.searchGuests(term).subscribe({
          next: (guests) => this.guests.set(guests),
          error: () => this.loadGuests()
        });
      } else if (!term) {
        this.loadGuests();
      }
    }, 300);
  }

  clearSearch() {
    this.searchTerm.set('');
    this.loadGuests();
  }

  maskAadhar(aadhar: string): string {
    if (!aadhar || aadhar.length < 4) return aadhar;
    return '•••• •••• ' + aadhar.slice(-4);
  }

  toggleAadhar(id: number) {
    this.showFullAadharId.update(current => current === id ? null : id);
  }

  getInitials(name: string): string {
    return name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase();
  }

  getAvatarColor(name: string): string {
    const colors = ['#e0e7ff', '#ecfdf5', '#fef3c7', '#fce7f3', '#ecfeff'];
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
    return colors[Math.abs(hash) % colors.length];
  }

  openAddModal() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to register guests.');
      return;
    }
    this.editingGuest = null;
    this.guestForm.reset({ nationality: 'Indian' });
    this.showModal.set(true);
  }

  openEditModal(guest: Guest) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to edit guest details.');
      return;
    }
    this.editingGuest = guest;
    this.guestForm.patchValue(guest);
    this.showModal.set(true);
  }

  closeModal() {
    this.showModal.set(false);
    this.editingGuest = null;
  }

  viewStayHistory(guest: Guest) {
    this.selectedGuestHistory.set(guest);
    this.guestHistoryList.set([]);
    this.guestService.getGuestBookings(guest.id!).subscribe({
      next: (bookings) => this.guestHistoryList.set(bookings),
      error: () => this.guestHistoryList.set([])
    });
  }

  exportGuestsCSV() {
    const list = this.guests();
    if (!list.length) {
      this.notification.error('No guests to export.');
      return;
    }
    const headers = ['Guest ID', 'Full Name', 'Aadhar', 'Phone', 'Email', 'City', 'State', 'Nationality'];
    const rows = list.map(g => [
      g.id,
      `"${g.full_name}"`,
      `"${g.aadhar_number}"`,
      g.phone,
      g.email || '',
      `"${g.city || ''}"`,
      `"${g.state || ''}"`,
      g.nationality || 'Indian'
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `guests_directory_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.notification.success('Guest directory exported to CSV');
  }

  deleteGuest(guest: Guest) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to delete guests.');
      return;
    }
    if (confirm(`Move guest "${guest.full_name}" to Recycle Bin? (It can be restored anytime from Settings & Trash)`)) {
      this.guestService.deleteGuest(guest.id!).subscribe({
        next: () => {
          this.notification.success(`Guest moved to Recycle Bin`);
          this.loadGuests();
        },
        error: () => this.notification.error('Failed to move guest to recycle bin')
      });
    }
  }

  saveGuest() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to save guests.');
      return;
    }
    if (this.guestForm.invalid) return;
    const data = this.guestForm.value;

    if (this.editingGuest) {
      this.guestService.updateGuest(this.editingGuest.id!, data).subscribe({
        next: () => {
          this.notification.success('Guest updated successfully');
          this.closeModal();
          this.loadGuests();
        },
        error: () => this.notification.error('Failed to update guest')
      });
    } else {
      this.guestService.createGuest(data).subscribe({
        next: () => {
          this.notification.success('Guest registered successfully');
          this.closeModal();
          this.loadGuests();
        },
        error: () => this.notification.error('Failed to register guest')
      });
    }
  }
}
