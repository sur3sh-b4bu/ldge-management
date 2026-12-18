import { Component, Input } from '@angular/core';

export function strongPassword(password: string): boolean {
  return !!password && password.length >= 12 && password.length <= 128 &&
    /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9\s]/.test(password);
}

@Component({
  standalone: true,
  selector: 'app-password-hint',
  template: `
    <div class="small text-secondary mt-2 mb-2" aria-live="polite">
      <div>Use 12–128 characters with uppercase and lowercase letters, a number and a symbol.</div>
      @if (password) {
        <div class="d-flex align-items-center gap-2 mt-1">
          <div class="progress flex-grow-1" style="height:5px">
            <div class="progress-bar" [class.bg-success]="strong(password)" [class.bg-warning]="!strong(password)"
                 [style.width.%]="strong(password) ? 100 : password.length < 8 ? 25 : 60"></div>
          </div>
          <strong [class.text-success]="strong(password)">{{ strong(password) ? 'Strong' : 'Needs improvement' }}</strong>
        </div>
        @if (confirmation) {
          <div [class.text-danger]="confirmation !== password" [class.text-success]="confirmation === password">
            {{ confirmation === password ? 'Passwords match.' : 'Passwords do not match.' }}
          </div>
        }
      }
    </div>`
})
export class PasswordHintComponent {
  @Input() password = '';
  @Input() confirmation = '';
  strong = strongPassword;
}
