// Camada de dados do Aurion.
// Com a configuração do Firebase preenchida: login com a conta Google (Firebase Authentication)
// e dados no Cloud Firestore, em users/{uid}/{coleção}/{documento}.
// Sem configuração: "modo de teste", que guarda só neste navegador (para experimentar antes do Firebase).
import { firebaseConfig } from './firebase-config.js';

const V = '10.14.1';
const BASE = 'https://www.gstatic.com/firebasejs/' + V + '/';
export const configurado = !!firebaseConfig && !!firebaseConfig.apiKey && !String(firebaseConfig.apiKey).includes('COLE_AQUI') && !/[?&]teste\b/.test(location.search);

let impl = null;

async function firebaseImpl() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(BASE + 'firebase-app.js'), import(BASE + 'firebase-auth.js'), import(BASE + 'firebase-firestore.js')
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  auth.languageCode = 'pt';
  const fs = F.getFirestore(app);
  const col = (uid, nome) => F.collection(fs, 'users', uid, nome);
  return {
    modo: 'firebase',
    onUser: (cb) => A.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: u.email, nome: u.displayName || '' } : null)),
    // Login com a conta Google. Tenta a janelinha (popup); se o navegador bloquear, vai pela página do Google e volta.
    entrarGoogle: async () => {
      const prov = new A.GoogleAuthProvider();
      prov.setCustomParameters({ prompt: 'select_account' });
      try { await A.signInWithPopup(auth, prov); }
      catch (e) {
        const c = (e && e.code) || '';
        if (c.includes('popup-blocked') || c.includes('operation-not-supported') || c.includes('web-storage-unsupported')) return A.signInWithRedirect(auth, prov);
        throw e;
      }
    },
    voltaDoGoogle: () => A.getRedirectResult(auth).catch((e) => { throw e; }),
    sair: () => A.signOut(auth),
    ouvir: (uid, nome, cb, erro) => F.onSnapshot(col(uid, nome), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), erro),
    novo: async (uid, nome, obj) => (await F.addDoc(col(uid, nome), { ...obj, criadoEm: Date.now() })).id,
    gravar: (uid, nome, id, obj) => F.setDoc(F.doc(fs, 'users', uid, nome, id), obj, { merge: true }),
    apagar: (uid, nome, id) => F.deleteDoc(F.doc(fs, 'users', uid, nome, id)),
    // Coleções do topo, usadas pela área de administração.
    // usuarios/{uid}: cada pessoa grava só o próprio perfil (e-mail, nome, último acesso).
    // admins/{uid}: quem está aqui é administrador. As regras do Firestore conferem isso no servidor.
    perfil: (u) => F.setDoc(F.doc(fs, 'usuarios', u.uid), { email: u.email || '', nome: u.nome || '', ultimoAcesso: Date.now() }, { merge: true }),
    souAdmin: async (uid) => { try { return (await F.getDoc(F.doc(fs, 'admins', uid))).exists(); } catch { return false; } },
    ouvirTopo: (nome, cb, erro) => F.onSnapshot(F.collection(fs, nome), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), erro),
    criarAdmin: (meuUid, uid, email) => F.setDoc(F.doc(fs, 'admins', uid), { email: email || '', adicionadoPor: meuUid, adicionadoEm: Date.now() }),
    tirarAdmin: (uid) => F.deleteDoc(F.doc(fs, 'admins', uid)),
    lote: async (uid, itens) => {
      // itens: [{nome, id?, obj}] gravados de uma vez
      const b = F.writeBatch(fs);
      for (const it of itens) {
        const ref = it.id ? F.doc(fs, 'users', uid, it.nome, it.id) : F.doc(col(uid, it.nome));
        b.set(ref, { ...it.obj, criadoEm: Date.now() }, { merge: true });
      }
      await b.commit();
    }
  };
}

function localImpl() {
  const K = 'aurion-teste:';
  const ler = (nome) => { try { return JSON.parse(localStorage.getItem(K + nome) || '{}'); } catch { return {}; } };
  const salvar = (nome, m) => { try { localStorage.setItem(K + nome, JSON.stringify(m)); } catch { } };
  const ouvintes = {};
  const avisar = (nome) => { const m = ler(nome); const arr = Object.entries(m).map(([id, v]) => ({ id, ...v })); (ouvintes[nome] || []).forEach((cb) => cb(arr)); };
  const gid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  let userCb = null;
  const userAtual = () => (localStorage.getItem(K + 'logado') ? { uid: 'teste', email: 'modo de teste', nome: 'Teste' } : null);
  return {
    modo: 'teste',
    onUser: (cb) => { userCb = cb; setTimeout(() => cb(userAtual()), 0); },
    entrarGoogle: async () => { localStorage.setItem(K + 'logado', '1'); userCb && userCb(userAtual()); },
    voltaDoGoogle: async () => null,
    sair: async () => { localStorage.removeItem(K + 'logado'); userCb && userCb(null); },
    ouvir: (uid, nome, cb) => { (ouvintes[nome] = ouvintes[nome] || []).push(cb); setTimeout(() => avisar(nome), 0); return () => { ouvintes[nome] = ouvintes[nome].filter((x) => x !== cb); }; },
    novo: async (uid, nome, obj) => { const m = ler(nome); const id = gid(); m[id] = { ...obj, criadoEm: Date.now() }; salvar(nome, m); avisar(nome); return id; },
    gravar: async (uid, nome, id, obj) => { const m = ler(nome); m[id] = { ...(m[id] || {}), ...obj }; salvar(nome, m); avisar(nome); },
    apagar: async (uid, nome, id) => { const m = ler(nome); delete m[id]; salvar(nome, m); avisar(nome); },
    // No modo de teste, quem entra é administrador, para dar para ver a área de administração.
    perfil: async (u) => { const m = ler('_usuarios'); m[u.uid] = { email: u.email, nome: u.nome || '', ultimoAcesso: Date.now() }; salvar('_usuarios', m); avisar('_usuarios'); },
    souAdmin: async (uid) => { const m = ler('_admins'); if (!Object.keys(m).length) { m[uid] = { email: 'modo de teste', adicionadoEm: Date.now() }; salvar('_admins', m); } return !!m[uid]; },
    ouvirTopo: (nome, cb) => { const k = '_' + nome; (ouvintes[k] = ouvintes[k] || []).push(cb); setTimeout(() => avisar(k), 0); return () => { ouvintes[k] = ouvintes[k].filter((x) => x !== cb); }; },
    criarAdmin: async (meuUid, uid, email) => { const m = ler('_admins'); m[uid] = { email, adicionadoPor: meuUid, adicionadoEm: Date.now() }; salvar('_admins', m); avisar('_admins'); },
    tirarAdmin: async (uid) => { const m = ler('_admins'); delete m[uid]; salvar('_admins', m); avisar('_admins'); },
    lote: async (uid, itens) => {
      const tocados = new Set();
      for (const it of itens) { const m = ler(it.nome); const id = it.id || gid(); m[id] = { ...(m[id] || {}), ...it.obj, criadoEm: Date.now() }; salvar(it.nome, m); tocados.add(it.nome); }
      tocados.forEach(avisar);
    }
  };
}

export async function iniciar() {
  impl = configurado ? await firebaseImpl() : localImpl();
  return impl;
}
