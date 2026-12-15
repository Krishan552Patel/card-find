import crypto from "crypto";
import { getOracleConnection, getOracleDbModule } from "./oracle-client";
import type { Connection } from "oracledb";
import type {
  ActiveAlertWithPrice,
  AdminUserRow,
  AlertProcessorRunRow,
  AlertHistoryRow,
  AlertRow,
  BorrowContact,
  BorrowRecord,
  BorrowRecordInput,
  CollectionRow,
  CollectionValueSnapshot,
  DbUser,
  NotificationPreferences,
  NotificationRow,
  BuyClickStats,
  SchedulerHeartbeatRow,
  ScraperIssueRow,
  TradeBinderRow,
  UserStats,
  WatchlistRow,
} from "./auth-queries";

let alertProcessorRunsTableReady: Promise<void> | null = null;
let buyClicksTableReady: Promise<void> | null = null;

const USER_SELECT = `
  SELECT id "id", email "email", password_hash "password_hash",
         name "name", created_at "created_at",
         role "role", email_verified "email_verified",
         email_verified_at "email_verified_at",
         preferred_games "preferred_games", preferred_currency "preferred_currency",
         avatar_color "avatar_color", bio "bio", avatar_url "avatar_url"
  FROM app_users
`;

export async function oracleGetUserByEmail(email: string): Promise<DbUser | null> {
  const rows = await executeOracleRows(
    `${USER_SELECT} WHERE email = :email FETCH FIRST 1 ROW ONLY`,
    { email: email.toLowerCase().trim() }
  );
  return rows[0] ? mapUser(rows[0]) : null;
}

export async function oracleGetUserById(id: string): Promise<DbUser | null> {
  const rows = await executeOracleRows(
    `${USER_SELECT} WHERE id = :id FETCH FIRST 1 ROW ONLY`,
    { id }
  );
  return rows[0] ? mapUser(rows[0]) : null;
}

export async function oracleCreateUser(data: {
  email: string;
  password_hash: string;
  name: string;
}): Promise<DbUser> {
  const id = crypto.randomUUID();
  const email = data.email.toLowerCase().trim();
  // collection_public: legacy column from the removed collection-visibility
  // feature — nothing reads it now. Keep inserting 0 (private) until the column
  // itself is dropped from app_users (do both together to avoid an ORA-01400).
  await executeOracle(`
    INSERT INTO app_users (
      id, email, password_hash, name, created_at,
      collection_public, source_hash
    ) VALUES (
      :id, :email, :passwordHash, :name, SYSTIMESTAMP,
      0, :sourceHash
    )
  `, {
    id,
    email,
    passwordHash: data.password_hash,
    name: data.name,
    sourceHash: liveHash(),
  });
  const user = await oracleGetUserById(id);
  if (!user) throw new Error("Oracle user insert did not return a user.");
  return user;
}

export async function oracleUpdateUserPassword(
  userId: string,
  password_hash: string
): Promise<void> {
  await executeOracle(
    `UPDATE app_users SET password_hash = :passwordHash, source_hash = :sourceHash WHERE id = :userId`,
    { passwordHash: password_hash, sourceHash: liveHash(), userId }
  );
}

export async function oracleUpdateUserEmail(
  userId: string,
  newEmail: string
): Promise<void> {
  await executeOracle(
    `UPDATE app_users SET email = :email, email_verified = 0, email_verified_at = NULL, source_hash = :sourceHash WHERE id = :userId`,
    { email: newEmail.toLowerCase().trim(), sourceHash: liveHash(), userId }
  );
}

export async function oracleDeleteUser(userId: string): Promise<void> {
  // Delete all user data in dependency order. Hard delete is intentional —
  // this is the user-initiated "delete my account" action.
  await executeOracle(`DELETE FROM email_verification_tokens WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM app_password_reset_tokens WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM notification_preferences WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM admin_log WHERE admin_id = :userId`, { userId });
  await executeOracle(`DELETE FROM alert_history WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM trade_binder WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM app_price_alerts WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM app_user_watchlist WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM app_collection_value_snapshots WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM app_collection WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM app_borrow_records WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM app_borrow_contacts WHERE user_id = :userId`, { userId });
  await executeOracle(`DELETE FROM app_notifications WHERE user_id = :userId OR from_user_id = :userId2`, { userId, userId2: userId });
  await executeOracle(`DELETE FROM app_users WHERE id = :userId`, { userId });
}

export async function oracleCreatePasswordResetToken(userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const id = crypto.randomUUID();

  await executeOracle(
    `DELETE FROM app_password_reset_tokens WHERE user_id = :userId AND used_at IS NULL`,
    { userId }
  );
  await executeOracle(`
    INSERT INTO app_password_reset_tokens (
      id, user_id, token_hash, expires_at, created_at, source_hash
    ) VALUES (
      :id, :userId, :tokenHash, SYSTIMESTAMP + INTERVAL '1' HOUR, SYSTIMESTAMP, :sourceHash
    )
  `, { id, userId, tokenHash, sourceHash: liveHash() });

  return rawToken;
}

export async function oracleVerifyAndConsumeResetToken(rawToken: string): Promise<string | null> {
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const rows = await executeOracleRows(`
    SELECT id "id", user_id "user_id", expires_at "expires_at", used_at "used_at"
    FROM app_password_reset_tokens
    WHERE token_hash = :tokenHash
    FETCH FIRST 1 ROW ONLY
  `, { tokenHash });

  if (!rows.length) return null;
  const row = rows[0];
  if (row.used_at) return null;
  const expiresAt = new Date(String(row.expires_at));
  if (Number.isNaN(expiresAt.getTime()) || expiresAt < new Date()) return null;

  await executeOracle(
    `UPDATE app_password_reset_tokens SET used_at = SYSTIMESTAMP, source_hash = :sourceHash WHERE id = :id`,
    { id: text(row.id), sourceHash: liveHash() }
  );
  return text(row.user_id);
}

// ── Email Verification ─────────────────────────────────────────────────────

/** Creates a verification token, stores its hash, and returns the raw token. */
export async function oracleCreateEmailVerificationToken(userId: string): Promise<string> {
  const rawToken  = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const id        = crypto.randomUUID();
  const connection = await getOracleConnection();

  try {
    // Keep token replacement atomic so a failed insert does not leave the user
    // without any usable verification token.
    await connection.execute(
      `DELETE FROM email_verification_tokens WHERE user_id = :userId AND used = 0`,
      normalizeBinds({ userId }) as never
    );
    await connection.execute(`
      INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, used, created_at)
      VALUES (:id, :userId, :tokenHash, SYSTIMESTAMP + INTERVAL '24' HOUR, 0, SYSTIMESTAMP)
    `, normalizeBinds({ id, userId, tokenHash }) as never);
    await connection.commit();
  } catch (err) {
    await connection.rollback().catch(() => undefined);
    throw err;
  } finally {
    await connection.close();
  }

  return rawToken;
}

/** Verifies token, marks it used, sets email_verified=1. Returns userId on success or null. */
export async function oracleVerifyEmailToken(rawToken: string): Promise<string | null> {
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const connection = await getOracleConnection();

  try {
    const rows = await executeRowsWithConnection(
      connection,
      `
        SELECT id "id", user_id "user_id", expires_at "expires_at", used "used"
        FROM email_verification_tokens
        WHERE token_hash = :tokenHash
        FETCH FIRST 1 ROW ONLY
      `,
      { tokenHash }
    );

    if (!rows.length) return null;
    const row = rows[0];
    if (Number(row.used)) return null;
    const expiresAt = new Date(String(row.expires_at));
    if (Number.isNaN(expiresAt.getTime()) || expiresAt < new Date()) return null;

    const userId = text(row.user_id)!;
    await connection.execute(
      `UPDATE email_verification_tokens SET used = 1 WHERE id = :id`,
      normalizeBinds({ id: text(row.id) }) as never
    );
    await connection.execute(
      `UPDATE app_users SET email_verified = 1, email_verified_at = SYSTIMESTAMP WHERE id = :userId`,
      normalizeBinds({ userId }) as never
    );
    await connection.commit();
    return userId;
  } catch (err) {
    await connection.rollback().catch(() => undefined);
    throw err;
  } finally {
    await connection.close();
  }
}

export async function oracleGetServerWatchlist(userId: string): Promise<WatchlistRow[]> {
  const rows = await executeOracleRows(`
    SELECT uw.card_unique_id "card_unique_id",
           uw.price_at_add "price_at_add",
           uw.added_at "added_at",
           uw.game "game",
           uw.card_id_external "card_id_external",
           c.name "card_name",
           (
             SELECT p.image_url
             FROM fab_catalog_printings p
             WHERE p.card_unique_id = uw.card_unique_id
               AND p.image_url IS NOT NULL
               AND uw.game = 'fab'
             ORDER BY p.card_id
             FETCH FIRST 1 ROW ONLY
           ) "image_url"
    FROM app_user_watchlist uw
    LEFT JOIN fab_catalog_cards c ON c.unique_id = uw.card_unique_id AND uw.game = 'fab'
    WHERE uw.user_id = :userId
    ORDER BY uw.added_at DESC
  `, { userId });
  return rows.map((row) => ({
    card_unique_id: text(row.card_unique_id) ?? "",
    card_name: text(row.card_name),
    image_url: text(row.image_url),
    price_at_add: nullableNumber(row.price_at_add),
    added_at: iso(row.added_at),
    game: (text(row.game) ?? "fab") as import("./auth-queries").GameSlug,
    card_id_external: text(row.card_id_external),
  }));
}

export async function oracleAddToServerWatchlist(
  userId: string,
  cardUniqueId: string,
  priceAtAdd: number | null,
  game = "fab",
  cardIdExternal: string | null = null,
): Promise<void> {
  const existing = await executeOracleRows(
    `SELECT id "id" FROM app_user_watchlist WHERE user_id = :userId AND card_unique_id = :cardUniqueId`,
    { userId, cardUniqueId }
  );
  if (existing.length > 0) return;

  await executeOracle(`
    INSERT INTO app_user_watchlist (
      id, user_id, card_unique_id, price_at_add, added_at, source_hash,
      game, card_id_external
    ) VALUES (
      :id, :userId, :cardUniqueId, :priceAtAdd, SYSTIMESTAMP, :sourceHash,
      :game, :cardIdExternal
    )
  `, {
    id: crypto.randomUUID(),
    userId,
    cardUniqueId,
    priceAtAdd,
    sourceHash: liveHash(),
    game,
    cardIdExternal,
  });
}

export async function oracleRemoveFromServerWatchlist(
  userId: string,
  cardUniqueId: string
): Promise<void> {
  await executeOracle(
    `DELETE FROM app_user_watchlist WHERE user_id = :userId AND card_unique_id = :cardUniqueId`,
    { userId, cardUniqueId }
  );
}

export async function oracleGetCollection(userId: string): Promise<CollectionRow[]> {
  const rows = await executeOracleRows(`
    SELECT
      col.id "id", col.user_id "user_id", col.printing_unique_id "printing_unique_id",
      col.quantity "quantity", col.condition "condition", col.acquired_price "acquired_price",
      col.notes "notes", col.hidden "hidden", col.created_at "created_at",
      col.game "game", col.card_id_external "card_id_external", col.finish "finish",
      p.card_id "card_id", p.set_id "set_id", p.rarity "rarity", p.foiling "foiling",
      p.edition "edition", p.image_url "image_url",
      c.name "card_name",
      s.name "set_name"
    FROM app_collection col
    LEFT JOIN fab_catalog_printings p
      ON p.unique_id = col.printing_unique_id AND NVL(col.game, 'fab') = 'fab'
    LEFT JOIN fab_catalog_cards c ON c.unique_id = p.card_unique_id
    LEFT JOIN fab_catalog_sets s ON s.set_code = p.set_id
    WHERE col.user_id = :userId
    ORDER BY NVL(col.game, 'fab'), c.name, p.set_id, col.condition
  `, { userId });
  return rows.map(mapCollectionRow);
}

export async function oracleAddToCollection(data: {
  userId: string;
  printingUniqueId: string;
  quantity: number;
  condition: string;
  acquiredPrice: number | null;
  notes: string | null;
  game?: string;
  cardIdExternal?: string | null;
  finish?: string | null;
}): Promise<CollectionRow> {
  const game = data.game ?? "fab";
  // Duplicate check: match on printing_unique_id + condition + game so the same
  // card from different games never collides.
  const existing = await executeOracleRows(`
    SELECT id "id"
    FROM app_collection
    WHERE user_id = :userId
      AND printing_unique_id = :printingUniqueId
      AND condition = :condition
      AND game = :game
    FETCH FIRST 1 ROW ONLY
  `, {
    userId: data.userId,
    printingUniqueId: data.printingUniqueId,
    condition: data.condition,
    game,
  });
  let id = text(existing[0]?.id);
  if (id) {
    await executeOracle(`
      UPDATE app_collection
      SET quantity = quantity + :quantity,
          source_hash = :sourceHash
      WHERE id = :id
    `, { id, quantity: data.quantity, sourceHash: liveHash() });
  } else {
    id = crypto.randomUUID();
    await executeOracle(`
      INSERT INTO app_collection (
        id, user_id, printing_unique_id, quantity, condition,
        acquired_price, notes, created_at, hidden, source_hash,
        game, card_id_external, finish
      ) VALUES (
        :id, :userId, :printingUniqueId, :quantity, :condition,
        :acquiredPrice, :notes, SYSTIMESTAMP, 0, :sourceHash,
        :game, :cardIdExternal, :finish
      )
    `, {
      id,
      userId: data.userId,
      printingUniqueId: data.printingUniqueId,
      quantity: data.quantity,
      condition: data.condition,
      acquiredPrice: data.acquiredPrice,
      notes: data.notes,
      sourceHash: liveHash(),
      game,
      cardIdExternal: data.cardIdExternal ?? null,
      finish: data.finish ?? null,
    });
  }
  const all = await oracleGetCollection(data.userId);
  const inserted = all.find((row) => row.id === id);
  if (!inserted) throw new Error("Oracle collection insert did not return a row.");
  return inserted;
}

export async function oracleUpdateCollectionEntry(
  userId: string,
  id: string,
  data: { quantity?: number; condition?: string; acquiredPrice?: number | null; notes?: string | null; hidden?: boolean }
): Promise<void> {
  const sets: string[] = [];
  const binds: Record<string, SqlValue> = { id, userId, sourceHash: liveHash() };
  if (data.quantity !== undefined) { sets.push("quantity = :quantity"); binds.quantity = data.quantity; }
  if (data.condition !== undefined) { sets.push("condition = :condition"); binds.condition = data.condition; }
  if ("acquiredPrice" in data) { sets.push("acquired_price = :acquiredPrice"); binds.acquiredPrice = data.acquiredPrice ?? null; }
  if ("notes" in data) { sets.push("notes = :notes"); binds.notes = data.notes ?? null; }
  if (data.hidden !== undefined) { sets.push("hidden = :hidden"); binds.hidden = data.hidden ? 1 : 0; }
  if (!sets.length) return;
  sets.push("source_hash = :sourceHash");
  await executeOracle(
    `UPDATE app_collection SET ${sets.join(", ")} WHERE id = :id AND user_id = :userId`,
    binds
  );
}

export async function oracleDeleteCollectionEntry(userId: string, id: string): Promise<void> {
  await executeOracle(`DELETE FROM app_collection WHERE id = :id AND user_id = :userId`, { id, userId });
}

export async function oracleGetCollectionValueSnapshots(
  userId: string,
  limit: number = 30
): Promise<CollectionValueSnapshot[]> {
  const safeLimit = Math.max(1, Math.min(limit, 365));
  const rows = await executeOracleRows(`
    SELECT id "id", user_id "user_id", snapshot_date "snapshot_date",
           market_value_cad "market_value_cad", cost_basis_cad "cost_basis_cad",
           total_cards "total_cards", priced_cards "priced_cards",
           created_at "created_at", updated_at "updated_at"
    FROM app_collection_value_snapshots
    WHERE user_id = :userId
    ORDER BY snapshot_date DESC
    FETCH FIRST ${safeLimit} ROWS ONLY
  `, { userId });
  return rows.map(mapCollectionValueSnapshot);
}

export async function oracleUpsertCollectionValueSnapshot(data: {
  userId: string;
  marketValueCad: number;
  costBasisCad: number;
  totalCards: number;
  pricedCards: number;
}): Promise<CollectionValueSnapshot> {
  await executeOracle(`
    MERGE INTO app_collection_value_snapshots t
    USING (
      SELECT
        :id AS id,
        :userId AS user_id,
        TRUNC(SYSDATE) AS snapshot_date,
        :marketValueCad AS market_value_cad,
        :costBasisCad AS cost_basis_cad,
        :totalCards AS total_cards,
        :pricedCards AS priced_cards,
        :sourceHash AS source_hash
      FROM dual
    ) s
    ON (t.user_id = s.user_id AND t.snapshot_date = s.snapshot_date)
    WHEN MATCHED THEN UPDATE SET
      t.market_value_cad = s.market_value_cad,
      t.cost_basis_cad = s.cost_basis_cad,
      t.total_cards = s.total_cards,
      t.priced_cards = s.priced_cards,
      t.updated_at = SYSTIMESTAMP,
      t.source_hash = s.source_hash
    WHEN NOT MATCHED THEN INSERT (
      id, user_id, snapshot_date, market_value_cad, cost_basis_cad,
      total_cards, priced_cards, created_at, updated_at, source_hash
    ) VALUES (
      s.id, s.user_id, s.snapshot_date, s.market_value_cad, s.cost_basis_cad,
      s.total_cards, s.priced_cards, SYSTIMESTAMP, SYSTIMESTAMP, s.source_hash
    )
  `, {
    id: crypto.randomUUID(),
    userId: data.userId,
    marketValueCad: data.marketValueCad,
    costBasisCad: data.costBasisCad,
    totalCards: data.totalCards,
    pricedCards: data.pricedCards,
    sourceHash: liveHash(),
  });
  const rows = await oracleGetCollectionValueSnapshots(data.userId, 1);
  if (!rows[0]) throw new Error("Oracle collection snapshot upsert returned no row.");
  return rows[0];
}

const ALERT_SELECT = `
  SELECT id "id", user_id "user_id", card_unique_id "card_unique_id",
         card_name "card_name", image_url "image_url",
         threshold_cad "threshold_cad", direction "direction", active "active",
         last_price_seen "last_price_seen", last_notified_at "last_notified_at",
         created_at "created_at",
         game "game", card_id_external "card_id_external",
         trigger_type "trigger_type", pct_threshold "pct_threshold",
         last_fired_at "last_fired_at", last_in_stock "last_in_stock"
  FROM app_price_alerts
`;

export async function oracleGetAlerts(userId: string): Promise<AlertRow[]> {
  const rows = await executeOracleRows(
    `${ALERT_SELECT} WHERE user_id = :userId ORDER BY created_at DESC`,
    { userId }
  );
  return rows.map(mapAlertRow);
}

export async function oracleCreateAlert(data: {
  userId: string;
  cardUniqueId: string;
  cardName: string;
  imageUrl: string | null;
  thresholdCad: number;
  direction: string;
  lastPriceSeen: number | null;
  game?: string;
  cardIdExternal?: string | null;
  triggerType?: string;
  pctThreshold?: number | null;
}): Promise<AlertRow> {
  const id = crypto.randomUUID();
  await executeOracle(`
    INSERT INTO app_price_alerts (
      id, user_id, card_unique_id, card_name, image_url, threshold_cad,
      direction, active, last_price_seen, created_at, source_hash,
      game, card_id_external, trigger_type, pct_threshold
    ) VALUES (
      :id, :userId, :cardUniqueId, :cardName, :imageUrl, :thresholdCad,
      :direction, 1, :lastPriceSeen, SYSTIMESTAMP, :sourceHash,
      :game, :cardIdExternal, :triggerType, :pctThreshold
    )
  `, {
    id,
    userId: data.userId,
    cardUniqueId: data.cardUniqueId,
    cardName: data.cardName,
    imageUrl: data.imageUrl,
    thresholdCad: data.thresholdCad,
    direction: data.direction,
    lastPriceSeen: data.lastPriceSeen,
    sourceHash: liveHash(),
    game: data.game ?? "fab",
    cardIdExternal: data.cardIdExternal ?? null,
    triggerType: data.triggerType ?? "price_threshold",
    pctThreshold: data.pctThreshold ?? null,
  });
  const all = await oracleGetAlerts(data.userId);
  return all.find((alert) => alert.id === id) ?? all[0];
}

export async function oracleUpdateAlert(
  userId: string,
  id: string,
  data: { active?: boolean; thresholdCad?: number; direction?: string }
): Promise<void> {
  const sets: string[] = [];
  const binds: Record<string, SqlValue> = { id, userId, sourceHash: liveHash() };
  if (data.active !== undefined) { sets.push("active = :active"); binds.active = data.active ? 1 : 0; }
  if (data.thresholdCad !== undefined) { sets.push("threshold_cad = :thresholdCad"); binds.thresholdCad = data.thresholdCad; }
  if (data.direction !== undefined) { sets.push("direction = :direction"); binds.direction = data.direction; }
  if (!sets.length) return;
  sets.push("source_hash = :sourceHash");
  await executeOracle(
    `UPDATE app_price_alerts SET ${sets.join(", ")} WHERE id = :id AND user_id = :userId`,
    binds
  );
}

export async function oracleDeleteAlert(userId: string, id: string): Promise<void> {
  await executeOracle(`DELETE FROM app_price_alerts WHERE id = :id AND user_id = :userId`, { id, userId });
}

// ── Admin ──────────────────────────────────────────────────────

export async function oracleListUsers(limit = 200): Promise<AdminUserRow[]> {
  const rows = await executeOracleRows(`
    SELECT id "id", email "email", name "name", role "role",
           email_verified "email_verified", created_at "created_at",
           last_seen_at "last_seen_at"
    FROM app_users
    ORDER BY created_at DESC
    FETCH FIRST :lim ROWS ONLY
  `, { lim: limit });
  return rows.map((row) => ({
    id: text(row.id) ?? "",
    email: text(row.email) ?? "",
    name: text(row.name),
    role: (text(row.role) ?? "user") as import("./auth-queries").UserRole,
    email_verified: bool(row.email_verified),
    created_at: iso(row.created_at),
    last_seen_at: row.last_seen_at ? iso(row.last_seen_at) : null,
  }));
}

export async function oracleTouchUserLastSeen(userId: string): Promise<void> {
  await executeOracle(
    `UPDATE app_users SET last_seen_at = SYSTIMESTAMP, source_hash = :sourceHash WHERE id = :userId`,
    { userId, sourceHash: liveHash() }
  );
}

export async function oracleGetUserStats(): Promise<UserStats> {
  const [totals, days] = await Promise.all([
    executeOracleRows(`
      SELECT COUNT(*) "total",
             COUNT(CASE WHEN created_at   >= SYSTIMESTAMP - INTERVAL '1'  DAY THEN 1 END) "new_1d",
             COUNT(CASE WHEN created_at   >= SYSTIMESTAMP - INTERVAL '7'  DAY THEN 1 END) "new_7d",
             COUNT(CASE WHEN created_at   >= SYSTIMESTAMP - INTERVAL '30' DAY THEN 1 END) "new_30d",
             COUNT(CASE WHEN last_seen_at >= SYSTIMESTAMP - INTERVAL '1'  DAY THEN 1 END) "active_1d",
             COUNT(CASE WHEN last_seen_at >= SYSTIMESTAMP - INTERVAL '7'  DAY THEN 1 END) "active_7d",
             COUNT(CASE WHEN last_seen_at >= SYSTIMESTAMP - INTERVAL '30' DAY THEN 1 END) "active_30d"
      FROM app_users
    `),
    executeOracleRows(`
      SELECT TO_CHAR(TRUNC(created_at), 'YYYY-MM-DD') "day", COUNT(*) "c"
      FROM app_users
      WHERE created_at >= TRUNC(SYSDATE) - 29
      GROUP BY TRUNC(created_at)
      ORDER BY TRUNC(created_at)
    `),
  ]);
  const t = totals[0] ?? {};
  return {
    total: number(t.total),
    new1d: number(t.new_1d),
    new7d: number(t.new_7d),
    new30d: number(t.new_30d),
    active1d: number(t.active_1d),
    active7d: number(t.active_7d),
    active30d: number(t.active_30d),
    signupsByDay: days.map((row) => ({ day: text(row.day) ?? "", count: number(row.c) })),
  };
}

export async function oracleSetUserRole(userId: string, role: string): Promise<void> {
  await executeOracle(
    `UPDATE app_users SET role = :role, source_hash = :sourceHash WHERE id = :userId`,
    { role, userId, sourceHash: liveHash() }
  );
}

export async function oracleSetUserEmailVerified(userId: string, verified: boolean): Promise<void> {
  await executeOracle(`
    UPDATE app_users
    SET email_verified = :v,
        email_verified_at = CASE WHEN :v2 = 1 THEN SYSTIMESTAMP ELSE NULL END,
        source_hash = :sourceHash
    WHERE id = :userId
  `, { v: verified ? 1 : 0, v2: verified ? 1 : 0, userId, sourceHash: liveHash() });
}

export async function oracleInsertAdminLog(
  adminId: string, action: string, target: string | null, detail: string | null
): Promise<void> {
  await executeOracle(`
    INSERT INTO admin_log (id, admin_id, action, target, detail, created_at)
    VALUES (:id, :adminId, :action, :target, :detail, SYSTIMESTAMP)
  `, { id: crypto.randomUUID(), adminId, action, target, detail });
}

// ── User Profile (preferred games / currency / avatar / bio) ───

export async function oracleUpdateUserProfile(
  userId: string,
  data: { preferredGames?: string[] | null; preferredCurrency?: string; avatarColor?: string | null; bio?: string | null }
): Promise<void> {
  const sets: string[] = [];
  const binds: Record<string, SqlValue> = { userId, sourceHash: liveHash() };
  if ("preferredGames" in data) {
    sets.push("preferred_games = :preferredGames");
    binds.preferredGames = data.preferredGames ? JSON.stringify(data.preferredGames) : null;
  }
  if (data.preferredCurrency !== undefined) {
    sets.push("preferred_currency = :preferredCurrency");
    binds.preferredCurrency = data.preferredCurrency;
  }
  if ("avatarColor" in data) {
    sets.push("avatar_color = :avatarColor");
    binds.avatarColor = data.avatarColor ?? null;
  }
  if ("bio" in data) {
    sets.push("bio = :bio");
    binds.bio = data.bio ?? null;
  }
  if (!sets.length) return;
  sets.push("source_hash = :sourceHash");
  await executeOracle(`UPDATE app_users SET ${sets.join(", ")} WHERE id = :userId`, binds);
}

/** Sets (or clears, with null) the user's uploaded-avatar serving path. */
export async function oracleSetUserAvatarUrl(userId: string, avatarUrl: string | null): Promise<void> {
  await executeOracle(
    `UPDATE app_users SET avatar_url = :avatarUrl, source_hash = :sourceHash WHERE id = :userId`,
    { userId, avatarUrl, sourceHash: liveHash() },
  );
}

// ── Trade Binder ───────────────────────────────────────────────

const TRADE_BINDER_SELECT = `
  SELECT id "id", user_id "user_id", game "game", card_id_external "card_id_external",
         card_name "card_name", image_url "image_url", status "status",
         quantity "quantity", condition_code "condition", finish "finish",
         notes "notes", created_at "created_at"
  FROM trade_binder
`;

function mapTradeBinderRow(row: Record<string, unknown>): TradeBinderRow {
  return {
    id: text(row.id) ?? "",
    user_id: text(row.user_id) ?? "",
    game: (text(row.game) ?? "fab") as import("./auth-queries").GameSlug,
    card_id_external: text(row.card_id_external) ?? "",
    card_name: text(row.card_name) ?? "",
    image_url: text(row.image_url),
    status: (text(row.status) ?? "owned") as TradeBinderRow["status"],
    quantity: number(row.quantity),
    condition: text(row.condition) ?? "NM",
    finish: text(row.finish),
    notes: text(row.notes),
    created_at: iso(row.created_at),
  };
}

export async function oracleGetTradeBinder(userId: string): Promise<TradeBinderRow[]> {
  const rows = await executeOracleRows(
    `${TRADE_BINDER_SELECT} WHERE user_id = :userId ORDER BY created_at DESC`,
    { userId }
  );
  return rows.map(mapTradeBinderRow);
}

export async function oracleAddTradeBinderEntry(data: {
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
  const id = crypto.randomUUID();
  await executeOracle(`
    INSERT INTO trade_binder (
      id, user_id, game, card_id_external, card_name, image_url,
      status, quantity, condition_code, finish, notes, created_at
    ) VALUES (
      :id, :userId, :game, :cardIdExternal, :cardName, :imageUrl,
      :status, :quantity, :condition, :finish, :notes, SYSTIMESTAMP
    )
  `, {
    id, userId: data.userId, game: data.game, cardIdExternal: data.cardIdExternal,
    cardName: data.cardName, imageUrl: data.imageUrl, status: data.status,
    quantity: data.quantity, condition: data.condition, finish: data.finish, notes: data.notes,
  });
  const all = await oracleGetTradeBinder(data.userId);
  return all.find((r) => r.id === id) ?? all[0];
}

export async function oracleDeleteTradeBinderEntry(userId: string, id: string): Promise<void> {
  await executeOracle(`DELETE FROM trade_binder WHERE id = :id AND user_id = :userId`, { id, userId });
}

// ── Notification Preferences ───────────────────────────────────

const DEFAULT_NOTIFICATION_PREFS = {
  email_alerts: true,
  email_digest: "daily" as "off" | "daily",
  in_app_only: false,
};

export async function oracleGetNotificationPreferences(
  userId: string
): Promise<NotificationPreferences> {
  const rows = await executeOracleRows(`
    SELECT user_id "user_id", email_alerts "email_alerts", email_digest "email_digest",
           in_app_only "in_app_only"
    FROM notification_preferences
    WHERE user_id = :userId
    FETCH FIRST 1 ROW ONLY
  `, { userId });
  if (!rows[0]) {
    return { user_id: userId, ...DEFAULT_NOTIFICATION_PREFS };
  }
  const row = rows[0];
  const digest = text(row.email_digest);
  return {
    user_id: userId,
    email_alerts: bool(row.email_alerts),
    email_digest: digest === "off" ? "off" : "daily",
    in_app_only: bool(row.in_app_only),
  };
}

export async function oracleUpsertNotificationPreferences(
  userId: string,
  prefs: { email_alerts?: boolean; email_digest?: string; in_app_only?: boolean }
): Promise<NotificationPreferences> {
  const current = await oracleGetNotificationPreferences(userId);
  const merged = {
    email_alerts:  prefs.email_alerts  ?? current.email_alerts,
    email_digest:  (prefs.email_digest === "off" ? "off" : prefs.email_digest === "daily" ? "daily" : current.email_digest) as "off" | "daily",
    in_app_only:   prefs.in_app_only   ?? current.in_app_only,
  };
  await executeOracle(`
    MERGE INTO notification_preferences t
    USING (SELECT :userId AS user_id FROM dual) s
    ON (t.user_id = s.user_id)
    WHEN MATCHED THEN UPDATE SET
      email_alerts = :emailAlerts, email_digest = :emailDigest,
      in_app_only = :inAppOnly,
      updated_at = SYSTIMESTAMP
    WHEN NOT MATCHED THEN INSERT
      (user_id, email_alerts, email_digest, in_app_only, updated_at)
      VALUES (:userId2, :emailAlerts2, :emailDigest2, :inAppOnly2, SYSTIMESTAMP)
  `, {
    userId: userId,
    emailAlerts: merged.email_alerts ? 1 : 0,
    emailDigest: merged.email_digest,
    inAppOnly: merged.in_app_only ? 1 : 0,
    userId2: userId,
    emailAlerts2: merged.email_alerts ? 1 : 0,
    emailDigest2: merged.email_digest,
    inAppOnly2: merged.in_app_only ? 1 : 0,
  });
  return { user_id: userId, ...merged };
}

// ── Alert History ──────────────────────────────────────────────

export async function oracleInsertAlertHistory(
  rows: {
    alertId: string;
    userId: string;
    cardName: string | null;
    triggerType: string | null;
    priceAtFire: number | null;
    retailer: string | null;
  }[]
): Promise<void> {
  if (rows.length === 0) return;
  const connection = await getOracleConnection();
  try {
    const sql = `
      INSERT INTO alert_history (id, alert_id, user_id, card_name, trigger_type, price_at_fire, retailer, fired_at)
      VALUES (:id, :alertId, :userId, :cardName, :triggerType, :priceAtFire, :retailer, SYSTIMESTAMP)
    `;
    await executeMany(connection, sql, rows.map((r) => ({
      id: crypto.randomUUID(),
      alertId: r.alertId,
      userId: r.userId,
      cardName: r.cardName,
      triggerType: r.triggerType,
      priceAtFire: r.priceAtFire,
      retailer: r.retailer,
    })));
  } finally {
    await connection.close();
  }
}

export async function oracleGetAlertHistory(
  userId: string,
  limit = 100
): Promise<AlertHistoryRow[]> {
  const rows = await executeOracleRows(`
    SELECT id "id", alert_id "alert_id", user_id "user_id", card_name "card_name",
           trigger_type "trigger_type", price_at_fire "price_at_fire",
           retailer "retailer", fired_at "fired_at"
    FROM alert_history
    WHERE user_id = :userId
    ORDER BY fired_at DESC
    FETCH FIRST :lim ROWS ONLY
  `, { userId, lim: limit });
  return rows.map((row) => ({
    id: text(row.id) ?? "",
    alert_id: text(row.alert_id) ?? "",
    user_id: text(row.user_id) ?? "",
    card_name: text(row.card_name),
    trigger_type: (text(row.trigger_type) as import("./auth-queries").AlertTriggerType | null) ?? null,
    price_at_fire: nullableNumber(row.price_at_fire),
    retailer: text(row.retailer),
    fired_at: iso(row.fired_at),
  }));
}

export async function oracleGetBorrowContacts(userId: string): Promise<BorrowContact[]> {
  const rows = await executeOracleRows(`
    SELECT id "id", user_id "user_id", name "name", notes "notes",
           created_at "created_at"
    FROM app_borrow_contacts
    WHERE user_id = :userId
    ORDER BY name
  `, { userId });
  return rows.map(mapBorrowContact);
}

export async function oracleCreateBorrowContact(
  userId: string,
  name: string,
  notes: string | null
): Promise<BorrowContact> {
  const id = crypto.randomUUID();
  await executeOracle(`
    INSERT INTO app_borrow_contacts (
      id, user_id, name, notes, created_at, source_hash
    ) VALUES (
      :id, :userId, :name, :notes, SYSTIMESTAMP, :sourceHash
    )
  `, { id, userId, name: name.trim(), notes, sourceHash: liveHash() });
  const all = await oracleGetBorrowContacts(userId);
  const row = all.find((contact) => contact.id === id);
  if (!row) throw new Error("Oracle borrow contact insert did not return a row.");
  return row;
}

export async function oracleUpdateBorrowContact(
  userId: string,
  id: string,
  name: string | null,
  notes: string | null
): Promise<void> {
  const sets: string[] = [];
  const binds: Record<string, SqlValue> = { id, userId, sourceHash: liveHash() };
  if (name !== null) { sets.push("name = :name"); binds.name = name.trim(); }
  if (notes !== undefined || name !== null) { sets.push("notes = :notes"); binds.notes = notes; }
  if (!sets.length) return;
  sets.push("source_hash = :sourceHash");
  await executeOracle(
    `UPDATE app_borrow_contacts SET ${sets.join(", ")} WHERE id = :id AND user_id = :userId`,
    binds
  );
}

export async function oracleDeleteBorrowContact(userId: string, id: string): Promise<void> {
  await executeOracle(`DELETE FROM app_borrow_contacts WHERE id = :id AND user_id = :userId`, { id, userId });
}

export async function oracleGetBorrowRecords(userId: string): Promise<BorrowRecord[]> {
  const rows = await executeOracleRows(`
    SELECT br.id "id", br.user_id "user_id", br.contact_id "contact_id",
           bc.name "contact_name", br.card_unique_id "card_unique_id",
           br.card_name "card_name", br.image_url "image_url",
           br.direction "direction", br.qty "qty", br.borrowed_date "borrowed_date",
           br.returned_date "returned_date", br.notes "notes", br.created_at "created_at",
           br.game "game", br.card_id_external "card_id_external", br.due_date "due_date"
    FROM app_borrow_records br
    JOIN app_borrow_contacts bc ON bc.id = br.contact_id
    WHERE br.user_id = :userId
    ORDER BY CASE WHEN br.returned_date IS NULL THEN 0 ELSE 1 END, br.borrowed_date DESC
  `, { userId });
  return rows.map(mapBorrowRecord);
}

export async function oracleCreateBorrowRecord(data: {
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
  const id = crypto.randomUUID();
  await executeOracle(`
    INSERT INTO app_borrow_records (
      id, user_id, contact_id, card_unique_id, card_name, image_url,
      direction, qty, borrowed_date, notes, created_at, source_hash,
      game, card_id_external, due_date
    ) VALUES (
      :id, :userId, :contactId, :cardUniqueId, :cardName, :imageUrl,
      :direction, :qty, TO_DATE(:borrowedDate, 'YYYY-MM-DD'), :notes, SYSTIMESTAMP, :sourceHash,
      :game, :cardIdExternal, CASE WHEN :dueDate IS NULL THEN NULL ELSE TO_DATE(:dueDate2, 'YYYY-MM-DD') END
    )
  `, {
    id,
    userId: data.userId,
    contactId: data.contactId,
    cardUniqueId: data.cardUniqueId,
    cardName: data.cardName,
    imageUrl: data.imageUrl,
    direction: data.direction,
    qty: data.qty,
    borrowedDate: data.borrowedDate,
    notes: data.notes,
    sourceHash: liveHash(),
    game: data.game ?? "fab",
    cardIdExternal: data.cardIdExternal ?? null,
    dueDate: data.dueDate ?? null,
    dueDate2: data.dueDate ?? null,
  });
  const all = await oracleGetBorrowRecords(data.userId);
  const row = all.find((record) => record.id === id);
  if (!row) throw new Error("Oracle borrow record insert did not return a row.");
  return row;
}

export async function oracleMarkBorrowRecordReturned(userId: string, id: string): Promise<void> {
  await executeOracle(`
    UPDATE app_borrow_records
    SET returned_date = TRUNC(SYSDATE), source_hash = :sourceHash
    WHERE id = :id AND user_id = :userId AND returned_date IS NULL
  `, { id, userId, sourceHash: liveHash() });
}

export async function oracleDeleteBorrowRecord(userId: string, id: string): Promise<void> {
  await executeOracle(`DELETE FROM app_borrow_records WHERE id = :id AND user_id = :userId`, { id, userId });
}

export async function oracleCreateBorrowRecordsBatch(
  userId: string,
  records: BorrowRecordInput[]
): Promise<void> {
  if (records.length === 0) return;
  const connection = await getOracleConnection();
  try {
    const sql = `
      INSERT INTO app_borrow_records (
        id, user_id, contact_id, card_unique_id, card_name, image_url,
        direction, qty, borrowed_date, notes, created_at, source_hash
      ) VALUES (
        :id, :userId, :contactId, :cardUniqueId, :cardName, :imageUrl,
        :direction, :qty, TO_DATE(:borrowedDate, 'YYYY-MM-DD'), :notes, SYSTIMESTAMP, :sourceHash
      )
    `;
    const rows = records.map((record) => ({
      id: crypto.randomUUID(),
      userId,
      contactId: record.contactId,
      cardUniqueId: record.cardUniqueId,
      cardName: record.cardName,
      imageUrl: record.imageUrl,
      direction: record.direction,
      qty: record.qty,
      borrowedDate: record.borrowedDate,
      notes: record.notes,
      sourceHash: liveHash(),
    }));
    await executeMany(connection, sql, rows);
  } finally {
    await connection.close();
  }
}

export async function oracleGetUserOwnedCardUniqueIds(userId: string): Promise<Set<string>> {
  const rows = await executeOracleRows(`
    SELECT DISTINCT p.card_unique_id "card_unique_id"
    FROM app_collection col
    JOIN fab_catalog_printings p ON p.unique_id = col.printing_unique_id
    WHERE col.user_id = :userId AND col.quantity > 0
  `, { userId });
  return new Set(rows.map((row) => text(row.card_unique_id) ?? ""));
}


export async function oracleGetUnreadNotifications(userId: string): Promise<NotificationRow[]> {
  const rows = await executeOracleRows(`
    SELECT id "id", user_id "user_id", type "type", from_user_id "from_user_id",
           from_user_name "from_user_name", read "read", created_at "created_at"
    FROM app_notifications
    WHERE user_id = :userId AND read = 0
    ORDER BY created_at DESC
    FETCH FIRST 20 ROWS ONLY
  `, { userId });
  return rows.map(mapNotification);
}

export async function oracleMarkNotificationRead(id: string, userId: string): Promise<void> {
  await executeOracle(
    `UPDATE app_notifications SET read = 1, source_hash = :sourceHash WHERE id = :id AND user_id = :userId`,
    { id, userId, sourceHash: liveHash() }
  );
}

export async function oracleMarkAllNotificationsRead(userId: string): Promise<void> {
  await executeOracle(
    `UPDATE app_notifications SET read = 1, source_hash = :sourceHash WHERE user_id = :userId AND read = 0`,
    { userId, sourceHash: liveHash() }
  );
}

export async function oracleGetAllActiveAlertsWithUsers(): Promise<ActiveAlertWithPrice[]> {
  const rows = await executeOracleRows(`
    SELECT pa.id "id", pa.user_id "user_id", u.email "user_email", u.name "user_name",
           u.email_verified "user_email_verified",
           pa.card_unique_id "card_unique_id", pa.card_name "card_name",
           pa.image_url "image_url", pa.threshold_cad "threshold_cad",
           pa.direction "direction", pa.last_price_seen "last_price_seen",
           pa.game "game", pa.card_id_external "card_id_external",
           pa.trigger_type "trigger_type", pa.pct_threshold "pct_threshold",
           pa.last_in_stock "last_in_stock"
    FROM app_price_alerts pa
    JOIN app_users u ON u.id = pa.user_id
    WHERE pa.active = 1
  `);
  return rows.map((row) => ({
    id: text(row.id) ?? "",
    user_id: text(row.user_id) ?? "",
    user_email: text(row.user_email) ?? "",
    user_email_verified: bool(row.user_email_verified),
    user_name: text(row.user_name),
    card_unique_id: text(row.card_unique_id) ?? "",
    card_name: text(row.card_name) ?? "",
    image_url: text(row.image_url),
    threshold_cad: money(row.threshold_cad),
    direction: text(row.direction) ?? "both",
    last_price_seen: nullableNumber(row.last_price_seen),
    game: (text(row.game) ?? "fab") as import("./auth-queries").GameSlug,
    card_id_external: text(row.card_id_external),
    trigger_type: (text(row.trigger_type) ?? "price_threshold") as import("./auth-queries").AlertTriggerType,
    pct_threshold: nullableNumber(row.pct_threshold),
    last_in_stock: row.last_in_stock === null || row.last_in_stock === undefined
      ? null
      : bool(row.last_in_stock),
  }));
}

export async function oracleBulkUpdateAlertPrices(
  updates: {
    id: string;
    last_price_seen?: number | null;
    last_in_stock?: boolean;
    last_notified_at?: boolean;
  }[]
): Promise<void> {
  if (updates.length === 0) return;
  const connection = await getOracleConnection();
  try {
    // last_price_seen is only overwritten when a price exists this run
    // (hasPrice=1). last_in_stock reflects current availability. Firing an
    // alert stamps both last_notified_at and last_fired_at.
    const sql = `
      UPDATE app_price_alerts
      SET last_price_seen = CASE WHEN :hasPrice = 1 THEN :lastPriceSeen ELSE last_price_seen END,
          last_in_stock = :lastInStock,
          last_notified_at = CASE WHEN :lastNotified = 1 THEN SYSTIMESTAMP ELSE last_notified_at END,
          last_fired_at = CASE WHEN :lastNotified = 1 THEN SYSTIMESTAMP ELSE last_fired_at END,
          source_hash = :sourceHash
      WHERE id = :id
    `;
    await executeMany(connection, sql, updates.map((update) => {
      const hasPrice = typeof update.last_price_seen === "number";
      return {
        id: update.id,
        hasPrice: hasPrice ? 1 : 0,
        lastPriceSeen: hasPrice ? update.last_price_seen : 0,
        lastInStock: update.last_in_stock ? 1 : 0,
        lastNotified: update.last_notified_at ? 1 : 0,
        sourceHash: liveHash(),
      };
    }));
  } finally {
    await connection.close();
  }
}

export async function oracleRecordAlertProcessorRun(data: {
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
  await ensureAlertProcessorRunsTable();
  await executeOracle(`
    INSERT INTO alert_processor_runs (
      id, started_at, finished_at, duration_ms, status,
      processed, without_current_price, triggered,
      emails_sent, emails_suppressed, emails_failed, error_message, source_hash
    ) VALUES (
      :id, :startedAt, :finishedAt, :durationMs, :status,
      :processed, :withoutCurrentPrice, :triggered,
      :emailsSent, :emailsSuppressed, :emailsFailed, :errorMessage, :sourceHash
    )
  `, {
    id: crypto.randomUUID(),
    startedAt: data.startedAt,
    finishedAt: data.finishedAt,
    durationMs: Math.max(0, data.finishedAt.getTime() - data.startedAt.getTime()),
    status: data.status,
    processed: data.processed,
    withoutCurrentPrice: data.withoutCurrentPrice,
    triggered: data.triggered,
    emailsSent: data.emailsSent,
    emailsSuppressed: data.emailsSuppressed,
    emailsFailed: data.emailsFailed,
    errorMessage: data.errorMessage?.slice(0, 1000) ?? null,
    sourceHash: liveHash(),
  });
}

export async function oracleGetAlertProcessorRuns(limit = 10): Promise<AlertProcessorRunRow[]> {
  await ensureAlertProcessorRunsTable();
  const safeLimit = Math.max(1, Math.min(limit, 100));
  const rows = await executeOracleRows(`
    SELECT id "id", started_at "started_at", finished_at "finished_at",
           duration_ms "duration_ms", status "status",
           processed "processed", without_current_price "without_current_price",
           triggered "triggered", emails_sent "emails_sent",
           emails_suppressed "emails_suppressed", emails_failed "emails_failed",
           error_message "error_message"
    FROM alert_processor_runs
    ORDER BY started_at DESC
    FETCH FIRST ${safeLimit} ROWS ONLY
  `);
  return rows.map(mapAlertProcessorRunRow);
}

export async function oracleRecordBuyClick(data: {
  userId: string | null;
  store: string;
  href: string;
  page: string | null;
}): Promise<void> {
  await ensureBuyClicksTable();
  await executeOracle(`
    INSERT INTO app_buy_clicks (id, user_id, store, href, page, source_hash)
    VALUES (:id, :userId, :store, :href, :page, :sourceHash)
  `, {
    id: crypto.randomUUID(),
    userId: data.userId,
    store: data.store.slice(0, 255),
    href: data.href.slice(0, 1000),
    page: data.page?.slice(0, 500) ?? null,
    sourceHash: liveHash(),
  });
}

export async function oracleGetBuyClickStats(): Promise<BuyClickStats> {
  await ensureBuyClicksTable();
  const [totals, topStores, recent] = await Promise.all([
    executeOracleRows(`
      SELECT COUNT(CASE WHEN created_at >= SYSTIMESTAMP - INTERVAL '1'  DAY THEN 1 END) "c1",
             COUNT(CASE WHEN created_at >= SYSTIMESTAMP - INTERVAL '7'  DAY THEN 1 END) "c7",
             COUNT(CASE WHEN created_at >= SYSTIMESTAMP - INTERVAL '30' DAY THEN 1 END) "c30"
      FROM app_buy_clicks
    `),
    executeOracleRows(`
      SELECT store "store", COUNT(*) "c"
      FROM app_buy_clicks
      WHERE created_at >= SYSTIMESTAMP - INTERVAL '30' DAY
      GROUP BY store
      ORDER BY COUNT(*) DESC
      FETCH FIRST 8 ROWS ONLY
    `),
    executeOracleRows(`
      SELECT c.store "store", c.href "href", c.page "page", c.created_at "created_at",
             u.email "email"
      FROM app_buy_clicks c
      LEFT JOIN app_users u ON u.id = c.user_id
      ORDER BY c.created_at DESC
      FETCH FIRST 15 ROWS ONLY
    `),
  ]);
  const t = totals[0] ?? {};
  return {
    clicks1d: number(t.c1),
    clicks7d: number(t.c7),
    clicks30d: number(t.c30),
    topStores: topStores.map((row) => ({ store: text(row.store) ?? "", count: number(row.c) })),
    recent: recent.map((row) => ({
      store: text(row.store) ?? "",
      href: text(row.href) ?? "",
      page: text(row.page),
      email: text(row.email),
      created_at: iso(row.created_at),
    })),
  };
}

// Written by the pipeline's heartbeat reporter; the table
// doesn't exist until the first heartbeat lands, hence the ORA-942 tolerance.
export async function oracleGetSchedulerHeartbeats(): Promise<SchedulerHeartbeatRow[]> {
  try {
    const rows = await executeOracleRows(`
      SELECT job "job", host "host", status "status",
             started_at "started_at", finished_at "finished_at",
             warning_count "warning_count", error_count "error_count",
             message "message", log_tail "log_tail", updated_at "updated_at"
      FROM app_scheduler_heartbeats
    `);
    return rows.map((row) => ({
      job: text(row.job) ?? "",
      host: text(row.host),
      status: (text(row.status) ?? "ok") as SchedulerHeartbeatRow["status"],
      started_at: row.started_at ? iso(row.started_at) : null,
      finished_at: row.finished_at ? iso(row.finished_at) : null,
      warning_count: number(row.warning_count),
      error_count: number(row.error_count),
      message: text(row.message),
      log_tail: text(row.log_tail),
      updated_at: iso(row.updated_at),
    }));
  } catch (error) {
    if (typeof error === "object" && error !== null && "errorNum" in error && (error as { errorNum?: number }).errorNum === 942) {
      return [];
    }
    throw error;
  }
}

type SqlValue = string | number | boolean | Date | null | undefined;

// Written by the pricing pipeline's job runner. Open issues plus anything
// resolved in the last 7 days; ORA-942 until the pricing pipeline has migrated.
export async function oracleGetScraperIssues(): Promise<ScraperIssueRow[]> {
  try {
    const rows = await executeOracleRows(`
      SELECT issue_id "issue_id", job "job", kind "kind", severity "severity", host "host",
             first_seen "first_seen", last_seen "last_seen", occurrences "occurrences",
             message "message", log_tail "log_tail", resolved_at "resolved_at"
      FROM v_scraper_issues
      WHERE resolved_at IS NULL OR resolved_at > SYSTIMESTAMP - INTERVAL '7' DAY
      ORDER BY CASE WHEN resolved_at IS NULL THEN 0 ELSE 1 END,
               CASE severity WHEN 'error' THEN 0 ELSE 1 END,
               last_seen DESC
      FETCH FIRST 50 ROWS ONLY
    `);
    return rows.map((row) => ({
      issue_id: number(row.issue_id),
      job: text(row.job) ?? "",
      kind: (text(row.kind) ?? "failed") as ScraperIssueRow["kind"],
      severity: (text(row.severity) ?? "error") as ScraperIssueRow["severity"],
      host: text(row.host),
      first_seen: iso(row.first_seen),
      last_seen: iso(row.last_seen),
      occurrences: number(row.occurrences),
      message: text(row.message),
      log_tail: text(row.log_tail),
      resolved_at: row.resolved_at ? iso(row.resolved_at) : null,
    }));
  } catch (error) {
    if (typeof error === "object" && error !== null && "errorNum" in error && (error as { errorNum?: number }).errorNum === 942) {
      return [];
    }
    throw error;
  }
}

async function executeOracleRows<T extends Record<string, unknown> = Record<string, unknown>>(
  query: string,
  binds: Record<string, SqlValue> = {}
): Promise<T[]> {
  const connection = await getOracleConnection();
  try {
    return await executeRowsWithConnection<T>(connection, query, normalizeBinds(binds));
  } finally {
    await connection.close();
  }
}

async function executeOracle(
  query: string,
  binds: Record<string, SqlValue> = {}
) {
  const connection = await getOracleConnection();
  try {
    await connection.execute(query, normalizeBinds(binds) as never, { autoCommit: true });
  } finally {
    await connection.close();
  }
}

async function executeRowsWithConnection<T extends Record<string, unknown> = Record<string, unknown>>(
  connection: Connection,
  query: string,
  binds: Record<string, SqlValue> = {}
): Promise<T[]> {
  const oracledb = await getOracleDbModule();
  const result = await connection.execute<T>(query, binds as never, {
    outFormat: oracledb.OUT_FORMAT_OBJECT,
  });
  return (result.rows ?? []) as T[];
}

async function executeMany(
  connection: Connection,
  query: string,
  rows: Array<Record<string, SqlValue>>
) {
  if (rows.length === 0) return;
  await connection.executeMany(query, rows.map(normalizeBinds) as never, { autoCommit: true });
}

async function ensureAlertProcessorRunsTable(): Promise<void> {
  if (!alertProcessorRunsTableReady) {
    alertProcessorRunsTableReady = (async () => {
      try {
        await executeOracle(`
          CREATE TABLE alert_processor_runs (
            id                    VARCHAR2(36) PRIMARY KEY,
            started_at            TIMESTAMP NOT NULL,
            finished_at           TIMESTAMP NOT NULL,
            duration_ms           NUMBER DEFAULT 0 NOT NULL,
            status                VARCHAR2(20) NOT NULL,
            processed             NUMBER DEFAULT 0 NOT NULL,
            without_current_price NUMBER DEFAULT 0 NOT NULL,
            triggered             NUMBER DEFAULT 0 NOT NULL,
            emails_sent           NUMBER DEFAULT 0 NOT NULL,
            emails_suppressed     NUMBER DEFAULT 0 NOT NULL,
            emails_failed         NUMBER DEFAULT 0 NOT NULL,
            error_message         VARCHAR2(1000),
            source_hash           VARCHAR2(64)
          )
        `);
      } catch (error) {
        if (!isOracleTableExistsError(error)) throw error;
      }
    })().catch((error) => {
      alertProcessorRunsTableReady = null;
      throw error;
    });
  }
  return alertProcessorRunsTableReady;
}

async function ensureBuyClicksTable(): Promise<void> {
  if (!buyClicksTableReady) {
    buyClicksTableReady = (async () => {
      try {
        await executeOracle(`
          CREATE TABLE app_buy_clicks (
            id          VARCHAR2(36) PRIMARY KEY,
            user_id     VARCHAR2(36),
            store       VARCHAR2(255) NOT NULL,
            href        VARCHAR2(1000) NOT NULL,
            page        VARCHAR2(500),
            created_at  TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
            source_hash VARCHAR2(64)
          )
        `);
      } catch (error) {
        if (!isOracleTableExistsError(error)) throw error;
      }
    })().catch((error) => {
      buyClicksTableReady = null;
      throw error;
    });
  }
  return buyClicksTableReady;
}

function normalizeBinds(binds: Record<string, SqlValue>) {
  const out: Record<string, SqlValue> = {};
  for (const [key, value] of Object.entries(binds)) {
    if (typeof value === "boolean") out[key] = value ? 1 : 0;
    else out[key] = value;
  }
  return out;
}

function isOracleTableExistsError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "errorNum" in error && (error as { errorNum?: number }).errorNum === 955;
}

function mapUser(row: Record<string, unknown>): DbUser {
  const rawGames = text(row.preferred_games);
  let preferredGames: import("./auth-queries").GameSlug[] | null = null;
  if (rawGames) {
    try { preferredGames = JSON.parse(rawGames); } catch { preferredGames = null; }
  }
  return {
    id: text(row.id) ?? "",
    email: text(row.email) ?? "",
    password_hash: text(row.password_hash) ?? "",
    name: text(row.name),
    created_at: iso(row.created_at),
    role: (text(row.role) ?? "user") as import("./auth-queries").UserRole,
    email_verified: bool(row.email_verified),
    email_verified_at: row.email_verified_at ? iso(row.email_verified_at) : null,
    preferred_games: preferredGames,
    preferred_currency: text(row.preferred_currency) ?? "CAD",
    avatar_color: text(row.avatar_color),
    bio: text(row.bio),
    avatar_url: text(row.avatar_url),
  };
}

function mapCollectionRow(row: Record<string, unknown>): CollectionRow {
  return {
    id: text(row.id) ?? "",
    user_id: text(row.user_id) ?? "",
    printing_unique_id: text(row.printing_unique_id) ?? "",
    quantity: number(row.quantity),
    condition: text(row.condition) ?? "NM",
    acquired_price: nullableNumber(row.acquired_price),
    notes: text(row.notes),
    hidden: bool(row.hidden),
    created_at: iso(row.created_at),
    game: (text(row.game) ?? "fab") as import("./auth-queries").GameSlug,
    card_id_external: text(row.card_id_external),
    finish: text(row.finish),
    card_id: text(row.card_id),
    card_name: text(row.card_name),
    set_name: text(row.set_name),
    set_id: text(row.set_id),
    rarity: text(row.rarity),
    foiling: text(row.foiling),
    edition: text(row.edition),
    image_url: text(row.image_url),
  };
}

function mapCollectionValueSnapshot(row: Record<string, unknown>): CollectionValueSnapshot {
  return {
    id: text(row.id) ?? "",
    user_id: text(row.user_id) ?? "",
    snapshot_date: dateOnly(row.snapshot_date),
    market_value_cad: money(row.market_value_cad),
    cost_basis_cad: money(row.cost_basis_cad),
    total_cards: number(row.total_cards),
    priced_cards: number(row.priced_cards),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapAlertRow(row: Record<string, unknown>): AlertRow {
  return {
    id: text(row.id) ?? "",
    user_id: text(row.user_id) ?? "",
    card_unique_id: text(row.card_unique_id) ?? "",
    card_name: text(row.card_name) ?? "",
    image_url: text(row.image_url),
    threshold_cad: money(row.threshold_cad),
    direction: text(row.direction) ?? "both",
    active: bool(row.active),
    last_price_seen: nullableNumber(row.last_price_seen),
    last_notified_at: row.last_notified_at ? iso(row.last_notified_at) : null,
    created_at: iso(row.created_at),
    game: (text(row.game) ?? "fab") as import("./auth-queries").GameSlug,
    card_id_external: text(row.card_id_external),
    trigger_type: (text(row.trigger_type) ?? "price_threshold") as import("./auth-queries").AlertTriggerType,
    pct_threshold: nullableNumber(row.pct_threshold),
    last_fired_at: row.last_fired_at ? iso(row.last_fired_at) : null,
    last_in_stock: row.last_in_stock === null || row.last_in_stock === undefined
      ? null
      : bool(row.last_in_stock),
  };
}

function mapBorrowContact(row: Record<string, unknown>): BorrowContact {
  return {
    id: text(row.id) ?? "",
    user_id: text(row.user_id) ?? "",
    name: text(row.name) ?? "",
    notes: text(row.notes),
    created_at: iso(row.created_at),
  };
}

function mapBorrowRecord(row: Record<string, unknown>): BorrowRecord {
  return {
    id: text(row.id) ?? "",
    user_id: text(row.user_id) ?? "",
    contact_id: text(row.contact_id) ?? "",
    contact_name: text(row.contact_name) ?? "",
    card_unique_id: text(row.card_unique_id) ?? "",
    card_name: text(row.card_name) ?? "",
    image_url: text(row.image_url),
    direction: (text(row.direction) as "borrowed" | "lent") ?? "borrowed",
    qty: number(row.qty),
    borrowed_date: dateOnly(row.borrowed_date),
    returned_date: row.returned_date ? dateOnly(row.returned_date) : null,
    notes: text(row.notes),
    created_at: iso(row.created_at),
    game: (text(row.game) ?? "fab") as import("./auth-queries").GameSlug,
    card_id_external: text(row.card_id_external),
    due_date: row.due_date ? dateOnly(row.due_date) : null,
  };
}

function mapNotification(row: Record<string, unknown>): NotificationRow {
  return {
    id: text(row.id) ?? "",
    user_id: text(row.user_id) ?? "",
    type: text(row.type) ?? "",
    from_user_id: text(row.from_user_id),
    from_user_name: text(row.from_user_name),
    read: bool(row.read),
    created_at: iso(row.created_at),
  };
}

function mapAlertProcessorRunRow(row: Record<string, unknown>): AlertProcessorRunRow {
  const status = text(row.status);
  return {
    id: text(row.id) ?? "",
    started_at: iso(row.started_at),
    finished_at: iso(row.finished_at),
    duration_ms: number(row.duration_ms),
    status: status === "error" ? "error" : "success",
    processed: number(row.processed),
    without_current_price: number(row.without_current_price),
    triggered: number(row.triggered),
    emails_sent: number(row.emails_sent),
    emails_suppressed: number(row.emails_suppressed),
    emails_failed: number(row.emails_failed),
    error_message: text(row.error_message),
  };
}

function text(value: unknown) {
  if (value === null || value === undefined) return null;
  const clean = String(value).trim();
  return clean.length > 0 ? clean : null;
}

function number(value: unknown) {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function nullableNumber(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  return Number(value);
}

function money(value: unknown) {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

function bool(value: unknown) {
  return value === true || value === 1 || value === "1";
}

function iso(value: unknown) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

function dateOnly(value: unknown) {
  const isoValue = iso(value);
  return isoValue.includes("T") ? isoValue.slice(0, 10) : isoValue.slice(0, 10);
}

function liveHash() {
  return "live-write";
}
