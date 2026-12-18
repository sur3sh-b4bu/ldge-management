import { Component, OnInit, signal, computed } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ExpenseService } from '../../services/expense.service';
import { RoomService } from '../../services/room.service';
import { AuthService } from '../../services/auth.service';
import { SettingsService } from '../../services/settings.service';
import { NotificationService } from '../../services/notification.service';
import { Expense, ProfitLossReport, EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../../models/expense.model';
import { Room } from '../../models/room.model';

@Component({
  selector: 'app-finance',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, DatePipe, DecimalPipe],
  template: `
    <div class="container-fluid px-0">
      <!-- Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
        <div>
          <h2 class="fw-bold mb-1 text-dark tracking-tight">Financial & Profit/Loss Report</h2>
          <p class="text-muted mb-0 small">Track lodge revenue, maintenance costs, utilities, supplies, and net operating profit.</p>
        </div>
        <div class="d-flex gap-2">
          <button class="btn btn-outline-primary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="openPrintReportModal()">
            <i class="bi bi-printer-fill"></i> Print / PDF P&amp;L
          </button>
          <button class="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="exportExpensesCSV()">
            <i class="bi bi-download"></i> Export P&L CSV
          </button>
          @if (authService.isAdmin()) {
            <button class="btn btn-primary btn-sm d-flex align-items-center gap-1 shadow-sm" (click)="openAddModal()">
              <i class="bi bi-plus-circle"></i> Record Expense
            </button>
          }
        </div>
      </div>

      <!-- P&L KPI Cards -->
      @if (report(); as rep) {
        <div class="row g-3 mb-4">
          <!-- Total Revenue -->
          <div class="col-xl-3 col-md-6">
            <div class="card stat-card border-0 h-100">
              <div class="card-body p-3 d-flex align-items-center">
                <div class="icon-box me-3 rounded-4 d-flex align-items-center justify-content-center shadow-sm"
                     style="background: #d1fae5; color: #059669;">
                  <i class="bi bi-wallet2 fs-4"></i>
                </div>
                <div class="flex-grow-1">
                  <div class="text-muted small fw-medium text-uppercase letter-spacing-1">Total Revenue</div>
                  <div class="fw-bolder fs-4 mt-1 text-dark">₹{{ rep.totalRevenue | number }}</div>
                </div>
                <span class="badge badge-soft-success">Income</span>
              </div>
            </div>
          </div>

          <!-- Total Expenses -->
          <div class="col-xl-3 col-md-6">
            <div class="card stat-card border-0 h-100">
              <div class="card-body p-3 d-flex align-items-center">
                <div class="icon-box me-3 rounded-4 d-flex align-items-center justify-content-center shadow-sm"
                     style="background: #fee2e2; color: #dc2626;">
                  <i class="bi bi-receipt-cutoff fs-4"></i>
                </div>
                <div class="flex-grow-1">
                  <div class="text-muted small fw-medium text-uppercase letter-spacing-1">Operating Expenses</div>
                  <div class="fw-bolder fs-4 mt-1 text-dark">₹{{ rep.totalExpenses | number }}</div>
                </div>
                <span class="badge badge-soft-danger">Costs</span>
              </div>
            </div>
          </div>

          <!-- Net Operating Profit -->
          <div class="col-xl-3 col-md-6">
            <div class="card stat-card border-0 h-100">
              <div class="card-body p-3 d-flex align-items-center">
                <div class="icon-box me-3 rounded-4 d-flex align-items-center justify-content-center shadow-sm"
                     [style.background]="rep.isProfitable ? '#e0e7ff' : '#fee2e2'"
                     [style.color]="rep.isProfitable ? '#4361ee' : '#dc2626'">
                  <i class="bi fs-4" [ngClass]="rep.isProfitable ? 'bi-graph-up-arrow' : 'bi-graph-down-arrow'"></i>
                </div>
                <div class="flex-grow-1">
                  <div class="text-muted small fw-medium text-uppercase letter-spacing-1">Net Operating Profit</div>
                  <div class="fw-bolder fs-4 mt-1" [ngClass]="rep.isProfitable ? 'text-primary' : 'text-danger'">
                    ₹{{ rep.netProfit | number }}
                  </div>
                </div>
                <span class="badge" [ngClass]="rep.isProfitable ? 'badge-soft-primary' : 'badge-soft-danger'">
                  {{ rep.profitMargin }}% Margin
                </span>
              </div>
            </div>
          </div>

          <!-- Expense Ratio -->
          <div class="col-xl-3 col-md-6">
            <div class="card stat-card border-0 h-100">
              <div class="card-body p-3 d-flex align-items-center">
                <div class="icon-box me-3 rounded-4 d-flex align-items-center justify-content-center shadow-sm"
                     style="background: #fef3c7; color: #212529;">
                  <i class="bi bi-pie-chart fs-4"></i>
                </div>
                <div class="flex-grow-1">
                  <div class="text-muted small fw-medium text-uppercase letter-spacing-1">Cost-to-Income</div>
                  <div class="fw-bolder fs-4 mt-1 text-dark">
                    {{ rep.totalRevenue ? ((rep.totalExpenses / rep.totalRevenue) * 100).toFixed(1) : 0 }}%
                  </div>
                </div>
                <span class="badge badge-soft-warning">Ratio</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Financial Health & Category Breakdown -->
        <div class="row g-3 mb-4">
          <!-- Visual Comparison -->
          <div class="col-lg-6">
            <div class="card border-0 shadow-sm h-100">
              <div class="card-body p-4">
                <h5 class="fw-bold text-dark mb-3"><i class="bi bi-bar-chart-fill text-primary me-2"></i>Revenue vs. Expenses</h5>
                
                <div class="mb-4">
                  <div class="d-flex justify-content-between small fw-bold mb-1">
                    <span>Gross Booking Revenue</span>
                    <span class="text-success">₹{{ rep.totalRevenue | number }}</span>
                  </div>
                  <div class="progress" style="height: 10px;">
                    <div class="progress-bar bg-success" style="width: 100%;"></div>
                  </div>
                </div>

                <div class="mb-4">
                  <div class="d-flex justify-content-between small fw-bold mb-1">
                    <span>Operating & Maintenance Costs</span>
                    <span class="text-danger">₹{{ rep.totalExpenses | number }}</span>
                  </div>
                  <div class="progress" style="height: 10px;">
                    <div class="progress-bar bg-danger" [style.width.%]="rep.totalRevenue ? (rep.totalExpenses / rep.totalRevenue) * 100 : 0"></div>
                  </div>
                </div>

                <div class="p-3 rounded-3 bg-light border d-flex justify-content-between align-items-center">
                  <div>
                    <div class="small text-muted fw-bold text-uppercase">Net Retained Profit</div>
                    <div class="fs-4 fw-bolder text-primary">₹{{ rep.netProfit | number }}</div>
                  </div>
                  <span class="badge bg-success-subtle text-success fs-6 border border-success-subtle px-3 py-2">
                    <i class="bi bi-shield-check me-1"></i>Healthy Lodge Margin
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- Expenses by Category Breakdown -->
          <div class="col-lg-6">
            <div class="card border-0 shadow-sm h-100">
              <div class="card-body p-4">
                <h5 class="fw-bold text-dark mb-3"><i class="bi bi-pie-chart-fill text-primary me-2"></i>Expense Distribution</h5>

                @for (cat of rep.categoryBreakdown; track cat.category) {
                  <div class="mb-3">
                    <div class="d-flex justify-content-between small fw-bold mb-1">
                      <span>{{ cat.category }} ({{ cat.count }} items)</span>
                      <span class="text-dark">₹{{ cat.total | number }}</span>
                    </div>
                    <div class="progress" style="height: 8px;">
                      <div class="progress-bar" [ngClass]="getCategoryColor(cat.category)"
                           [style.width.%]="rep.totalExpenses ? (cat.total / rep.totalExpenses) * 100 : 0">
                      </div>
                    </div>
                  </div>
                } @empty {
                  <div class="text-center py-4 text-muted">
                    No expense categories recorded yet.
                  </div>
                }
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Expenses Ledger Table -->
      <div class="card border-0 shadow-sm">
        <div class="card-header bg-white border-0 py-3 px-4 d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div>
            <h5 class="mb-0 fw-bold text-dark"><i class="bi bi-journal-text text-primary me-2"></i>Expenses & Maintenance Ledger</h5>
          </div>

          <div class="d-flex flex-wrap align-items-center gap-2">
            <!-- Filter by category -->
            <select class="form-select form-select-sm" style="width: 170px;"
                    [ngModel]="categoryFilter()" (ngModelChange)="onCategoryFilterChange($event)">
              <option value="">All Categories</option>
              @for (c of categories; track c) {
                <option [value]="c">{{ c }}</option>
              }
            </select>

            <div class="input-group input-group-sm" style="width: 220px;">
              <span class="input-group-text bg-light border-end-0 text-muted"><i class="bi bi-search"></i></span>
              <input type="text" class="form-control border-start-0 ps-0" placeholder="Search expense title..."
                     [ngModel]="searchTerm()" (ngModelChange)="searchTerm.set($event)">
              @if (searchTerm()) {
                <button class="btn btn-outline-secondary" (click)="searchTerm.set('')">
                  <i class="bi bi-x-lg"></i>
                </button>
              }
            </div>
          </div>
        </div>

        <div class="card-body p-0">
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th class="ps-4">Date</th>
                  <th>Category</th>
                  <th>Expense Description</th>
                  <th>Room Ref</th>
                  <th>Payment Method</th>
                  <th class="text-end pe-4">Amount</th>
                  <th class="text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                @for (exp of filteredExpenses(); track exp.id) {
                  <tr>
                    <td class="ps-4 fw-medium text-dark">{{ exp.expense_date | date:'mediumDate' }}</td>
                    <td>
                      <span class="badge" [ngClass]="getCategoryBadge(exp.category)">
                        {{ exp.category }}
                      </span>
                    </td>
                    <td>
                      <div class="fw-bold text-dark">{{ exp.title }}</div>
                      @if (exp.notes) {
                        <small class="text-muted">{{ exp.notes }}</small>
                      }
                    </td>
                    <td>
                      @if (exp.room_number) {
                        <span class="badge bg-light text-dark border">
                          Room {{ exp.room_number }}
                        </span>
                      } @else {
                        <span class="text-muted small">General Lodge</span>
                      }
                    </td>
                    <td>
                      <span class="badge bg-light text-secondary border">{{ exp.payment_method }}</span>
                    </td>
                    <td class="text-end pe-4 fw-bold text-danger">
                      -₹{{ exp.amount | number }}
                    </td>
                    <td class="text-center">
                      @if (authService.isAdmin()) {
                        <button class="btn btn-sm btn-link text-danger p-0" (click)="deleteExpense(exp)" title="Delete Entry">
                          <i class="bi bi-trash"></i>
                        </button>
                      } @else {
                        <span class="text-muted small">—</span>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="7" class="text-center text-muted py-5">
                      <i class="bi bi-receipt fs-1 opacity-25 d-block mb-2"></i>
                      No expense records found
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- Record Expense Modal -->
    <div class="modal fade" [class.show]="showModal()" [style.display]="showModal() ? 'block' : 'none'" tabindex="-1">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title fw-bold">
              <i class="bi bi-receipt-cutoff text-primary me-2"></i>Record Lodge Expense
            </h5>
            <button type="button" class="btn-close" (click)="closeModal()"></button>
          </div>
          <form [formGroup]="expenseForm" (ngSubmit)="saveExpense()">
            <div class="modal-body">
              <div class="row g-3">
                <div class="col-md-6">
                  <label class="form-label">Expense Date *</label>
                  <input type="date" class="form-control" formControlName="expense_date">
                </div>
                <div class="col-md-6">
                  <label class="form-label">Category *</label>
                  <select class="form-select" formControlName="category">
                    <option value="">Select Category</option>
                    @for (c of categories; track c) {
                      <option [value]="c">{{ c }}</option>
                    }
                  </select>
                </div>
                <div class="col-12">
                  <label class="form-label">Expense Title / Vendor *</label>
                  <input type="text" class="form-control" formControlName="title" placeholder="e.g. AC Filter Servicing, Electricity Bill">
                </div>
                <div class="col-md-6">
                  <label class="form-label">Amount (₹) *</label>
                  <input type="number" class="form-control" formControlName="amount" min="1" placeholder="Amount in ₹">
                </div>
                <div class="col-md-6">
                  <label class="form-label">Payment Method</label>
                  <select class="form-select" formControlName="payment_method">
                    @for (m of paymentMethods; track m) {
                      <option [value]="m">{{ m }}</option>
                    }
                  </select>
                </div>
                <div class="col-12">
                  <label class="form-label">Linked Room (Optional)</label>
                  <select class="form-select" formControlName="room_id">
                    <option [value]="null">General Lodge / Not Room-Specific</option>
                    @for (r of roomsList(); track r.id) {
                      <option [value]="r.id">Room {{ r.room_number }} ({{ r.room_type }})</option>
                    }
                  </select>
                </div>
                <div class="col-12">
                  <label class="form-label">Notes / Reference</label>
                  <textarea class="form-control" formControlName="notes" rows="2" placeholder="Invoice #, technician name, or details"></textarea>
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-light" (click)="closeModal()">Cancel</button>
              <button type="submit" class="btn btn-primary" [disabled]="expenseForm.invalid">
                Save Expense Record
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
    @if (showModal()) {
      <div class="modal-backdrop fade show"></div>
    }

    <!-- FINANCE & P&L EXECUTIVE A4 PDF PRINT MODAL -->
    @if (showPrintModal()) {
      <div class="modal fade invoice-print-modal show" style="display: block;" tabindex="-1">
        <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content shadow-lg border-0 rounded-4">
            <div class="modal-header bg-primary text-white d-print-none">
              <div>
                <h5 class="modal-title fw-bold mb-0">
                  <i class="bi bi-file-earmark-spreadsheet-fill me-2"></i>Financial &amp; Profit/Loss Statement (PDF)
                </h5>
                <small class="text-white-50">Complete revenue, operating costs, category distribution &amp; expense ledger ready for A4 PDF export.</small>
              </div>
              <button type="button" class="btn-close btn-close-white" (click)="showPrintModal.set(false)"></button>
            </div>

            <div class="modal-body p-4" id="printableFinanceReport">
              <!-- Official Header -->
              <div class="d-flex justify-content-between align-items-start border-bottom pb-3 mb-3">
                <div>
                  <h4 class="fw-bolder text-primary mb-0">{{ settingsService.settings()?.lodge_name || 'Pearl City Lodge • Tuticorin' }}</h4>
                  <small class="text-muted d-block">{{ settingsService.settings()?.address || '12 Beach Road, Tuticorin' }}</small>
                  <small class="text-muted">
                    {{ settingsService.settings()?.phone || '+91 94431 23456' }} • {{ settingsService.settings()?.email || 'reservations@tutylodges.com' }}
                    @if (settingsService.settings()?.gstin) {
                      • GSTIN: {{ settingsService.settings()?.gstin }}
                    }
                  </small>
                </div>
                <div class="text-end">
                  <span class="badge bg-primary fs-6 px-3 py-1">Profit &amp; Loss Statement</span>
                  <div class="small text-muted mt-1">
                    Generated: {{ reportGeneratedAt() | date:'medium' }}
                    @if (categoryFilter()) {
                      • Category: <strong>{{ categoryFilter() }}</strong>
                    }
                  </div>
                </div>
              </div>

              <!-- P&L Summary Boxes -->
              @if (report(); as rep) {
                <div class="row g-2 mb-4">
                  <div class="col-3">
                    <div class="p-3 border rounded-3 bg-success-subtle text-center">
                      <div class="small text-success fw-bold text-uppercase">Gross Revenue</div>
                      <div class="fs-5 fw-bolder text-dark mt-1">₹{{ rep.totalRevenue | number }}</div>
                      <small class="text-muted">{{ rep.totalBookings || 0 }} active bookings</small>
                    </div>
                  </div>
                  <div class="col-3">
                    <div class="p-3 border rounded-3 bg-danger-subtle text-center">
                      <div class="small text-danger fw-bold text-uppercase">Total Expenses</div>
                      <div class="fs-5 fw-bolder text-dark mt-1">₹{{ rep.totalExpenses | number }}</div>
                      <small class="text-muted">{{ rep.totalExpensesCount || expenses().length }} entries</small>
                    </div>
                  </div>
                  <div class="col-3">
                    <div class="p-3 border rounded-3 bg-primary-subtle text-center">
                      <div class="small text-primary fw-bold text-uppercase">Net Profit</div>
                      <div class="fs-5 fw-bolder mt-1" [ngClass]="rep.isProfitable ? 'text-primary' : 'text-danger'">
                        ₹{{ rep.netProfit | number }}
                      </div>
                      <small class="text-muted">{{ rep.profitMargin }}% Margin</small>
                    </div>
                  </div>
                  <div class="col-3">
                    <div class="p-3 border rounded-3 bg-light text-center">
                      <div class="small text-muted fw-bold text-uppercase">Cost-to-Income</div>
                      <div class="fs-5 fw-bolder text-dark mt-1">
                        {{ rep.totalRevenue ? ((rep.totalExpenses / rep.totalRevenue) * 100).toFixed(1) : 0 }}%
                      </div>
                      <small class="text-muted">{{ rep.isProfitable ? 'Profitable' : 'Loss Alert' }}</small>
                    </div>
                  </div>
                </div>

                <!-- Category Breakdown Table -->
                <h6 class="fw-bold text-dark mb-2">Expense Distribution by Category</h6>
                <div class="table-responsive mb-4">
                  <table class="table table-sm table-bordered align-middle mb-0">
                    <thead class="table-light">
                      <tr>
                        <th>Category</th>
                        <th class="text-center">Entries</th>
                        <th class="text-end">Total Amount (₹)</th>
                        <th class="text-end">Share of Expenses</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (cat of rep.categoryBreakdown; track cat.category) {
                        <tr>
                          <td class="fw-semibold">{{ cat.category }}</td>
                          <td class="text-center">{{ cat.count }}</td>
                          <td class="text-end fw-bold">₹{{ cat.total | number }}</td>
                          <td class="text-end">{{ rep.totalExpenses ? ((cat.total / rep.totalExpenses) * 100).toFixed(1) : 0 }}%</td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="4" class="text-center text-muted py-3">No expense categories recorded.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }

              <!-- Expenses & Maintenance Ledger -->
              <div class="d-flex justify-content-between align-items-center mb-2">
                <h6 class="fw-bold text-dark mb-0">
                  Expenses &amp; Maintenance Ledger ({{ filteredExpenses().length }} Records)
                </h6>
                @if (categoryFilter() || searchTerm().trim()) {
                  <span class="small text-muted">Filtered view applied</span>
                }
              </div>
              <div class="table-responsive">
                <table class="table table-sm table-bordered align-middle mb-0">
                  <thead class="table-light">
                    <tr>
                      <th>Date</th>
                      <th>Category</th>
                      <th>Description &amp; Notes</th>
                      <th>Room Ref</th>
                      <th>Method</th>
                      <th class="text-end">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (exp of filteredExpenses(); track exp.id) {
                      <tr>
                        <td class="small">{{ exp.expense_date | date:'mediumDate' }}</td>
                        <td class="small fw-semibold">{{ exp.category }}</td>
                        <td class="small">
                          <div class="fw-semibold text-dark">{{ exp.title }}</div>
                          @if (exp.notes) {
                            <div class="text-muted">{{ exp.notes }}</div>
                          }
                        </td>
                        <td class="small">{{ exp.room_number ? 'Room ' + exp.room_number : 'General Lodge' }}</td>
                        <td class="small">{{ exp.payment_method }}</td>
                        <td class="text-end small fw-bold text-danger">₹{{ exp.amount | number }}</td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="6" class="text-center py-3 text-muted">No expense rows match current filter.</td>
                      </tr>
                    }
                    @if (filteredExpenses().length > 0) {
                      <tr class="table-primary">
                        <td colspan="5" class="text-end fw-bold">Ledger Subtotal ({{ filteredExpenses().length }} entries):</td>
                        <td class="text-end fw-bolder">₹{{ filteredExpensesTotal() | number }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>

            <div class="modal-footer bg-light d-print-none">
              <button type="button" class="btn btn-outline-secondary btn-sm" (click)="exportExpensesCSV()">
                <i class="bi bi-download me-1"></i>Export CSV
              </button>
              <button type="button" class="btn btn-primary btn-sm fw-bold" (click)="printFinanceReport()">
                <i class="bi bi-printer-fill me-1"></i>Print / Save PDF
              </button>
              <button type="button" class="btn btn-light btn-sm" (click)="showPrintModal.set(false)">Close</button>
            </div>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show d-print-none"></div>
    }
  `,
  styles: [`
    .icon-box {
      width: 52px;
      height: 52px;
      min-width: 52px;
    }
  `]
})
export class FinanceComponent implements OnInit {
  report = signal<ProfitLossReport | null>(null);
  expenses = signal<Expense[]>([]);
  categoryFilter = signal<string>('');
  searchTerm = signal<string>('');
  showModal = signal<boolean>(false);
  showPrintModal = signal<boolean>(false);
  reportGeneratedAt = signal<Date>(new Date());
  roomsList = signal<Room[]>([]);

  categories = EXPENSE_CATEGORIES;
  paymentMethods = PAYMENT_METHODS;
  expenseForm: FormGroup;

  filteredExpenses = computed(() => {
    const list = this.expenses();
    const term = this.searchTerm().trim().toLowerCase();
    if (!term) return list;
    return list.filter(e =>
      e.title.toLowerCase().includes(term) ||
      (e.notes && e.notes.toLowerCase().includes(term)) ||
      (e.room_number && e.room_number.includes(term))
    );
  });

  filteredExpensesTotal = computed(() =>
    this.filteredExpenses().reduce((sum, e) => sum + Number(e.amount || 0), 0)
  );

  constructor(
    private expenseService: ExpenseService,
    private roomService: RoomService,
    public authService: AuthService,
    public settingsService: SettingsService,
    private notification: NotificationService,
    private fb: FormBuilder
  ) {
    const today = new Date().toISOString().slice(0, 10);
    this.expenseForm = this.fb.group({
      expense_date: [today, Validators.required],
      category: ['', Validators.required],
      title: ['', Validators.required],
      amount: ['', [Validators.required, Validators.min(1)]],
      payment_method: ['Cash'],
      room_id: [null],
      notes: ['']
    });
  }

  ngOnInit() {
    this.settingsService.loadSharedSettings();
    this.loadData();
    this.roomService.getRooms().subscribe({
      next: (rooms) => this.roomsList.set(rooms),
      error: () => this.roomsList.set([])
    });
  }

  openPrintReportModal() {
    this.reportGeneratedAt.set(new Date());
    this.showPrintModal.set(true);
  }

  printFinanceReport() {
    this.reportGeneratedAt.set(new Date());
    setTimeout(() => window.print(), 50);
  }

  loadData() {
    this.expenseService.getProfitLoss().subscribe({
      next: (rep) => this.report.set(rep),
      error: () => this.notification.error('Failed to load P&L Report')
    });
    this.loadExpenses();
  }

  loadExpenses() {
    const cat = this.categoryFilter();
    const filters = cat ? { category: cat } : undefined;
    this.expenseService.getExpenses(filters).subscribe({
      next: (exp) => this.expenses.set(exp),
      error: () => this.notification.error('Failed to load expenses')
    });
  }

  onCategoryFilterChange(newCat: string) {
    this.categoryFilter.set(newCat);
    this.loadExpenses();
  }

  getCategoryColor(category: string): string {
    switch (category) {
      case 'Repairs': return 'bg-danger';
      case 'Maintenance': return 'bg-warning text-dark';
      case 'Utilities': return 'bg-info';
      case 'Supplies': return 'bg-primary';
      case 'Housekeeping': return 'bg-success';
      default: return 'bg-secondary';
    }
  }

  getCategoryBadge(category: string): string {
    switch (category) {
      case 'Repairs': return 'badge-soft-danger';
      case 'Maintenance': return 'badge-soft-warning';
      case 'Utilities': return 'badge-soft-primary';
      case 'Supplies': return 'badge-soft-success';
      case 'Housekeeping': return 'badge-soft-success';
      default: return 'badge-soft-secondary';
    }
  }

  openAddModal() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to record expenses.');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    this.expenseForm.reset({
      expense_date: today,
      category: '',
      payment_method: 'Cash',
      room_id: null
    });
    this.showModal.set(true);
  }

  closeModal() {
    this.showModal.set(false);
  }

  saveExpense() {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to save expenses.');
      return;
    }
    if (this.expenseForm.invalid) return;
    const data = this.expenseForm.value;

    this.expenseService.createExpense(data).subscribe({
      next: () => {
        this.notification.success('Expense recorded successfully');
        this.closeModal();
        this.loadData();
      },
      error: () => this.notification.error('Failed to record expense')
    });
  }

  deleteExpense(exp: Expense) {
    if (!this.authService.isAdmin()) {
      this.notification.error('Unauthorized: Administrator privileges required to delete expenses.');
      return;
    }
    if (confirm(`Are you sure you want to delete expense "${exp.title}"?`)) {
      this.expenseService.deleteExpense(exp.id!).subscribe({
        next: () => {
          this.notification.success('Expense moved to Recycle Bin');
          this.loadData();
        },
        error: () => this.notification.error('Failed to delete expense')
      });
    }
  }

  exportExpensesCSV() {
    const list = this.expenses();
    if (!list.length) {
      this.notification.error('No expenses to export.');
      return;
    }
    const headers = ['ID', 'Date', 'Category', 'Description', 'Room', 'Payment Method', 'Amount', 'Notes'];
    const rows = list.map(e => [
      e.id,
      e.expense_date,
      e.category,
      `"${e.title}"`,
      e.room_number ? `Room ${e.room_number}` : 'General',
      e.payment_method,
      e.amount,
      `"${e.notes || ''}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `profit_loss_expenses_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.notification.success('P&L expenses exported to CSV');
  }
}
