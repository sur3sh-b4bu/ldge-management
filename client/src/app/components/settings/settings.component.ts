import { Component, OnInit, signal, computed } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { SettingsService } from '../../services/settings.service';
import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notification.service';
import { User, RecycleBinItem, RecycleBinResponse, RoomTypeConfig, AmenityConfig } from '../../models/user.model';
import { AMENITIES_LIST } from '../../models/room.model';

interface PricingRule {
  id: number;
  room_type: string;
  is_ac: number;
  base_price: string | number;
  cgst_rate: string | number;
  sgst_rate: string | number;
  total_price: string | number;
  extra_bed_price: string | number;
}

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, DatePipe, DecimalPipe],
  template: `
    <div class="container-fluid px-0">
      <!-- Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
        <div>
          <h2 class="fw-bold mb-1 text-dark tracking-tight">System Settings & Master Configuration</h2>
          <p class="text-muted mb-0 small">
            Master Admin control for Room Types & preset tariffs, Google Maps GPS navigation, lodge profile, and zero-loss audit.
          </p>
        </div>
        <div class="d-flex align-items-center gap-2">
          <span class="badge badge-soft-primary px-3 py-2 fs-6">
            <i class="bi bi-shield-lock-fill me-1 text-primary"></i>
            Master Administrator: {{ authService.currentUser()?.full_name || 'Admin' }}
          </span>
        </div>
      </div>

      <!-- Navigation Tabs -->
      <div class="card border-0 shadow-sm mb-4">
        <div class="card-body p-2">
          <ul class="nav nav-pills gap-1 flex-wrap">
            <li class="nav-item">
              <button class="nav-link py-2 px-3 fw-semibold small d-flex align-items-center gap-2 rounded-3"
                      [class.active]="activeTab() === 'types'"
                      (click)="activeTab.set('types'); loadRoomTypes()">
                <i class="bi bi-door-open-fill text-primary"></i> Room Types & Presets
              </button>
            </li>
            <li class="nav-item">
              <button class="nav-link py-2 px-3 fw-semibold small d-flex align-items-center gap-2 rounded-3"
                      [class.active]="activeTab() === 'maps'"
                      (click)="activeTab.set('maps')">
                <i class="bi bi-geo-alt-fill text-danger"></i> Google Maps & Navigation
              </button>
            </li>
            <li class="nav-item">
              <button class="nav-link py-2 px-3 fw-semibold small d-flex align-items-center gap-2 rounded-3"
                      [class.active]="activeTab() === 'pricing'"
                      (click)="activeTab.set('pricing'); loadPricingRules()">
                <i class="bi bi-tag-fill text-warning"></i> Active Tariffs & GST Rules
              </button>
            </li>
            <li class="nav-item">
              <button class="nav-link py-2 px-3 fw-semibold small d-flex align-items-center gap-2 rounded-3"
                      [class.active]="activeTab() === 'profile'"
                      (click)="activeTab.set('profile')">
                <i class="bi bi-building text-info"></i> Lodge Profile & Policies
              </button>
            </li>
            <li class="nav-item">
              <button class="nav-link py-2 px-3 fw-semibold small d-flex align-items-center gap-2 rounded-3"
                      [class.active]="activeTab() === 'footer'"
                      (click)="activeTab.set('footer')">
                <i class="bi bi-telephone-inbound-fill text-primary"></i> Footer &amp; Contacts
              </button>
            </li>
            <li class="nav-item">
              <button class="nav-link py-2 px-3 fw-semibold small d-flex align-items-center gap-2 rounded-3"
                      [class.active]="activeTab() === 'users'"
                      (click)="activeTab.set('users'); loadUsers()">
                <i class="bi bi-shield-lock text-success"></i> User Access & Roles
              </button>
            </li>
            <li class="nav-item">
              <button class="nav-link py-2 px-3 fw-semibold small d-flex align-items-center gap-2 rounded-3"
                      [class.active]="activeTab() === 'recycle'"
                      (click)="activeTab.set('recycle'); loadRecycleBin()">
                <i class="bi bi-trash3-fill text-danger"></i> Recycle Bin (Zero-Loss)
                @if (recycleBin()?.totalDeleted) {
                  <span class="badge bg-danger ms-1">{{ recycleBin()?.totalDeleted }}</span>
                }
              </button>
            </li>
          </ul>
        </div>
      </div>

      <!-- TAB 1: MASTER ADMIN ROOM TYPES & PRESET PRICING -->
      @if (activeTab() === 'types') {
        <div class="card border-0 shadow-sm mb-4">
          <div class="card-header bg-white border-0 pt-4 pb-2 px-4 d-flex flex-wrap justify-content-between align-items-center gap-3">
            <div>
              <h5 class="fw-bold text-dark mb-1">
                <i class="bi bi-sliders2 text-primary me-2"></i>Master Room Types & Preset Pricing Manager
              </h5>
              <small class="text-muted">
                Add, edit, or customize room types (Single, Double, Suite, Deluxe, + custom). Preset AC and Non-AC rates automatically populate in the Room Editor.
              </small>
            </div>
            <div class="d-flex gap-2">
              <button class="btn btn-outline-primary btn-sm" (click)="loadRoomTypes()">
                <i class="bi bi-arrow-clockwise me-1"></i> Refresh Types
              </button>
              <button class="btn btn-primary btn-sm fw-bold shadow-sm" (click)="openAddTypeModal()">
                <i class="bi bi-plus-lg me-1"></i> Add New Room Type
              </button>
            </div>
          </div>

          <div class="card-body p-4">
            <div class="alert alert-primary border-primary-subtle d-flex align-items-center mb-4">
              <i class="bi bi-info-circle-fill fs-4 text-primary me-3"></i>
              <div class="small">
                <strong>Master Admin Automation:</strong>
                Setting preset amounts here allows the Front Desk and Room Rack to automatically prefill room pricing when creating or editing rooms.
                All calculations include standard <strong>5% GST (2.5% CGST + 2.5% SGST)</strong>.
              </div>
            </div>

            <div class="row g-4">
              @for (type of roomTypes(); track type.id || type.name) {
                <div class="col-md-6 col-xl-3">
                  <div class="card h-100 border p-3 rounded-4 shadow-sm position-relative">
                    <div class="d-flex justify-content-between align-items-center mb-2">
                      <span class="badge bg-primary text-white fw-bold">ROOM TYPE</span>
                      <span class="badge bg-light text-muted border">ID #{{ type.id || 'SYS' }}</span>
                    </div>

                    <!-- Type Name -->
                    <div class="mb-3">
                      <label class="form-label small fw-bold text-muted mb-1">Type Name</label>
                      <input type="text" class="form-control form-control-sm fw-bold fs-6"
                             [(ngModel)]="type.name">
                    </div>

                    <!-- Description -->
                    <div class="mb-3">
                      <label class="form-label small fw-bold text-muted mb-1">Description / Notes</label>
                      <input type="text" class="form-control form-control-sm"
                             [(ngModel)]="type.description" placeholder="e.g. Spacious coastal room">
                    </div>

                    <!-- Preset AC Price -->
                    <div class="mb-2">
                      <label class="form-label small fw-bold text-primary mb-1">
                        <i class="bi bi-snow me-1"></i>Preset AC Rate (₹)
                      </label>
                      <div class="input-group input-group-sm">
                        <span class="input-group-text">₹</span>
                        <input type="number" class="form-control fw-bold" [(ngModel)]="type.preset_ac_price">
                      </div>
                      <small class="text-muted d-block mt-1">
                        Total with 5% GST: <strong>₹{{ calculateTotalWithGst(type.preset_ac_price) | number }}</strong>
                      </small>
                    </div>

                    <!-- Preset Non-AC Price -->
                    <div class="mb-3">
                      <label class="form-label small fw-bold text-secondary mb-1">
                        <i class="bi bi-wind me-1"></i>Preset Non-AC Rate (₹)
                      </label>
                      <div class="input-group input-group-sm">
                        <span class="input-group-text">₹</span>
                        <input type="number" class="form-control fw-bold" [(ngModel)]="type.preset_non_ac_price">
                      </div>
                      <small class="text-muted d-block mt-1">
                        Total with 5% GST: <strong>₹{{ calculateTotalWithGst(type.preset_non_ac_price) | number }}</strong>
                      </small>
                    </div>

                    <!-- Default Max Occupancy -->
                    <div class="mb-2">
                      <label class="form-label small fw-bold text-muted mb-1">Default Max Guests</label>
                      <input type="number" class="form-control form-control-sm" [(ngModel)]="type.default_occupancy" min="1" max="10">
                    </div>

                    <!-- Editable Default Amenities per Room Type -->
                    <div class="mb-3">
                      <label class="form-label small fw-bold text-muted mb-1">Default Amenities (Click to toggle)</label>
                      <div class="d-flex flex-wrap gap-1">
                        @for (am of amenityNames(); track am) {
                          <button type="button"
                                  class="btn btn-xs rounded-pill px-2 py-0 border"
                                  style="font-size: 0.7rem;"
                                  [class.btn-primary]="(type.default_amenities || []).includes(am)"
                                  [class.text-white]="(type.default_amenities || []).includes(am)"
                                  [class.btn-light]="!(type.default_amenities || []).includes(am)"
                                  [class.text-muted]="!(type.default_amenities || []).includes(am)"
                                  (click)="toggleTypeDefaultAmenity(type, am)">
                            {{ am }}
                          </button>
                        }
                      </div>
                    </div>

                    <!-- Actions -->
                    <div class="d-flex gap-2 mt-auto pt-2 border-top">
                      <button class="btn btn-sm btn-primary flex-grow-1 fw-bold" (click)="saveRoomType(type)">
                        <i class="bi bi-check-lg me-1"></i> Save Preset
                      </button>
                      <button class="btn btn-sm btn-outline-danger" (click)="deleteRoomType(type)" title="Delete Type">
                        <i class="bi bi-trash"></i>
                      </button>
                    </div>
                  </div>
                </div>
              }
            </div>

            <!-- MASTER AMENITIES MANAGER (CUSTOMIZABLE) -->
            <div class="mt-4 pt-4 border-top">
              <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
                <div>
                  <h6 class="fw-bold text-dark mb-0">
                    <i class="bi bi-stars text-warning me-2"></i>Master Amenities Manager (Customizable)
                  </h6>
                  <small class="text-muted">Add or archive custom amenities used across Room Types and Room Management.</small>
                </div>
                <span class="badge bg-light text-dark border">{{ masterAmenities().length }} Amenities Active</span>
              </div>

              <div class="row g-2 align-items-center mb-3">
                <div class="col-md-5">
                  <input type="text" class="form-control form-control-sm" [(ngModel)]="newAmenityName"
                         placeholder="Enter new amenity (e.g. Sea View, Geyser, Breakfast, Parking)..."
                         (keyup.enter)="addMasterAmenity()">
                </div>
                <div class="col-md-4">
                  <select class="form-select form-select-sm" [(ngModel)]="newAmenityIcon">
                    <option value="bi-check-circle">Default Icon (Check)</option>
                    <option value="bi-snow">AC / Cooling</option>
                    <option value="bi-wifi">Wi-Fi / Internet</option>
                    <option value="bi-tv">TV / Entertainment</option>
                    <option value="bi-water">Hot Water / Geyser / Sea View</option>
                    <option value="bi-fan">Ceiling Fan</option>
                    <option value="bi-moon-stars">Bed / Sleeping</option>
                    <option value="bi-house-heart">Balcony / View</option>
                    <option value="bi-cup-straw">Mini Bar / Dining</option>
                    <option value="bi-bell">Room Service</option>
                    <option value="bi-p-circle">Parking</option>
                    <option value="bi-laptop">Work Desk</option>
                  </select>
                </div>
                <div class="col-md-3">
                  <button type="button" class="btn btn-sm btn-success w-100 fw-bold"
                          [disabled]="!newAmenityName.trim()"
                          (click)="addMasterAmenity()">
                    <i class="bi bi-plus-lg me-1"></i>Add New Amenity
                  </button>
                </div>
              </div>

              <div class="d-flex flex-wrap gap-2 p-3 bg-light rounded-3 border">
                @for (am of masterAmenities(); track am.id || am.name) {
                  <span class="badge bg-white text-dark border px-2 py-1 d-inline-flex align-items-center gap-2 shadow-sm">
                    <i class="bi text-primary" [ngClass]="am.icon || 'bi-check-circle'"></i>
                    <span class="fw-semibold">{{ am.name }}</span>
                    @if (am.id) {
                      <button type="button" class="btn-close" style="font-size: 0.55rem;"
                              (click)="deleteMasterAmenity(am)" title="Archive amenity"></button>
                    }
                  </span>
                }
              </div>
            </div>
          </div>
        </div>
      }

      <!-- TAB 2: GOOGLE MAPS & DIRECT NAVIGATION INTEGRATION -->
      @if (activeTab() === 'maps') {
        <div class="card border-0 shadow-sm mb-4">
          <div class="card-header bg-white border-0 pt-4 pb-2 px-4 d-flex flex-wrap justify-content-between align-items-center gap-3">
            <div>
              <h5 class="fw-bold text-dark mb-1">
                <i class="bi bi-geo-alt-fill text-danger me-2"></i>Google Maps GPS & Location Integration
              </h5>
              <small class="text-muted">
                Configure your verified Tuticorin lodge coordinates. Powers the live interactive Google Map and 1-click turn-by-turn navigation for guests.
              </small>
            </div>
            <button class="btn btn-outline-danger btn-sm fw-bold shadow-sm" (click)="autoPinTuticorin()">
              <i class="bi bi-pin-map-fill me-1"></i> Auto-Pin Tuticorin Beach (8.8053, 78.1557)
            </button>
          </div>

          <div class="card-body p-4">
            <div class="row g-4">
              <!-- Left Column: Settings Form -->
              <div class="col-lg-6">
                <form [formGroup]="mapsForm" (ngSubmit)="saveMapsSettings()">
                  <div class="row g-3">
                    <div class="col-md-6">
                      <label class="form-label small fw-bold text-muted">Lodge Latitude *</label>
                      <input type="text" class="form-control font-monospace" formControlName="google_maps_latitude"
                             (input)="updateMapPreview()" placeholder="e.g. 8.8053">
                    </div>
                    <div class="col-md-6">
                      <label class="form-label small fw-bold text-muted">Lodge Longitude *</label>
                      <input type="text" class="form-control font-monospace" formControlName="google_maps_longitude"
                             (input)="updateMapPreview()" placeholder="e.g. 78.1557">
                    </div>
                    <div class="col-12">
                      <label class="form-label small fw-bold text-muted">Display Location Name & Address</label>
                      <input type="text" class="form-control" formControlName="google_maps_location_name"
                             placeholder="e.g. Pearl City Beach & Roche Park, 12 Beach Road, Tuticorin - 628001">
                    </div>
                    <div class="col-12">
                      <label class="form-label small fw-bold text-muted">Nearby Key Landmark</label>
                      <input type="text" class="form-control" formControlName="google_maps_landmark"
                             placeholder="e.g. Opposite Roche Park Promenade, 200m from Pearl City Beach">
                    </div>
                    <div class="col-12">
                      <label class="form-label small fw-bold text-muted">Direct Google Maps Navigation URL *</label>
                      <input type="text" class="form-control font-monospace small" formControlName="google_maps_directions_url"
                             placeholder="https://www.google.com/maps/dir/?api=1&destination=8.8053,78.1557">
                      <small class="text-muted">Clicking this link opens Google Maps navigation with turn-by-turn driving & walking directions.</small>
                    </div>
                    <div class="col-12">
                      <label class="form-label small fw-bold text-muted">Google Maps Embed URL</label>
                      <input type="text" class="form-control font-monospace small" formControlName="google_maps_embed_url"
                             (input)="updateMapPreview()"
                             placeholder="https://maps.google.com/maps?q=8.8053,78.1557&hl=en&z=15&output=embed">
                    </div>
                    <div class="col-12 d-flex gap-2 mt-4">
                      <button type="submit" class="btn btn-primary px-4 fw-bold shadow-sm">
                        <i class="bi bi-save me-1"></i> Save Google Maps Settings
                      </button>
                      <a [href]="mapsForm.get('google_maps_directions_url')?.value || 'https://www.google.com/maps/dir/?api=1&destination=8.8053,78.1557'"
                         target="_blank" class="btn btn-outline-danger fw-semibold">
                        <i class="bi bi-arrow-up-right me-1"></i> Test Navigation Link
                      </a>
                    </div>
                  </div>
                </form>
              </div>

              <!-- Right Column: Live Map Preview -->
              <div class="col-lg-6">
                <div class="card border rounded-4 overflow-hidden shadow-sm h-100 bg-light">
                  <div class="card-header bg-white py-2 px-3 border-bottom d-flex justify-content-between align-items-center">
                    <span class="small fw-bold text-dark"><i class="bi bi-broadcast me-1 text-danger"></i>Live Map Preview</span>
                    <span class="badge bg-success-subtle text-success small">Verified Tuticorin Pinpoint</span>
                  </div>
                  <div class="card-body p-0 d-flex flex-column" style="min-height: 320px;">
                    @if (sanitizedMapPreviewUrl) {
                      <iframe [src]="sanitizedMapPreviewUrl"
                              class="w-100 h-100 border-0 flex-grow-1"
                              style="min-height: 320px;"
                              loading="lazy" allowfullscreen>
                      </iframe>
                    } @else {
                      <div class="p-5 text-center text-muted m-auto">
                        <i class="bi bi-map fs-1 text-muted opacity-50 mb-2 d-block"></i>
                        <span>Enter coordinates to render live map preview</span>
                      </div>
                    }
                  </div>
                  <div class="card-footer bg-white py-2 px-3 small text-muted">
                    <i class="bi bi-pin-map text-danger me-1"></i>
                    <strong>Target:</strong> {{ mapsForm.get('google_maps_location_name')?.value || 'Pearl City Beach, Tuticorin' }}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- TAB 3: ACTIVE TARIFFS & GST RULES -->
      @if (activeTab() === 'pricing') {
        <div class="card border-0 shadow-sm mb-4">
          <div class="card-header bg-white border-0 pt-4 pb-2 px-4 d-flex justify-content-between align-items-center">
            <div>
              <h5 class="fw-bold text-dark mb-1"><i class="bi bi-sliders text-primary me-2"></i>Active Room Tariffs & GST Engine</h5>
              <small class="text-muted">Directly matches the handwritten tariff slip: AC & Non-AC base rents, 2.5% CGST, 2.5% SGST, and Extra Bed charges.</small>
            </div>
            <button class="btn btn-outline-primary btn-sm" (click)="loadPricingRules()">
              <i class="bi bi-arrow-clockwise me-1"></i> Refresh Rates
            </button>
          </div>

          <div class="card-body p-4">
            <div class="alert alert-primary border-primary-subtle d-flex align-items-center mb-4">
              <i class="bi bi-info-circle-fill fs-4 text-primary me-3"></i>
              <div class="small">
                <strong>Configurable Pricing Formula:</strong>
                <code>Total Rate = Base Price + (Base × CGST 2.5%) + (Base × SGST 2.5%)</code>.
                Any adjustments saved here update all online booking quotes and front desk invoices immediately.
              </div>
            </div>

            <div class="row g-4">
              @for (rule of pricingRules(); track rule.id) {
                <div class="col-md-6 col-xl-3">
                  <div class="card h-100 border p-3 rounded-4 shadow-sm" [class.border-primary]="rule.is_ac === 1">
                    <div class="d-flex justify-content-between align-items-center mb-2">
                      <span class="badge" [ngClass]="rule.is_ac === 1 ? 'bg-primary' : 'bg-secondary'">
                        {{ rule.is_ac === 1 ? 'AC' : 'NON-AC' }}
                      </span>
                      <span class="badge bg-light text-dark border">ID #{{ rule.id }}</span>
                    </div>

                    <h5 class="fw-bold text-dark mb-1">{{ rule.room_type }}</h5>
                    <div class="small text-muted mb-3">{{ rule.is_ac === 1 ? 'Air Conditioned' : 'Non-Air Conditioned' }}</div>

                    <!-- Input Fields -->
                    <div class="mb-2">
                      <label class="form-label small fw-bold text-muted mb-1">Base Rent (₹)</label>
                      <input type="number" class="form-control form-control-sm fw-bold"
                             [(ngModel)]="rule.base_price" (input)="recalculateRule(rule)">
                    </div>

                    <div class="row g-2 mb-2">
                      <div class="col-6">
                        <label class="form-label small fw-bold text-muted mb-1">CGST (%)</label>
                        <input type="number" step="0.1" class="form-control form-control-sm"
                               [(ngModel)]="rule.cgst_rate" (input)="recalculateRule(rule)">
                      </div>
                      <div class="col-6">
                        <label class="form-label small fw-bold text-muted mb-1">SGST (%)</label>
                        <input type="number" step="0.1" class="form-control form-control-sm"
                               [(ngModel)]="rule.sgst_rate" (input)="recalculateRule(rule)">
                      </div>
                    </div>

                    <div class="mb-3">
                      <label class="form-label small fw-bold text-muted mb-1">Extra Bed Charge (₹)</label>
                      <input type="number" class="form-control form-control-sm"
                             [(ngModel)]="rule.extra_bed_price">
                    </div>

                    <!-- Total Display -->
                    <div class="p-3 bg-light rounded-3 border text-center mt-auto mb-3">
                      <div class="small text-muted">Calculated Total per Night:</div>
                      <div class="fs-4 fw-bolder text-primary">₹{{ rule.total_price | number }}</div>
                      <small class="text-muted">(Base ₹{{ rule.base_price }} + 5% GST)</small>
                    </div>

                    <button class="btn btn-sm btn-primary w-100 fw-bold" (click)="savePricingRule(rule)">
                      <i class="bi bi-check-lg me-1"></i> Update Rate in DB
                    </button>
                  </div>
                </div>
              }
            </div>
          </div>
        </div>
      }

      <!-- TAB 4: LODGE PROFILE -->
      @if (activeTab() === 'profile') {
        <div class="card border-0 shadow-sm">
          <div class="card-header bg-white border-0 pt-4 pb-2 px-4">
            <h5 class="fw-bold text-dark mb-1"><i class="bi bi-building text-info me-2"></i>Lodge Properties & Policy Configuration</h5>
            <small class="text-muted">These details appear on guest booking receipts, folios, and invoices.</small>
          </div>
          <div class="card-body px-4 pb-4">
            <form [formGroup]="settingsForm" (ngSubmit)="saveSettings()">
              <div class="row g-3">
                <div class="col-md-6">
                  <label class="form-label">Lodge / Property Name *</label>
                  <input type="text" class="form-control" formControlName="lodge_name">
                </div>
                <div class="col-md-6">
                  <label class="form-label">GSTIN / Tax Registration</label>
                  <input type="text" class="form-control font-monospace" formControlName="gstin">
                </div>
                <div class="col-12">
                  <label class="form-label">Full Address</label>
                  <input type="text" class="form-control" formControlName="address">
                </div>
                <div class="col-md-6">
                  <label class="form-label">Contact Phone *</label>
                  <input type="text" class="form-control" formControlName="phone">
                </div>
                <div class="col-md-6">
                  <label class="form-label">Contact Email *</label>
                  <input type="email" class="form-control" formControlName="email">
                </div>
                <div class="col-md-6">
                  <label class="form-label">Lodge receiving UPI ID</label>
                  <input class="form-control" formControlName="upi_id" placeholder="sample@demo" maxlength="100">
                </div>
                <div class="col-md-6">
                  <label class="form-label">UPI payee name</label>
                  <input class="form-control" formControlName="upi_name" maxlength="100" placeholder="Name shown in your UPI app">
                  <small>Leave both fields empty for the sample QR. Real UPI payments stay disabled until you save your details.</small>
                </div>
                <div class="col-md-6">
                  <label class="form-label">Import lodge UPI QR (optional)</label>
                  <input class="form-control" type="file" accept="image/png,image/jpeg" (change)="importUpi($any($event.target))">
                  <small>Read the ID and name from a QR image. Check both before saving. Each ticket gets its own QR with the exact amount.</small>
                </div>
                <div class="col-md-6">
                  <label class="form-label">Standard Check-In Time</label>
                  <input type="text" class="form-control" formControlName="check_in_time" placeholder="e.g. 12:00 PM">
                </div>
                <div class="col-md-6">
                  <label class="form-label">Standard Check-Out Time</label>
                  <input type="text" class="form-control" formControlName="check_out_time" placeholder="e.g. 11:00 AM">
                </div>
                <div class="col-12 text-end mt-4">
                  <button type="submit" class="btn btn-primary" [disabled]="settingsForm.invalid">
                    <i class="bi bi-save me-1"></i> Save Lodge Profile
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- TAB 4B: MASTER ADMIN FOOTER & CONTACTS CONTROL CONSOLE -->
      @if (activeTab() === 'footer') {
        <div class="card border-0 shadow-sm mb-4">
          <div class="card-header bg-white border-0 pt-4 pb-2 px-4 d-flex flex-wrap justify-content-between align-items-center gap-3">
            <div>
              <h5 class="fw-bold text-dark mb-1">
                <i class="bi bi-telephone-inbound-fill text-primary me-2"></i>Footer &amp; Portal Contacts Control Center
              </h5>
              <small class="text-muted">
                Control every contact number, WhatsApp, email, address, check-in hours, social links, arrival notice, and visibility toggles across the Guest Portal Footer &amp; E-Tickets.
              </small>
            </div>
            <button type="button" class="btn btn-outline-secondary btn-sm fw-semibold" (click)="resetFooterDefaults()">
              <i class="bi bi-arrow-counterclockwise me-1"></i> Reset Defaults
            </button>
          </div>

          <div class="card-body p-4">
            <form [formGroup]="footerForm" (ngSubmit)="saveFooterSettings()">
              <div class="row g-4">
                <!-- Column 1: Branding & Footer Text -->
                <div class="col-lg-6">
                  <div class="p-3 bg-light rounded-4 border h-100">
                    <h6 class="fw-bold text-dark mb-3">
                      <i class="bi bi-building-fill text-primary me-2"></i>Brand Identity &amp; Footer Content
                    </h6>
                    <div class="row g-3">
                      <div class="col-md-7">
                        <label class="form-label small fw-bold text-muted">Lodge Display Name *</label>
                        <input type="text" class="form-control form-control-sm" formControlName="lodge_name" placeholder="Pearl City Lodge • Tuticorin">
                      </div>
                      <div class="col-md-5">
                        <label class="form-label small fw-bold text-muted">Header Short Brand</label>
                        <input type="text" class="form-control form-control-sm fw-bold" formControlName="brand_short_name" placeholder="PEARLCITY">
                      </div>
                      <div class="col-12">
                        <label class="form-label small fw-bold text-muted">Lodge Tagline</label>
                        <input type="text" class="form-control form-control-sm" formControlName="lodge_tagline" placeholder="Coastal Hospitality & Comfortable Stays">
                      </div>
                      <div class="col-12">
                        <label class="form-label small fw-bold text-muted">Footer About Description</label>
                        <textarea rows="2" class="form-control form-control-sm" formControlName="footer_about" placeholder="Short description displayed in portal footer"></textarea>
                      </div>
                      <div class="col-12">
                        <label class="form-label small fw-bold text-muted">Arrival / Guest Policy Notice</label>
                        <input type="text" class="form-control form-control-sm" formControlName="footer_notice" placeholder="Present Booking Reference & Photo ID upon arrival">
                      </div>
                      <div class="col-md-7">
                        <label class="form-label small fw-bold text-muted">Footer Copyright Line</label>
                        <input type="text" class="form-control form-control-sm" formControlName="footer_copyright" placeholder="© 2026 Pearl City Lodge. All rights reserved.">
                      </div>
                      <div class="col-md-5">
                        <label class="form-label small fw-bold text-muted">GSTIN Number</label>
                        <input type="text" class="form-control form-control-sm font-monospace" formControlName="gstin">
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Column 2: Contact Numbers, Emails, Hours & Social -->
                <div class="col-lg-6">
                  <div class="p-3 bg-light rounded-4 border h-100">
                    <h6 class="fw-bold text-dark mb-3">
                      <i class="bi bi-headset text-success me-2"></i>All Contact Channels &amp; Desk Timings
                    </h6>
                    <div class="row g-3">
                      <div class="col-md-6">
                        <label class="form-label small fw-bold text-muted">Primary Reservation Phone *</label>
                        <input type="text" class="form-control form-control-sm" formControlName="phone" placeholder="+91 94431 23456">
                      </div>
                      <div class="col-md-6">
                        <label class="form-label small fw-bold text-muted">Secondary / Landline Phone</label>
                        <input type="text" class="form-control form-control-sm" formControlName="secondary_phone" placeholder="+91 461 232 4567">
                      </div>
                      <div class="col-md-6">
                        <label class="form-label small fw-bold text-muted">WhatsApp Support Number</label>
                        <input type="text" class="form-control form-control-sm" formControlName="whatsapp_number" placeholder="+91 94431 23456">
                      </div>
                      <div class="col-md-6">
                        <label class="form-label small fw-bold text-muted">Front Desk Support Hours</label>
                        <input type="text" class="form-control form-control-sm" formControlName="front_desk_hours" placeholder="24/7 Front Desk & Concierge">
                      </div>
                      <div class="col-md-6">
                        <label class="form-label small fw-bold text-muted">Reservation Email *</label>
                        <input type="email" class="form-control form-control-sm" formControlName="email" placeholder="reservations@tutylodges.com">
                      </div>
                      <div class="col-md-6">
                        <label class="form-label small fw-bold text-muted">Guest Support Email</label>
                        <input type="email" class="form-control form-control-sm" formControlName="support_email" placeholder="support@tutylodges.com">
                      </div>
                      <div class="col-12">
                        <label class="form-label small fw-bold text-muted">Full Property Address *</label>
                        <input type="text" class="form-control form-control-sm" formControlName="address" placeholder="Full postal address">
                      </div>
                      <div class="col-md-6">
                        <label class="form-label small fw-bold text-muted">Check-In Time</label>
                        <input type="text" class="form-control form-control-sm" formControlName="check_in_time" placeholder="12:00 PM">
                      </div>
                      <div class="col-md-6">
                        <label class="form-label small fw-bold text-muted">Check-Out Time</label>
                        <input type="text" class="form-control form-control-sm" formControlName="check_out_time" placeholder="11:00 AM">
                      </div>
                      <div class="col-md-4">
                        <label class="form-label small fw-bold text-muted">Website URL</label>
                        <input type="text" class="form-control form-control-sm" formControlName="website_url" placeholder="https://...">
                      </div>
                      <div class="col-md-4">
                        <label class="form-label small fw-bold text-muted">Instagram URL</label>
                        <input type="text" class="form-control form-control-sm" formControlName="instagram_url" placeholder="https://instagram.com/...">
                      </div>
                      <div class="col-md-4">
                        <label class="form-label small fw-bold text-muted">Facebook URL</label>
                        <input type="text" class="form-control form-control-sm" formControlName="facebook_url" placeholder="https://facebook.com/...">
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Visibility Toggles Bar -->
                <div class="col-12">
                  <div class="p-3 bg-white rounded-4 border shadow-sm">
                    <h6 class="fw-bold text-dark mb-2">
                      <i class="bi bi-toggles text-warning me-2"></i>Footer Section &amp; Contact Channel Visibility
                    </h6>
                    <div class="d-flex flex-wrap gap-4 pt-1">
                      <div class="form-check form-switch">
                        <input class="form-check-input" type="checkbox" id="ftEnabled" formControlName="footer_enabled">
                        <label class="form-check-label small fw-semibold" for="ftEnabled">Show Portal Footer</label>
                      </div>
                      <div class="form-check form-switch">
                        <input class="form-check-input" type="checkbox" id="ftPhone" formControlName="footer_show_phone">
                        <label class="form-check-label small fw-semibold" for="ftPhone">Show Phone Numbers</label>
                      </div>
                      <div class="form-check form-switch">
                        <input class="form-check-input" type="checkbox" id="ftWhatsapp" formControlName="footer_show_whatsapp">
                        <label class="form-check-label small fw-semibold" for="ftWhatsapp">Show WhatsApp Button</label>
                      </div>
                      <div class="form-check form-switch">
                        <input class="form-check-input" type="checkbox" id="ftEmail" formControlName="footer_show_email">
                        <label class="form-check-label small fw-semibold" for="ftEmail">Show Email Addresses</label>
                      </div>
                      <div class="form-check form-switch">
                        <input class="form-check-input" type="checkbox" id="ftMap" formControlName="footer_show_map_link">
                        <label class="form-check-label small fw-semibold" for="ftMap">Show Address &amp; Map Link</label>
                      </div>
                      <div class="form-check form-switch">
                        <input class="form-check-input" type="checkbox" id="ftGstin" formControlName="footer_show_gstin">
                        <label class="form-check-label small fw-semibold" for="ftGstin">Show GSTIN</label>
                      </div>
                      <div class="form-check form-switch">
                        <input class="form-check-input" type="checkbox" id="ftSocial" formControlName="footer_show_social">
                        <label class="form-check-label small fw-semibold" for="ftSocial">Show Social / Web Links</label>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Live Footer Preview -->
                <div class="col-12">
                  <div class="d-flex justify-content-between align-items-center mb-2">
                    <span class="small fw-bold text-uppercase text-muted">
                      <i class="bi bi-eye-fill text-primary me-1"></i>Live Guest Portal Footer Preview
                    </span>
                    <button type="submit" class="btn btn-primary px-4 fw-bold shadow-sm" [disabled]="footerForm.invalid">
                      <i class="bi bi-save me-1"></i> Save All Footer &amp; Contact Settings
                    </button>
                  </div>

                  @if (footerForm.get('footer_enabled')?.value) {
                    <div class="rounded-4 overflow-hidden shadow border" style="background: #0f1d30; color: #e2e8f0;">
                      <div class="p-4">
                        <div class="row g-4">
                          <div class="col-md-4">
                            <div class="fw-bolder fs-5 text-white mb-1">{{ footerForm.get('lodge_name')?.value }}</div>
                            <div class="small text-warning fw-semibold mb-2">{{ footerForm.get('lodge_tagline')?.value }}</div>
                            <p class="small text-white-50 mb-2">{{ footerForm.get('footer_about')?.value }}</p>
                            @if (footerForm.get('footer_show_gstin')?.value && footerForm.get('gstin')?.value) {
                              <span class="badge bg-white bg-opacity-10 text-light border border-white border-opacity-25 font-monospace">
                                GSTIN: {{ footerForm.get('gstin')?.value }}
                              </span>
                            }
                          </div>
                          <div class="col-md-4">
                            <div class="small text-uppercase fw-bold text-warning mb-2">24/7 Reservations &amp; Desk Contacts</div>
                            @if (footerForm.get('footer_show_phone')?.value) {
                              <div class="small mb-1">
                                <i class="bi bi-telephone-fill text-warning me-2"></i>{{ footerForm.get('phone')?.value }}
                              </div>
                              @if (footerForm.get('secondary_phone')?.value) {
                                <div class="small text-white-50 mb-1">
                                  <i class="bi bi-telephone me-2"></i>Desk: {{ footerForm.get('secondary_phone')?.value }}
                                </div>
                              }
                            }
                            @if (footerForm.get('footer_show_email')?.value) {
                              <div class="small mb-1">
                                <i class="bi bi-envelope-fill text-warning me-2"></i>{{ footerForm.get('email')?.value }}
                              </div>
                              @if (footerForm.get('support_email')?.value) {
                                <div class="small text-white-50 mb-1">
                                  <i class="bi bi-life-preserver me-2"></i>{{ footerForm.get('support_email')?.value }}
                                </div>
                              }
                            }
                            @if (footerForm.get('footer_show_whatsapp')?.value && footerForm.get('whatsapp_number')?.value) {
                              <span class="badge bg-success mt-2 px-2 py-1">
                                <i class="bi bi-whatsapp me-1"></i>WhatsApp: {{ footerForm.get('whatsapp_number')?.value }}
                              </span>
                            }
                          </div>
                          <div class="col-md-4">
                            <div class="small text-uppercase fw-bold text-warning mb-2">Location &amp; Check-In Hours</div>
                            <div class="small text-white-50 mb-2">
                              <i class="bi bi-geo-alt-fill text-warning me-1"></i>{{ footerForm.get('address')?.value }}
                            </div>
                            <div class="small text-light mb-1">
                              <i class="bi bi-clock text-warning me-1"></i>{{ footerForm.get('front_desk_hours')?.value }}
                            </div>
                            <div class="small text-white-50">
                              Check-In: {{ footerForm.get('check_in_time')?.value }} • Check-Out: {{ footerForm.get('check_out_time')?.value }}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div class="px-4 py-2 border-top border-white border-opacity-10 d-flex flex-wrap justify-content-between align-items-center small text-white-50" style="background: rgba(0,0,0,0.2);">
                        <span>{{ footerForm.get('footer_copyright')?.value }}</span>
                        <span>{{ footerForm.get('footer_notice')?.value }}</span>
                      </div>
                    </div>
                  } @else {
                    <div class="alert alert-secondary small mb-0">
                      Portal Footer is currently disabled. Turn on <strong>Show Portal Footer</strong> above to display it on the Guest Portal.
                    </div>
                  }
                </div>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- TAB 5: USER ACCESS & ROLE CONTROL (RBAC) -->
      @if (activeTab() === 'users') {
        <div class="card border-0 shadow-sm">
          <div class="card-header bg-white border-0 py-3 px-4 d-flex flex-wrap justify-content-between align-items-center gap-3">
            <div>
              <h5 class="fw-bold text-dark mb-0">
                <i class="bi bi-shield-check text-success me-2"></i>User Access & Role Management (RBAC)
              </h5>
              <small class="text-muted">
                New accounts register as <strong>User</strong> (Guest Booking Only). Only Master Admin can grant <strong>Admin</strong> access.
              </small>
            </div>
            <button class="btn btn-primary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="showUserModal.set(true)">
              <i class="bi bi-person-plus-fill"></i> Add Direct Admin
            </button>
          </div>

          <!-- Info banner explaining the access policy -->
          <div class="px-4 pb-2">
            <div class="alert alert-light border d-flex align-items-center gap-3 py-2 px-3 mb-0 rounded-3">
              <i class="bi bi-info-circle-fill text-primary fs-5"></i>
              <div class="small text-secondary">
                <strong>Access Rule:</strong> Users with role <span class="badge bg-secondary-subtle text-secondary border">USER</span> cannot add, edit, or delete rooms, tariffs, or settings. Click <strong>"Make Admin"</strong> below to grant full operations access.
              </div>
            </div>
          </div>

          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th class="ps-4">User Details</th>
                    <th>Username</th>
                    <th>Current Role</th>
                    <th>Access & Permissions</th>
                    <th>Status</th>
                    <th>Promote / Grant Access</th>
                    <th class="text-end pe-4">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (u of users(); track u.id) {
                    <tr>
                      <td class="ps-4">
                        <div class="fw-bold text-dark">{{ u.full_name }}</div>
                        <div class="small text-muted">{{ u.email || 'No email provided' }}</div>
                      </td>
                      <td class="font-monospace text-muted">{{ u.username }}</td>
                      <td>
                        @if (u.role === 'admin') {
                          <span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1">
                            <i class="bi bi-shield-lock-fill me-1"></i>ADMIN
                          </span>
                        } @else if (u.role === 'user') {
                          <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1">
                            <i class="bi bi-person me-1"></i>USER
                          </span>
                        } @else {
                          <span class="badge bg-info-subtle text-info border border-info-subtle px-2 py-1">
                            {{ u.role | uppercase }}
                          </span>
                        }
                      </td>
                      <td>
                        @if (u.role === 'admin') {
                          <span class="small text-success fw-semibold">
                            <i class="bi bi-check2-circle me-1"></i>Full Admin Access (CRUD, Rooms, Rates, P&L)
                          </span>
                        } @else {
                          <span class="small text-muted">
                            <i class="bi bi-eye me-1"></i>Guest Booking Only (No Add/Edit/Delete)
                          </span>
                        }
                      </td>
                      <td>
                        <span class="badge" [ngClass]="u.is_active ? 'badge-soft-success' : 'badge-soft-danger'">
                          {{ u.is_active ? 'Active' : 'Inactive' }}
                        </span>
                      </td>
                      <td>
                        @if (u.username === 'admin') {
                          <span class="badge bg-dark text-white px-2 py-1">
                            <i class="bi bi-shield-fill-check me-1"></i>Master Admin
                          </span>
                        } @else if (u.role === 'user') {
                          <button class="btn btn-sm btn-success py-1 px-2 d-flex align-items-center gap-1 shadow-sm"
                                  (click)="changeUserRole(u, 'admin')">
                            <i class="bi bi-shield-plus"></i>
                            <span>Make Admin</span>
                          </button>
                        } @else if (u.role === 'admin') {
                          <button class="btn btn-sm btn-outline-warning py-1 px-2 d-flex align-items-center gap-1"
                                  (click)="changeUserRole(u, 'user')">
                            <i class="bi bi-person-dash"></i>
                            <span>Revoke Admin</span>
                          </button>
                        }
                      </td>
                      <td class="text-end pe-4">
                        @if (u.username !== 'admin') {
                          <div class="btn-group btn-group-sm">
                            <button class="btn btn-outline-secondary"
                                    (click)="toggleUserActive(u)"
                                    [title]="u.is_active ? 'Deactivate Account' : 'Activate Account'">
                              <i class="bi" [ngClass]="u.is_active ? 'bi-toggle-on text-success' : 'bi-toggle-off text-muted'"></i>
                            </button>
                            <button class="btn btn-outline-danger"
                                    (click)="deleteUser(u)"
                                    title="Delete User Account">
                              <i class="bi bi-trash"></i>
                            </button>
                          </div>
                        } @else {
                          <span class="text-muted small">—</span>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="7" class="text-center text-muted py-4">No registered accounts found</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }

      <!-- TAB 6: RECYCLE BIN & COMPLETE ZERO-LOSS BACKUPS -->
      @if (activeTab() === 'recycle') {
        <div class="card border-0 shadow-sm">
          <div class="card-header bg-white border-0 py-3 px-4">
            <div class="alert alert-info border-info-subtle d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
              <div class="d-flex align-items-center">
                <i class="bi bi-shield-lock-fill fs-4 text-primary me-3"></i>
                <div>
                  <strong class="text-dark">Zero-Loss Database Policy Active (Soft-Delete Flag + Complete Backups):</strong>
                  <div class="small text-muted">
                    No SQL row is ever permanently deleted from MySQL. Deleting a record sets <code>is_deleted = 1</code> &amp; <code>deleted_at</code> so active screens stay clean while 100% of historical audit records remain intact for complete backups and 1-click recovery.
                  </div>
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm fw-bold d-flex align-items-center gap-1 shadow-sm"
                      (click)="downloadCompleteBackup()">
                <i class="bi bi-cloud-download-fill"></i>
                <span>Download Complete DB Backup (JSON)</span>
              </button>
            </div>

            <div class="btn-group btn-group-sm p-1 bg-light rounded-3 border flex-wrap">
              <button class="btn btn-sm rounded-2" [class.btn-white]="recycleFilter() === 'all'" (click)="recycleFilter.set('all')">
                All Archived ({{ recycleBin()?.totalDeleted || 0 }})
              </button>
              <button class="btn btn-sm rounded-2" [class.btn-white]="recycleFilter() === 'rooms'" (click)="recycleFilter.set('rooms')">
                Rooms ({{ recycleBin()?.rooms?.length || 0 }})
              </button>
              <button class="btn btn-sm rounded-2" [class.btn-white]="recycleFilter() === 'guests'" (click)="recycleFilter.set('guests')">
                Guests ({{ recycleBin()?.guests?.length || 0 }})
              </button>
              <button class="btn btn-sm rounded-2" [class.btn-white]="recycleFilter() === 'bookings'" (click)="recycleFilter.set('bookings')">
                Bookings ({{ recycleBin()?.bookings?.length || 0 }})
              </button>
              <button class="btn btn-sm rounded-2" [class.btn-white]="recycleFilter() === 'expenses'" (click)="recycleFilter.set('expenses')">
                Expenses ({{ recycleBin()?.expenses?.length || 0 }})
              </button>
              <button class="btn btn-sm rounded-2" [class.btn-white]="recycleFilter() === 'users'" (click)="recycleFilter.set('users')">
                Users ({{ recycleBin()?.users?.length || 0 }})
              </button>
              <button class="btn btn-sm rounded-2" [class.btn-white]="recycleFilter() === 'room_types'" (click)="recycleFilter.set('room_types')">
                Room Types ({{ recycleBin()?.room_types?.length || 0 }})
              </button>
              <button class="btn btn-sm rounded-2" [class.btn-white]="recycleFilter() === 'amenities'" (click)="recycleFilter.set('amenities')">
                Amenities ({{ recycleBin()?.amenities?.length || 0 }})
              </button>
              <button class="btn btn-sm rounded-2" [class.btn-white]="recycleFilter() === 'floors'" (click)="recycleFilter.set('floors')">
                Floors ({{ recycleBin()?.floors?.length || 0 }})
              </button>
            </div>
          </div>

          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th class="ps-4">Entity Type</th>
                    <th>Title / Identifier</th>
                    <th>Context Info</th>
                    <th>Archived Date</th>
                    <th class="text-end pe-4">Action</th>
                  </tr>
                </thead>
                <tbody>
                  @for (item of filteredRecycleItems(); track item.id + '-' + item.type) {
                    <tr>
                      <td class="ps-4">
                        <span class="badge text-uppercase" [ngClass]="getItemTypeBadge(item.type)">
                          {{ item.type }}
                        </span>
                      </td>
                      <td class="fw-bold text-dark">{{ item.title }}</td>
                      <td class="text-muted small">{{ item.subtitle }}</td>
                      <td>{{ item.deleted_at | date:'medium' }}</td>
                      <td class="text-end pe-4">
                        <button class="btn btn-sm btn-outline-success d-inline-flex align-items-center gap-1 shadow-sm"
                                (click)="restoreItem(item)">
                          <i class="bi bi-arrow-counterclockwise"></i> Restore Record
                        </button>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="5" class="text-center text-muted py-5">
                        <i class="bi bi-trash3 fs-1 opacity-25 d-block mb-2"></i>
                        Recycle bin is empty! No deleted records found.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }
    </div>

    <!-- MODAL: ADD NEW ROOM TYPE (MASTER ADMIN) -->
    <div class="modal fade" [class.show]="showAddTypeModal()" [style.display]="showAddTypeModal() ? 'block' : 'none'" tabindex="-1">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content border-0 shadow-lg rounded-4">
          <div class="modal-header bg-primary text-white py-3 px-4">
            <h5 class="modal-title fw-bold">
              <i class="bi bi-plus-circle me-2"></i>Add New Room Type & Presets
            </h5>
            <button type="button" class="btn-close btn-close-white" (click)="showAddTypeModal.set(false)"></button>
          </div>
          <form [formGroup]="newRoomTypeForm" (ngSubmit)="saveNewRoomType()">
            <div class="modal-body p-4">
              <div class="mb-3">
                <label class="form-label small fw-bold text-muted">Room Type Name *</label>
                <input type="text" class="form-control" formControlName="name" placeholder="e.g. Ocean Chalet, Family Suite">
              </div>

              <div class="row g-2 mb-3">
                <div class="col-6">
                  <label class="form-label small fw-bold text-primary">Preset AC Price (₹) *</label>
                  <input type="number" class="form-control fw-bold" formControlName="preset_ac_price" placeholder="e.g. 2500">
                </div>
                <div class="col-6">
                  <label class="form-label small fw-bold text-secondary">Preset Non-AC Price (₹)</label>
                  <input type="number" class="form-control fw-bold" formControlName="preset_non_ac_price" placeholder="e.g. 1800">
                </div>
              </div>

              <div class="mb-3">
                <label class="form-label small fw-bold text-muted">Default Max Occupancy</label>
                <input type="number" class="form-control" formControlName="default_occupancy" min="1" max="10">
              </div>

              <div class="mb-3">
                <label class="form-label small fw-bold text-muted">Description / Tagline</label>
                <input type="text" class="form-control" formControlName="description" placeholder="e.g. Luxury sea view suite with balcony">
              </div>

              <div class="mb-2">
                <label class="form-label small fw-bold text-muted">Default Amenities</label>
                <div class="p-2 bg-light rounded-3 border">
                  <div class="d-flex flex-wrap gap-2 mb-2">
                    @for (amenity of amenityNames(); track amenity) {
                      <div class="form-check form-check-inline">
                        <input class="form-check-input" type="checkbox"
                               [id]="'new-amenity-' + amenity"
                               [checked]="selectedNewAmenities.includes(amenity)"
                               (change)="toggleNewAmenity(amenity)">
                        <label class="form-check-label small" [for]="'new-amenity-' + amenity">
                          {{ amenity }}
                        </label>
                      </div>
                    }
                  </div>
                  <div class="input-group input-group-sm pt-2 border-top">
                    <input type="text" class="form-control" [(ngModel)]="inlineNewAmenityText" [ngModelOptions]="{standalone: true}"
                           placeholder="Add custom amenity (e.g. Sea View, Breakfast)..."
                           (keyup.enter)="$event.preventDefault(); addCustomAmenityFromModal()">
                    <button type="button" class="btn btn-outline-primary fw-semibold" (click)="addCustomAmenityFromModal()">
                      <i class="bi bi-plus-lg me-1"></i>Add
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div class="modal-footer px-4 py-3 bg-light border-top">
              <button type="button" class="btn btn-light" (click)="showAddTypeModal.set(false)">Cancel</button>
              <button type="submit" class="btn btn-primary fw-bold" [disabled]="newRoomTypeForm.invalid">
                <i class="bi bi-check-lg me-1"></i> Save Room Type & Sync Rates
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
    @if (showAddTypeModal()) {
      <div class="modal-backdrop fade show"></div>
    }

    <!-- Create Admin Modal -->
    <div class="modal fade" [class.show]="showUserModal()" [style.display]="showUserModal() ? 'block' : 'none'" tabindex="-1">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title fw-bold">Add Administrator or Staff</h5>
            <button type="button" class="btn-close" (click)="showUserModal.set(false)"></button>
          </div>
          <form [formGroup]="userForm" (ngSubmit)="saveUser()">
            <div class="modal-body">
              <div class="mb-3">
                <label class="form-label">Full Name *</label>
                <input type="text" class="form-control" formControlName="full_name" placeholder="Full name">
              </div>
              <div class="mb-3">
                <label class="form-label">Username *</label>
                <input type="text" class="form-control" formControlName="username" placeholder="Login username">
              </div>
              <div class="mb-3">
                <label class="form-label">Password *</label>
                <input type="password" class="form-control" formControlName="password" placeholder="Login password">
              </div>
              <div class="mb-3">
                <label class="form-label">System Role *</label>
                <select class="form-select" formControlName="role">
                  <option value="admin">Administrator</option>
                  <option value="staff">Booking staff</option>
                </select>
              </div>
              <div class="mb-3">
                <label class="form-label">First login email *</label>
                <input type="email" class="form-control" formControlName="email">
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-light" (click)="showUserModal.set(false)">Cancel</button>
              <button type="submit" class="btn btn-primary" [disabled]="userForm.invalid">Create Account</button>
            </div>
          </form>
        </div>
      </div>
    </div>
    @if (showUserModal()) {
      <div class="modal-backdrop fade show"></div>
    }
  `,
  styles: [`
    .btn-white {
      background: #ffffff !important;
      font-weight: 600;
    }
  `]
})
export class SettingsComponent implements OnInit {
  activeTab = signal<'types' | 'maps' | 'pricing' | 'profile' | 'footer' | 'users' | 'recycle'>('types');
  recycleFilter = signal<'all' | 'rooms' | 'guests' | 'bookings' | 'expenses' | 'users' | 'room_types' | 'amenities' | 'floors'>('all');

  settingsForm: FormGroup;
  footerForm: FormGroup;
  userForm: FormGroup;
  mapsForm: FormGroup;
  newRoomTypeForm: FormGroup;

  users = signal<User[]>([]);
  recycleBin = signal<RecycleBinResponse | null>(null);
  pricingRules = signal<PricingRule[]>([]);
  roomTypes = signal<RoomTypeConfig[]>([]);

  showUserModal = signal<boolean>(false);
  showAddTypeModal = signal<boolean>(false);
  masterAmenities = signal<AmenityConfig[]>([]);
  amenityNames = computed(() => {
    const dbNames = this.masterAmenities().map(a => a.name);
    return dbNames.length > 0 ? dbNames : AMENITIES_LIST;
  });
  newAmenityName = '';
  newAmenityIcon = 'bi-check-circle';
  inlineNewAmenityText = '';
  selectedNewAmenities: string[] = ['AC', 'TV', 'Hot Water'];

  sanitizedMapPreviewUrl: SafeResourceUrl | null = null;

  filteredRecycleItems = computed(() => {
    const bin = this.recycleBin();
    if (!bin) return [];
    const filter = this.recycleFilter();
    if (filter === 'rooms') return bin.rooms || [];
    if (filter === 'guests') return bin.guests || [];
    if (filter === 'bookings') return bin.bookings || [];
    if (filter === 'expenses') return bin.expenses || [];
    if (filter === 'users') return bin.users || [];
    if (filter === 'room_types') return bin.room_types || [];
    if (filter === 'amenities') return bin.amenities || [];
    if (filter === 'floors') return bin.floors || [];
    return [
      ...(bin.rooms || []),
      ...(bin.guests || []),
      ...(bin.bookings || []),
      ...(bin.expenses || []),
      ...(bin.users || []),
      ...(bin.room_types || []),
      ...(bin.amenities || []),
      ...(bin.floors || [])
    ].sort((a, b) => new Date(b.deleted_at || 0).getTime() - new Date(a.deleted_at || 0).getTime());
  });

  constructor(
    public authService: AuthService,
    private settingsService: SettingsService,
    private notification: NotificationService,
    private http: HttpClient,
    private fb: FormBuilder,
    private sanitizer: DomSanitizer,
    private route: ActivatedRoute
  ) {
    this.settingsForm = this.fb.group({
      upi_id: [''], upi_name: [''],
      lodge_name: ['', Validators.required],
      address: [''],
      phone: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      gstin: [''],
      check_in_time: ['12:00 PM'],
      check_out_time: ['11:00 AM']
    });

    this.footerForm = this.fb.group({
      lodge_name: ['Pearl City Lodge • Tuticorin', Validators.required],
      brand_short_name: ['PEARLCITY'],
      lodge_tagline: ['Coastal Hospitality & Comfortable Stays near Pearl City Beach'],
      footer_about: ['Clean coastal rooms, transparent 5% GST billing, and 24/7 front desk support near Pearl City Beach & Tuticorin Old Harbour.'],
      footer_notice: ['Present your Booking Reference & original Government Photo ID upon arrival.'],
      footer_copyright: ['© 2026 Pearl City Lodge • Tuticorin. All rights reserved.'],
      gstin: ['33AAAAA1234A1Z5'],
      phone: ['+91 94431 23456', Validators.required],
      secondary_phone: ['+91 461 232 4567'],
      whatsapp_number: ['+91 94431 23456'],
      front_desk_hours: ['24/7 Front Desk & Concierge'],
      email: ['reservations@tutylodges.com', [Validators.required, Validators.email]],
      support_email: ['support@tutylodges.com'],
      address: ['12 Beach Road, Near Pearl City Beach & Old Harbour, Tuticorin (Thoothukudi) - 628001', Validators.required],
      check_in_time: ['12:00 PM'],
      check_out_time: ['11:00 AM'],
      website_url: ['https://tutylodges.com'],
      instagram_url: [''],
      facebook_url: [''],
      footer_enabled: [true],
      footer_show_phone: [true],
      footer_show_whatsapp: [true],
      footer_show_email: [true],
      footer_show_map_link: [true],
      footer_show_gstin: [true],
      footer_show_social: [true]
    });

    this.userForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      full_name: ['', Validators.required],
      username: ['', Validators.required],
      password: ['', Validators.required],
      role: ['admin', Validators.required]
    });

    this.mapsForm = this.fb.group({
      google_maps_latitude: ['8.8053', Validators.required],
      google_maps_longitude: ['78.1557', Validators.required],
      google_maps_location_name: ['Pearl City Beach & Roche Park, 12 Beach Road, Tuticorin (Thoothukudi), Tamil Nadu - 628001'],
      google_maps_landmark: ['Opposite Roche Park Promenade, 200m from Pearl City Beach, Tuticorin'],
      google_maps_embed_url: ['https://maps.google.com/maps?q=8.8053,78.1557&hl=en&z=15&output=embed'],
      google_maps_directions_url: ['https://www.google.com/maps/dir/?api=1&destination=8.8053,78.1557']
    });

    this.newRoomTypeForm = this.fb.group({
      name: ['', Validators.required],
      preset_ac_price: [2000, [Validators.required, Validators.min(100)]],
      preset_non_ac_price: [1400, [Validators.required, Validators.min(100)]],
      default_occupancy: [2, [Validators.required, Validators.min(1)]],
      description: ['']
    });
  }

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      const tab = params['tab'];
      if (tab && ['types', 'maps', 'pricing', 'profile', 'footer', 'users', 'recycle'].includes(tab)) {
        this.activeTab.set(tab);
      }
    });
    this.loadRoomTypes();
    this.loadAmenities();
    this.loadPricingRules();
    this.loadSettings();
    this.loadUsers();
    this.loadRecycleBin();
    this.updateMapPreview();
  }

  loadAmenities() {
    this.settingsService.getAmenities().subscribe({
      next: (list) => this.masterAmenities.set(list || []),
      error: () => this.masterAmenities.set(AMENITIES_LIST.map(name => ({ name, icon: 'bi-check-circle' })))
    });
  }

  toggleTypeDefaultAmenity(type: RoomTypeConfig, amenityName: string) {
    if (!Array.isArray(type.default_amenities)) {
      type.default_amenities = [];
    }
    const idx = type.default_amenities.indexOf(amenityName);
    if (idx > -1) {
      type.default_amenities.splice(idx, 1);
    } else {
      type.default_amenities.push(amenityName);
    }
  }

  addMasterAmenity() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    const trimmed = this.newAmenityName.trim();
    if (!trimmed) return;
    this.settingsService.createAmenity({ name: trimmed, icon: this.newAmenityIcon }).subscribe({
      next: (created) => {
        this.newAmenityName = '';
        this.loadAmenities();
        this.notification.success(`Added amenity "${created.name}"!`);
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to add amenity')
    });
  }

  addCustomAmenityFromModal() {
    if (!this.authService.isAdmin()) return;
    const trimmed = this.inlineNewAmenityText.trim();
    if (!trimmed) return;
    this.settingsService.createAmenity({ name: trimmed }).subscribe({
      next: (created) => {
        this.inlineNewAmenityText = '';
        this.loadAmenities();
        if (!this.selectedNewAmenities.includes(created.name)) {
          this.selectedNewAmenities.push(created.name);
        }
        this.notification.success(`Added & selected "${created.name}"!`);
      },
      error: (err) => {
        if (err.status === 409) {
          if (!this.selectedNewAmenities.includes(trimmed)) {
            this.selectedNewAmenities.push(trimmed);
          }
          this.inlineNewAmenityText = '';
          this.notification.info(`"${trimmed}" is already available and has been checked.`);
        } else {
          this.notification.error(err.error?.error || 'Failed to add amenity');
        }
      }
    });
  }

  deleteMasterAmenity(am: AmenityConfig) {
    if (!this.authService.isAdmin() || !am.id) return;
    if (confirm(`Archive amenity "${am.name}" to Recycle Bin?`)) {
      this.settingsService.deleteAmenity(am.id).subscribe({
        next: () => {
          this.notification.success(`Amenity "${am.name}" moved to Recycle Bin.`);
          this.loadAmenities();
          this.loadRecycleBin();
        },
        error: () => this.notification.error('Failed to archive amenity')
      });
    }
  }

  calculateTotalWithGst(base: number | string): number {
    const b = parseFloat(String(base) || '0');
    return Math.round((b + (b * 0.05)) * 100) / 100;
  }

  loadRoomTypes() {
    this.settingsService.getRoomTypes().subscribe({
      next: (types) => {
        if (types && types.length > 0) {
          this.roomTypes.set(types);
        } else {
          this.setDefaultRoomTypes();
        }
      },
      error: () => this.setDefaultRoomTypes()
    });
  }

  private setDefaultRoomTypes() {
    const defaults: RoomTypeConfig[] = [
      { id: 1, name: 'Single', preset_ac_price: 1800, preset_non_ac_price: 1000, default_occupancy: 1, default_amenities: ['AC', 'TV', 'Hot Water'], description: 'Single occupancy room with work desk and bath' },
      { id: 2, name: 'Double', preset_ac_price: 2300, preset_non_ac_price: 1600, default_occupancy: 2, default_amenities: ['AC', 'TV', 'WiFi', 'Hot Water'], description: 'Spacious double bedroom for couples and travelers' },
      { id: 3, name: 'Suite', preset_ac_price: 3500, preset_non_ac_price: 2800, default_occupancy: 3, default_amenities: ['AC', 'TV', 'WiFi', 'Mini Bar', 'Balcony', 'Hot Water'], description: 'Luxury coastal chalet suite with private ocean-view balcony' },
      { id: 4, name: 'Deluxe', preset_ac_price: 2800, preset_non_ac_price: 2200, default_occupancy: 2, default_amenities: ['AC', 'TV', 'WiFi', 'Balcony', 'Hot Water'], description: 'Premium sea breeze deluxe room' }
    ];
    this.roomTypes.set(defaults);
  }

  openAddTypeModal() {
    this.selectedNewAmenities = ['AC', 'TV', 'Hot Water'];
    this.newRoomTypeForm.reset({
      name: '',
      preset_ac_price: 2000,
      preset_non_ac_price: 1400,
      default_occupancy: 2,
      description: ''
    });
    this.showAddTypeModal.set(true);
  }

  toggleNewAmenity(amenity: string) {
    const idx = this.selectedNewAmenities.indexOf(amenity);
    if (idx > -1) {
      this.selectedNewAmenities.splice(idx, 1);
    } else {
      this.selectedNewAmenities.push(amenity);
    }
  }

  saveNewRoomType() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    if (this.newRoomTypeForm.invalid) return;
    const data: RoomTypeConfig = {
      ...this.newRoomTypeForm.value,
      default_amenities: this.selectedNewAmenities
    };

    this.settingsService.createRoomType(data).subscribe({
      next: (created) => {
        this.notification.success(`Created room type "${created.name}" and synced rates!`);
        this.showAddTypeModal.set(false);
        this.loadRoomTypes();
        this.loadPricingRules();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to create room type')
    });
  }

  saveRoomType(type: RoomTypeConfig) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    if (!type.id) return;
    this.settingsService.updateRoomType(type.id, type).subscribe({
      next: () => {
        this.notification.success(`Updated preset rates for ${type.name}!`);
        this.loadPricingRules();
      },
      error: () => this.notification.error('Failed to update room type')
    });
  }

  deleteRoomType(type: RoomTypeConfig) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    if (!type.id) return;
    if (confirm(`Are you sure you want to remove room type "${type.name}"?`)) {
      this.settingsService.deleteRoomType(type.id).subscribe({
        next: () => {
          this.notification.success(`Room type "${type.name}" deleted.`);
          this.loadRoomTypes();
          this.loadPricingRules();
        },
        error: () => this.notification.error('Failed to delete room type')
      });
    }
  }

  // Google Maps Methods
  autoPinTuticorin() {
    this.mapsForm.patchValue({
      google_maps_latitude: '8.8053',
      google_maps_longitude: '78.1557',
      google_maps_location_name: 'Pearl City Beach & Roche Park, 12 Beach Road, Tuticorin (Thoothukudi), Tamil Nadu - 628001',
      google_maps_landmark: 'Opposite Roche Park Promenade, 200m from Pearl City Beach, Tuticorin',
      google_maps_embed_url: 'https://maps.google.com/maps?q=8.8053,78.1557&hl=en&z=15&output=embed',
      google_maps_directions_url: 'https://www.google.com/maps/dir/?api=1&destination=8.8053,78.1557'
    });
    this.updateMapPreview();
    this.notification.info('Auto-pinned Pearl City Beach, Tuticorin (8.8053, 78.1557)');
  }

  updateMapPreview() {
    const embedUrl = this.mapsForm.get('google_maps_embed_url')?.value ||
      `https://maps.google.com/maps?q=${this.mapsForm.get('google_maps_latitude')?.value || '8.8053'},${this.mapsForm.get('google_maps_longitude')?.value || '78.1557'}&hl=en&z=15&output=embed`;
    this.sanitizedMapPreviewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl);
  }

  saveMapsSettings() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    if (this.mapsForm.invalid) return;
    this.settingsService.updateSettings(this.mapsForm.value).subscribe({
      next: () => this.notification.success('Google Maps GPS settings updated successfully!'),
      error: () => this.notification.error('Failed to save Google Maps settings')
    });
  }

  loadPricingRules() {
    this.http.get<{ rules: PricingRule[] }>('/api/pricing').subscribe({
      next: (res) => this.pricingRules.set(res.rules || []),
      error: () => this.notification.error('Failed to load room pricing rules')
    });
  }

  recalculateRule(rule: PricingRule) {
    const base = parseFloat(String(rule.base_price) || '0');
    const cgst = parseFloat(String(rule.cgst_rate) || '2.5');
    const sgst = parseFloat(String(rule.sgst_rate) || '2.5');
    const total = base + (base * (cgst / 100)) + (base * (sgst / 100));
    rule.total_price = Math.round(total * 100) / 100;
  }

  savePricingRule(rule: PricingRule) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    this.http.put(`/api/pricing/${rule.id}`, rule).subscribe({
      next: () => this.notification.success(`Updated tariff for ${rule.room_type} (${rule.is_ac ? 'AC' : 'Non-AC'})`),
      error: () => this.notification.error('Failed to update tariff in database')
    });
  }

  loadSettings() {
    this.settingsService.getSettings().subscribe({
      next: (s: any) => {
        this.settingsForm.patchValue(s);
        this.footerForm.patchValue({
          ...s,
          footer_enabled: s.footer_enabled !== 'false',
          footer_show_phone: s.footer_show_phone !== 'false',
          footer_show_whatsapp: s.footer_show_whatsapp !== 'false',
          footer_show_email: s.footer_show_email !== 'false',
          footer_show_map_link: s.footer_show_map_link !== 'false',
          footer_show_gstin: s.footer_show_gstin !== 'false',
          footer_show_social: s.footer_show_social !== 'false'
        });
        if (s.google_maps_latitude || s.google_maps_embed_url) {
          this.mapsForm.patchValue({
            google_maps_latitude: s.google_maps_latitude || '8.8053',
            google_maps_longitude: s.google_maps_longitude || '78.1557',
            google_maps_location_name: s.google_maps_location_name || 'Pearl City Beach, 12 Beach Road, Tuticorin - 628001',
            google_maps_landmark: s.google_maps_landmark || 'Opposite Roche Park Promenade, 200m from Pearl City Beach',
            google_maps_embed_url: s.google_maps_embed_url || 'https://maps.google.com/maps?q=8.8053,78.1557&hl=en&z=15&output=embed',
            google_maps_directions_url: s.google_maps_directions_url || 'https://www.google.com/maps/dir/?api=1&destination=8.8053,78.1557'
          });
          this.updateMapPreview();
        }
      },
      error: () => this.notification.error('Failed to load settings')
    });
  }

  saveFooterSettings() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    if (this.footerForm.invalid) return;
    const raw = this.footerForm.value;
    const payload: any = {
      ...raw,
      footer_enabled: String(!!raw.footer_enabled),
      footer_show_phone: String(!!raw.footer_show_phone),
      footer_show_whatsapp: String(!!raw.footer_show_whatsapp),
      footer_show_email: String(!!raw.footer_show_email),
      footer_show_map_link: String(!!raw.footer_show_map_link),
      footer_show_gstin: String(!!raw.footer_show_gstin),
      footer_show_social: String(!!raw.footer_show_social)
    };
    this.settingsService.updateSettings(payload).subscribe({
      next: () => {
        this.settingsForm.patchValue(payload);
        this.notification.success('Footer & Contact settings saved! Guest Portal & Invoices updated.');
      },
      error: () => this.notification.error('Failed to save footer & contact settings')
    });
  }

  resetFooterDefaults() {
    this.footerForm.patchValue({
      brand_short_name: 'PEARLCITY',
      lodge_tagline: 'Coastal Hospitality & Comfortable Stays near Pearl City Beach',
      front_desk_hours: '24/7 Front Desk & Concierge',
      footer_about: 'Clean coastal rooms, transparent 5% GST billing, and 24/7 front desk support near Pearl City Beach & Tuticorin Old Harbour.',
      footer_notice: 'Present your Booking Reference & original Government Photo ID upon arrival.',
      footer_copyright: '© 2026 Pearl City Lodge • Tuticorin. All rights reserved.',
      footer_enabled: true,
      footer_show_phone: true,
      footer_show_whatsapp: true,
      footer_show_email: true,
      footer_show_map_link: true,
      footer_show_gstin: true,
      footer_show_social: true
    });
    this.notification.info('Reset footer defaults in preview. Click "Save All Footer & Contact Settings" to publish.');
  }

  loadUsers() {
    this.settingsService.getUsers().subscribe({
      next: (u) => this.users.set(u),
      error: () => this.notification.error('Failed to load users')
    });
  }

  loadRecycleBin() {
    this.settingsService.getRecycleBin().subscribe({
      next: (res) => this.recycleBin.set(res),
      error: () => this.notification.error('Failed to load recycle bin')
    });
  }

  async importUpi(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw Error();
      const { default: decode } = await import('jsqr');
      const image = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = decode(pixels.data, pixels.width, pixels.height);
      if (!code) throw Error();
      const uri = new URL(code.data);
      const id = uri.searchParams.get('pa');
      if (uri.protocol !== 'upi:' || uri.host !== 'pay' || !id) throw Error();
      this.settingsForm.patchValue({upi_id:id, upi_name:uri.searchParams.get('pn') || ''});
      this.notification.success('QR imported. Check the receiving ID and payee name before saving.');
    } catch {
      this.notification.error('Choose a readable UPI QR in PNG or JPEG format up to 5 MB, or type the details.');
    } finally {
      input.value = '';
    }
  }

  saveSettings() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    if (this.settingsForm.invalid) return;
    this.settingsService.updateSettings(this.settingsForm.value).subscribe({
      next: () => {
        this.footerForm.patchValue(this.settingsForm.value);
        this.notification.success('Lodge profile updated successfully!');
      },
      error: err => this.notification.error(err.error?.error || 'Failed to save settings')
    });
  }

  saveUser() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    if (this.userForm.invalid) return;
    this.settingsService.createUser(this.userForm.value).subscribe({
      next: () => {
        this.notification.success('Account created. The first sign-in will require email verification.');
        this.showUserModal.set(false);
        this.userForm.reset({ role: 'admin' });
        this.loadUsers();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to create user')
    });
  }

  changeUserRole(u: User, newRole: 'admin' | 'user' | 'staff') {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    const roleLabel = newRole === 'admin' ? 'Administrator' : 'Standard User';
    if (confirm(`Change ${u.full_name}'s access level to ${roleLabel.toUpperCase()}?`)) {
      this.settingsService.updateUserRole(u.id, newRole).subscribe({
        next: (res) => {
          this.notification.success(res.message || `User role updated to ${roleLabel}`);
          this.loadUsers();
        },
        error: (err) => this.notification.error(err.error?.error || 'Failed to update user role')
      });
    }
  }

  toggleUserActive(u: User) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    this.settingsService.toggleUserActive(u.id).subscribe({
      next: (res) => {
        this.notification.success(res.message);
        this.loadUsers();
      },
      error: (err) => this.notification.error(err.error?.error || 'Failed to update user status')
    });
  }

  deleteUser(u: User) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    if (confirm(`Are you sure you want to delete user account "${u.full_name}"?`)) {
      this.settingsService.deleteUser(u.id).subscribe({
        next: (res) => {
          this.notification.success(res.message);
          this.loadUsers();
        },
        error: (err) => this.notification.error(err.error?.error || 'Failed to delete user')
      });
    }
  }

  getItemTypeBadge(type: string): string {
    switch (type) {
      case 'room': return 'badge-soft-primary';
      case 'guest': return 'badge-soft-success';
      case 'booking': return 'badge-soft-warning';
      case 'expense': return 'badge-soft-danger';
      case 'user': return 'bg-info-subtle text-info-emphasis';
      case 'room_type': return 'bg-dark text-white';
      case 'amenity': return 'bg-success-subtle text-success';
      case 'floor': return 'bg-warning text-dark';
      default: return 'badge-soft-secondary';
    }
  }

  downloadCompleteBackup() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    this.settingsService.exportCompleteBackup().subscribe({
      next: (snapshot) => {
        const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `lodge_complete_backup_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        this.notification.success('Complete database backup downloaded (includes active & soft-deleted audit rows).');
      },
      error: () => this.notification.error('Failed to export complete backup')
    });
  }

  restoreItem(item: RecycleBinItem) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Master Administrator privileges required.');
      return;
    }
    this.settingsService.restoreItem(item.type, item.id).subscribe({
      next: (res) => {
        this.notification.success(res.message);
        this.loadRecycleBin();
      },
      error: () => this.notification.error('Failed to restore item')
    });
  }
}
