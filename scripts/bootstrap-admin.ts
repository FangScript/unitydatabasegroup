import { checkDbHealth, closeDbPool, getDb } from "../src/db/client.server";
import { hashPassword } from "../src/db/repositories/auth.repository";
import { adminUsers, auditLogs } from "../src/db/schema";

async function main() {
  const email = process.env["BOOTSTRAP_ADMIN_EMAIL"]?.trim().toLowerCase();
  const password = process.env["BOOTSTRAP_ADMIN_PASSWORD"] ?? "";
  const name = process.env["BOOTSTRAP_ADMIN_NAME"]?.trim() || "Unity Administrator";

  if (!email || !email.includes("@")) {
    throw new Error("BOOTSTRAP_ADMIN_EMAIL must be set to a valid email address.");
  }
  if (password.length < 12) {
    throw new Error("BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters.");
  }

  await checkDbHealth();
  const db = getDb();
  const passwordHash = hashPassword(password);
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .insert(adminUsers)
      .values({
        id: "admin",
        name,
        email,
        role: "Super Admin",
        department: "Unity Database Group",
        status: "Active",
        passwordHash,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: adminUsers.id,
        set: {
          name,
          email,
          role: "Super Admin",
          status: "Active",
          passwordHash,
          updatedAt: now,
        },
      });

    await tx.insert(auditLogs).values({
      actorUserId: "admin",
      action: "auth.bootstrap_admin",
      entityType: "admin_users",
      entityId: "admin",
    });
  });

  console.log(`[bootstrap] Admin account ready for ${email}`);
}

main()
  .catch((err) => {
    console.error("[bootstrap] Failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDbPool();
  });
