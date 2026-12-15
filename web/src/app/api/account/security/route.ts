import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { auth } from "@/auth";
import bcrypt from "bcryptjs";
import {
  getUserById,
  getUserByEmail,
  updateUserPassword,
  updateUserEmail,
  deleteUser,
  createEmailVerificationToken,
} from "@/lib/auth-queries";
import { sendVerificationEmail } from "@/lib/email";
import { buildR2ObjectKey, deletePrivateR2Object } from "@/lib/data/r2-object";

/**
 * PATCH /api/account/security
 * Handles change-password and change-email actions.
 * Body: { action: "change_password", currentPassword, newPassword }
 *     | { action: "change_email",    currentPassword, newEmail }
 */
export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { action, currentPassword } = body as {
    action: string;
    currentPassword: string;
    newPassword?: string;
    newEmail?: string;
  };

  if (!currentPassword) {
    return NextResponse.json({ error: "Current password is required." }, { status: 400 });
  }

  const user = await getUserById(session.user.id);
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  // Verify current password
  const valid = await bcrypt.compare(currentPassword, user.password_hash);
  if (!valid) {
    return NextResponse.json({ error: "Current password is incorrect." }, { status: 403 });
  }

  if (action === "change_password") {
    const { newPassword } = body as { newPassword?: string };
    if (!newPassword || newPassword.length < 8) {
      return NextResponse.json({ error: "New password must be at least 8 characters." }, { status: 400 });
    }
    const hash = await bcrypt.hash(newPassword, 12);
    await updateUserPassword(session.user.id, hash);
    return NextResponse.json({ ok: true });
  }

  if (action === "change_email") {
    const { newEmail } = body as { newEmail?: string };
    if (!newEmail?.trim() || !newEmail.includes("@")) {
      return NextResponse.json({ error: "A valid email address is required." }, { status: 400 });
    }
    const existing = await getUserByEmail(newEmail);
    if (existing && existing.id !== session.user.id) {
      return NextResponse.json({ error: "That email is already in use." }, { status: 409 });
    }
    await updateUserEmail(session.user.id, newEmail);
    let verificationEmailSent = false;
    try {
      const token = await createEmailVerificationToken(session.user.id);
      await sendVerificationEmail(newEmail, token);
      verificationEmailSent = true;
    } catch (err) {
      console.error("[change-email] verification send failed:", err);
      Sentry.captureException(err, { tags: { scope: "change-email-verification" }, extra: { userId: session.user.id } });
    }

    return NextResponse.json({ ok: true, verificationEmailSent });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}

/**
 * DELETE /api/account/security
 * Deletes the user account and all associated data after verifying password.
 * Body: { currentPassword }
 */
export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { currentPassword } = await req.json() as { currentPassword: string };
  if (!currentPassword) {
    return NextResponse.json({ error: "Password confirmation required." }, { status: 400 });
  }

  const user = await getUserById(session.user.id);
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const valid = await bcrypt.compare(currentPassword, user.password_hash);
  if (!valid) {
    return NextResponse.json({ error: "Password is incorrect." }, { status: 403 });
  }

  await deleteUser(session.user.id);
  // Remove the user's uploaded avatar from R2 too (best-effort — the DB row,
  // which is the only reference to it, is already gone).
  await deletePrivateR2Object(buildR2ObjectKey(`avatars/${session.user.id}`));
  // Sign out — response handled client-side redirect
  return NextResponse.json({ ok: true, deleted: true });
}
