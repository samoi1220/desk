// Build with esbuild and firebase@10.14.1; entry file for billing-auth.js.
import { initializeApp } from 'firebase/app';
import { initializeAuth, browserSessionPersistence, browserPopupRedirectResolver, GoogleAuthProvider, onIdTokenChanged, signInWithPopup, signOut } from 'firebase/auth';

// Public Firebase web configuration; data access is enforced by Firestore rules.
const firebaseConfig = {
  apiKey: "AIzaSyD8OUNkH1D9znUlMff1bKn_3VoeS9YPoTM",
  authDomain: "dashboard-d5fe5.firebaseapp.com",
  projectId: "dashboard-d5fe5",
  storageBucket: "dashboard-d5fe5.firebasestorage.app",
  messagingSenderId: "438072628362",
  appId: "1:438072628362:web:6961ed5ef789dd664ac973",
  measurementId: "G-4Q4T4N1E7Z"
};


// This app has its own Firebase project: desk's ID token is not valid here.
function isOwnerToken(claims) {
  return !!claims && claims.email === 'jamaisdesignss@gmail.com' && claims.email_verified === true && claims.firebase?.sign_in_provider === 'google.com';
}
const app = initializeApp(firebaseConfig, 'private-billing');
const auth = initializeAuth(app, { persistence: browserSessionPersistence, popupRedirectResolver: browserPopupRedirectResolver });
let readyResolve;
const ready = new Promise(resolve => { readyResolve = resolve; });
let ownerUid = null, checking = true, busy = false, error = '', generation = 0;
function notify() { window.dispatchEvent(new Event('billing-auth-state')); }
onIdTokenChanged(auth, async user => {
  const turn = ++generation;
  try {
    const claims = user ? (await user.getIdTokenResult()).claims : null;
    if (turn !== generation) return;
    const next = user && isOwnerToken(claims) ? user.uid : null;
    const changed = next !== ownerUid || checking;
    ownerUid = next; checking = false;
    if (user && !next) {
      error = '這個帳號沒有帳單權限，請使用工作室的 Google 帳號。';
      await signOut(auth);
    }
    if (changed) notify();
  } catch {
    if (turn !== generation) return;
    ownerUid = null; checking = false; error = '無法確認帳單登入，請重新登入。'; notify();
  } finally { if (turn === generation) readyResolve(); }
}, () => { generation++; ownerUid = null; checking = false; error = '帳單登入連線中斷，請重新登入。'; readyResolve(); notify(); });
async function login() {
  if (busy) return;
  busy = true; error = ''; notify();
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  } catch (e) {
    error = e.code === 'auth/popup-blocked' ? '請允許此網站開啟登入視窗，再試一次。' : e.code === 'auth/popup-closed-by-user' ? '登入尚未完成，請重新點選登入。' : '帳單登入失敗，請稍後重試。';
  } finally { busy = false; notify(); }
}
async function logout() {
  generation++; ownerUid = null; checking = false; error = ''; notify();
  try { await signOut(auth); } catch { error = '帳單登出未完成，請關閉分頁後再試。'; notify(); }
}
async function getToken() {
  await ready;
  const user = auth.currentUser;
  if (!user || !ownerUid) throw Error('請先登入帳單，才能讀取收款。');
  const result = await user.getIdTokenResult();
  if (auth.currentUser !== user || ownerUid !== user.uid || !isOwnerToken(result.claims)) throw Error('帳單登入已變更，請重新登入。');
  return result.token;
}
window.DeskBillingAuth = { login, logout, getToken, status: () => ({ signedIn: !!ownerUid, checking, busy, error }) };
notify();
