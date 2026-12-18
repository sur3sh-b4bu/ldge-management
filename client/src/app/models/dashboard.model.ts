export interface DashboardStats {
  totalRooms: number;
  activeRooms: number;
  occupiedRooms: number;
  vacantRooms: number;
  maintenanceRooms: number;
  todayCheckIns: number;
  todayCheckOuts: number;
  totalGuests: number;
  totalRevenue: number;
  occupancyRate: number;
}

export interface RoomOverview {
  id: number;
  room_number: string;
  room_type: string;
  floor: number;
  status: string;
  is_active: number;
  price_per_night?: number;
  max_occupancy?: number;
  amenities?: string[];
  check_in_date?: string;
  check_out_date?: string;
  guest_name?: string;
  guest_phone?: string;
  booking_id?: string;
  maintenance_reason?: string;
  maintenance_ready_by?: string;
  maintenance_cost?: number;
}
