import { Component, Input, inject, signal } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '../services/auth.service';

@Component({
  standalone: true,
  selector: 'app-discount',
  template: `
    <div class="border rounded-3 p-3 bg-light text-dark my-2">
      <label class="fw-semibold">
        <input type="checkbox" class="form-check-input me-2" [checked]="!!request"
               (change)="toggle($any($event.target).checked)">Request a price reduction
      </label>
      @if (request) {
        <p class="small mb-2 mt-1">The current price applies until the lodge reviews your request.</p>
        <label class="w-100 small">Reason for the request
          <textarea class="form-control" maxlength="500" rows="2" [value]="request.reason"
                    (input)="update({reason: $any($event.target).value})"></textarea>
        </label>
        <label class="w-100 small mt-2">Recommendation letter or supporting proof
          <input type="file" class="form-control form-control-sm" multiple accept=".pdf,.jpg,.jpeg,.png"
                 (change)="selectFiles($any($event.target))">
        </label>
        <small>Choose 1–2 files together. PDF, JPEG or PNG, up to 2 MB each.</small>
        @if (request.documents.length) {
          <div class="small text-success">{{ request.documents.length }} file(s) attached</div>
        }
        <div role="alert" class="small text-danger">{{ request.error }}</div>
      }
    </div>`
})
export class DiscountComponent {
  @Input({ required: true }) group!: FormGroup;
  get control() { return this.group.get('discount')!; }
  get request() { return this.control.value; }
  toggle(enabled: boolean) {
    this.control.reset();
    if (enabled) this.update({reason: '', documents: []});
  }
  update(change: object) {
    const value = {...this.request, ...change};
    this.control.setValue(value);
    if (!value.reason.trim() || !value.documents.length) this.control.setErrors({incomplete: true});
  }
  async selectFiles(input: HTMLInputElement) {
    const files = Array.from(input.files || []);
    this.update({documents: [], error: ''});
    if (!files.length || files.length > 2 || files.some(f => !f.size || f.size > 2097152 ||
        !['application/pdf','image/jpeg','image/png'].includes(f.type))) {
      this.update({error:'Choose one or two supported files up to 2 MB each.'});
      input.value = '';
      return;
    }
    const selection = {};
    this.update({selection, error:'Reading files…'});
    try {
      const documents = await Promise.all(files.map(file => new Promise<string>((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      })));
      if (this.request?.selection === selection) this.update({documents, error:''});
    } catch {
      if (this.request?.selection === selection) this.update({error:'Could not read file. Choose it again.'});
    }
  }
}

@Component({
  standalone: true,
  selector: 'app-discount-review',
  template: `
    <button class="btn btn-sm btn-outline-primary mt-1" (click)="open()">Review discount request</button>
    @if (details(); as data) {
      <div class="p-2 text-wrap text-break small" style="min-width:190px">
        <p>{{ data.reason }}</p>
        @for (doc of data.documents; track $index) {
          <button class="btn btn-link btn-sm" (click)="download(doc, $index)">Download proof {{ $index + 1 }}</button>
        }
        <button class="btn btn-sm btn-light" (click)="details.set(null)">Close</button>
      </div>
    }
    <div class="text-danger small">{{ error() }}</div>`
})
export class DiscountReviewComponent {
  @Input() id?: number;
  private auth = inject(AuthService);
  private http = inject(HttpClient);
  details = signal<{reason:string; documents:string[]} | null>(null);
  error = signal('');
  open() {
    this.http.get<{reason:string; documents:string[]}>('/api/bookings/' + this.id + '/discount',
      {headers: {Authorization: 'Bearer ' + this.auth.currentUser()?.deskToken}}).subscribe({
        next: data => { this.details.set(data); this.error.set(''); },
        error: () => this.error.set('Unable to open proof. Sign in again.')
      });
  }
  download(doc:string, i:number) {
    const link = document.createElement('a');
    link.download = 'proof-' + this.id + '-' + (i+1) + '.' + doc.split('/')[1].split(';')[0];
    link.href = doc;
    link.click();
  }
}
