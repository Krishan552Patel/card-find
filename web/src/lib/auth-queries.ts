import {
  oracleAddToCollection,
  oracleAddToServerWatchlist,
  oracleBulkUpdateAlertPrices,
  oracleCreateAlert,
  oracleCreateBorrowContact,
  oracleCreateBorrowRecord,
  oracleCreateBorrowRecordsBatch,
  oracleCreatePasswordResetToken,
  oracleCreateUser,
  oracleDeleteAlert,
  oracleDeleteBorrowContact,
  oracleDeleteBorrowRecord,
  oracleDeleteCollectionEntry,
  oracleGetAlerts,
  oracleGetAllActiveAlertsWithUsers,
  oracleGetBorrowContacts,
  oracleGetBorrowRecords,
  oracleGetCollection,
  oracleGetCollectionValueSnapshots,
  oracleGetServerWatchlist,
  oracleGetUnreadNotifications,
  oracleGetUserByEmail,
  oracleGetUserById,
  oracleGetUserOwnedCardUniqueIds,
  oracleMarkAllNotificationsRead,
  oracleMarkBorrowRecordReturned,
  oracleMarkNotificationRead,
  oracleRemoveFromServerWatchlist,
  oracleUpdateAlert,
  oracleUpdateBorrowContact,
  oracleUpdateCollectionEntry,
  oracleUpdateUserPassword,
  oracleUpsertCollectionValueSnapshot,
  oracleVerifyAndConsumeResetToken,
  oracleCreateEmailVerificationToken,
  oracleVerifyEmailToken,
  oracleUpdateUserEmail,
  oracleDeleteUser,
  oracleInsertAlertHistory,
  oracleGetAlertHistory,
  oracleGetNotificationPreferences,
  oracleUpsertNotificationPreferences,
  oracleGetTradeBinder,
  oracleAddTradeBinderEntry,
  oracleDeleteTradeBinderEntry,
  oracleUpdateUserProfile,
  oracleSetUserAvatarUrl,
  oracleGetBuyClickStats,
  oracleGetSchedulerHeartbeats,
  oracleGetScraperIssues,
  oracleGetUserStats,
  oracleListUsers,
  oracleRecordBuyClick,
  oracleTouchUserLastSeen,
  oracleSetUserRole,
  oracleSetUserEmailVerified,
  oracleInsertAdminLog,
  oracleRecordAlertProcessorRun,
  oracleGetAlertProcessorRuns,
} from "./oracle-account-queries";
import { enrichCollectionRows } from "./collection-enrich";

// ── Types ──────────────────────────────────────────────────────

export type UserRole = "user" | "moderator" | "admin" | "super_admin";

export interface AdminUserRow {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  email_verified: boolean;
  created_at: string;
  last_seen_at: string | null;
}

export interface BuyClickStats {
  clicks1d: number;
  clicks7d: number;
  clicks30d: number;
  topStores: { store: string; count: number }[];
  recent: { store: string; href: string; page: string | null; email: string | null; created_at: string }[];
}

export interface SchedulerHeartbeatRow {
  job: string;
  host: string | null;
  status: "running" | "ok" | "failed";
  started_at: string | null;
  finished_at: string | null;
  warning_count: number;
  error_count: number;
  message: string | null;
  log_tail: string | null;
  updated_at: string;
}

// One row of the pricing pipeline's v_scraper_issues: at most one open row per
// (job, kind); resolved_at is set when the job next runs cleanly.
export interface ScraperIssueRow {
  issue_id: number;
  job: string;
  kind: "failed" | "warning";
  severity: "error" | "warning";
  host: string | null;
  first_seen: string;
  last_seen: string;
  occurrences: number;
  message: string | null;
  log_tail: string | null;
  resolved_at: string | null;
}

export interface UserStats {
  total: number;
  new1d: number;
  new7d: number;
  new30d: number;
  active1d: number;
  active7d: number;
  active30d: number;
  signupsByDay: { day: string; count: number }[];
}

export interface DbUser {
  id: string;
  email: string;
  password_hash: string;
  name: string | null;
  created_at: string;
  // ── Added in account rebuild migration ──
  role: UserRole;
  email_verified: boolean;
  email_verified_at: string | null;
  preferred_games: string[] | null;   // parsed from JSON VARCHAR2
  preferred_currency: string;         // default "CAD"
  avatar_color: string | null;        // hex e.g. "#6d28d9"
  bio: string | null;
  avatar_url: string | null;          // serving path for an uploaded image, or null
}

export type GameSlug = "fab" | "magic" | "pokemon" | "riftbound";

export interface CollectionRow {
  id: string;
  user_id: string;
  printing_unique_id: string;
  quantity: number;
  condition: string;
  acquired_price: number | null;
  notes: string | null;
  hidden: boolean;
  created_at: string;
  // ── Added in account rebuild migration ──
  game: GameSlug;
  card_id_external: string | null;  // scryfall_id / tcgdex_id / riftbound_id
  finish: string | null;            // foil / holo / reverse / regular / etched etc.
  // joined (FAB only — null for other games)
  card_id: string | null;
  card_name: string | null;
  set_name: string | null;
  set_id: string | null;
  rarity: string | null;
  foiling: string | null;
  edition: string | null;
  image_url: string | null;
}

export interface CollectionValueSnapshot {
  id: string;
  user_id: string;
  snapshot_date: string;
  market_value_cad: number;
  cost_basis_cad: number;
  total_cards: number;
  priced_cards: number;
  created_at: string;
  updated_at: string;
}

export type AlertTriggerType =
  | "price_threshold"
  | "in_stock"
  | "out_of_stock"
  | "pct_change"
  | "cheaper_store";

export interface AlertRow {
  id: string;
  user_id: string;
  card_unique_id: string;
  card_name: string;
  image_url: string | null;
  threshold_cad: number;
  direction: string;
  active: boolean;
  last_price_seen: number | null;
  last_notified_at: string | null;
  created_at: string;
  // ── Added in account rebuild migration ──
  game: GameSlug;
  card_id_external: string | null;
  trigger_type: AlertTriggerType;
  pct_threshold: number | null;
  last_fired_at: string | null;
  last_in_stock: boolean | null;
}

export interface WatchlistRow {
  card_unique_id: string;
  card_name: string | null;
  image_url: string | null;
  price_at_add: number | null;
  added_at: string;
  // ── Added in account rebuild migration ──
  game: GameSlug;
  card_id_external: string | null;
}

// ── Users ──────────────────────────────────────────────────────

export async function getUserByEmail(email: string): Promise<DbUser | null> {
  return oracleGetUserByEmail(email);
}

export async function getUserById(id: string): Promise<DbUser | null> {
  return oracleGetUserById(id);
}

export async function createUser(data: {
  email: string;
  password_hash: string;
  name: string;
}): Promise<DbUser> {
  return oracleCreateUser(data);
}

export async function updateUserPassword(
  userId: string,
  password_hash: string
): Promise<void> {
  await oracleUpdateUserPassword(userId, password_hash);
}

export async function updateUserEmail(userId: string, newEmail: string): Promise<void> {
  await oracleUpdateUserEmail(userId, newEmail);
}

export async function deleteUser(userId: string): Promise<void> {
  await oracleDeleteUser(userId);
}

// ── Admin ──────────────────────────────────────────────────────

export async function getUserStats(): Promise<UserStats> {
  return oracleGetUserStats();
}

export async function touchUserLastSeen(userId: string): Promise<void> {
  await oracleTouchUserLastSeen(userId);
}

export async function recordBuyClick(data: {
  userId: string | null;
  store: string;
  href: string;
  page: string | null;
}): Promise<void> {
  await oracleRecordBuyClick(data);
}

export async function getBuyClickStats(): Promise<BuyClickStats> {
  return oracleGetBuyClickStats();
}

export async function getSchedulerHeartbeats(): Promise<SchedulerHeartbeatRow[]> {
  return oracleGetSchedulerHeartbeats();
}

export async function getScraperIssues(): Promise<ScraperIssueRow[]> {
  return oracleGetScraperIssues();
}

export async function listUsers(limit = 200): Promise<AdminUserRow[]> {
  return oracleListUsers(limit);
}

export async function setUserRole(userId: string, role: string): Promise<void> {
  await oracleSetUserRole(userId, role);
}

export async function setUserEmailVerified(userId: string, verified: boolean): Promise<void> {
  await oracleSetUserEmailVerified(userId, verified);
}

export async function insertAdminLog(adminId: string, action: string, target: string | null, detail: string | null): Promise<void> {
  await oracleInsertAdminLog(adminId, action, target, detail);
}

// ── Email Verification ─────────────────────────────────────────

/** Generates a 24h verification token and returns the raw token to send in email. */
export async function createEmailVerificationToken(userId: string): Promise<string> {
  return oracleCreateEmailVerificationToken(userId);
}

/** Validates raw token, marks it used, sets email_verified=1. Returns userId or null. */
export async function verifyEmailToken(rawToken: string): Promise<string | null> {
  return oracleVerifyEmailToken(rawToken);
}

// ── Password Reset Tokens ──────────────────────────────────────

/** Returns the raw token (to send in email), stores hash in DB */
export async function createPasswordResetToken(
  userId: string
): Promise<string> {
  return oracleCreatePasswordResetToken(userId);
}

/** Returns userId if token is valid + unexpired, otherwise null */
export async function verifyAndConsumeResetToken(
  rawToken: string
): Promise<string | null> {
  return oracleVerifyAndConsumeResetToken(rawToken);
}

// ── Watchlist ──────────────────────────────────────────────────

export async function getServerWatchlist(userId: string): Promise<WatchlistRow[]> {
  return oracleGetServerWatchlist(userId);
}

export async function addToServerWatchlist(
  userId: string,
  cardUniqueId: string,
  priceAtAdd: number | null,
  game: GameSlug = "fab",
  cardIdExternal: string | null = null,
): Promise<void> {
  await oracleAddToServerWatchlist(userId, cardUniqueId, priceAtAdd, game, cardIdExternal);
}

export async function removeFromServerWatchlist(
  userId: string,
  cardUniqueId: string
): Promise<void> {
  await oracleRemoveFromServerWatchlist(userId, cardUniqueId);
}

// ── Collection ─────────────────────────────────────────────────

export async function getCollection(userId: string): Promise<CollectionRow[]> {
  return enrichCollectionRows(await oracleGetCollection(userId));
}

export async function addToCollection(data: {
  userId: string;
  printingUniqueId: string;
  quantity: number;
  condition: string;
  acquiredPrice: number | null;
  notes: string | null;
  game?: GameSlug;
  cardIdExternal?: string | null;
  finish?: string | null;
}): Promise<CollectionRow> {
  const row = await oracleAddToCollection(data);
  const [enriched] = await enrichCollectionRows([row]);
  return enriched ?? row;
}

export async function updateCollectionEntry(
  userId: string,
  id: string,
  data: { quantity?: number; condition?: string; acquiredPrice?: number | null; notes?: string | null; hidden?: boolean }
): Promise<void> {
  await oracleUpdateCollectionEntry(userId, id, data);
}

export async function deleteCollectionEntry(userId: string, id: string): Promise<void> {
  await oracleDeleteCollectionEntry(userId, id);
}

// ── Collection Value Snapshots ─────────────────────────────────

export async function getCollectionValueSnapshots(
  userId: string,
  limit: number = 30
): Promise<CollectionValueSnapshot[]> {
  return oracleGetCollectionValueSnapshots(userId, limit);
}

export async function upsertCollectionValueSnapshot(data: {
  userId: string;
  marketValueCad: number;
  costBasisCad: number;
  totalCards: number;
  pricedCards: number;
}): Promise<CollectionValueSnapshot> {
  return oracleUpsertCollectionValueSnapshot(data);
}

// ── Price Alerts ───────────────────────────────────────────────

export async function getAlerts(userId: string): Promise<AlertRow[]> {
  return oracleGetAlerts(userId);
}

export async function createAlert(data: {
  userId: string;
  cardUniqueId: string;
  cardName: string;
  imageUrl: string | null;
  thresholdCad: number;
  direction: string;
  lastPriceSeen: number | null;
  game?: GameSlug;
  cardIdExternal?: string | null;
  triggerType?: string;
  pctThreshold?: number | null;
}): Promise<AlertRow> {
  return oracleCreateAlert(data);
}

export async function updateAlert(
  userId: string,
  id: string,
  data: { active?: boolean; thresholdCad?: number; direction?: string }
): Promise<void> {
  await oracleUpdateAlert(userId, id, data);
}

export async function deleteAlert(userId: string, id: string): Promise<void> {
  await oracleDeleteAlert(userId, id);
}

export async function insertAlertHistory(
  rows: {
    alertId: string;
    userId: string;
    cardName: string | null;
    triggerType: string | null;
    priceAtFire: number | null;
    retailer: string | null;
  }[]
): Promise<void> {
  await oracleInsertAlertHistory(rows);
}

export async function getAlertHistory(userId: string, limit = 100): Promise<AlertHistoryRow[]> {
  return oracleGetAlertHistory(userId, limit);
}

// ── Notification Preferences ───────────────────────────────────

export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  return oracleGetNotificationPreferences(userId);
}

export async function upsertNotificationPreferences(
  userId: string,
  prefs: { email_alerts?: boolean; email_digest?: string; in_app_only?: boolean }
): Promise<NotificationPreferences> {
  return oracleUpsertNotificationPreferences(userId, prefs);
}

// ── Trade Binder ───────────────────────────────────────────────

export async function getTradeBinder(userId: string): Promise<TradeBinderRow[]> {
  return oracleGetTradeBinder(userId);
}

export async function addTradeBinderEntry(data: {
  userId: string;
  game: string;
  cardIdExternal: string;
  cardName: string;
  imageUrl: string | null;
  status: string;
  quantity: number;
  condition: string;
  finish: string | null;
  notes: string | null;
}): Promise<TradeBinderRow> {
  return oracleAddTradeBinderEntry(data);
}

export async function deleteTradeBinderEntry(userId: string, id: string): Promise<void> {
  await oracleDeleteTradeBinderEntry(userId, id);
}

// ── Borrowing ──────────────────────────────────────────────────

export interface BorrowContact {
  id: string;
  user_id: string;
  name: string;
  notes: string | null;
  created_at: string;
}

export interface BorrowRecord {
  id: string;
  user_id: string;
  contact_id: string;
  contact_name: string;
  card_unique_id: string;
  card_name: string;
  image_url: string | null;
  direction: "borrowed" | "lent";
  qty: number;
  borrowed_date: string;
  returned_date: string | null;
  notes: string | null;
  created_at: string;
  // ── Added in account rebuild migration ──
  game: GameSlug;
  card_id_external: string | null;
  due_date: string | null;
}

// ── New types added in account rebuild migration ──────────────────

export interface AlertHistoryRow {
  id: string;
  alert_id: string;
  user_id: string;
  card_name: string | null;
  trigger_type: AlertTriggerType | null;
  price_at_fire: number | null;
  retailer: string | null;
  fired_at: string;
}

export interface TradeBinderRow {
  id: string;
  user_id: string;
  game: GameSlug;
  card_id_external: string;
  card_name: string;
  image_url: string | null;
  status: "owned" | "for_trade" | "wanted";
  quantity: number;
  condition: string;
  finish: string | null;
  notes: string | null;
  created_at: string;
}

export interface NotificationPreferences {
  user_id: string;
  email_alerts: boolean;
  email_digest: "off" | "daily";
  in_app_only: boolean;
}

export interface AlertProcessorRunRow {
  id: string;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  status: "success" | "error";
  processed: number;
  without_current_price: number;
  triggered: number;
  emails_sent: number;
  emails_suppressed: number;
  emails_failed: number;
  error_message: string | null;
}

// Contacts CRUD

export async function getBorrowContacts(userId: string): Promise<BorrowContact[]> {
  return oracleGetBorrowContacts(userId);
}

export async function createBorrowContact(
  userId: string,
  name: string,
  notes: string | null
): Promise<BorrowContact> {
  return oracleCreateBorrowContact(userId, name, notes);
}

export async function updateBorrowContact(
  userId: string,
  id: string,
  name: string | null,
  notes: string | null
): Promise<void> {
  await oracleUpdateBorrowContact(userId, id, name, notes);
}

export async function deleteBorrowContact(userId: string, id: string): Promise<void> {
  await oracleDeleteBorrowContact(userId, id);
}

// Borrow records CRUD

export async function getBorrowRecords(userId: string): Promise<BorrowRecord[]> {
  return oracleGetBorrowRecords(userId);
}

export async function createBorrowRecord(data: {
  userId: string;
  contactId: string;
  cardUniqueId: string;
  cardName: string;
  imageUrl: string | null;
  direction: "borrowed" | "lent";
  qty: number;
  borrowedDate: string;
  notes: string | null;
  game?: string;
  cardIdExternal?: string | null;
  dueDate?: string | null;
}): Promise<BorrowRecord> {
  return oracleCreateBorrowRecord(data);
}

export async function markBorrowRecordReturned(
  userId: string,
  id: string
): Promise<void> {
  await oracleMarkBorrowRecordReturned(userId, id);
}

export async function deleteBorrowRecord(userId: string, id: string): Promise<void> {
  await oracleDeleteBorrowRecord(userId, id);
}

export interface BorrowRecordInput {
  contactId: string;
  cardUniqueId: string;
  cardName: string;
  imageUrl: string | null;
  direction: "borrowed" | "lent";
  qty: number;
  borrowedDate: string;
  notes: string | null;
}

export async function createBorrowRecordsBatch(
  userId: string,
  records: BorrowRecordInput[]
): Promise<void> {
  await oracleCreateBorrowRecordsBatch(userId, records);
}

// Returns the set of card unique_ids that a user has in their collection (qty > 0)
export async function getUserOwnedCardUniqueIds(
  userId: string
): Promise<Set<string>> {
  return oracleGetUserOwnedCardUniqueIds(userId);
}

export async function updateUserProfile(
  userId: string,
  data: { preferredGames?: string[] | null; preferredCurrency?: string; avatarColor?: string | null; bio?: string | null }
): Promise<void> {
  await oracleUpdateUserProfile(userId, data);
}

export async function setUserAvatarUrl(userId: string, avatarUrl: string | null): Promise<void> {
  await oracleSetUserAvatarUrl(userId, avatarUrl);
}


// ── Notifications ──────────────────────────────────────────────

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  from_user_id: string | null;
  from_user_name: string | null;
  read: boolean;
  created_at: string;
}


export async function getUnreadNotifications(userId: string): Promise<NotificationRow[]> {
  return oracleGetUnreadNotifications(userId);
}

export async function markNotificationRead(id: string, userId: string): Promise<void> {
  await oracleMarkNotificationRead(id, userId);
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  await oracleMarkAllNotificationsRead(userId);
}

// ── Alert processing (cron) ────────────────────────────────────

export interface ActiveAlertWithPrice {
  id: string;
  user_id: string;
  user_email: string;
  user_email_verified: boolean;
  user_name: string | null;
  card_unique_id: string;
  card_name: string;
  image_url: string | null;
  threshold_cad: number;
  direction: string;
  last_price_seen: number | null;
  // ── Added in account rebuild migration ──
  game: GameSlug;
  card_id_external: string | null;
  trigger_type: AlertTriggerType;
  pct_threshold: number | null;
  last_in_stock: boolean | null;
}

export async function getAllActiveAlertsWithUsers(): Promise<ActiveAlertWithPrice[]> {
  return oracleGetAllActiveAlertsWithUsers();
}

export async function bulkUpdateAlertPrices(
  updates: {
    id: string;
    last_price_seen?: number | null;
    last_in_stock?: boolean;
    last_notified_at?: boolean;
  }[]
): Promise<void> {
  await oracleBulkUpdateAlertPrices(updates);
}

export async function recordAlertProcessorRun(data: {
  startedAt: Date;
  finishedAt: Date;
  status: "success" | "error";
  processed: number;
  withoutCurrentPrice: number;
  triggered: number;
  emailsSent: number;
  emailsSuppressed: number;
  emailsFailed: number;
  errorMessage?: string | null;
}): Promise<void> {
  await oracleRecordAlertProcessorRun(data);
}

export async function getAlertProcessorRuns(limit = 10): Promise<AlertProcessorRunRow[]> {
  return oracleGetAlertProcessorRuns(limit);
}
