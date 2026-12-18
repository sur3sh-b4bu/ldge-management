export interface RoomBookingRange {
  booking_id?: string;
  check_in_date: string;
  check_out_date: string;
  status: string;
  num_guests?: number;
  guest_name?: string;
  guest_phone?: string;
  total_amount?: number;
  admin_confirmed?: boolean;
}

export interface FloorConfig {
  id: number;
  floor_number: number;
  floor_name: string;
  description?: string | null;
  is_active: boolean;
  total_rooms?: number;
  vacant_rooms?: number;
  occupied_rooms?: number;
  maintenance_rooms?: number;
  active_rooms?: number;
}

export interface Room {
  id?: number;
  room_number: string;
  room_type: string;
  is_ac?: boolean | number;
  floor: number;
  floor_name?: string;
  floor_is_active?: boolean;
  price_per_night: number;
  total_price?: number;
  max_occupancy: number;
  amenities: string; // JSON string
  is_active: number; // 1=active, 0=inactive
  status: 'vacant' | 'occupied' | 'maintenance' | 'cleaning';
  maintenance_reason?: string;
  maintenance_ready_by?: string;
  maintenance_cost?: number;
  booked_ranges?: RoomBookingRange[];
  current_booking?: RoomBookingRange | null;
  created_at?: string;
  updated_at?: string;
}

export const ROOM_TYPES: string[] = ['Single', 'Double', 'Suite', 'Deluxe'];
export const ROOM_STATUSES: string[] = ['vacant', 'occupied', 'maintenance', 'cleaning'];
export const AMENITIES_LIST: string[] = ['AC', 'TV', 'WiFi', 'Mini Bar', 'Balcony', 'Hot Water'];
