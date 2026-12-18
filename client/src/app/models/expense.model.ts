export interface Expense {
  id?: number;
  expense_date: string;
  category: 'Maintenance' | 'Repairs' | 'Utilities' | 'Housekeeping' | 'Supplies' | 'Staff/Salary' | 'Miscellaneous';
  title: string;
  amount: number;
  payment_method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Card';
  room_id?: number;
  room_number?: string;
  notes?: string;
  created_at?: string;
}

export interface ProfitLossReport {
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  profitMargin: number;
  isProfitable: boolean;
  totalBookings?: number;
  totalExpensesCount?: number;
  categoryBreakdown: { category: string; total: number; count: number }[];
  recentExpenses: Expense[];
}

export const EXPENSE_CATEGORIES = [
  'Maintenance',
  'Repairs',
  'Utilities',
  'Housekeeping',
  'Supplies',
  'Staff/Salary',
  'Miscellaneous'
];

export const PAYMENT_METHODS = ['Cash', 'UPI', 'Bank Transfer', 'Card'];
