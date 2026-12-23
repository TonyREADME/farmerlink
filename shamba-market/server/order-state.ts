export type SellerOrderStatus =
  | 'placed'
  | 'accepted'
  | 'rejected'
  | 'processing'
  | 'ready'
  | 'in_transit'
  | 'delivered'
  | 'cancelled';

export type ParentOrderStatus =
  | 'placed'
  | 'processing'
  | 'ready'
  | 'in_transit'
  | 'delivered'
  | 'cancelled';

const transitions: Record<SellerOrderStatus, SellerOrderStatus[]> = {
  placed: ['accepted', 'rejected', 'cancelled'],
  accepted: ['processing', 'rejected', 'cancelled'],
  rejected: [],
  processing: ['ready', 'cancelled'],
  ready: ['in_transit'],
  in_transit: ['delivered'],
  delivered: [],
  cancelled: []
};

export function canSellerTransition(current: SellerOrderStatus, next: SellerOrderStatus): boolean {
  return transitions[current]?.includes(next) === true;
}

export function deriveParentStatus(statuses: SellerOrderStatus[]): ParentOrderStatus {
  if (!statuses.length) return 'placed';
  if (statuses.every(status => status === 'cancelled' || status === 'rejected')) return 'cancelled';
  if (statuses.every(status => status === 'delivered')) return 'delivered';
  if (statuses.some(status => status === 'in_transit')) return 'in_transit';
  if (statuses.some(status => status === 'ready')) return 'ready';
  if (statuses.some(status => status === 'processing' || status === 'accepted' || status === 'delivered')) return 'processing';
  return 'placed';
}
