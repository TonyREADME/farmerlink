export type ConnectUser={id:number;name:string;role:string};

export type ConnectContact={
  id:number;
  name:string;
  role:string;
  status:string;
  display_name?:string|null;
  about?:string|null;
  photo_url?:string|null;
};

export type ConnectCommunity={
  id:number;
  title?:string|null;
  description?:string|null;
  member_count:number;
};

export type ConnectParticipant={
  id:number;
  name:string;
  role:'member'|'admin';
  last_seen_at?:string|null;
};

export type ConnectConversation={
  id:number;
  conversation_type:'direct'|'group';
  title?:string|null;
  description?:string|null;
  profile_image_url?:string|null;
  is_community?:boolean;
  announcements_only?:boolean;
  updated_at:string;
  participants:ConnectParticipant[];
  unread_count?:number;
  archived_at?:string|null;
  favourite_at?:string|null;
  muted_until?:string|null;
  notifications_enabled?:boolean;
  sound_enabled?:boolean;
  last_message?:{
    id:number;
    sender_id:number;
    message_type:string;
    body?:string|null;
    attachment_name?:string|null;
    created_at:string;
    viewed_at?:string|null;
  }|null;
};

export type ConnectMessage={
  id:number;
  conversation_id:number;
  sender_id:number;
  sender_name?:string;
  message_type:string;
  body?:string|null;
  attachment_url?:string|null;
  attachment_name?:string|null;
  attachment_mime_type?:string|null;
  attachment_size?:number|null;
  marketplace_reference?:unknown;
  reply_to_id?:number|null;
  forwarded_from_id?:number|null;
  edited_at?:string|null;
  deleted_at?:string|null;
  created_at:string;
  pinned_at?:string|null;
  starred_at?:string|null;
  receipts?:Array<{user_id:number;delivered_at?:string;read_at?:string}>;
  reactions?:Array<{user_id:number;emoji:string}>;
};

export type ConnectUpdate={
  id:number;
  user_id:number;
  user_name?:string;
  content:string|null;
  media_url:string|null;
  media_type:string;
  expires_at:string;
  created_at:string;
  viewed_at?:string|null;
};

export type PrivacySettings={
  presence_visible:boolean;
  read_receipts_enabled:boolean;
  direct_messages_from:'everyone'|'contacts'|'none';
  updates_visible_from:'everyone'|'contacts'|'none';
  last_seen_visible:boolean;
  profile_photo_visible:boolean;
  notifications_enabled:boolean;
  sound_enabled:boolean;
  theme:'light'|'dark';
  wallpaper:string;
};

export type ConnectProfile={
  id:number;
  name:string;
  email:string;
  role:string;
  display_name?:string|null;
  about?:string|null;
  photo_url?:string|null;
  presence_visible?:boolean;
  read_receipts_enabled?:boolean;
  direct_messages_from?:PrivacySettings['direct_messages_from'];
  updates_visible_from?:PrivacySettings['updates_visible_from'];
  last_seen_visible?:boolean;
  profile_photo_visible?:boolean;
  notifications_enabled?:boolean;
  sound_enabled?:boolean;
  theme?:PrivacySettings['theme'];
  wallpaper?:string;
};

export type CallRecord={
  id:number;
  conversation_id:number;
  caller_id:number;
  caller_name?:string;
  call_type:'audio'|'video'|'group_audio'|'group_video';
  status:string;
  started_at:string;
  ended_at?:string|null;
};

export type ConnectNotification={
  id:number;
  title:string;
  body:string;
  read_at?:string|null;
  created_at:string;
};

export type MarketplaceReference={
  type:'product'|'order'|'delivery'|'seller';
  id:number;
  sellerId:number;
  participantId?:number;
  name?:string;
  imageUrl?:string;
  priceKes?:number|string;
  unit?:string;
  link?:string;
  status?:string;
};
