import { Component, Input, Output, EventEmitter, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

interface Payment {
  amount:number; references:string[]; guest:string; submitted:boolean; locked:boolean;
  receiver:{upi_id:string;upi_name:string}; qr?:string; link?:string; demo?:boolean;
  proof?:{sender_name:string;sender_upi:string;receiver_upi:string;utr:string;amount:string};
}

@Component({
  selector:'app-payment', standalone:true, imports:[CommonModule,FormsModule],
  template:`
    @if (data(); as p) {
      <section class="rounded-3 border p-3 mb-3 text-break bg-light">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <strong>{{ p.guest }}</strong>
          <strong class="fs-5">{{ p.amount | currency:'INR' }}</strong>
        </div>
        <p class="small text-secondary mb-2">{{ p.references.join(' · ') }}</p>
        @if (admin && p.proof; as proof) {
          <div class="bg-white p-3 rounded border mb-2">
            <strong>UPI transfer · {{ proof.amount | currency:'INR' }}</strong>
            <div>Sender: {{ proof.sender_name }}</div>
            <div>From: {{ proof.sender_upi }}</div>
            <div>To: {{ proof.receiver_upi }}</div>
            <div>UTR: <b>{{ proof.utr }}</b></div>
          </div>
        }
        @if (p.locked) {
          <strong class="text-success"><i class="bi bi-check-circle-fill"></i> Payment verified · Booking locked</strong>
        } @else if (admin) {
          <p>{{ p.proof ? 'Match the sender, reference and amount against your bank statement.' : 'No UPI details submitted. Confirm only after collecting the full amount at the lodge.' }}</p>
          <label class="d-block mb-3"><input class="form-check-input me-2" type="checkbox" [(ngModel)]="received">
            I received {{ p.amount | currency:'INR' }} for all listed rooms.
          </label>
          <button class="btn btn-success w-100" [disabled]="busy() || !received" (click)="submit(p.proof ? 'verify' : 'desk')">
            <i class="bi bi-check-lg"></i> Verify and lock
          </button>
          @if (p.proof) {
            <button class="btn btn-link text-danger w-100" [disabled]="busy()" (click)="submit('reject')">Reject incorrect details</button>
          }
        } @else if (p.submitted) {
          <strong class="text-primary">UPI submitted · Awaiting admin verification</strong>
          <p class="small mb-0">Do not pay again. Check My Reservations for the verified tick.</p>
        } @else {
          <strong>Payment pending</strong>
          <div class="d-print-none">
            @if (p.qr) {
              @if (p.demo) { <p class="alert alert-warning my-2">Sample QR only. Do not transfer money. Pay at the lodge.</p> }
              <div class="text-center py-2">
                <img width="182" height="182" [src]="p.qr" alt="UPI QR code" class="border rounded">
                <div class="fw-bold">{{ p.receiver.upi_name }}</div>
                <div>{{ p.receiver.upi_id }}</div>
                @if (p.link) { <a class="btn btn-primary mt-2" [href]="p.link">Open UPI app</a> }
              </div>
              <p class="small">Check the payee and amount in your UPI app. After payment, enter the sender details below. Never share a PIN or OTP.</p>
              <form #form="ngForm" (ngSubmit)="submit('send')">
                <fieldset [disabled]="p.demo || busy()">
                  <label class="w-100 mb-2">Sender name
                    <input class="form-control" name="sender" required maxlength="100" [(ngModel)]="sender">
                  </label>
                  <label class="w-100 mb-2">Sender UPI ID
                    <input class="form-control" name="upi" required maxlength="100" placeholder="sender@bank" [(ngModel)]="upi">
                  </label>
                  <label class="w-100 mb-2">UTR / transaction reference
                    <input class="form-control" name="utr" required minlength="8" maxlength="40" [(ngModel)]="utr">
                  </label>
                  <button class="btn btn-primary w-100" [disabled]="form.invalid">Submit for verification</button>
                </fieldset>
              </form>
            } @else { <p class="mb-0">Please pay at the lodge.</p> }
          </div>
        }
      </section>
    } @else if (busy()) { <p>Loading payment details…</p> }
    @if (error()) { <div class="alert alert-danger">{{ error() }}</div> }
  `
})
export class PaymentComponent implements OnInit {
  @Input({required:true}) group!:string;
  @Input() admin=false;
  @Output() changed=new EventEmitter<void>();
  private http=inject(HttpClient);
  data=signal<Payment|null>(null);
  busy=signal(false);
  error=signal('');
  sender=''; upi=''; utr=''; received=false;
  ngOnInit(){this.submit('load');}
  submit(action:string){
    if(this.busy()) return;
    const p=this.data();
    if(action==='reject' && !confirm('Reject these details and allow the guest to submit again?')) return;
    if(this.admin && this.received && action!=='reject' && !confirm('Lock all listed reservations? Cancellation will be disabled.')) return;
    const url='/api/payments/'+(this.admin?'admin/':'')+this.group;
    const body=this.admin ? {action,received:this.received,amount:p?.amount,utr:p?.proof?.utr} :
      {sender_name:this.sender.trim(),sender_upi:this.upi.trim(),utr:this.utr.trim(),amount:p?.amount,receiver:p?.receiver.upi_id};
    this.busy.set(true);
    this.error.set('');
    const call=action==='load'?this.http.get<Payment>(url):this.http.post<Payment>(url,body);
    call.subscribe({
      next:value=>{
        this.data.set(value);this.busy.set(false);this.received=false;
        if(action!=='load') this.changed.emit();
      },
      error:err=>{
        this.busy.set(false);
        this.error.set(err.error?.error || 'Unable to access payment. Sign in again or contact the lodge.');
      }
    });
  }
}
