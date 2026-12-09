/**
 * TRIMO — Trusted Server-Side Root Owner Bootstrap Script
 *
 * Usage (in a trusted admin terminal with Application Default Credentials):
 *   export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *   npx tsx scripts/bootstrapRootOwner.ts --email=digitalsoutien@gmail.com
 *
 * Security invariants enforced:
 * - Never embeds credentials or private keys in source code or frontend.
 * - Verifies target user exists in Firebase Auth and has emailVerified === true.
 * - Refuses to overwrite an existing different root_owner unless --rotate is passed.
 * - Assigns Custom Claim { platformRole: 'root_owner' }.
 * - Revokes existing refresh tokens so fresh verified claims take effect immediately.
 * - Creates immutable platformConfig/rootLock and logs to auditLogs.
 */

import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const PROJECT_ID = process.env.TRIMO_FIREBASE_PROJECT_ID || 'gen-lang-client-0915672318';
const DATABASE_ID =
  process.env.TRIMO_FIRESTORE_DATABASE_ID || 'ai-studio-remixremixtrimo-4c36c06e-cfc7-4dbc-b41d-4910091182e9';

function parseArg(prefix: string): string | undefined {
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() : undefined;
}

async function main() {
  const targetEmail = (parseArg('--email=') || process.env.TRIMO_ROOT_OWNER_EMAIL || '').toLowerCase();
  const requireMfa = process.argv.includes('--require-mfa');
  const allowRotate = process.argv.includes('--rotate');

  if (!targetEmail || !targetEmail.includes('@')) {
    console.error('Error: Provide a valid email via --email=<address> or TRIMO_ROOT_OWNER_EMAIL.');
    process.exit(1);
  }

  initializeApp({ projectId: PROJECT_ID });
  const auth = getAuth();
  const db = getFirestore(DATABASE_ID);

  const user = await auth.getUserByEmail(targetEmail);
  if (!user.emailVerified) {
    console.error(`Error: Firebase Auth account ${targetEmail} does not have emailVerified=true.`);
    process.exit(1);
  }

  const mfaCount = user.multiFactor?.enrolledFactors?.length || 0;
  if (requireMfa && mfaCount === 0) {
    console.error('Error: --require-mfa set, but user has no enrolled MFA factors.');
    process.exit(1);
  }
  if (mfaCount === 0) {
    console.warn('Warning: Target root_owner account does not have MFA enrolled yet. Strongly recommended in Firebase Auth.');
  }

  const rootLockRef = db.doc('platformConfig/rootLock');
  const rootLockSnap = await rootLockRef.get();
  if (rootLockSnap.exists && rootLockSnap.data()?.ownerUid !== user.uid && !allowRotate) {
    console.error(
      `Error: rootLock already assigned to UID ${rootLockSnap.data()?.ownerUid}. Pass --rotate explicitly to transfer ownership.`
    );
    process.exit(1);
  }

  await auth.setCustomUserClaims(user.uid, { platformRole: 'root_owner' });
  await auth.revokeRefreshTokens(user.uid);

  await rootLockRef.set({
    ownerUid: user.uid,
    email: user.email || targetEmail,
    createdAt: rootLockSnap.exists ? rootLockSnap.data()?.createdAt : FieldValue.serverTimestamp(),
  });

  await db.collection('auditLogs').add({
    actorUid: user.uid,
    actorRole: 'root_owner',
    action: 'root_owner_bootstrap',
    resourceType: 'platformConfig',
    resourceId: 'rootLock',
    reason: allowRotate ? 'Explicit root_owner rotation' : 'Initial trusted server bootstrap',
    result: 'success',
    details: `email=${targetEmail};mfaFactors=${mfaCount}`,
    createdAt: FieldValue.serverTimestamp(),
  });

  console.log(`Root owner bootstrap complete for ${targetEmail} (uid=${user.uid}).`);
  console.log('Refresh tokens revoked: user must re-authenticate to receive the platformRole=root_owner Custom Claim.');
}

main().catch((err) => {
  console.error('Bootstrap failed:', err);
  process.exit(1);
});
