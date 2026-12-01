import crypto from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { FitLahDb } from "@/server/db/client";
import { householdPermissions, partnerInvites, users } from "@/server/db/schema";
import type { AuthenticatedUser } from "@/server/auth/session";

export class AuthorizationError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = "AuthorizationError";
    this.statusCode = statusCode;
  }
}

export type MealAccessAction = "view" | "log" | "edit";

export interface PartnerPermissionGrantDto {
  permissionId: string;
  partnerUserId: string;
  partnerDisplayName: string;
  partnerEmail: string;
  canViewMeals: boolean;
  canLogMeals: boolean;
  canEditMeals: boolean;
  revokedAt: string | null;
  createdAt: string;
}

export interface PartnerInviteDto {
  id: string;
  inviteCode: string;
  inviteeEmail: string | null;
  canViewMeals: boolean;
  canLogMeals: boolean;
  canEditMeals: boolean;
  status: string;
  expiresAt: string;
  createdAt: string;
}

export interface PartnerStateDto {
  grantedByMe: PartnerPermissionGrantDto[];
  sharedWithMe: PartnerPermissionGrantDto[];
  pendingInvites: PartnerInviteDto[];
}

function generateInviteCode(): string {
  const bytes = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `FIT-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}`;
}

export async function createPartnerInvite(
  db: FitLahDb,
  inviter: AuthenticatedUser,
  params: {
    inviteeEmail?: string | null;
    canViewMeals?: boolean;
    canLogMeals?: boolean;
    canEditMeals?: boolean;
    now?: Date;
  },
): Promise<PartnerInviteDto> {
  if (inviter.isDemo) {
    throw new AuthorizationError(
      "Demo accounts are isolated and cannot link with personal accounts.",
      403,
    );
  }

  const normalizedEmail = params.inviteeEmail?.trim().toLowerCase() || null;
  if (normalizedEmail && normalizedEmail === inviter.email.toLowerCase()) {
    throw new AuthorizationError("You cannot invite yourself.", 400);
  }

  const now = params.now ?? new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const inviteCode = generateInviteCode();

  const [inserted] = await db
    .insert(partnerInvites)
    .values({
      inviterUserId: inviter.id,
      inviteeEmail: normalizedEmail,
      inviteCode,
      canViewMeals: params.canViewMeals ?? true,
      canLogMeals: params.canLogMeals ?? true,
      canEditMeals: params.canEditMeals ?? false,
      status: "pending",
      expiresAt,
      createdAt: now,
    })
    .returning();

  return {
    id: inserted.id,
    inviteCode: inserted.inviteCode,
    inviteeEmail: inserted.inviteeEmail,
    canViewMeals: inserted.canViewMeals,
    canLogMeals: inserted.canLogMeals,
    canEditMeals: inserted.canEditMeals,
    status: inserted.status,
    expiresAt: inserted.expiresAt.toISOString(),
    createdAt: inserted.createdAt.toISOString(),
  };
}

async function upsertPermissionPair(
  db: FitLahDb,
  ownerUserId: string,
  granteeUserId: string,
  flags: { canViewMeals: boolean; canLogMeals: boolean; canEditMeals: boolean },
  now: Date,
): Promise<void> {
  const existing = await db
    .select()
    .from(householdPermissions)
    .where(
      and(
        eq(householdPermissions.ownerUserId, ownerUserId),
        eq(householdPermissions.granteeUserId, granteeUserId),
      ),
    )
    .limit(1);

  if (existing[0]) {
    await db
      .update(householdPermissions)
      .set({
        canViewMeals: flags.canViewMeals,
        canLogMeals: flags.canLogMeals,
        canEditMeals: flags.canEditMeals,
        revokedAt: null,
        updatedAt: now,
      })
      .where(eq(householdPermissions.id, existing[0].id));
    return;
  }

  await db.insert(householdPermissions).values({
    ownerUserId,
    granteeUserId,
    canViewMeals: flags.canViewMeals,
    canLogMeals: flags.canLogMeals,
    canEditMeals: flags.canEditMeals,
    revokedAt: null,
    createdAt: now,
    updatedAt: now,
  });
}

export async function acceptPartnerInvite(
  db: FitLahDb,
  acceptor: AuthenticatedUser,
  params: {
    inviteCode: string;
    grantReciprocal?: boolean;
    now?: Date;
  },
): Promise<{ inviterDisplayName: string; inviterUserId: string }> {
  if (acceptor.isDemo) {
    throw new AuthorizationError(
      "Demo accounts are isolated and cannot accept partner invitations.",
      403,
    );
  }

  const now = params.now ?? new Date();
  const code = params.inviteCode.trim().toUpperCase();

  const rows = await db
    .select()
    .from(partnerInvites)
    .where(eq(partnerInvites.inviteCode, code))
    .limit(1);

  const invite = rows[0];
  if (!invite) {
    throw new AuthorizationError("Invite code not found.", 404);
  }
  if (invite.status !== "pending") {
    throw new AuthorizationError(`Invite is already ${invite.status}.`, 400);
  }
  if (invite.expiresAt.getTime() <= now.getTime()) {
    await db
      .update(partnerInvites)
      .set({ status: "expired" })
      .where(eq(partnerInvites.id, invite.id));
    throw new AuthorizationError("This invite code has expired.", 400);
  }
  if (invite.inviterUserId === acceptor.id) {
    throw new AuthorizationError("You cannot accept your own invite.", 400);
  }
  if (
    invite.inviteeEmail &&
    invite.inviteeEmail.toLowerCase() !== acceptor.email.toLowerCase()
  ) {
    throw new AuthorizationError(
      "This invite was restricted to a different email address.",
      403,
    );
  }

  const inviterRows = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      isDemo: users.isDemo,
    })
    .from(users)
    .where(eq(users.id, invite.inviterUserId))
    .limit(1);

  const inviter = inviterRows[0];
  if (!inviter || inviter.isDemo) {
    throw new AuthorizationError("Inviter account is unavailable.", 404);
  }

  const flags = {
    canViewMeals: invite.canViewMeals,
    canLogMeals: invite.canLogMeals,
    canEditMeals: invite.canEditMeals,
  };

  // Grant acceptor access to inviter's meals according to invite flags
  await upsertPermissionPair(db, inviter.id, acceptor.id, flags, now);

  // Optionally grant reciprocal access (acceptor -> inviter) so both can collaborate
  if (params.grantReciprocal !== false) {
    await upsertPermissionPair(db, acceptor.id, inviter.id, flags, now);
  }

  await db
    .update(partnerInvites)
    .set({
      status: "accepted",
      acceptedByUserId: acceptor.id,
    })
    .where(eq(partnerInvites.id, invite.id));

  return {
    inviterDisplayName: inviter.displayName,
    inviterUserId: inviter.id,
  };
}

export async function listPartnerState(
  db: FitLahDb,
  userId: string,
): Promise<PartnerStateDto> {
  const [grantedRows, sharedRows, inviteRows] = await Promise.all([
    db
      .select({
        permissionId: householdPermissions.id,
        partnerUserId: users.id,
        partnerDisplayName: users.displayName,
        partnerEmail: users.email,
        canViewMeals: householdPermissions.canViewMeals,
        canLogMeals: householdPermissions.canLogMeals,
        canEditMeals: householdPermissions.canEditMeals,
        revokedAt: householdPermissions.revokedAt,
        createdAt: householdPermissions.createdAt,
      })
      .from(householdPermissions)
      .innerJoin(users, eq(householdPermissions.granteeUserId, users.id))
      .where(
        and(
          eq(householdPermissions.ownerUserId, userId),
          isNull(householdPermissions.revokedAt),
        ),
      )
      .orderBy(desc(householdPermissions.createdAt)),

    db
      .select({
        permissionId: householdPermissions.id,
        partnerUserId: users.id,
        partnerDisplayName: users.displayName,
        partnerEmail: users.email,
        canViewMeals: householdPermissions.canViewMeals,
        canLogMeals: householdPermissions.canLogMeals,
        canEditMeals: householdPermissions.canEditMeals,
        revokedAt: householdPermissions.revokedAt,
        createdAt: householdPermissions.createdAt,
      })
      .from(householdPermissions)
      .innerJoin(users, eq(householdPermissions.ownerUserId, users.id))
      .where(
        and(
          eq(householdPermissions.granteeUserId, userId),
          isNull(householdPermissions.revokedAt),
        ),
      )
      .orderBy(desc(householdPermissions.createdAt)),

    db
      .select()
      .from(partnerInvites)
      .where(
        and(
          eq(partnerInvites.inviterUserId, userId),
          eq(partnerInvites.status, "pending"),
        ),
      )
      .orderBy(desc(partnerInvites.createdAt)),
  ]);

  return {
    grantedByMe: grantedRows.map((r) => ({
      ...r,
      revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    })),
    sharedWithMe: sharedRows.map((r) => ({
      ...r,
      revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    })),
    pendingInvites: inviteRows.map((inv) => ({
      id: inv.id,
      inviteCode: inv.inviteCode,
      inviteeEmail: inv.inviteeEmail,
      canViewMeals: inv.canViewMeals,
      canLogMeals: inv.canLogMeals,
      canEditMeals: inv.canEditMeals,
      status: inv.status,
      expiresAt: inv.expiresAt.toISOString(),
      createdAt: inv.createdAt.toISOString(),
    })),
  };
}

export async function updatePartnerPermission(
  db: FitLahDb,
  ownerUserId: string,
  permissionId: string,
  patch: {
    canViewMeals?: boolean;
    canLogMeals?: boolean;
    canEditMeals?: boolean;
  },
  now = new Date(),
): Promise<boolean> {
  const updateFields: Partial<typeof householdPermissions.$inferInsert> = {
    updatedAt: now,
  };
  if (patch.canViewMeals !== undefined) updateFields.canViewMeals = patch.canViewMeals;
  if (patch.canLogMeals !== undefined) updateFields.canLogMeals = patch.canLogMeals;
  if (patch.canEditMeals !== undefined) updateFields.canEditMeals = patch.canEditMeals;

  const updated = await db
    .update(householdPermissions)
    .set(updateFields)
    .where(
      and(
        eq(householdPermissions.id, permissionId),
        eq(householdPermissions.ownerUserId, ownerUserId),
        isNull(householdPermissions.revokedAt),
      ),
    )
    .returning();

  return updated.length > 0;
}

export async function revokePartnerPermission(
  db: FitLahDb,
  ownerUserId: string,
  permissionId: string,
  now = new Date(),
): Promise<boolean> {
  const updated = await db
    .update(householdPermissions)
    .set({
      canViewMeals: false,
      canLogMeals: false,
      canEditMeals: false,
      revokedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(householdPermissions.id, permissionId),
        eq(householdPermissions.ownerUserId, ownerUserId),
      ),
    )
    .returning();

  return updated.length > 0;
}

export async function revokePartnerInvite(
  db: FitLahDb,
  inviterUserId: string,
  inviteId: string,
): Promise<boolean> {
  const updated = await db
    .update(partnerInvites)
    .set({ status: "revoked" })
    .where(
      and(
        eq(partnerInvites.id, inviteId),
        eq(partnerInvites.inviterUserId, inviterUserId),
      ),
    )
    .returning();

  return updated.length > 0;
}

/**
 * Authoritative cross-user permission check.
 * Enforces:
 * - Self access is always permitted.
 * - Demo accounts are strictly isolated and never accessible cross-user.
 * - Cross-user access requires an active (non-revoked) permission row with the exact capability.
 */
export async function assertCanAccessUserMeals(
  db: FitLahDb,
  actorUserId: string,
  ownerUserId: string,
  action: MealAccessAction,
): Promise<void> {
  if (actorUserId === ownerUserId) {
    return;
  }

  const [actorRows, ownerRows] = await Promise.all([
    db
      .select({ isDemo: users.isDemo })
      .from(users)
      .where(eq(users.id, actorUserId))
      .limit(1),
    db
      .select({ isDemo: users.isDemo })
      .from(users)
      .where(eq(users.id, ownerUserId))
      .limit(1),
  ]);

  if (!actorRows[0] || !ownerRows[0] || actorRows[0].isDemo || ownerRows[0].isDemo) {
    throw new AuthorizationError("Cross-user access denied.", 403);
  }

  const permRows = await db
    .select()
    .from(householdPermissions)
    .where(
      and(
        eq(householdPermissions.ownerUserId, ownerUserId),
        eq(householdPermissions.granteeUserId, actorUserId),
        isNull(householdPermissions.revokedAt),
      ),
    )
    .limit(1);

  const perm = permRows[0];
  if (!perm) {
    throw new AuthorizationError(
      "You do not have an active partner permission for this account.",
      403,
    );
  }

  const allowed =
    action === "view"
      ? perm.canViewMeals
      : action === "log"
        ? perm.canLogMeals
        : perm.canEditMeals;

  if (!allowed) {
    throw new AuthorizationError(
      `Permission denied: partner has not enabled "${action} meals" access.`,
      403,
    );
  }
}

export async function resolveLinkedPartnerByName(
  db: FitLahDb,
  actorUserId: string,
  candidateName: string,
): Promise<PartnerPermissionGrantDto | null> {
  const normalized = candidateName.trim().toLowerCase();
  if (!normalized) return null;

  const state = await listPartnerState(db, actorUserId);
  if (
    normalized === "partner" ||
    normalized === "wife" ||
    normalized === "husband" ||
    normalized === "gf" ||
    normalized === "bf"
  ) {
    return state.sharedWithMe.length === 1 ? state.sharedWithMe[0] : null;
  }

  const exact = state.sharedWithMe.find(
    (p) => p.partnerDisplayName.toLowerCase() === normalized,
  );
  if (exact) return exact;

  const prefixMatches = state.sharedWithMe.filter((p) =>
    p.partnerDisplayName.toLowerCase().startsWith(normalized),
  );
  return prefixMatches.length === 1 ? prefixMatches[0] : null;
}
