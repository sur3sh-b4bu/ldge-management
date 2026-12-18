import { strongPassword, PasswordHintComponent } from './password-hint.component';
﻿import { Component, EventEmitter, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-account-editor',
  standalone: true,
  imports: [FormsModule, PasswordHintComponent],
  template: `
    <div class="position-fixed top-0 start-0 w-100 h-100 bg-dark bg-opacity-75 overflow-auto p-2 d-flex"
         style="z-index: 3000" [attr.inert]="auth.otp() ? '' : null">
      <form #form="ngForm" role="dialog" aria-modal="true" aria-labelledby="account-title"
            class="bg-white text-dark rounded-4 shadow p-3 p-sm-4 m-auto w-100" style="max-width:480px"
            (ngSubmit)="save()">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <h2 id="account-title" class="h4 mb-0">Edit account</h2>
          <button class="btn-close p-2" type="button" aria-label="Close" [disabled]="busy()" (click)="$event.stopPropagation(); closed.emit()"></button>
        </div>
        <label class="form-label" for="account-email">Email address</label>
        <input class="form-control" id="account-email" type="email" name="email" autocomplete="email"
               required email maxlength="100" [(ngModel)]="email">
        @if (email.trim().toLowerCase() !== original) {
          <div class="form-text">Verify the new email to move your reservations. Use the new address for future sign-ins.</div>
        }
        <label class="form-label mt-3" for="account-username">Username</label>
        <input class="form-control" id="account-username" name="username" autocomplete="username"
               required maxlength="50" [(ngModel)]="username">
        <label class="form-label mt-3" for="account-password">New lodge password (optional)</label>
        <input class="form-control" id="account-password" name="newPassword" type="password"
               minlength="12" maxlength="128" autocomplete="new-password" [(ngModel)]="newPassword">
        <div class="form-text">Leave blank to keep your password.</div>
        @if (newPassword) {
          <app-password-hint [password]="newPassword" [confirmation]="confirm"></app-password-hint>
          <label class="form-label mt-2" for="account-confirm">Confirm new password</label>
          <input class="form-control" id="account-confirm" type="password" required autocomplete="new-password"
                 name="confirm" [(ngModel)]="confirm">
        }
        <div class="border-top mt-3 pt-3">
          <label class="form-label" for="account-current">Current lodge password</label>
          <input class="form-control" id="account-current" type="password" autocomplete="current-password"
                 name="currentPassword" [(ngModel)]="currentPassword">
          <div class="form-text">Leave blank to get a code at your current email. Never enter your Google password.</div>
        </div>
        <div class="text-danger mt-2" role="alert">{{ error() }}</div>
        <div class="d-flex justify-content-end mt-3 gap-2">
          <button type="button" class="btn btn-light" [disabled]="busy()" (click)="closed.emit()">Cancel</button>
          <button class="btn btn-primary" [disabled]="busy() || form.invalid || (newPassword && (!strong(newPassword) || newPassword !== confirm))">
            {{ busy() ? 'Please wait…' : 'Save changes' }}
          </button>
        </div>
      </form>
    </div>`
})
export class AccountEditorComponent {
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();
  strong = strongPassword;
  auth = inject(AuthService);
  original = this.auth.currentUser()?.email?.toLowerCase() || '';
  email = this.original;
  username = this.auth.currentUser()?.username || '';
  currentPassword = '';
  newPassword = '';
  confirm = '';
  busy = signal(false);
  error = signal('');

  save() {
    if (this.busy() || (this.newPassword && (!this.strong(this.newPassword) || this.confirm !== this.newPassword))) return;
    this.error.set('');
    this.busy.set(true);
    this.auth.editAccount({email:this.email, username:this.username,
      currentPassword:this.currentPassword, newPassword:this.newPassword, confirmPassword:this.confirm}).subscribe({
      next: () => this.saved.emit(),
      error: err => {
        this.busy.set(false);
        if (err.error?.code === 'OTP_REQUIRED') {
          this.currentPassword = '';
          this.save();
          return;
        }
        this.error.set(err.error?.error || 'Could not save changes. Please try again.');
      }
    });
  }
}
