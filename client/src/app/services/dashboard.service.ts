import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { DashboardStats, RoomOverview } from '../models/dashboard.model';
import { Booking } from '../models/booking.model';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private apiUrl = '/api/dashboard';

  constructor(private http: HttpClient) {}

  getStats(): Observable<DashboardStats> {
    return this.http.get<DashboardStats>(`${this.apiUrl}/stats`);
  }

  getRecentBookings(): Observable<Booking[]> {
    return this.http.get<Booking[]>(`${this.apiUrl}/recent-bookings`);
  }

  getRoomOverview(): Observable<RoomOverview[]> {
    return this.http.get<RoomOverview[]>(`${this.apiUrl}/room-overview`);
  }
}
