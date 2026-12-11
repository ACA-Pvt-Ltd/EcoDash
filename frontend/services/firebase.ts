import { initializeApp, getApps } from 'firebase/app';
import { getDatabase } from 'firebase/database';
import { initializeAuth, getAuth, inMemoryPersistence, signInWithCustomToken, signOut } from 'firebase/auth';
import api from '@/services/api';
import { ENDPOINTS } from '@/constants/config';

const firebaseConfig = {
  apiKey: 'AIzaSyAX_ZnhLITR48N8EeqRFfjKQNCbzM55oSA',
  authDomain: 'ecodash-27845.firebaseapp.com',
  databaseURL: 'https://ecodash-27845-default-rtdb.firebaseio.com',
  projectId: 'ecodash-27845',
  storageBucket: 'ecodash-27845.firebasestorage.app',
  messagingSenderId: '619261486530',
  appId: '1:619261486530:web:5b77387b5533ef077ba25b',
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const db = getDatabase(app);

// Chat sign-in lasts for the app session; ensureChatAccess signs in again after a restart
const auth = (() => {
  try {
    return initializeAuth(app, { persistence: inMemoryPersistence });
  } catch {
    return getAuth(app); // already initialised (fast refresh)
  }
})();

const chatUid = (user: { _id: string; role: string }) => `${user.role}_${user._id}`;

/**
 * Signs in to Firebase as this EcoDash account and gets access to one chat
 * room. database.rules.json only lets the two people in a deal read or post
 * in its room, so call this before subscribing to chats/<roomId>.
 *
 * While the server has no Firebase key yet (503 CHAT_AUTH_NOT_CONFIGURED),
 * this resolves without signing in so chat keeps working under the old open
 * rules. Any other failure rejects.
 */
export async function ensureChatAccess(roomId: string, user: { _id: string; role: string }) {
  try {
    if (auth.currentUser?.uid !== chatUid(user)) {
      const res: any = await api.post(ENDPOINTS.CHAT_FIREBASE_TOKEN);
      await signInWithCustomToken(auth, res.data.token);
    }
    await api.post(ENDPOINTS.CHAT_JOIN_ROOM(roomId));
  } catch (error: any) {
    if (error?.code === 'CHAT_AUTH_NOT_CONFIGURED') return;
    throw error;
  }
}

/** Ends the Firebase chat sign-in (called on logout). */
export async function signOutOfChat() {
  try {
    await signOut(auth);
  } catch {
    // Not signed in, or already signed out
  }
}
