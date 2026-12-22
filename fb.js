// QT 觀議課助手：Firebase 資料層（Auth＋Firestore）
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, onSnapshot, runTransaction, arrayUnion, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig), auth = getAuth(app), db = getFirestore(app);
const uid = () => auth.currentUser && auth.currentUser.uid;
const CH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 去掉易混淆的 I O 0 1
const newCode = () => Array.from({ length: 6 }, () => CH[Math.floor(Math.random() * CH.length)]).join("");

window.FB = {
  me: () => auth.currentUser || {},
  async login() {
    const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
    try { await signInWithPopup(auth, p); }
    catch (e) { if (/popup/.test(e.code || "")) await signInWithRedirect(auth, p); else throw e; }
  },
  logout: () => signOut(auth),
  async mySessions() {
    const q = query(collection(db, "sessions"), where("members", "array-contains", uid()));
    const r = await getDocs(q);
    return r.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.meta?.date || "").localeCompare(a.meta?.date || ""));
  },
  async create(data) {
    const sref = doc(collection(db, "sessions"));
    for (let i = 0; i < 8; i++) {
      const code = newCode(), cref = doc(db, "codes", code);
      const ok = await runTransaction(db, async t => {
        if ((await t.get(cref)).exists()) return false;
        t.set(sref, { ...data, code, createdAt: serverTimestamp() });
        t.set(cref, { sid: sref.id, host: uid() });
        return true;
      });
      if (ok) return { id: sref.id, code };
    }
    throw new Error("產生代碼失敗，請再試一次");
  },
  async join(code, name) {
    const c = await getDoc(doc(db, "codes", code));
    if (!c.exists()) throw new Error("找不到這個代碼，或這場已結案。");
    const sid = c.data().sid;
    try { await updateDoc(doc(db, "sessions", sid), { members: arrayUnion(uid()), ["memberNames." + uid()]: name || "" }); }
    catch (e) { throw new Error(e.code === "permission-denied" ? "主持人已關閉加入（鎖門），或這場已結案。" : e.message); }
    return sid;
  },
  watchSession(sid, cb) {
    return onSnapshot(doc(db, "sessions", sid), d => cb(d.exists() ? { id: d.id, ...d.data() } : null), () => cb(null));
  },
  watchMine(sid, u, cb) {
    return onSnapshot(doc(db, "sessions", sid, "mine", u), d => cb(d.exists() ? d.data() : null), () => cb(null));
  },
  updateSession: (sid, up) => updateDoc(doc(db, "sessions", sid), up),
  saveMine: (sid, m) => setDoc(doc(db, "sessions", sid, "mine", uid()), { ...m, updatedAt: serverTimestamp() }),
  async deleteSession(sid, code) {
    const s = await getDoc(doc(db, "sessions", sid));
    for (const u of (s.exists() ? s.data().members : [])) { try { await deleteDoc(doc(db, "sessions", sid, "mine", u)); } catch (e) {} }
    await deleteDoc(doc(db, "sessions", sid));
    if (code) await deleteDoc(doc(db, "codes", code)).catch(() => {});
  },
  closeCode: code => deleteDoc(doc(db, "codes", code)).catch(() => {}),
  async myTemplates() { const d = await getDoc(doc(db, "users", uid())); return (d.exists() && d.data().templates) || []; },
  saveTemplates: t => setDoc(doc(db, "users", uid()), { templates: t }, { merge: true }),
  async sysTemplates() { try { const d = await getDoc(doc(db, "config", "templates")); return d.exists() ? d.data().list : null; } catch (e) { return null; } },
};

onAuthStateChanged(auth, u => { const go = () => window.QTBOOT ? window.QTBOOT(u) : setTimeout(go, 50); go(); });
