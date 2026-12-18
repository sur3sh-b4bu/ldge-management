import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Guest } from '../models/guest.model';

@Injectable({ providedIn: 'root' })
export class GuestService {
  private apiUrl = '/api/guests';

  constructor(private http: HttpClient) {}

  getGuests(search?: string): Observable<Guest[]> {
    let params = new HttpParams();
    if (search) {
      params = params.set('search', search);
    }
    return this.http.get<Guest[]>(this.apiUrl, { params });
  }

  getGuest(id: number): Observable<Guest> {
    return this.http.get<Guest>(`${this.apiUrl}/${id}`);
  }

  searchGuests(query: string): Observable<Guest[]> {
    return this.http.get<Guest[]>(`${this.apiUrl}/search`, {
      params: new HttpParams().set('q', query)
    });
  }

  getGuestBookings(id: number): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/${id}/bookings`);
  }

  createGuest(guest: Partial<Guest>): Observable<Guest> {
    return this.http.post<Guest>(this.apiUrl, guest);
  }

  updateGuest(id: number, guest: Partial<Guest>): Observable<Guest> {
    return this.http.put<Guest>(`${this.apiUrl}/${id}`, guest);
  }

  deleteGuest(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/${id}`);
  }
}
