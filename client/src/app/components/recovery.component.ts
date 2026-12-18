import { Component, EventEmitter, Input, Output, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { PasswordHintComponent, strongPassword } from './password-hint.component';

@Component({
  standalone:true,
  selector:'app-recovery',
  imports:[FormsModule,PasswordHintComponent],
  template:`
    <div class="position-fixed top-0 start-0 w-100 h-100 d-flex p-2 bg-dark bg-opacity-75 overflow-auto" style="z-index:4000">
      <form class="bg-white rounded-4 shadow m-auto p-4 w-100" style="max-width:440px" role="dialog"
            aria-modal="true" aria-labelledby="recovery-heading" (ngSubmit)="submit()">
        <div class="d-flex justify-content-between align-items-center mb-3">
          <h2 id="recovery-heading" class="h5 fw-bold m-0">{{ token ? 'Choose a new password' : challenge ? 'Check your email' : 'Forgot password?' }}</h2>
          <button type="button" class="btn-close p-2" aria-label="Close" [disabled]="busy()" (click)="$event.stopPropagation(); closed.emit()"></button>
        </div>
        @if (token) {
          <label for="reset-new" class="form-label">New lodge password</label>
          <input class="form-control" type="password" id="reset-new" name="newPassword" autocomplete="new-password" maxlength="128" required [(ngModel)]="password">
          <label for="reset-confirm" class="form-label mt-3">Confirm new password</label>
          <input class="form-control" type="password" id="reset-confirm" name="confirm" autocomplete="new-password" maxlength="128" required [(ngModel)]="confirm">
          <app-password-hint [password]="password" [confirmation]="confirm"></app-password-hint>
        } @else if (challenge) {
          <p class="small">Enter the six-digit reset code sent to {{ destination }}. It expires in five minutes.</p>
          <input class="form-control fs-4 text-center" name="code" aria-label="Reset code" inputmode="numeric"
                 autocomplete="one-time-code" maxlength="6" [(ngModel)]="code">
        } @else {
          @if (locked) { <p class="small">Five incorrect passwords. Verify your email to reset your password.</p> }
          <label for="reset-id" class="form-label">Username or registered email</label>
          <input id="reset-id" class="form-control" name="identifier" autocomplete="username" [(ngModel)]="identifier">
        }
        <div class="small text-danger mt-2" role="alert">{{ error() }}</div>
        <button class="btn btn-primary w-100 mt-3" [disabled]="busy() || !valid()">
          {{ busy() ? 'Please wait…' : token ? 'Save new password' : challenge ? 'Verify code' : 'Send email code' }}
        </button>
        <button class="btn btn-link w-100 mt-1" type="button" [disabled]="busy()" (click)="closed.emit()">Back to sign in</button>
      </form>
    </div>`
})
export class RecoveryComponent implements OnInit {
  @Input() identifier = '';
  @Input() locked = false;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<string>();
  private http = inject(HttpClient);
  error = signal('');
  busy = signal(false);
  password = ''; confirm = ''; code = ''; token = ''; challenge = ''; destination = '';
  ngOnInit() { if (this.locked) this.submit(); }
  valid() {
    return this.token ? strongPassword(this.password) && this.password === this.confirm :
      this.challenge ? /^\d{6}$/.test(this.code) : !!this.identifier.trim();
  }
  submit() {
    if (this.busy() || !this.valid()) return;
    const [route,body] = this.token ? ['reset-password',{resetToken:this.token,newPassword:this.password,confirmPassword:this.confirm}] :
      this.challenge ? ['verify-otp',{challengeId:this.challenge,code:this.code}] : ['forgot-password',{identifier:this.identifier}];
    this.busy.set(true);
    this.error.set('');
    this.http.post<{resetToken?:string;challengeId?:string;destination?:string}>('/api/auth/'+route,body).subscribe({
      next: result => {
        this.busy.set(false);
        this.code = '';
        if (result.resetToken) this.token = result.resetToken;
        else if (result.challengeId) {
          this.challenge = result.challengeId;
          this.destination = result.destination || '';
        } else this.saved.emit(this.identifier);
      },
      error: err => {
        this.busy.set(false);
        this.code = '';
        if (err.status === 410 || err.status === 429) {
          this.token = this.challenge = this.password = this.confirm = '';
        }
        this.error.set(err.error?.error || 'Unable to reset your password. Please try again.');
      }
    });
  }
}
