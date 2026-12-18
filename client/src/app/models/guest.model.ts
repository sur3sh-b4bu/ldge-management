export interface Guest {
  id?: number;
  full_name: string;
  aadhar_number: string;
  phone: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gender?: string;
  nationality: string;
  created_at?: string;
}
