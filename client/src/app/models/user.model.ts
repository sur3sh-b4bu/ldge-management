export interface User {
  deskToken?: string;
  id: number;
  username: string;
  email?: string;
  full_name: string;
  role: 'admin' | 'user' | 'staff';
  phone?: string;
  avatar_url?: string;
  is_active?: number | boolean;
  created_at?: string;
}

export interface LodgeSettings {
  id?: number;
  lodge_name: string;
  brand_short_name?: string;
  lodge_tagline?: string;
  address: string;
  phone: string;
  secondary_phone?: string;
  whatsapp_number?: string;
  email: string;
  support_email?: string;
  front_desk_hours?: string;
  website_url?: string;
  facebook_url?: string;
  instagram_url?: string;
  footer_about?: string;
  footer_notice?: string;
  footer_copyright?: string;
  footer_enabled?: string;
  footer_show_phone?: string;
  footer_show_whatsapp?: string;
  footer_show_email?: string;
  footer_show_map_link?: string;
  footer_show_gstin?: string;
  footer_show_social?: string;
  gstin: string;
  check_in_time: string;
  check_out_time: string;
  google_maps_latitude?: string;
  google_maps_longitude?: string;
  google_maps_location_name?: string;
  google_maps_embed_url?: string;
  google_maps_directions_url?: string;
  google_maps_landmark?: string;
  updated_at?: string;
}

export interface RoomTypeConfig {
  id?: number;
  name: string;
  preset_ac_price: number;
  preset_non_ac_price: number;
  default_occupancy: number;
  default_amenities: string[];
  description?: string;
  is_deleted?: number;
}

export interface AmenityConfig {
  id?: number;
  name: string;
  icon?: string;
  is_deleted?: number;
}

export interface RecycleBinItem {
  id: number;
  type: string;
  title: string;
  subtitle: string;
  deleted_at: string;
}

export interface RecycleBinResponse {
  totalDeleted: number;
  rooms: RecycleBinItem[];
  guests: RecycleBinItem[];
  bookings: RecycleBinItem[];
  expenses: RecycleBinItem[];
  users?: RecycleBinItem[];
  room_types?: RecycleBinItem[];
  amenities?: RecycleBinItem[];
  floors?: RecycleBinItem[];
}
