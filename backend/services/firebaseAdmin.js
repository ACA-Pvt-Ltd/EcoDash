const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getDatabase } = require('firebase-admin/database');

const DEFAULT_DATABASE_URL = 'https://ecodash-27845-default-rtdb.firebaseio.com';

/**
 * Firebase Admin, used only to secure chat: it signs custom tokens so the app
 * can sign in to Firebase as the EcoDash account, and records who may use
 * each room (database.rules.json reads chatMembers).
 *
 * Configured from FIREBASE_SERVICE_ACCOUNT: the service-account key JSON from
 * Firebase console → Project settings → Service accounts, either as raw JSON
 * or base64-encoded. Returns null when it isn't set, and the chat routes then
 * answer 503 CHAT_AUTH_NOT_CONFIGURED.
 */
let app = null;

function firebaseAdmin() {
  if (app) return app;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;

  const json = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  app = getApps()[0] || initializeApp({
    credential: cert(JSON.parse(json)),
    databaseURL: process.env.FIREBASE_DATABASE_URL || DEFAULT_DATABASE_URL,
  });
  return app;
}

/** Firebase uid for an EcoDash account; ids are only unique within a role's collection. */
const chatUid = (role, id) => `${role}_${id}`;

/** Custom token the app exchanges for a Firebase sign-in, carrying the account id and role for the rules. */
async function createChatToken(role, id) {
  const instance = firebaseAdmin();
  return getAuth(instance).createCustomToken(chatUid(role, id), { appUserId: String(id), role });
}

/** Lets this account read and post in the room (database.rules.json checks chatMembers). */
async function addRoomMember(roomId, role, id) {
  const instance = firebaseAdmin();
  await getDatabase(instance).ref(`chatMembers/${roomId}/${chatUid(role, id)}`).set(true);
}

module.exports = { firebaseAdmin, createChatToken, addRoomMember, chatUid };
