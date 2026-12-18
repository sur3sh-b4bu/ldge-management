import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Booking } from '../models/booking.model';

@Injectable({ providedIn: 'root' })
export class BookingService {
  private apiUrl = '/api/bookings';

  constructor(private http: HttpClient) {}

  getBookings(filters?: { status?: string; from?: string; to?: string }): Observable<Booking[]> {
    let params = new HttpParams();
    if (filters) {
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== undefined && value !== '' && value !== null) {
          params = params.set(key, value);
        }
      });
    }
    return this.http.get<Booking[]>(this.apiUrl, { params });
  }

  getBooking(id: number): Observable<Booking> {
    return this.http.get<Booking>(`${this.apiUrl}/${id}`);
  }

  createBooking(booking: Partial<Booking>): Observable<Booking> {
    return this.http.post<Booking>(this.apiUrl, booking);
  }

  updateBooking(id: number, booking: Partial<Booking>): Observable<Booking> {
    return this.http.put<Booking>(`${this.apiUrl}/${id}`, booking);
  }

  checkIn(id: number): Observable<Booking> {
    return this.http.post<Booking>(`${this.apiUrl}/${id}/check-in`, {});
  }

  checkOut(id: number): Observable<Booking> {
    return this.http.post<Booking>(`${this.apiUrl}/${id}/check-out`, {});
  }

  adminConfirmLock(id: number, confirmedBy?: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/${id}/admin-confirm`, { confirmed_by: confirmedBy });
  }

  getCancelPreview(id: number): Observable<any> {
    return this.http.get(`${this.apiUrl}/${id}/cancel-preview`);
  }

  cancelBooking(id: number, reason?: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/${id}/cancel`, { reason });
  }

  getNotifications(): Observable<{ unreadCount: number; items: any[] }> {
    return this.http.get<{ unreadCount: number; items: any[] }>(`${this.apiUrl}/notifications`);
  }

  markNotificationsRead(id?: number): Observable<any> {
    return this.http.post(`${this.apiUrl}/notifications/mark-read`, id ? { id } : {});
  }

  trashBooking(id: number): Observable<any> {
    return this.http.post(`${this.apiUrl}/${id}/trash`, {});
  }
}
