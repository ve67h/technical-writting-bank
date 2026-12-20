/* =========================================================
   مزامنة إجابات "اختبر نفسك" بين الأجهزة (Firebase)
   ---------------------------------------------------------
   1) إعدادات مشروع Firebase بتاعك متحطوطة تحت
   2) ارفع الملف ده جنب index.html على GitHub
   ========================================================= */
const firebaseConfig = {
  apiKey: "AIzaSyAnAKPTAm2Leex4hhjEkVk8WRLJ5KW1Id0",
  authDomain: "technical-writing-e7058.firebaseapp.com",
  projectId: "technical-writing-e7058",
  storageBucket: "technical-writing-e7058.firebasestorage.app",
  messagingSenderId: "424663852445",
  appId: "1:424663852445:web:c1d97e8f1d13efdc6cbb74"
};
/* ===== مفيش حاجة محتاجة تتغير تحت السطر ده ===== */

(function () {
  "use strict";
  const V = "10.12.2";
  const LIBS = ["app", "auth", "firestore"].map(n => `https://www.gstatic.com/firebasejs/${V}/firebase-${n}-compat.js`);
  const LAST = "tw-sync-local-updated";
  const hook = () => window.quizHook;

  /* ---------- UI ---------- */
  const css = `
  #syncbtn{background:transparent;color:var(--ink);border:1.5px solid var(--line);border-radius:10px;min-height:44px;padding:8px 14px;font:700 15px Cairo,sans-serif;cursor:pointer}
  #syncbtn.on{border-color:var(--ok);color:var(--ok)}
  #syncdlg{position:fixed;inset:0;background:rgba(0,0,0,.55);display:none;place-items:center;padding:16px;z-index:50}
  #syncdlg.open{display:grid}
  #syncdlg .box{background:var(--card);color:var(--ink);border-radius:16px;padding:22px;max-width:420px;width:100%;font-family:Cairo,sans-serif}
  #syncdlg h3{margin:0 0 6px;font-size:20px}
  #syncdlg p{margin:0 0 12px;color:var(--mut);font-size:15px}
  #syncdlg input{width:100%;margin-bottom:10px;direction:ltr;text-align:left}
  #syncdlg .row2{display:flex;gap:8px;flex-wrap:wrap}
  #syncdlg .row2 button{flex:1 1 120px}
  #syncdlg .link{background:none;border:0;color:var(--mut);text-decoration:underline;min-height:36px;cursor:pointer;font:14px Cairo,sans-serif;padding:0}
  #syncmsg{min-height:22px;font-size:14px;margin-top:8px}
  #syncmsg.err{color:var(--bad)}#syncmsg.ok{color:var(--ok)}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  const bar = document.querySelector(".bar .wrap");
  const btn = document.createElement("button");
  btn.id = "syncbtn"; btn.type = "button"; btn.textContent = "☁️ احفظ على حسابك";
  if (bar) bar.insertBefore(btn, document.getElementById("reset"));

  const dlg = document.createElement("div");
  dlg.id = "syncdlg"; dlg.setAttribute("role", "dialog"); dlg.setAttribute("aria-modal", "true");
  dlg.innerHTML = `<div class="box">
    <div id="sOut">
      <h3>☁️ احفظ إجاباتك على حسابك</h3>
      <p>ادخل بنفس الإيميل والباسورد على الموبايل واللابتوب، وإجاباتك هتظهر على الاتنين.</p>
      <form id="sForm">
        <input id="sEmail" type="email" autocomplete="email" placeholder="email@example.com" aria-label="الإيميل" required>
        <input id="sPass" type="password" autocomplete="current-password" placeholder="الباسورد (6 حروف أو أرقام على الأقل)" aria-label="الباسورد" required minlength="6">
        <div class="row2"><button class="btn" id="sIn" type="submit">دخول</button><button class="btn alt" id="sUp" type="button">عمل حساب جديد</button></div>
      </form>
      <button class="link" id="sForgot" type="button">نسيت الباسورد؟</button>
    </div>
    <div id="sIn2" hidden>
      <h3>✓ إجاباتك متزامنة</h3>
      <p>داخل بـ <b id="sWho" dir="ltr"></b>. أي إجابة بتحلها بتتحفظ على حسابك لوحدها، وتقدر تكمل من أي جهاز.</p>
      <div class="row2"><button class="btn alt" id="sLogout" type="button">خروج</button></div>
    </div>
    <div id="syncmsg" aria-live="polite"></div>
    <div class="row2" style="margin-top:10px"><button class="btn alt" id="sClose" type="button">اقفل</button></div>
  </div>`;
  document.body.appendChild(dlg);
  const $ = id => document.getElementById(id);
  const msg = (t, c) => { const m = $("syncmsg"); m.textContent = t || ""; m.className = c || ""; };
  const open = () => { dlg.classList.add("open"); msg(""); };
  const close = () => dlg.classList.remove("open");
  btn.addEventListener("click", open);
  $("sClose").addEventListener("click", close);
  dlg.addEventListener("click", e => { if (e.target === dlg) close(); });
  addEventListener("keydown", e => { if (e.key === "Escape") close(); });

  if (String(firebaseConfig.apiKey).startsWith("PASTE")) {
    btn.addEventListener("click", () => msg("المزامنة لسه مش متظبطة: لازم تحط إعدادات Firebase في أول ملف sync.js.", "err"));
    console.warn("sync.js: firebaseConfig not set");
    return;
  }

  /* ---------- load Firebase ---------- */
  const load = src => new Promise((ok, bad) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  LIBS.reduce((p, src) => p.then(() => load(src)), Promise.resolve())
    .then(start)
    .catch(() => { btn.textContent = "☁️ المزامنة مش شغالة"; btn.disabled = true; });

  function start() {
    firebase.initializeApp(firebaseConfig);
    const auth = firebase.auth(), db = firebase.firestore();
    auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
    let ref = null, unsub = null, lastSent = "", timer = null, ready = false;

    const errText = e => ({
      "auth/invalid-email": "الإيميل مكتوب غلط.",
      "auth/user-not-found": "مفيش حساب بالإيميل ده. دوس عمل حساب جديد.",
      "auth/wrong-password": "الباسورد غلط.",
      "auth/invalid-credential": "الإيميل أو الباسورد غلط.",
      "auth/invalid-login-credentials": "الإيميل أو الباسورد غلط.",
      "auth/email-already-in-use": "الإيميل ده عليه حساب بالفعل. دوس دخول.",
      "auth/weak-password": "الباسورد لازم يكون 6 حروف أو أرقام على الأقل.",
      "auth/too-many-requests": "محاولات كتير. استنى شوية وجرب تاني.",
      "auth/network-request-failed": "مفيش إنترنت. اتأكد من الاتصال."
    }[e && e.code] || "حصلت مشكلة، جرب تاني.");

    const state = () => JSON.stringify(hook().getState());
    const localUpdated = () => { try { return +localStorage.getItem(LAST) || 0 } catch (e) { return 0 } };
    const markLocal = t => { try { localStorage.setItem(LAST, String(t)) } catch (e) {} };

    let prevLocal = state(), applying = false;
    const apply = d => { applying = true; try { hook().apply(d) } finally { applying = false; prevLocal = state(); } };
    function push() {
      const s = state();
      if (s !== prevLocal) { prevLocal = s; if (!applying) markLocal(Date.now()); }
      if (!ref || !ready || applying) return;
      if (s === lastSent) return;
      const t = localUpdated() || Date.now();
      clearTimeout(timer);
      timer = setTimeout(() => {
        const d = JSON.parse(s);
        ref.set({ a: d.a, best: d.best, updatedAt: t })
          .then(() => { lastSent = s; btn.textContent = "☁️ ✓ متزامن"; })
          .catch(() => { btn.textContent = "☁️ مستني إنترنت…"; });
      }, 1200);
    }
    hook().onChange = push;

    function mergeBest(x, y) { const o = Object.assign({}, x); for (const k in y) o[k] = Math.max(o[k] || 0, y[k]); return o; }

    auth.onAuthStateChanged(user => {
      if (unsub) { unsub(); unsub = null; }
      ready = false; ref = null; lastSent = "";
      if (!user) {
        $("sOut").hidden = false; $("sIn2").hidden = true;
        btn.classList.remove("on"); btn.textContent = "☁️ احفظ على حسابك";
        return;
      }
      $("sOut").hidden = true; $("sIn2").hidden = false; $("sWho").textContent = user.email;
      btn.classList.add("on"); btn.textContent = "☁️ بيتزامن…";
      ref = db.collection("progress").doc(user.uid);
      ref.get().then(snap => {
        const remote = snap.exists ? snap.data() : null;
        const local = hook().getState();
        const hasLocal = Object.keys(local.a || {}).length > 0;
        if (remote && (!hasLocal || (remote.updatedAt || 0) >= localUpdated())) {
          // الحساب أحدث: خد إجاباته، وكمّل بأي إجابة موجودة هنا بس
          const a = Object.assign({}, local.a, remote.a || {});
          apply({ a, best: mergeBest(local.best || {}, remote.best || {}) });
        } else if (remote) {
          // الجهاز ده أحدث: إجاباته هي الأساس، وزوّد عليها اللي في الحساب بس
          const a = Object.assign({}, remote.a || {}, local.a);
          apply({ a, best: mergeBest(remote.best || {}, local.best || {}) });
          markLocal(Date.now());
        }
        if (remote && (!hasLocal || (remote.updatedAt || 0) >= localUpdated())) markLocal(remote.updatedAt || Date.now());
        ready = true; lastSent = remote ? JSON.stringify({ a: remote.a || {}, best: remote.best || {} }) : "";
        push();
        btn.textContent = "☁️ ✓ متزامن";
        // لو حليت من جهاز تاني وانت فاتح هنا، الإجابات تتحدث لوحدها
        unsub = ref.onSnapshot(s => {
          if (!s.exists || s.metadata.hasPendingWrites) return;
          const d = s.data();
          if ((d.updatedAt || 0) <= localUpdated()) return;
          markLocal(d.updatedAt);
          lastSent = JSON.stringify({ a: d.a || {}, best: d.best || {} });
          apply({ a: d.a || {}, best: d.best || {} });
        }, () => {});
      }).catch(() => { btn.textContent = "☁️ مفيش اتصال"; ready = true; });
    });

    $("sForm").addEventListener("submit", e => {
      e.preventDefault(); msg("بيدخل…");
      auth.signInWithEmailAndPassword($("sEmail").value.trim(), $("sPass").value)
        .then(() => { $("sPass").value = ""; msg("✓ دخلت، وإجاباتك اتزامنت.", "ok"); setTimeout(close, 1000); })
        .catch(err => msg(errText(err), "err"));
    });
    $("sUp").addEventListener("click", () => {
      const em = $("sEmail").value.trim(), pw = $("sPass").value;
      if (!em || pw.length < 6) { msg("اكتب الإيميل وباسورد 6 حروف أو أرقام على الأقل.", "err"); return; }
      msg("بيعمل الحساب…");
      auth.createUserWithEmailAndPassword(em, pw)
        .then(() => { $("sPass").value = ""; msg("✓ الحساب اتعمل، وإجاباتك اتحفظت عليه.", "ok"); setTimeout(close, 1200); })
        .catch(err => msg(errText(err), "err"));
    });
    $("sForgot").addEventListener("click", () => {
      const em = $("sEmail").value.trim();
      if (!em) { msg("اكتب الإيميل الأول، وبعدين دوس نسيت الباسورد.", "err"); return; }
      auth.sendPasswordResetEmail(em)
        .then(() => msg("✓ بعتنالك إيميل تغيّر منه الباسورد (بص في الـ Spam كمان).", "ok"))
        .catch(err => msg(errText(err), "err"));
    });
    $("sLogout").addEventListener("click", () => auth.signOut().then(() => msg("خرجت. إجاباتك لسه محفوظة على حسابك.", "ok")));
  }
})();
