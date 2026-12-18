import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

export interface Toast {
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
  id?: number;
}

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private toastSubject = new Subject<Toast>();
  toast$ = this.toastSubject.asObservable();
  private counter = 0;

  success(message: string) {
    this.toastSubject.next({ message, type: 'success', id: ++this.counter });
  }

  error(message: string) {
    this.toastSubject.next({ message, type: 'error', id: ++this.counter });
  }

  warning(message: string) {
    this.toastSubject.next({ message, type: 'warning', id: ++this.counter });
  }

  info(message: string) {
    this.toastSubject.next({ message, type: 'info', id: ++this.counter });
  }
}
