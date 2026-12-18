/**
 * Shared room reservation cancellation & non-full refund calculation logic.
 * - Reservations confirmed & locked by Admin (admin_confirmed = 1) CANNOT be cancelled.
 * - Eligible reservations never issue a 100% full refund; a minimum cancellation fee is always retained
 *   based on time remaining until check-in (12:00 PM on check_in_date).
 */
function calculateCancellationPolicy(booking, now = new Date()) {
  const isAdminLocked = booking.admin_confirmed === 1 || booking.admin_confirmed === true;
  const totalAmount = Math.round(Number(booking.total_amount || 0) * 100) / 100;
  const rawAdvance = Number(booking.advance_paid || 0);
  const paidAmount = booking.source === 'online' && !booking.payment_group
    ? (rawAdvance > 0 ? rawAdvance : totalAmount)
    : rawAdvance;

  if (booking.status === 'cancelled') {
    return {
      can_cancel: false,
      admin_confirmed: isAdminLocked,
      lock_reason: 'This reservation has already been cancelled.',
      hours_before_checkin: 0,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      retention_percent: Number(booking.refund_percent !== undefined ? (100 - Number(booking.refund_percent)) : 100),
      refund_percent: Number(booking.refund_percent || 0),
      cancellation_fee: Number(booking.cancellation_fee || 0),
      refund_amount: Number(booking.refund_amount || 0),
      policy_rule: 'Already cancelled'
    };
  }

  if (booking.status === 'checked_out') {
    return {
      can_cancel: false,
      admin_confirmed: isAdminLocked,
      lock_reason: 'Checked-out reservations cannot be cancelled.',
      hours_before_checkin: 0,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      retention_percent: 100,
      refund_percent: 0,
      cancellation_fee: paidAmount,
      refund_amount: 0,
      policy_rule: 'Checked out'
    };
  }

  if (isAdminLocked) {
    return {
      can_cancel: false,
      admin_confirmed: true,
      lock_reason: 'This reservation was confirmed by Lodge Admin and is locked — cancellation is not allowed.',
      hours_before_checkin: 0,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      retention_percent: 100,
      refund_percent: 0,
      cancellation_fee: paidAmount,
      refund_amount: 0,
      policy_rule: 'Admin-confirmed reservation (Non-cancellable)'
    };
  }

  const checkInDateStr = String(booking.check_in_date || '').slice(0, 10);
  const [y, m, d] = checkInDateStr.split('-').map(Number);
  const checkInCutoff = (y && m && d)
    ? new Date(y, m - 1, d, 12, 0, 0)
    : now;
  const hoursBeforeCheckIn = Math.round(((checkInCutoff.getTime() - now.getTime()) / (1000 * 60 * 60)) * 10) / 10;

  let retentionPercent = 20;
  let refundPercent = 80;
  let policyRule = 'Early cancellation (>24h before check-in): 20% cancellation fee retained, 80% refund (never 100% full refund).';

  if (booking.status === 'checked_in' || hoursBeforeCheckIn <= 0) {
    retentionPercent = 100;
    refundPercent = 0;
    policyRule = 'On or after check-in time (12:00 PM): 100% retained (Non-refundable).';
  } else if (hoursBeforeCheckIn <= 24) {
    retentionPercent = 50;
    refundPercent = 50;
    policyRule = 'Late cancellation (within 24h of check-in): 50% cancellation charge retained, 50% refund.';
  }

  const baseForCalc = booking.payment_group ? paidAmount : (paidAmount > 0 ? paidAmount : totalAmount);
  let cancellationFee = Math.round((baseForCalc * (retentionPercent / 100)) * 100) / 100;
  if (baseForCalc > 0 && cancellationFee <= 0) {
    cancellationFee = 1;
  }
  const refundAmount = paidAmount > 0
    ? Math.max(0, Math.round((paidAmount - cancellationFee) * 100) / 100)
    : 0;

  return {
    can_cancel: true,
    admin_confirmed: false,
    lock_reason: null,
    hours_before_checkin: hoursBeforeCheckIn,
    total_amount: totalAmount,
    paid_amount: paidAmount,
    retention_percent: retentionPercent,
    refund_percent: paidAmount > 0 ? refundPercent : 0,
    cancellation_fee: cancellationFee,
    refund_amount: refundAmount,
    policy_rule: policyRule
  };
}

module.exports = { calculateCancellationPolicy };
