CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  phone VARCHAR(30),
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (
    role IN ('customer', 'seller', 'delivery', 'admin')
  ),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS seller_profiles (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  shop_name VARCHAR(160) NOT NULL,
  seller_type VARCHAR(20) NOT NULL CHECK (seller_type IN ('farmer', 'business')),
  county VARCHAR(100) NOT NULL,
  town VARCHAR(100),
  description TEXT,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  commission_rate NUMERIC(5, 2) NOT NULL DEFAULT 5.00 CHECK (
    commission_rate >= 0
    AND commission_rate <= 100
  )
);
CREATE TABLE IF NOT EXISTS products (
  id BIGSERIAL PRIMARY KEY,
  seller_id BIGINT NOT NULL REFERENCES users(id),
  name VARCHAR(180) NOT NULL,
  category VARCHAR(80) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  price_kes NUMERIC(12, 2) NOT NULL CHECK (price_kes >= 0),
  unit VARCHAR(30) NOT NULL,
  stock NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (stock >= 0),
  county VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'removed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS orders (
  id BIGSERIAL PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES users(id),
  total_kes NUMERIC(12, 2) NOT NULL CHECK (total_kes >= 0),
  payment_method VARCHAR(20) NOT NULL CHECK (payment_method IN ('mpesa', 'cash')),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (
    payment_status IN (
      'pending',
      'paid',
      'failed',
      'refunded',
      'cash_due'
    )
  ),
  status VARCHAR(30) NOT NULL DEFAULT 'placed' CHECK (
    status IN (
      'placed',
      'processing',
      'ready',
      'in_transit',
      'delivered',
      'cancelled'
    )
  ),
  delivery_address TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS seller_orders (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seller_id BIGINT NOT NULL REFERENCES users(id),
  subtotal_kes NUMERIC(12, 2) NOT NULL,
  commission_rate NUMERIC(5, 2) NOT NULL,
  commission_kes NUMERIC(12, 2) NOT NULL,
  seller_net_kes NUMERIC(12, 2) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'placed' CHECK (
    status IN (
      'placed',
      'accepted',
      'rejected',
      'processing',
      'ready',
      'in_transit',
      'delivered',
      'cancelled'
    )
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS order_items (
  id BIGSERIAL PRIMARY KEY,
  seller_order_id BIGINT NOT NULL REFERENCES seller_orders(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES products(id),
  product_name VARCHAR(180) NOT NULL,
  quantity NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
  unit_price_kes NUMERIC(12, 2) NOT NULL,
  line_total_kes NUMERIC(12, 2) NOT NULL
);
CREATE TABLE IF NOT EXISTS deliveries (
  id BIGSERIAL PRIMARY KEY,
  seller_order_id BIGINT NOT NULL UNIQUE REFERENCES seller_orders(id) ON DELETE CASCADE,
  partner_id BIGINT REFERENCES users(id),
  status VARCHAR(30) NOT NULL DEFAULT 'awaiting_assignment' CHECK (
    status IN (
      'awaiting_assignment',
      'assigned',
      'accepted',
      'picked_up',
      'in_transit',
      'delivered',
      'failed',
      'cancelled'
    )
  ),
  pickup_note TEXT,
  dropoff_address TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS coin_accounts (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0)
);
CREATE TABLE IF NOT EXISTS coin_transactions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  reason VARCHAR(180) NOT NULL,
  reference VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_coin_transactions_reference ON coin_transactions(reference)
WHERE reference IS NOT NULL;
CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(180) NOT NULL,
  body TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE notifications
ADD COLUMN IF NOT EXISTS event_key VARCHAR(180);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_event_key ON notifications(user_id, event_key)
WHERE event_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_seller ON products(seller_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_county ON products(county);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_seller_orders_seller ON seller_orders(seller_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(100);
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_customer_idempotency ON orders(customer_id, idempotency_key)
WHERE idempotency_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS order_status_history (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seller_order_id BIGINT REFERENCES seller_orders(id) ON DELETE CASCADE,
  from_status VARCHAR(30),
  to_status VARCHAR(30) NOT NULL,
  changed_by BIGINT REFERENCES users(id),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE deliveries
ADD COLUMN IF NOT EXISTS charge_kes NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (charge_kes >= 0);
ALTER TABLE deliveries
ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
ALTER TABLE deliveries
ADD COLUMN IF NOT EXISTS confirmed_by BIGINT REFERENCES users(id);
CREATE TABLE IF NOT EXISTS delivery_status_history (
  id BIGSERIAL PRIMARY KEY,
  delivery_id BIGINT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  from_status VARCHAR(30),
  to_status VARCHAR(30) NOT NULL,
  changed_by BIGINT REFERENCES users(id),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS payment_records (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider VARCHAR(30) NOT NULL DEFAULT 'mpesa',
  provider_reference VARCHAR(100),
  merchant_request_id VARCHAR(100),
  checkout_request_id VARCHAR(100),
  amount_kes NUMERIC(12, 2) NOT NULL,
  phone VARCHAR(30),
  status VARCHAR(30) NOT NULL CHECK (
    status IN (
      'pending',
      'initiated',
      'successful',
      'failed',
      'cancelled',
      'timed_out',
      'refunded'
    )
  ),
  result_code VARCHAR(30),
  result_description TEXT,
  raw_result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS refund_records (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  payment_record_id BIGINT REFERENCES payment_records(id),
  amount_kes NUMERIC(12, 2) NOT NULL CHECK (amount_kes >= 0),
  status VARCHAR(30) NOT NULL CHECK (
    status IN (
      'pending',
      'approved',
      'processing',
      'completed',
      'rejected',
      'failed'
    )
  ),
  reason TEXT NOT NULL,
  requested_by BIGINT REFERENCES users(id),
  processed_by BIGINT REFERENCES users(id),
  provider_reference VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_status_history_order ON order_status_history(order_id, created_at);
CREATE INDEX IF NOT EXISTS idx_delivery_status_history_delivery ON delivery_status_history(delivery_id, created_at);
CREATE INDEX IF NOT EXISTS idx_payment_records_order ON payment_records(order_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_records_checkout ON payment_records(checkout_request_id)
WHERE checkout_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_records_provider_reference ON payment_records(provider_reference)
WHERE provider_reference IS NOT NULL;
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  admin_id BIGINT NOT NULL REFERENCES users(id),
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id VARCHAR(100),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refund_records_order ON refund_records(order_id);
-- Reconcile parent and delivery states for existing records created by earlier versions.
WITH reconciled AS (
  SELECT o.id,
    CASE
      WHEN BOOL_AND(so.status IN ('cancelled', 'rejected')) THEN 'cancelled'
      WHEN BOOL_AND(so.status = 'delivered') THEN 'delivered'
      WHEN BOOL_OR(so.status = 'in_transit') THEN 'in_transit'
      WHEN BOOL_OR(so.status = 'ready') THEN 'ready'
      WHEN BOOL_OR(
        so.status IN ('processing', 'accepted', 'delivered')
      ) THEN 'processing'
      ELSE 'placed'
    END::VARCHAR(30) AS status
  FROM orders o
    JOIN seller_orders so ON so.order_id = o.id
  GROUP BY o.id
)
UPDATE orders o
SET status = r.status
FROM reconciled r
WHERE o.id = r.id
  AND o.status IS DISTINCT
FROM r.status;
INSERT INTO delivery_status_history(
    delivery_id,
    from_status,
    to_status,
    changed_by,
    reason
  )
SELECT d.id,
  d.status,
  'cancelled',
  NULL,
  'Reconciled cancelled or rejected seller order'
FROM deliveries d
  JOIN seller_orders so ON so.id = d.seller_order_id
WHERE so.status IN ('cancelled', 'rejected')
  AND d.status NOT IN ('cancelled', 'delivered');
UPDATE deliveries d
SET status = 'cancelled',
  updated_at = NOW()
FROM seller_orders so
WHERE d.seller_order_id = so.id
  AND so.status IN ('cancelled', 'rejected')
  AND d.status NOT IN ('cancelled', 'delivered');
-- SHAMBA CONNECT communication schema.
CREATE TABLE IF NOT EXISTS connect_conversations (
  id BIGSERIAL PRIMARY KEY,
  conversation_type VARCHAR(20) NOT NULL CHECK (conversation_type IN ('direct', 'group')),
  title VARCHAR(120),
  description TEXT,
  profile_image_url TEXT,
  created_by BIGINT REFERENCES users(id),
  is_community BOOLEAN NOT NULL DEFAULT FALSE,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  announcements_only BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE connect_conversations
ADD COLUMN IF NOT EXISTS profile_image_url TEXT;
ALTER TABLE connect_conversations
ADD COLUMN IF NOT EXISTS announcements_only BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS connect_participants (
  conversation_id BIGINT NOT NULL REFERENCES connect_conversations(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_read_at TIMESTAMPTZ,
  muted_until TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  favourite_at TIMESTAMPTZ,
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (conversation_id, user_id)
);
ALTER TABLE connect_participants
ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE connect_participants
ADD COLUMN IF NOT EXISTS favourite_at TIMESTAMPTZ;
ALTER TABLE connect_participants
ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE connect_participants
ADD COLUMN IF NOT EXISTS sound_enabled BOOLEAN NOT NULL DEFAULT TRUE;
CREATE TABLE IF NOT EXISTS connect_messages (
  id BIGSERIAL PRIMARY KEY,
  conversation_id BIGINT NOT NULL REFERENCES connect_conversations(id) ON DELETE CASCADE,
  sender_id BIGINT NOT NULL REFERENCES users(id),
  message_type VARCHAR(20) NOT NULL DEFAULT 'text' CHECK (
    message_type IN (
      'text',
      'image',
      'video',
      'document',
      'audio',
      'marketplace'
    )
  ),
  body TEXT,
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_mime_type VARCHAR(150),
  attachment_size INTEGER,
  client_message_id VARCHAR(100),
  marketplace_reference JSONB,
  reply_to_id BIGINT REFERENCES connect_messages(id) ON DELETE
  SET NULL,
    forwarded_from_id BIGINT REFERENCES connect_messages(id) ON DELETE
  SET NULL,
    edited_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE connect_messages
ADD COLUMN IF NOT EXISTS client_message_id VARCHAR(100);
CREATE UNIQUE INDEX IF NOT EXISTS idx_connect_messages_client_id
ON connect_messages(conversation_id, client_message_id)
WHERE client_message_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS connect_message_reactions (
  message_id BIGINT NOT NULL REFERENCES connect_messages(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji VARCHAR(24) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id, emoji)
);
CREATE TABLE IF NOT EXISTS connect_message_user_state (
  message_id BIGINT NOT NULL REFERENCES connect_messages(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  deleted_at TIMESTAMPTZ,
  pinned_at TIMESTAMPTZ,
  starred_at TIMESTAMPTZ,
  PRIMARY KEY (message_id, user_id)
);
CREATE TABLE IF NOT EXISTS connect_message_receipts (
  message_id BIGINT NOT NULL REFERENCES connect_messages(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  PRIMARY KEY (message_id, user_id)
);
CREATE TABLE IF NOT EXISTS connect_updates (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT,
  media_url TEXT,
  media_type VARCHAR(20) NOT NULL DEFAULT 'text' CHECK (media_type IN ('text', 'image', 'video')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS connect_update_views (
  update_id BIGINT NOT NULL REFERENCES connect_updates(id) ON DELETE CASCADE,
  viewer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (update_id, viewer_id)
);
CREATE TABLE IF NOT EXISTS connect_update_replies (
  id BIGSERIAL PRIMARY KEY,
  update_id BIGINT NOT NULL REFERENCES connect_updates(id) ON DELETE CASCADE,
  replier_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS connect_calls (
  id BIGSERIAL PRIMARY KEY,
  conversation_id BIGINT NOT NULL REFERENCES connect_conversations(id) ON DELETE CASCADE,
  caller_id BIGINT NOT NULL REFERENCES users(id),
  call_type VARCHAR(20) NOT NULL CHECK (
    call_type IN ('audio', 'video', 'group_audio', 'group_video')
  ),
  status VARCHAR(20) NOT NULL DEFAULT 'ringing' CHECK (
    status IN ('ringing', 'accepted', 'rejected', 'ended', 'missed')
  ),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  sfu_room_id VARCHAR(180)
);
CREATE TABLE IF NOT EXISTS connect_call_participants (
  call_id BIGINT NOT NULL REFERENCES connect_calls(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ,
  left_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  role VARCHAR(20) NOT NULL DEFAULT 'member' CHECK (role IN ('caller', 'member')),
  PRIMARY KEY (call_id, user_id)
);
ALTER TABLE connect_calls
ALTER COLUMN call_type TYPE VARCHAR(20);
CREATE TABLE IF NOT EXISTS connect_blocks (
  blocker_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE TABLE IF NOT EXISTS connect_reports (
  id BIGSERIAL PRIMARY KEY,
  reporter_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id BIGINT REFERENCES connect_conversations(id) ON DELETE
  SET NULL,
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (
      status IN ('pending', 'reviewing', 'resolved', 'dismissed')
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS connect_privacy (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  presence_visible BOOLEAN NOT NULL DEFAULT TRUE,
  read_receipts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  direct_messages_from VARCHAR(20) NOT NULL DEFAULT 'everyone' CHECK (
    direct_messages_from IN ('everyone', 'contacts', 'none')
  ),
  updates_visible_from VARCHAR(20) NOT NULL DEFAULT 'everyone' CHECK (
    updates_visible_from IN ('everyone', 'contacts', 'none')
  ),
  last_seen_visible BOOLEAN NOT NULL DEFAULT TRUE,
  profile_photo_visible BOOLEAN NOT NULL DEFAULT TRUE,
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  theme VARCHAR(20) NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
  wallpaper VARCHAR(40) NOT NULL DEFAULT 'shamba-leaf'
);
ALTER TABLE connect_privacy
ADD COLUMN IF NOT EXISTS last_seen_visible BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE connect_privacy
ADD COLUMN IF NOT EXISTS profile_photo_visible BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE connect_privacy
ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE connect_privacy
ADD COLUMN IF NOT EXISTS sound_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE connect_privacy
ADD COLUMN IF NOT EXISTS theme VARCHAR(20) NOT NULL DEFAULT 'light';
ALTER TABLE connect_privacy
ADD COLUMN IF NOT EXISTS wallpaper VARCHAR(40) NOT NULL DEFAULT 'shamba-leaf';
CREATE TABLE IF NOT EXISTS connect_profiles (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name VARCHAR(120),
  about TEXT,
  photo_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS connect_presence (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_connect_messages_conversation ON connect_messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_connect_participants_user ON connect_participants(user_id);
CREATE INDEX IF NOT EXISTS idx_connect_updates_expiry ON connect_updates(expires_at);
CREATE INDEX IF NOT EXISTS idx_connect_calls_conversation ON connect_calls(conversation_id);
CREATE INDEX IF NOT EXISTS idx_connect_messages_search ON connect_messages USING GIN (to_tsvector('simple', coalesce(body, '')));
CREATE INDEX IF NOT EXISTS idx_connect_message_user_state_user ON connect_message_user_state(user_id, pinned_at, starred_at);
CREATE INDEX IF NOT EXISTS idx_connect_update_replies_update ON connect_update_replies(update_id, created_at);
CREATE INDEX IF NOT EXISTS idx_connect_call_participants_user ON connect_call_participants(user_id);