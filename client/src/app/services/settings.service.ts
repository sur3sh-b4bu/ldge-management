import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { LodgeSettings, User, RecycleBinResponse, RoomTypeConfig, AmenityConfig } from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private apiUrl = '/api/settings';
  settings = signal<LodgeSettings | null>(null);

  constructor(private http: HttpClient) {}

  getSettings(): Observable<LodgeSettings> {
    return this.http.get<LodgeSettings>(this.apiUrl).pipe(
      tap(s => this.settings.set(s))
    );
  }

  loadSharedSettings(): void {
    this.getSettings().subscribe({ error: () => {} });
  }

  updateSettings(settings: Partial<LodgeSettings>): Observable<LodgeSettings> {
    return this.http.put<LodgeSettings>(this.apiUrl, settings).pipe(
      tap(() => {
        const current = this.settings() || ({} as LodgeSettings);
        this.settings.set({ ...current, ...settings });
      })
    );
  }

  // Room Types & Preset Pricing
  getRoomTypes(): Observable<RoomTypeConfig[]> {
    return this.http.get<RoomTypeConfig[]>(`${this.apiUrl}/room-types`);
  }

  createRoomType(typeData: RoomTypeConfig): Observable<RoomTypeConfig> {
    return this.http.post<RoomTypeConfig>(`${this.apiUrl}/room-types`, typeData);
  }

  updateRoomType(id: number, typeData: Partial<RoomTypeConfig>): Observable<any> {
    return this.http.put<any>(`${this.apiUrl}/room-types/${id}`, typeData);
  }

  deleteRoomType(id: number): Observable<any> {
    return this.http.delete<any>(`${this.apiUrl}/room-types/${id}`);
  }

  // Customizable Master Amenities
  getAmenities(): Observable<AmenityConfig[]> {
    return this.http.get<AmenityConfig[]>(`${this.apiUrl}/amenities`);
  }

  createAmenity(data: { name: string; icon?: string }): Observable<AmenityConfig> {
    return this.http.post<AmenityConfig>(`${this.apiUrl}/amenities`, data);
  }

  deleteAmenity(id: number): Observable<any> {
    return this.http.delete<any>(`${this.apiUrl}/amenities/${id}`);
  }

  getUsers(): Observable<User[]> {
    return this.http.get<User[]>(`${this.apiUrl}/users`);
  }

  createUser(user: any): Observable<User> {
    return this.http.post<User>(`${this.apiUrl}/users`, user);
  }

  updateUserRole(id: number, role: 'admin' | 'user' | 'staff'): Observable<{ message: string; newRole: string }> {
    return this.http.patch<{ message: string; newRole: string }>(`${this.apiUrl}/users/${id}/role`, { role });
  }

  toggleUserActive(id: number): Observable<{ message: string; isActive: boolean }> {
    return this.http.patch<{ message: string; isActive: boolean }>(`${this.apiUrl}/users/${id}/toggle-active`, {});
  }

  deleteUser(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/users/${id}`);
  }

  getRecycleBin(): Observable<RecycleBinResponse> {
    return this.http.get<RecycleBinResponse>(`${this.apiUrl}/recycle-bin`);
  }

  restoreItem(type: string, id: number): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/recycle-bin/restore`, { type, id });
  }

  exportCompleteBackup(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}/backup-export`);
  }
}
