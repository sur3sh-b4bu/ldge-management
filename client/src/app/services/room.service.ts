import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Room, FloorConfig } from '../models/room.model';

@Injectable({ providedIn: 'root' })
export class RoomService {
  private apiUrl = '/api/rooms';

  constructor(private http: HttpClient) {}

  getFloors(): Observable<FloorConfig[]> {
    return this.http.get<FloorConfig[]>(`${this.apiUrl}/floors`);
  }

  createFloor(payload: {
    floor_number: number;
    floor_name?: string;
    description?: string;
    initial_rooms_count?: number;
    room_type?: string;
    is_ac?: boolean;
  }): Observable<{ message: string; floor: FloorConfig; createdRooms: number }> {
    return this.http.post<{ message: string; floor: FloorConfig; createdRooms: number }>(`${this.apiUrl}/floors`, payload);
  }

  updateFloor(id: number, payload: Partial<FloorConfig>): Observable<FloorConfig> {
    return this.http.put<FloorConfig>(`${this.apiUrl}/floors/${id}`, payload);
  }

  toggleFloorActive(id: number): Observable<{ message: string; is_active: boolean }> {
    return this.http.patch<{ message: string; is_active: boolean }>(`${this.apiUrl}/floors/${id}/toggle-active`, {});
  }

  deleteFloor(id: number): Observable<{ message: string; floor_number: number; archivedRoomsCount: number }> {
    return this.http.delete<{ message: string; floor_number: number; archivedRoomsCount: number }>(`${this.apiUrl}/floors/${id}`);
  }

  getRooms(filters?: { status?: string; room_type?: string; is_active?: string; floor?: string }): Observable<Room[]> {
    let params = new HttpParams();
    if (filters) {
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== undefined && value !== '' && value !== null) {
          params = params.set(key, value);
        }
      });
    }
    return this.http.get<Room[]>(this.apiUrl, { params });
  }

  getRoom(id: number): Observable<Room> {
    return this.http.get<Room>(`${this.apiUrl}/${id}`);
  }

  createRoom(room: Partial<Room>): Observable<Room> {
    return this.http.post<Room>(this.apiUrl, room);
  }

  updateRoom(id: number, room: Partial<Room>): Observable<Room> {
    return this.http.put<Room>(`${this.apiUrl}/${id}`, room);
  }

  updateStatus(id: number, status: string, extra?: { maintenance_reason?: string; maintenance_ready_by?: string; maintenance_cost?: number }): Observable<Room> {
    return this.http.patch<Room>(`${this.apiUrl}/${id}/status`, { status, ...extra });
  }

  toggleActive(id: number): Observable<Room> {
    return this.http.patch<Room>(`${this.apiUrl}/${id}/toggle-active`, {});
  }

  deleteRoom(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/${id}`);
  }
}
