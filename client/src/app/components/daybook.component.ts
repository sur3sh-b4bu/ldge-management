import { Component, Input, OnChanges, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../services/auth.service';

interface Entry {
  kind: 'receipt' | 'expense' | 'refund';
  reference: string;
  detail: string;
  room: string | null;
  amount: number;
}
interface DayBook {
  date: string;
  entries: Entry[];
  opening: number;
  receipts: number;
  expenses: number;
  refunds: number;
  net: number;
  closing: number;
}
function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

@Component({
  standalone: true,
  selector: 'app-daybook',
  imports: [CommonModule, RouterLink],
  template: `
    <section class="card border-0 shadow-sm rounded-4 mb-4">
      <div class="card-body p-3 p-md-4">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
          <div>
            <h2 class="h5 fw-bold mb-1"><i class="bi bi-journal-text text-primary me-2"></i>Day Book</h2>
            <div class="small text-secondary">{{ date | date:'EEE, d MMM yyyy' }} · {{ book()?.entries?.length ?? '–' }} entries</div>
          </div>
          @if (compact) {
            <a class="btn btn-sm btn-outline-primary" routerLink="/daybook">View Day Book <i class="bi bi-arrow-right"></i></a>
          } @else {
            <div class="d-flex flex-wrap gap-2 d-print-none">
              <button class="btn btn-sm btn-light border" aria-label="Previous day" (click)="move(-1)">‹</button>
              <input class="form-control form-control-sm w-auto" type="date" aria-label="Day book date" [value]="date"
                     (change)="choose($any($event.target).value)">
              <button class="btn btn-sm btn-light border" aria-label="Next day" (click)="move(1)">›</button>
              <button class="btn btn-sm btn-outline-primary" (click)="choose(current())">Today</button>
              <button class="btn btn-sm btn-light border" (click)="load()">Refresh</button>
              <button class="btn btn-sm btn-primary" [disabled]="!book()" (click)="print()">Print</button>
            </div>
          }
        </div>
        @if (error()) {
          <div role="alert" class="text-danger">{{ error() }}
            @if (expired()) { <button class="btn btn-link" (click)="auth.logout()">Sign in again</button> }
          </div>
        } @else if (book(); as day) {
          <div class="row g-2">
            @for (item of [{label:'Receipts',value:day.receipts},{label:'Expenses',value:day.expenses},
                          {label:'Recorded refunds',value:day.refunds},{label:'Daily net',value:day.net}]; track item.label) {
              <div class="col-6 col-lg-3">
                <div class="rounded-3 p-3 bg-light h-100" [class.net]="$last">
                  <div class="small mb-1">{{ item.label }}</div>
                  <strong class="fs-5">{{ item.value | currency:'INR' }}</strong>
                </div>
              </div>
            }
          </div>
          @if (!compact) {
            <div class="d-flex flex-wrap justify-content-between gap-2 py-3">
              <span>Opening balance <b>{{ day.opening | currency:'INR' }}</b></span>
              <span>Closing balance <b>{{ day.closing | currency:'INR' }}</b></span>
            </div>
            <div class="table-responsive">
              <table class="table align-middle">
                <thead class="table-light"><tr><th>Entry</th><th>Reference</th><th>Room</th><th>Details</th>
                <th class="text-end">Received</th><th class="text-end">Paid out</th></tr></thead>
                <tbody>
                  @for (row of day.entries; track $index) {
                    <tr>
                      <td>{{ row.kind | titlecase }}</td><td>{{ row.reference }}</td><td>{{ row.room || '—' }}</td>
                      <td>{{ row.detail === 'front_desk' ? 'Front desk' : row.detail }}</td>
                      <td class="text-end text-success">{{ row.amount > 0 ? (row.amount | currency:'INR') : '—' }}</td>
                      <td class="text-end text-danger">{{ row.amount < 0 ? (-row.amount | currency:'INR') : '—' }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="6" class="text-center text-secondary py-4">No transactions recorded for this day.</td></tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="small text-muted mb-0">Balances start at zero before the earliest record and include all payment methods.
              Receipts use advances recorded at booking. Refunds use cancellation amounts on the cancellation date.
              Unpaid balances and deleted records are excluded.</p>
          }
        } @else { <div role="status">Loading day book…</div> }
      </div>
    </section>`,
  styles: ['.net { background:#183b81 !important; color:white } strong,td { font-variant-numeric:tabular-nums }']
})
export class DayBookComponent implements OnInit, OnChanges, OnDestroy {
  @Input() compact = false;
  @Input() revision = 0;
  auth = inject(AuthService);
  private http = inject(HttpClient);
  private request?: Subscription;
  current = today;
  date = today();
  book = signal<DayBook | null>(null);
  error = signal('');
  expired = signal(false);
  ngOnInit() { if (!this.request) this.load(); }
  ngOnChanges() { if (this.compact) this.choose(today()); }
  ngOnDestroy() { this.request?.unsubscribe(); }
  print() { window.print(); }
  move(offset: number) {
    const day = new Date(this.date);
    day.setUTCDate(day.getUTCDate() + offset);
    this.choose(day.toISOString().slice(0, 10));
  }
  choose(date: string) {
    if (!date) return;
    this.date = date;
    this.load();
  }
  load() {
    this.request?.unsubscribe();
    this.book.set(null);
    this.error.set('');
    this.request = this.http.get<DayBook>('/api/daybook', {
      params: {date: this.date}, headers: {Authorization: 'Bearer ' + this.auth.currentUser()?.deskToken}
    }).subscribe({
      next: data => this.book.set(data),
      error: err => {
        this.expired.set([401,403].includes(err.status));
        this.error.set(this.expired() ? 'An active administrator session is required.' : 'Unable to load the day book. Please refresh.');
      }
    });
  }
}
