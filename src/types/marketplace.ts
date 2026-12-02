import type { Timestamp } from 'firebase/firestore';

export type AdCategory =
  | 'السيارات'
  | 'الأراضي'
  | 'المنازل'
  | 'الإلكترونيات'
  | 'المجوهرات'
  | 'الأزياء'
  | 'المبادلات';

export type ListingType = 'بيع' | 'مبادلة' | 'بيع أو مبادلة';

export type ProductCondition = 'جديد' | 'مستعمل';

export type AdStatus = 'active' | 'reserved' | 'sold';

export type DiscountedPackageName =
  | 'أسبوع - 38 MRU'
  | 'شهر - 190 MRU'
  | 'شهران - 380 MRU'
  | '4 أشهر - 760 MRU'
  | 'سنة - 1900 MRU';

export type LegacyPackageName =
  | 'أسبوع - 50 MRU'
  | 'شهر - 250 MRU'
  | 'شهران - 500 MRU'
  | '4 أشهر - 1000 MRU'
  | 'سنة - 2500 MRU';

export type PackageName = 'مجانية' | DiscountedPackageName | LegacyPackageName;

export interface UserProfile {
  uid: string;
  phone: string;
  displayName: string;
  wilaya?: string;
  city: string;
  avatarUrl?: string;
  activePackage: PackageName;
  trialStartAt: Timestamp | null;
  packageActivatedAt?: Timestamp | null;
  isBanned?: boolean;
  banReason?: string;
  bannedAt?: Timestamp | null;
  bannedBy?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SellerPublicProfile {
  uid: string;
  displayName: string;
  wilaya: string;
  city: string;
  avatarUrl?: string;
  isPublic: boolean;
  isBanned?: boolean;
  locationPrivate?: boolean;
  isVerifiedBlue?: boolean;
  verifiedAt?: Timestamp | null;
  searchDemandCount?: number;
  e2eePublicKey?: string;
  e2eeKeyId?: string;
  updatedAt: Timestamp | null;
}

export interface MarketplaceAd {
  id: string;
  ownerId: string;
  sellerName?: string;
  sellerPhone?: string;
  title: string;
  category: AdCategory;
  listingType: ListingType;
  condition?: ProductCondition;
  wilaya?: string;
  city: string;
  price: number;
  description: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  isPromoted?: boolean;
  status: AdStatus;
  isPublic: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DailyAdQuota {
  uid: string;
  dayKey: string;
  count: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SellerReview {
  id: string;
  sellerId: string;
  buyerId: string;
  buyerName: string;
  adId?: string;
  adTitle?: string;
  rating: number;
  comment: string;
  purchaseVerified: boolean;
  isPublic: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface OrderOrSupport {
  id: string;
  userId: string;
  userPhone: string;
  transferPhone: string;
  orderKind: 'upgrade' | 'support';
  title: string;
  packageName?: string;
  message: string;
  receiptImage?: string;
  status: 'pending' | 'approved' | 'rejected' | 'replied';
  adminReply?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';

export interface AdReport {
  id: string;
  reporterId: string;
  reporterPhone: string;
  reporterName?: string;
  targetType: 'ad' | 'seller';
  targetId: string;
  targetTitle: string;
  targetOwnerId?: string;
  reason: string;
  details: string;
  status: ReportStatus;
  adminNote?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SearchSignal {
  id: string;
  sellerId: string;
  viewerId: string;
  searchTerm: string;
  createdAt: Timestamp | null;
}

export type AdEngagementKind = 'view' | 'favorite';

export interface AdEngagement {
  id: string;
  adId: string;
  adTitle: string;
  adOwnerId: string;
  actorId: string;
  kind: AdEngagementKind;
  dayKey: string;
  createdAt: Timestamp | null;
}

export interface FavoriteAd {
  id: string;
  userId: string;
  adId: string;
  createdAt: Timestamp | null;
}

export type RecoveryStatus = 'pending' | 'reviewing' | 'resolved' | 'rejected';

export interface RecoveryRequest {
  id: string;
  phone: string;
  contactMethod: string;
  accountHint: string;
  status: RecoveryStatus;
  adminNote?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AccountSecuritySettings {
  uid: string;
  twoFactorEnabled: boolean;
  twoFactorMethod: 'sms';
  twoFactorPhone?: string;
  twoFactorVerifiedAt?: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ConnectedDeviceRecord {
  id: string;
  uid: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  browser: string;
  status: 'active' | 'revoked';
  revokedAt?: Timestamp | null;
  createdAt: Timestamp | null;
  lastActiveAt: Timestamp | null;
}

export type AccountActivityAction =
  | 'login'
  | 'register'
  | 'device_connected'
  | 'device_revoked'
  | 'two_factor_enabled'
  | 'two_factor_disabled'
  | 'profile_updated'
  | 'phone_changed'
  | 'password_changed'
  | 'ad_published'
  | 'data_exported'
  | 'companion_linked'
  | 'companion_unlinked';

export interface AccountActivityRecord {
  id: string;
  uid: string;
  action: AccountActivityAction;
  title: string;
  deviceLabel: string;
  details?: string;
  createdAt: Timestamp | null;
}

export type EcosystemLinkedVia = 'handoff' | 'google_sso' | 'manual';

export interface EcosystemConfig {
  enabled: boolean;
  companionAppId: string;
  companionAppName: string;
  companionAppUrl?: string;
  companionTagline?: string;
  allowAutoHandoff: boolean;
  updatedBy?: string;
  updatedAt: Timestamp | null;
}

export interface EcosystemUserLink {
  uid: string;
  companionAppId: string;
  companionAppName: string;
  companionAppUrl?: string;
  companionUid?: string;
  companionDisplayName?: string;
  linkedVia: EcosystemLinkedVia;
  syncProfile: boolean;
  linkedAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface IncomingEcosystemHandoff {
  sourceAppId: string;
  sourceAppName: string;
  companionUid?: string;
  displayName?: string;
  phone?: string;
  email?: string;
  avatarUrl?: string;
  returnUrl?: string;
  verifiedToken?: boolean;
  receivedAt: number;
}

export type NotificationKind = 'message' | 'ad_inquiry';

export interface UserNotification {
  id: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  kind: NotificationKind;
  title: string;
  body: string;
  conversationId: string;
  adId?: string;
  adTitle?: string;
  isRead: boolean;
  createdAt: Timestamp | null;
}

export interface FcmDeviceToken {
  id: string;
  userId: string;
  token: string;
  platform: 'web';
  enabled: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type AppTab =
  | 'home'
  | 'favorites'
  | 'add'
  | 'support'
  | 'tech_support'
  | 'profile'
  | 'settings'
  | 'admin'
  | 'console';
