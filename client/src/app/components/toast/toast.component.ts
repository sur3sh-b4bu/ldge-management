import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { NotificationService, Toast } from '../../services/notification.service';

@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="toast-container position-fixed bottom-0 start-50 translate-middle-x p-2" style="z-index: 9999; width:min(100%, 430px); padding-bottom:max(.5rem, env(safe-area-inset-bottom)) !important;">
      @for (toast of toasts(); track toast.id) {
        <div class="alert fade show shadow-sm d-flex align-items-center gap-2 pe-auto py-2 px-3 mb-1"
             [ngClass]="{
               'alert-success': toast.type === 'success',
               'alert-danger': toast.type === 'error',
               'alert-warning': toast.type === 'warning',
               'alert-info': toast.type === 'info'
             }"
             role="alert">
          <i class="bi me-2" [ngClass]="{
            'bi-check-circle-fill': toast.type === 'success',
            'bi-exclamation-triangle-fill': toast.type === 'error',
            'bi-exclamation-circle-fill': toast.type === 'warning',
            'bi-info-circle-fill': toast.type === 'info'
          }"></i>
          <span class="flex-grow-1">{{ toast.message }}</span>
          <button type="button" class="btn-close flex-shrink-0 p-2" aria-label="Dismiss notification" (click)="$event.stopPropagation(); removeToast(toast)"></button>
        </div>
      }
    </div>
  `
})
export class ToastComponent implements OnInit, OnDestroy {
  toasts = signal<Toast[]>([]);
  private sub!: Subscription;

  constructor(private notificationService: NotificationService) {}

  ngOnInit() {
    this.sub = this.notificationService.toast$.subscribe(toast => {
      this.toasts.update(current => [...current, toast]);
      setTimeout(() => this.removeToast(toast), 4000);
    });
  }

  removeToast(toast: Toast) {
    this.toasts.update(current => current.filter(t => t.id !== toast.id));
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }
}
