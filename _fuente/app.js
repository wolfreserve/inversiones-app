/*
 * Harlynk Prime (antes Inversiones) — valor intrínseco y valor justo de mi portafolio.
 * Seguridad igual a Patrimonio: código de acceso, cifrado AES-256-GCM con llave derivada
 * por PBKDF2-SHA256 (600,000 iteraciones). La llave solo vive en memoria; la app se bloquea
 * tras 2 minutos en segundo plano. Lo que se cifra en el teléfono: tus ajustes y supuestos.
 */
(() => {
  "use strict";
  const ITERACIONES = 600000;
  const BLOQUEO_MS = 2 * 60 * 1000;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const desdeB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const pct = (v) => (v > 0 ? "+" : "") + (v * 100).toFixed(0) + "%";
  const fechaLarga = (iso) => { const [a, m, d] = iso.split("-").map(Number); return new Date(a, m - 1, d).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" }); };

  // ── Estado
  let llave = null, sal = null, privado = null; // privado = { edits, mkt, excl } descifrado, solo en memoria
  let F = null, P = null, N = null, ladoMov = "sube", vivos = {}, horaVivo = null, relojVivo = null, M = null, SIMS = null, fichas = {}, fichaDe = null, pila = [], menuAbierto = false;
  let D = null, vista = "mercado", detalleDe = null, ocultoDesde = 0, intentos = 0, esperaHasta = 0;

  // ── Almacén cifrado (IndexedDB)
  const almacen = {
    db: null,
    abrir() { if (this.db) return Promise.resolve(this.db); return new Promise((ok, mal) => { const r = indexedDB.open("inversiones", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok((this.db = r.result)); r.onerror = () => mal(r.error); }); },
    async obtener(k) { const db = await this.abrir(); return new Promise((ok, mal) => { const r = db.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); }); },
    async guardar(k, v) { const db = await this.abrir(); return new Promise((ok, mal) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => ok(); t.onerror = () => mal(t.error); }); },
    async borrar(k) { const db = await this.abrir(); return new Promise((ok) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").delete(k); t.oncomplete = () => ok(); }); },
  };
  async function derivarLlave(codigo, s) {
    const base = await crypto.subtle.importKey("raw", enc.encode(codigo), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: s, iterations: ITERACIONES, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function cifrar(k, obj) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, enc.encode(JSON.stringify(obj))); return { iv: b64(iv), ct: b64(ct) }; }
  async function descifrar(k, iv, ct) { const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: desdeB64(iv) }, k, desdeB64(ct)); return JSON.parse(dec.decode(pt)); }
  const vacio = () => ({ version: 1, edits: {}, mkt: null, mktDe: null, excl: true });
  // ── Idioma, país y moneda
  const PAISES = [
    ["US", "Estados Unidos", "United States", "en", "USD", "en-US"], ["CO", "Colombia", "Colombia", "es", "COP", "es-CO"], ["MX", "México", "Mexico", "es", "MXN", "es-MX"],
    ["ES", "España", "Spain", "es", "EUR", "es-ES"], ["AR", "Argentina", "Argentina", "es", "ARS", "es-AR"], ["CL", "Chile", "Chile", "es", "CLP", "es-CL"],
    ["PE", "Perú", "Peru", "es", "PEN", "es-PE"], ["EC", "Ecuador", "Ecuador", "es", "USD", "es-EC"], ["VE", "Venezuela", "Venezuela", "es", "USD", "es-VE"],
    ["PA", "Panamá", "Panama", "es", "USD", "es-PA"], ["CR", "Costa Rica", "Costa Rica", "es", "CRC", "es-CR"], ["DO", "República Dominicana", "Dominican Republic", "es", "DOP", "es-DO"],
    ["GT", "Guatemala", "Guatemala", "es", "GTQ", "es-GT"], ["HN", "Honduras", "Honduras", "es", "HNL", "es-HN"], ["SV", "El Salvador", "El Salvador", "es", "USD", "es-SV"],
    ["NI", "Nicaragua", "Nicaragua", "es", "NIO", "es-NI"], ["PR", "Puerto Rico", "Puerto Rico", "es", "USD", "es-PR"], ["UY", "Uruguay", "Uruguay", "es", "UYU", "es-UY"],
    ["BO", "Bolivia", "Bolivia", "es", "BOB", "es-BO"], ["PY", "Paraguay", "Paraguay", "es", "PYG", "es-PY"], ["CA", "Canadá", "Canada", "en", "CAD", "en-CA"],
    ["GB", "Reino Unido", "United Kingdom", "en", "GBP", "en-GB"], ["BR", "Brasil", "Brazil", "en", "BRL", "pt-BR"], ["OT", "Otro país", "Other country", "en", "USD", "en-US"],
  ].map(([c, es, en, idioma, moneda, locale]) => ({ c, es, en, idioma, moneda, locale }));
  const ZONAS = { "America/Bogota": "CO", "America/Mexico_City": "MX", "Europe/Madrid": "ES", "America/Argentina/Buenos_Aires": "AR", "America/Santiago": "CL", "America/Lima": "PE", "America/Guayaquil": "EC", "America/Caracas": "VE", "America/Panama": "PA", "America/Costa_Rica": "CR", "America/Santo_Domingo": "DO", "America/Guatemala": "GT", "America/Tegucigalpa": "HN", "America/El_Salvador": "SV", "America/Managua": "NI", "America/Puerto_Rico": "PR", "America/Montevideo": "UY", "America/La_Paz": "BO", "America/Asuncion": "PY", "America/Toronto": "CA", "Europe/London": "GB", "America/Sao_Paulo": "BR" };
  const paisSugerido = () => { const z = ZONAS[Intl.DateTimeFormat().resolvedOptions().timeZone]; if (z) return z; const r = (navigator.language || "").split("-")[1]?.toUpperCase(); return PAISES.some((p) => p.c === r) ? r : navigator.language?.startsWith("es") ? "CO" : "US"; };
  let metaPais = null, FX = null; // metaPais: país guardado fuera del cifrado (solo idioma y moneda, nada personal)
  const PAIS = () => PAISES.find((p) => p.c === (privado?.pais || metaPais)) || PAISES[0];
  const idioma = () => PAIS().idioma;
  const cargarFX = () => fetch("fx.json?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((x) => { if (x?.tasas) FX = x; }).catch(() => {});
  // Precios: se guardan en dólares y se muestran en la moneda del país con la tasa del día.
  const dinero = (v) => {
    if (v == null || !isFinite(v)) return "—";
    const p = PAIS(), tasa = p.moneda === "USD" ? 1 : FX?.tasas?.[p.moneda];
    if (!tasa) return "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const x = v * tasa, dec = tasa >= 50 || Math.abs(x) >= 100000 ? 0 : 2;
    if (p.moneda === "USD") return "$" + x.toLocaleString(p.locale, { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return new Intl.NumberFormat(p.locale, { style: "currency", currency: p.moneda, currencyDisplay: "code", minimumFractionDigits: dec, maximumFractionDigits: dec }).format(x);
  };
  const TX = {
    es: { bienvenida: "Investigación de nivel profesional para invertir con datos.", crear: "Configurar este dispositivo", pais: "¿En qué país vives?", paisAyuda: "Con esto elegimos el idioma y la moneda de la app. Puedes cambiarlo luego en Perfil.", seguir: "Continuar", cuenta: "Configura este dispositivo", correo: "Correo electrónico", clave: "Contraseña", clave2: "Repite la contraseña", claveAyuda: "Mínimo 8 caracteres, con letras y números.", acepto: "Acepto los Términos de uso y entiendo que Harlynk Prime ofrece información general y educativa, no asesoría de inversión personalizada.", errCorreo: "Escribe un correo válido.", errClave: "La contraseña debe tener al menos 8 caracteres, con letras y números.", errClave2: "Las contraseñas no coinciden.", errAcepto: "Debes aceptar los Términos para continuar.", pin: "Crea tu código de 4 dígitos", pinAyuda: "Lo usarás para abrir la app rápido.", pin2: "Escribe el mismo código otra vez", errPin2: "Los códigos no coinciden. Empieza de nuevo.", bio: "Abre con tu cara o tu huella", bioAyuda: "Usa Face ID, Touch ID o la huella de tu teléfono en lugar del código.", bioSi: "Activar", bioNo: "Ahora no", bioNoSoporta: "Este teléfono todavía no permite desbloquear apps web con la cara o la huella. Puedes usar tu código.", bioListo: "Desbloqueo activado", protegiendo: "Protegiendo tu cuenta…", abrir: "Escribe tu código", conBio: "Usar cara o huella", olvide: "Olvidé mi código", entrarClave: "Entra con tu correo y contraseña", errEntrar: "Correo o contraseña incorrectos.", nuevoPin: "Ahora crea un código nuevo", cero: "Empezar de cero", ceroConf: "Empezar de cero borra tu cuenta y tus ajustes de este teléfono. ¿Continuar?", incorrecto: "Código incorrecto.", espera: "Espera {s} segundos.", completar: "Completa tu cuenta", completarAyuda: "Harlynk Prime ahora tiene cuentas. Tus ajustes se conservan.", omitir: "Omitir", siguiente: "Siguiente", empezar: "Empezar", local: "Tu cuenta y tus datos quedan cifrados en este dispositivo.", nav_mercado: "Mercado", nav_noticias: "Noticias", nav_prime: "Prime", nav_portafolio: "Mi portafolio", m_ajustes: "Ajustes", m_perfil: "Perfil", m_supuestos: "Supuestos", m_metodo: "Cómo se calcula", m_historial: "Historial", m_tutorial: "Tutorial", m_bloquear: "Bloquear", m_salir: "Cerrar sesión" },
    en: { bienvenida: "Professional-grade research to invest with data.", crear: "Set up this device", pais: "Where do you live?", paisAyuda: "This sets the app's language and currency. You can change it later in Profile.", seguir: "Continue", cuenta: "Set up this device", correo: "Email", clave: "Password", clave2: "Repeat password", claveAyuda: "At least 8 characters, with letters and numbers.", acepto: "I accept the Terms of Use and understand that Harlynk Prime provides general, educational information, not personalized investment advice.", errCorreo: "Enter a valid email.", errClave: "Password must be at least 8 characters, with letters and numbers.", errClave2: "Passwords don't match.", errAcepto: "You must accept the Terms to continue.", pin: "Create your 4-digit code", pinAyuda: "You'll use it to open the app quickly.", pin2: "Enter the same code again", errPin2: "Codes don't match. Start again.", bio: "Unlock with your face or fingerprint", bioAyuda: "Use Face ID, Touch ID or your phone's fingerprint instead of the code.", bioSi: "Turn on", bioNo: "Not now", bioNoSoporta: "This phone doesn't yet allow web apps to unlock with face or fingerprint. You can use your code.", bioListo: "Unlock turned on", protegiendo: "Securing your account…", abrir: "Enter your code", conBio: "Use face or fingerprint", olvide: "I forgot my code", entrarClave: "Sign in with your email and password", errEntrar: "Wrong email or password.", nuevoPin: "Now create a new code", cero: "Start over", ceroConf: "Starting over deletes your account and settings from this phone. Continue?", incorrecto: "Wrong code.", espera: "Wait {s} seconds.", completar: "Complete your account", completarAyuda: "Harlynk Prime now has accounts. Your settings are kept.", omitir: "Skip", siguiente: "Next", empezar: "Get started", local: "Your account and data stay encrypted on this device.", nav_mercado: "Market", nav_noticias: "News", nav_prime: "Prime", nav_portafolio: "My portfolio", m_ajustes: "Settings", m_perfil: "Profile", m_supuestos: "Assumptions", m_metodo: "How it's calculated", m_historial: "History", m_tutorial: "Tutorial", m_bloquear: "Lock", m_salir: "Sign out" },
  };
  const T = (k, v) => { let s = (TX[idioma()] || TX.es)[k] ?? TX.es[k] ?? k; if (v) for (const [a, b] of Object.entries(v)) s = s.replace("{" + a + "}", b); return s; };

  // ── Bóveda v2: una llave de datos al azar, envuelta por el código, por la contraseña y (si hay) por la cara/huella.
  let bov = null, llaveCruda = null;
  const aLlave = (raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  async function envolver(kek, raw) { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, kek, raw)) }; }
  const desenvolver = async (kek, w) => new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: desdeB64(w.iv) }, kek, desdeB64(w.ct)));
  async function envolverCon(secreto) { const s = crypto.getRandomValues(new Uint8Array(16)); return { sal: b64(s), ...(await envolver(await derivarLlave(secreto, s), llaveCruda)) }; }
  const secretoClave = (correo, clave) => correo.trim().toLowerCase() + "\u0000" + clave;
  async function guardarPrivado() {
    if (!bov) { const { iv, ct } = await cifrar(llave, privado); return almacen.guardar("boveda", { v: 1, sal: b64(sal), iv, ct }); }
    const { iv, ct } = await cifrar(llave, privado); bov.iv = iv; bov.ct = ct; bov.meta = { ...bov.meta, pais: privado.pais }; metaPais = privado.pais; await almacen.guardar("boveda", bov);
  }
  async function crearCuenta({ correo, clave, pin, pais }) {
    if (!privado) privado = vacio();
    llaveCruda = crypto.getRandomValues(new Uint8Array(32)); llave = await aLlave(llaveCruda);
    Object.assign(privado, { correo: correo.trim().toLowerCase(), pais, creada: privado.creada || new Date().toISOString() });
    bov = { v: 2, meta: { pais, pinLen: pin.length, bio: null }, envolturas: { pin: await envolverCon(pin), clave: await envolverCon(secretoClave(correo, clave)) } };
    await guardarPrivado(); navigator.storage?.persist?.().catch(() => {});
  }
  async function abrirCon(tipo, secreto) {
    const w = bov.envolturas[tipo]; const raw = await desenvolver(await derivarLlave(secreto, desdeB64(w.sal)), w);
    const k = await aLlave(raw); privado = await descifrar(k, bov.iv, bov.ct); llaveCruda = raw; llave = k;
  }
  async function cambiarPin(pin) { bov.envolturas.pin = await envolverCon(pin); bov.meta.pinLen = pin.length; await guardarPrivado(); }
  async function abrirBoveda(codigo) { const b = await almacen.obtener("boveda"); const s = desdeB64(b.sal); const k = await derivarLlave(codigo, s); privado = await descifrar(k, b.iv, b.ct); sal = s; llave = k; }
  function bloquear() { clearInterval(relojVivo); vivos = {}; llave = null; llaveCruda = null; privado = null; detalleDe = null; pintarBloqueo(); }

  // Cara o huella (WebAuthn con la extensión PRF): el teléfono entrega un secreto solo tras verificar al usuario; con él se envuelve la llave.
  const bioDisponible = async () => !!(window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false)));
  async function prfDe(id, salPrf) {
    const a = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: "public-key", id }], userVerification: "required", timeout: 60000, extensions: { prf: { eval: { first: salPrf } } } } });
    const r = a.getClientExtensionResults()?.prf?.results?.first; if (!r) throw new Error("sin-prf"); return new Uint8Array(r);
  }
  async function activarBio() {
    const salPrf = crypto.getRandomValues(new Uint8Array(32));
    const c = await navigator.credentials.create({ publicKey: { rp: { name: "Harlynk Prime", id: location.hostname }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: privado.correo || "usuario", displayName: privado.correo || "Harlynk Prime" }, challenge: crypto.getRandomValues(new Uint8Array(32)), pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" }, timeout: 60000, extensions: { prf: { eval: { first: salPrf } } } } });
    const id = new Uint8Array(c.rawId), ext = c.getClientExtensionResults()?.prf;
    if (ext && ext.enabled === false) throw new Error("sin-prf");
    const sec = ext?.results?.first ? new Uint8Array(ext.results.first) : await prfDe(id, salPrf);
    const kek = await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", sec), "AES-GCM", false, ["encrypt", "decrypt"]);
    bov.envolturas.bio = { id: b64(id), salPrf: b64(salPrf), ...(await envolver(kek, llaveCruda)) }; bov.meta.bio = true; await guardarPrivado();
  }
  async function abrirConBio() {
    const w = bov.envolturas.bio, sec = await prfDe(desdeB64(w.id), desdeB64(w.salPrf));
    const kek = await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", sec), "AES-GCM", false, ["encrypt", "decrypt"]);
    const raw = await desenvolver(kek, w), k = await aLlave(raw); privado = await descifrar(k, bov.iv, bov.ct); llaveCruda = raw; llave = k;
  }
  async function quitarBio() { delete bov.envolturas.bio; bov.meta.bio = null; await guardarPrivado(); }

  // ── Íconos
  const IC = {
    portafolio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/></svg>',
    historial: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    supuestos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
    metodo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 7h6M8 11h6"/></svg>',
    candado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  };
  IC.mercado = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="8" height="10" rx="1.5"/><rect x="13" y="3" width="8" height="6" rx="1.5"/><rect x="13" y="11" width="8" height="10" rx="1.5"/><rect x="3" y="15" width="8" height="6" rx="1.5"/></svg>';
  IC.buscar = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
  IC.menu = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  IC.ajustes = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  IC.noticias = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 4h12v16H6a2 2 0 0 1-2-2V7"/><path d="M17 8h3v10a2 2 0 0 1-2 2"/><path d="M8 8h6M8 12h6M8 16h4"/></svg>';
  IC.perfil = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
  IC.huella = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 11v3a8 8 0 0 1-1.5 4.5"/><path d="M8 9.5a4 4 0 0 1 8 0V14a12 12 0 0 1-.8 4"/><path d="M5 12V9.5a7 7 0 0 1 12.5-4.3"/><path d="M19 9.5V14a15 15 0 0 1-.5 3.5"/><path d="M5 16a15 15 0 0 0 .5-2"/></svg>';
  IC.prime = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/><path d="M5 19h14"/></svg>';
  const NOMBRES = { mercado: "Mercado", portafolio: "Mi portafolio" };
  const PAGINAS = { ajustes: "Ajustes", perfil: "Perfil", supuestos: "Supuestos", metodo: "Cómo se calcula", historial: "Historial" };
  const INDICES = [["SPY", "S&P 500"], ["QQQ", "Nasdaq 100"], ["DIA", "Dow Jones"], ["IWM", "Russell 2000"], ["BINANCE:BTCUSDT", "Bitcoin"]];

  // ── Teclado numérico y pantallas de bienvenida, registro, bloqueo y tutorial
  const teclado = () => `<div class="teclado">${["1","2","3","4","5","6","7","8","9"].map((d) => `<button class="tecla" data-d="${d}">${d}</button>`).join("")}<button class="tecla tenue" data-d="borrar" aria-label="Borrar">⌫</button><button class="tecla" data-d="0">0</button><button class="tecla tenue" data-d="limpiar" aria-label="Limpiar">C</button></div>`;
  const marca = () => `<img src="iconos/prime-logo-exact.png?v=4" alt=""><h1 class="marca">HARLYNK <span>PRIME</span></h1><p class="por">by Harlynk Technologies</p>`;
  // Pantalla de código con puntos: llama alCompletar(código) al llegar a n dígitos.
  function pantallaPin({ titulo, ayuda = "", n = 4, extra = "", alCompletar }) {
    let v = "";
    $("#app").innerHTML = `<div class="bloqueo">${marca()}<p class="tenue" id="ins">${esc(titulo)}</p>${ayuda ? `<p class="tenue chico">${esc(ayuda)}</p>` : ""}
      <div class="puntos" aria-live="polite">${Array.from({ length: n }, () => "<span></span>").join("")}</div><div class="error" id="err"></div>${teclado()}${extra}</div>`;
    const pinta = () => $$(".puntos span").forEach((s, i) => s.classList.toggle("lleno", i < v.length));
    const ocupado = { v: false };
    $$(".tecla").forEach((t) => (t.onclick = async () => {
      if (ocupado.v) return; const d = t.dataset.d; $("#err").textContent = "";
      if (d === "borrar") v = v.slice(0, -1); else if (d === "limpiar") v = ""; else if (v.length < n) v += d;
      pinta();
      if (v.length === n) { ocupado.v = true; const c = v; const ok = await alCompletar(c); ocupado.v = false; if (ok === false) { v = ""; pinta(); } }
    }));
  }
  async function pintarBloqueo() {
    $(".nav")?.remove(); document.body.classList.remove("tuto");
    const b = await almacen.obtener("boveda");
    if (!b) { bov = null; return pintarRegistro({ paso: "inicio" }); }
    if (b.v !== 2) return pintarBloqueoV1();
    bov = b; metaPais = b.meta?.pais || null;
    const intentar = async (codigo) => {
      if (Date.now() < esperaHasta) { $("#err").textContent = T("espera", { s: Math.ceil((esperaHasta - Date.now()) / 1000) }); return false; }
      try { await abrirCon("pin", codigo); intentos = 0; entrar(); return true; }
      catch { intentos++; if (intentos >= 5) esperaHasta = Date.now() + 30000 * 2 ** (intentos - 5); $("#err").textContent = T("incorrecto"); return false; }
    };
    pantallaPin({ titulo: T("abrir"), n: b.meta.pinLen || 4, alCompletar: intentar,
      extra: `${b.meta.bio ? `<button class="btn prime" id="conBio">${T("conBio")}</button>` : ""}<button class="btn secundario" id="olvide">${T("olvide")}</button>` });
    $("#conBio") && ($("#conBio").onclick = async () => { try { await abrirConBio(); intentos = 0; entrar(); } catch { $("#err").textContent = ""; } });
    $("#olvide").onclick = pintarOlvide;
  }
  function pintarOlvide() {
    $("#app").innerHTML = `<div class="bloqueo onb">${marca()}<h2>${T("entrarClave")}</h2>
      <label for="oc">${T("correo")}</label><input id="oc" type="email" autocomplete="username" inputmode="email">
      <label for="ok2">${T("clave")}</label><input id="ok2" type="password" autocomplete="current-password">
      <div class="error" id="err"></div><button class="btn prime" id="entrarC">${T("seguir")}</button>
      <button class="btn secundario" id="atras">‹</button><button class="btn peligro" id="cero">${T("cero")}</button></div>`;
    $("#atras").onclick = pintarBloqueo;
    $("#cero").onclick = async () => { if (!confirm(T("ceroConf"))) return; await almacen.borrar("boveda"); bov = null; pintarBloqueo(); };
    $("#entrarC").onclick = async () => {
      $("#entrarC").disabled = true;
      try { await abrirCon("clave", secretoClave($("#oc").value, $("#ok2").value)); }
      catch { $("#entrarC").disabled = false; return ($("#err").textContent = T("errEntrar")); }
      nuevoPin(async (pin) => { await cambiarPin(pin); intentos = 0; entrar(); });
    };
  }
  // Pide un código de 4 dígitos dos veces y llama listo(pin).
  function nuevoPin(listo, titulo) {
    pantallaPin({ titulo: titulo || T("pin"), ayuda: T("pinAyuda"), alCompletar: async (p1) => {
      pantallaPin({ titulo: T("pin2"), alCompletar: async (p2) => {
        if (p1 !== p2) { nuevoPin(listo, titulo); $("#err").textContent = T("errPin2"); return false; }
        $("#ins").textContent = T("protegiendo"); await listo(p1); return true;
      } });
      return true;
    } });
  }
  // Registro: inicio → país → cuenta → código → cara/huella → tutorial. "migrar" = usuario de antes que ya tenía ajustes.
  function pintarRegistro(r) {
    const app = $("#app");
    if (r.paso === "inicio") {
      metaPais = metaPais || paisSugerido();
      app.innerHTML = `<div class="bloqueo onb portada">${marca()}<p class="lema">${T("bienvenida")}</p>
        <button class="btn prime" id="crear">${T("crear")}</button><p class="tenue chico">${T("local")}</p></div>`;
      $("#crear").onclick = () => pintarRegistro({ ...r, paso: "pais" });
      return;
    }
    if (r.paso === "pais") {
      const sel = r.pais || metaPais || paisSugerido();
      app.innerHTML = `<div class="bloqueo onb">${marca()}${r.migrar ? `<h2>${T("completar")}</h2><p class="tenue chico">${T("completarAyuda")}</p>` : ""}
        <h2>${T("pais")}</h2><p class="tenue chico">${T("paisAyuda")}</p>
        <select id="pais" aria-label="${T("pais")}">${PAISES.map((p) => `<option value="${p.c}" ${p.c === sel ? "selected" : ""}>${esc(idioma() === "en" ? p.en : p.es)} · ${p.moneda}</option>`).join("")}</select>
        <button class="btn prime" id="seguir">${T("seguir")}</button></div>`;
      $("#pais").onchange = () => { metaPais = $("#pais").value; if (privado) privado.pais = metaPais; pintarRegistro({ ...r, pais: metaPais }); };
      $("#seguir").onclick = () => { metaPais = $("#pais").value; pintarRegistro({ ...r, pais: metaPais, paso: "cuenta" }); };
      return;
    }
    if (r.paso === "cuenta") {
      app.innerHTML = `<div class="bloqueo onb">${marca()}<h2>${T("cuenta")}</h2>
        <label for="rc">${T("correo")}</label><input id="rc" type="email" autocomplete="username" inputmode="email" value="${esc(r.correo || "")}">
        <label for="rk">${T("clave")}</label><input id="rk" type="password" autocomplete="new-password"><p class="tenue chico izq">${T("claveAyuda")}</p>
        <label for="rk2">${T("clave2")}</label><input id="rk2" type="password" autocomplete="new-password">
        <label class="check"><input type="checkbox" id="acepto"><span>${T("acepto")}</span></label>
        <div class="error" id="err"></div><button class="btn prime" id="seguir">${T("seguir")}</button><button class="btn secundario" id="atras">‹</button></div>`;
      $("#atras").onclick = () => pintarRegistro({ ...r, paso: "pais" });
      $("#seguir").onclick = () => {
        const correo = $("#rc").value.trim(), clave = $("#rk").value, err = $("#err");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) return (err.textContent = T("errCorreo"));
        if (clave.length < 8 || !/[a-zA-Z]/.test(clave) || !/\d/.test(clave)) return (err.textContent = T("errClave"));
        if (clave !== $("#rk2").value) return (err.textContent = T("errClave2"));
        if (!$("#acepto").checked) return (err.textContent = T("errAcepto"));
        nuevoPin(async (pin) => {
          await crearCuenta({ correo, clave, pin, pais: r.pais });
          if (!privado.terminos) { privado.terminos = new Date().toISOString(); await guardarPrivado(); }
          (await bioDisponible()) ? pintarRegistro({ paso: "bio" }) : pintarTutorial(false);
        });
      };
      return;
    }
    if (r.paso === "bio") {
      app.innerHTML = `<div class="bloqueo onb">${marca()}<div class="bio-ic">${IC.huella}</div><h2>${T("bio")}</h2><p class="tenue chico">${T("bioAyuda")}</p>
        <div class="error" id="err"></div><button class="btn prime" id="si">${T("bioSi")}</button><button class="btn secundario" id="no">${T("bioNo")}</button></div>`;
      $("#no").onclick = () => pintarTutorial(false);
      $("#si").onclick = async () => {
        $("#si").disabled = true;
        try { await activarBio(); toast(T("bioListo")); pintarTutorial(false); }
        catch (e) { $("#si").disabled = false; if (e?.name === "NotAllowedError") return; $("#err").textContent = T("bioNoSoporta"); $("#si").classList.add("oculto"); $("#no").textContent = T("seguir"); }
      };
    }
  }
  // Usuarios de la versión anterior (código de 6+): abren como antes y completan su cuenta una sola vez.
  function pintarBloqueoV1() {
    $("#app").innerHTML = `<div class="bloqueo">${marca()}<p class="tenue">Escribe tu código para abrir.</p>
      <input id="cod" type="password" autocomplete="off" readonly aria-label="Código"><div class="error" id="err"></div>${teclado()}
      <button class="btn" id="abrir">Abrir</button><button class="btn peligro" id="empezar">Olvidé mi código: empezar de cero</button></div>`;
    $$(".tecla").forEach((t) => (t.onclick = () => { const c = $("#cod"); if (t.dataset.d === "borrar") c.value = c.value.slice(0, -1); else if (t.dataset.d === "limpiar") c.value = ""; else if (c.value.length < 64) c.value += t.dataset.d; $("#err").textContent = ""; }));
    $("#empezar").onclick = async () => { if (!confirm("Empezar de cero borra tus ajustes guardados en este teléfono. ¿Continuar?")) return; await almacen.borrar("boveda"); pintarBloqueo(); };
    $("#abrir").onclick = async () => {
      $("#abrir").disabled = true;
      try { await abrirBoveda($("#cod").value); pintarRegistro({ paso: "pais", migrar: true }); }
      catch { $("#err").textContent = "Código incorrecto."; $("#abrir").disabled = false; $("#cod").value = ""; }
    };
  }
  const TUTORIAL = {
    es: [["mercado", "Mercado", "El mapa de calor del S&P 500 muestra en segundos qué sube (verde) y qué baja (rojo). Arriba ves los índices principales y abajo las 10 empresas más grandes."],
      ["buscar", "Busca cualquier acción", "Toca la lupa y escribe el ticker o el nombre. Verás precio, rango del día, capitalización, P/E y dividendo."],
      ["metodo", "Valor justo e intrínseco", "Calculamos cuánto vale cada empresa con los mismos modelos que usan Morningstar, GuruFocus e InvestingPro. Verde: cotiza 10% o más por debajo de su valor. Amarillo: cerca. Rojo: 10% o más por encima."],
      ["noticias", "Noticias", "Cada día de bolsa: las 5 noticias que mueven el mercado y las 10 acciones que más suben y más bajan."],
      ["prime", "Harlynk Prime", "Con Prime tienes el Top 3 del mes, las alertas de Harvey (Shelby Ortiz Capital) y el valor justo ilimitado del S&P 500. El plan gratis incluye 3 valoraciones por mes."],
      ["portafolio", "Mi portafolio", "Tus acciones con su precio, valor justo e intrínseco lado a lado. Los valores se actualizan el día 20 de cada mes con los nuevos resultados."],
      ["candado", "Seguro y privado", "Tus datos quedan cifrados en este dispositivo. La app se bloquea sola a los 2 minutos; ábrela con tu código, tu cara o tu huella."]],
    en: [["mercado", "Market", "The S&P 500 heat map shows in seconds what's up (green) and down (red). At the top are the main indexes; below, the 10 largest companies."],
      ["buscar", "Search any stock", "Tap the magnifier and type a ticker or name. You'll see price, day range, market cap, P/E and dividend."],
      ["metodo", "Fair and intrinsic value", "We estimate what each company is worth with the same models Morningstar, GuruFocus and InvestingPro use. Green: trades 10%+ below its value. Yellow: close. Red: 10%+ above."],
      ["noticias", "News", "Every market day: the 5 stories moving the market and the 10 biggest gainers and losers."],
      ["prime", "Harlynk Prime", "Prime gives you the monthly Top 3, Harvey's alerts (Shelby Ortiz Capital) and unlimited fair values for the S&P 500. The free plan includes 3 valuations a month."],
      ["portafolio", "My portfolio", "Your stocks with price, fair value and intrinsic value side by side. Values update on the 20th of each month with new earnings."],
      ["candado", "Safe and private", "Your data stays encrypted on this phone. The app locks itself after 2 minutes; open it with your code, face or fingerprint."]],
  };
  function pintarTutorial(desdeMenu, i = 0) {
    const pasos = TUTORIAL[idioma()] || TUTORIAL.es, [ic, tit, txt] = pasos[i], ultimo = i === pasos.length - 1;
    document.body.classList.add("tuto");
    $("#app").innerHTML = `<div class="bloqueo onb tutorial"><button class="saltar" id="saltar">${T("omitir")}</button>
      <div class="tuto-ic">${IC[ic]}</div><h2>${esc(tit)}</h2><p class="tuto-txt">${esc(txt)}</p>
      <div class="pasos-t">${pasos.map((_, k) => `<span class="${k === i ? "act" : ""}"></span>`).join("")}</div>
      <button class="btn prime" id="sig">${ultimo ? T("empezar") : T("siguiente")}</button>${i ? '<button class="btn secundario" id="ant">‹</button>' : ""}</div>`;
    const fin = () => { document.body.classList.remove("tuto"); if (desdeMenu) { pintarNav(); volver(); } else { privado.tutorial = true; guardarPrivado(); entrar(); } };
    $("#saltar").onclick = fin; $("#sig").onclick = () => (ultimo ? fin() : pintarTutorial(desdeMenu, i + 1));
    $("#ant") && ($("#ant").onclick = () => pintarTutorial(desdeMenu, i - 1));
  }

  // ── Datos y cálculos
  const mercado = () => (privado.mkt && privado.mktDe === D.actualizado ? privado.mkt : { ...D.mercado });
  function accion(t) {
    const s = JSON.parse(JSON.stringify(D.acciones.find((x) => x.t === t)));
    const q = precioDe(t); if (q?.c) { s.price = q.c; s.enVivo = q; }
    Object.assign(s, privado.edits[t] || {});
    if (privado.edits[t]?.price != null) s.enVivo = null;
    return s;
  }
  // ── Precios en vivo (Finnhub, llave gratuita guardada cifrada en este teléfono)
  async function cargarVivos() {
    const k = privado?.finnhub; if (!k || !D) return;
    const lista = [...new Set([...D.acciones.map((a) => a.t), ...INDICES.map((i) => i[0]), ...top10().map((a) => a.t), ...(fichaDe ? [fichaDe] : [])])];
    const res = await Promise.all(lista.map((t) => cotizar(t).then((q) => [t, q]).catch((e) => [t, { error: e }])));
    let ok = 0;
    for (const [t, q] of res) if (q && typeof q.c === "number" && q.c > 0) { vivos[t] = q; ok++; }
    privado.vivoError = ok ? null : "No se pudieron obtener precios en vivo. Revisa tu llave de Finnhub.";
    if (ok) horaVivo = new Date();
    if (llave && !document.hidden && !menuAbierto && (["mercado", "portafolio"].includes(vista) || detalleDe || fichaDe) && !document.activeElement?.matches("input")) { const y = scrollY; pintar(); scrollTo(0, y); }
  }
  const api = (ruta, q) => fetch(`https://finnhub.io/api/v1/${ruta}?${new URLSearchParams({ ...q, token: privado.finnhub })}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
  const cotizar = (t) => api("quote", { symbol: t });
  // Empresas con dos clases de acciones en el S&P 500: Finnhub da el total de acciones de la empresa en ambas,
  // así que se muestra solo una clase para no contar la empresa dos veces.
  const DUPLICADAS = new Set(["GOOG", "FOX", "NWS"]);
  const top10 = () => (M ? M.acciones.filter((a) => a.mc && !DUPLICADAS.has(a.t)).sort((a, b) => b.mc - a.mc).slice(0, 10) : []);
  const precioDe = (t) => vivos[t] || (M && (M.acciones.find((a) => a.t === t) || M.indices?.find((a) => a.t === t))) || null;
  function iniciarVivos() { clearInterval(relojVivo); if (!privado?.finnhub) return; cargarVivos(); relojVivo = setInterval(() => !document.hidden && llave && cargarVivos(), 60000); }
  const calc = (s) => summarize(s, mercado(), privado.excl);
  function veredicto(fv, p) {
    if (fv == null) return ["Sin datos suficientes", ""];
    const d = (fv - p) / fv;
    if (d >= 0.4) return ["Muy infravalorada", "sube"]; if (d >= 0.2) return ["Infravalorada", "sube"];
    if (d >= 0) return ["Cerca del valor justo", ""]; return ["Sobrevalorada", "baja"];
  }
  function toast(t) { const e = document.createElement("div"); e.className = "toast"; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 2200); }

  // ── Estructura
  function entrar() {
    if (privado.edits && privado.verDatos !== D.actualizado) { privado.edits = {}; privado.verDatos = D.actualizado; guardarPrivado(); }
    vista = "mercado"; detalleDe = null; fichaDe = null; pila = []; pintarNav(); pintar(); iniciarVivos();
  }
  function pintarNav() {
    $(".nav")?.remove(); const n = document.createElement("nav"); n.className = "nav";
    n.innerHTML = '<div class="nav-marca"><img src="iconos/prime-logo-exact.png?v=4" alt=""><b>HARLYNK <i>PRIME</i></b></div>' + ["mercado", "noticias", "prime", "portafolio"].map((v) => `<button data-v="${v}">${IC[v]}${T("nav_" + v)}</button>`).join("");
    document.body.appendChild(n); $$("button", n).forEach((b) => (b.onclick = () => { vista = b.dataset.v; detalleDe = null; fichaDe = null; pila = []; pintar(); }));
  }
  const cabeza = (t, sub) => `${pila.length ? '<button class="volver" id="volver">‹ Volver</button>' : ""}<div class="cabeza"><div><h1>${t}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div>
    <div class="acciones-cab"><button class="icono-btn" id="bBuscar" aria-label="Buscar acciones">${IC.buscar}</button><button class="icono-btn" id="bMenu" aria-label="Menú">${IC.menu}</button></div></div>`;
  // Navegación: ir() guarda dónde estabas para que "Volver" regrese ahí.
  function ir(estado) { pila.push({ vista, detalleDe, fichaDe }); Object.assign({}, estado); vista = estado.vista ?? vista; detalleDe = estado.detalleDe ?? null; fichaDe = estado.fichaDe ?? null; pintar(); }
  function volver() { const e = pila.pop(); if (!e) return; vista = e.vista; detalleDe = e.detalleDe; fichaDe = e.fichaDe; pintar(); }
  function pintar() {
    cerrarMenu();
    $$(".nav button").forEach((b) => b.classList.toggle("activo", b.dataset.v === vista && !detalleDe && !fichaDe));
    if (fichaDe) pintarFicha(fichaDe);
    else if (detalleDe) pintarDetalle(detalleDe);
    else ({ mercado: pintarMercado, noticias: pintarNoticias, prime: pintarPrime, portafolio: pintarPortafolio, buscar: pintarBuscar, historial: pintarHistorial, supuestos: pintarSupuestos, metodo: pintarMetodo, ajustes: pintarAjustes, perfil: pintarPerfil })[vista]();
    enlazarCabeza();
    if (vista !== "buscar") window.scrollTo(0, 0);
  }
  function enlazarCabeza() {
    $("#volver") && ($("#volver").onclick = volver);
    $("#bBuscar") && ($("#bBuscar").onclick = () => (vista !== "buscar" || fichaDe || detalleDe) && ir({ vista: "buscar" }));
    $("#bMenu") && ($("#bMenu").onclick = abrirMenu);
  }
  function abrirMenu() {
    menuAbierto = true; const f = document.createElement("div"); f.className = "velo"; f.id = "velo";
    f.innerHTML = `<div class="menu" role="menu">${Object.entries({ ajustes: IC.ajustes, perfil: IC.perfil, supuestos: IC.supuestos, metodo: IC.metodo, historial: IC.historial, tutorial: IC.prime }).map(([v, ic]) => `<button role="menuitem" data-v="${v}">${ic}<span>${T("m_" + v)}</span></button>`).join("")}
      <button role="menuitem" data-v="bloquear">${IC.candado}<span>${T("m_bloquear")}</span></button>
      <button role="menuitem" data-v="salir">${IC.perfil}<span>${T("m_salir")}</span></button></div>`;
    document.body.appendChild(f);
    f.onclick = (e) => { const b = e.target.closest("button"); if (!b) return cerrarMenu(); if (b.dataset.v === "bloquear") { cerrarMenu(); return bloquear(); } cerrarMenu();
      if (b.dataset.v === "salir") return window.HarlynkAcceso?.salir();
      if (b.dataset.v === "tutorial") { pila.push({ vista, detalleDe, fichaDe }); $(".nav")?.remove(); return pintarTutorial(true); }
      ir({ vista: b.dataset.v }); };
  }
  function cerrarMenu() { menuAbierto = false; $("#velo")?.remove(); }

  // ── Mercado
  const colorCambio = (dp) => { const x = Math.max(-3, Math.min(3, dp || 0)) / 3, a = [65, 69, 84], r = x < 0 ? [246, 53, 56] : [48, 204, 90], k = Math.abs(x);
    return `rgb(${a.map((v, i) => Math.round(v + (r[i] - v) * k)).join(",")})`; };
  const pctDia = (dp) => (dp == null ? "" : (dp >= 0 ? "+" : "") + dp.toFixed(2) + "%");
  function squarify(items, x, y, w, h) {
    const tot = items.reduce((a, i) => a + i.v, 0); if (!tot || w <= 0 || h <= 0) return [];
    const k = (w * h) / tot, nodos = items.map((i) => ({ ...i, a: i.v * k })), out = [];
    const peor = (fila, lado) => { const s = fila.reduce((a, r) => a + r.a, 0), mx = Math.max(...fila.map((r) => r.a)), mn = Math.min(...fila.map((r) => r.a)); return Math.max((lado * lado * mx) / (s * s), (s * s) / (lado * lado * mn)); };
    const colocar = (fila) => { const s = fila.reduce((a, r) => a + r.a, 0);
      if (w >= h) { const cw = s / h; let cy = y; for (const r of fila) { const rh = r.a / cw; out.push({ ...r, x, y: cy, w: cw, h: rh }); cy += rh; } x += cw; w -= cw; }
      else { const rh = s / w; let cx = x; for (const r of fila) { const rw = r.a / rh; out.push({ ...r, x: cx, y, w: rw, h: rh }); cx += rw; } y += rh; h -= rh; } };
    let fila = [], resto = nodos.slice();
    while (resto.length) { const lado = Math.min(w, h), n = resto[0]; if (!fila.length || peor([...fila, n], lado) <= peor(fila, lado)) { fila.push(n); resto.shift(); } else { colocar(fila); fila = []; } }
    if (fila.length) colocar(fila);
    return out;
  }
  function dibujarMapa() {
    const caja = $("#mapa"); if (!caja || !M) return;
    const W = caja.clientWidth, H = caja.clientHeight, porSector = {};
    for (const a of M.acciones) if (a.mc && !DUPLICADAS.has(a.t)) { const p = precioDe(a.t); (porSector[a.s] = porSector[a.s] || []).push({ t: a.t, v: a.mc, dp: p?.dp ?? a.dp }); }
    const sectores = Object.entries(porSector).map(([s, xs]) => ({ s, xs: xs.sort((a, b) => b.v - a.v), v: xs.reduce((a, b) => a + b.v, 0) })).sort((a, b) => b.v - a.v);
    let html = "";
    for (const sec of squarify(sectores, 0, 0, W, H)) {
      const cab = sec.h > 44 && sec.w > 60 ? 15 : 0;
      if (cab) html += `<div class="sec" style="left:${sec.x}px;top:${sec.y}px;width:${sec.w}px">${esc(sec.s)}</div>`;
      for (const c of squarify(sec.xs, sec.x, sec.y + cab, sec.w, sec.h - cab)) {
        const fs = Math.max(9, Math.min(22, Math.min(c.w / 3.4, c.h / 2.4)));
        const txt = c.w >= 24 && c.h >= 15 ? `<b style="font-size:${fs}px">${esc(c.t)}</b>${c.h >= 34 && c.w >= 36 ? `<small>${pctDia(c.dp)}</small>` : ""}` : "";
        html += `<button class="celda" data-t="${esc(c.t)}" aria-label="${esc(c.t)} ${pctDia(c.dp)}" style="left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px;background:${colorCambio(c.dp)}">${txt}</button>`;
      }
    }
    caja.innerHTML = html;
    caja.onclick = (e) => { const b = e.target.closest(".celda"); if (b) ir({ fichaDe: b.dataset.t }); };
  }
  // Instalar la app: se ofrece solo con la sesión iniciada, dentro de la app.
  let promptInstalar = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); promptInstalar = e; });
  const esInstalada = () => navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  function tarjetaInstalar() {
    if (esInstalada() || privado.ocultarInstalar) return "";
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), movil = ios || /Android/.test(navigator.userAgent);
    const como = promptInstalar ? "Tócala y queda en tu pantalla de inicio, con su ícono, como cualquier app."
      : ios ? "En Safari, toca Compartir (el cuadro con la flecha) y luego “Agregar a pantalla de inicio”."
      : movil ? "En Chrome, abre el menú (⋮) y elige “Instalar app” o “Agregar a pantalla de inicio”."
      : "En Chrome o Edge, usa el ícono de instalar al final de la barra de direcciones.";
    return `<div class="tarjeta instalar"><img src="iconos/prime-logo-exact.png?v=4" alt=""><div><b>Instala Harlynk Prime ${movil ? "en tu teléfono" : "en tu computador"}</b><p class="tenue">${como}</p>
      <div class="botones-i">${promptInstalar ? '<button class="btn prime" id="instalar">Instalar</button>' : ""}<button class="btn secundario" id="noInstalar">Ahora no</button></div></div></div>`;
  }
  function enlazarInstalar() {
    $("#instalar") && ($("#instalar").onclick = async () => { const p = promptInstalar; promptInstalar = null; p.prompt(); await p.userChoice.catch(() => {}); pintar(); });
    $("#noInstalar") && ($("#noInstalar").onclick = async () => { privado.ocultarInstalar = true; await guardarPrivado(); $(".instalar")?.remove(); });
  }
  function pintarMercado() {
    const hora = M ? new Date(M.hora).toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" }) + " · " + new Date(M.hora).toLocaleDateString("es", { day: "numeric", month: "short" }) : null;
    const saludo = privado.nombre ? `Hola, ${esc(privado.nombre)}` : "Bolsa de EE. UU.";
    $("#app").innerHTML = cabeza(T("nav_mercado"), horaVivo ? `${saludo} · <span class="punto"></span>en vivo ${horaVivo.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" })}` : saludo) + `
      <div class="indices">${INDICES.map(([t, n]) => { const q = precioDe(t); return `<div class="indice"><span class="tenue">${esc(n)}</span><b class="${q ? (q.dp >= 0 ? "sube" : "baja") : ""}">${q ? pctDia(q.dp) : "—"}</b><small class="tenue num">${q ? (t.includes(":") ? "" : t + " ") + dinero(q.c) : "cargando…"}</small></div>`; }).join("")}</div>
      <div class="contenedor">${tarjetaInstalar()}
      <div class="titulo-sec"><h2>Mapa del S&P 500</h2><span class="tenue">${hora ? "Foto " + hora : ""}</span></div>
      ${M ? '<div id="mapa" class="mapa"></div><div class="escala"><span>−3%</span><i></i><span>+3%</span></div>' : '<div class="tarjeta tenue">El mapa aparece en cuanto se active la foto automática del mercado en GitHub.</div>'}
      <div class="titulo-sec"><h2>Las 10 más grandes</h2><span class="tenue">S&P 500</span></div>
      <div class="lista">${top10().map((a, i) => { const p = precioDe(a.t); return `<button class="fila" data-t="${esc(a.t)}"><span class="rk">${i + 1}</span><div><div class="tk">${esc(a.t)}</div><div class="nm">${esc(a.n)}</div></div><div class="c"><b>${dinero(p?.c)}</b><small class="${(p?.dp ?? 0) >= 0 ? "sube" : "baja"}">${pctDia(p?.dp)}</small></div></button>`; }).join("") || '<div class="fila tenue">Disponible con la foto del mercado.</div>'}</div>
      <p class="leyenda">Los índices se siguen a través de sus fondos (SPY, QQQ, DIA, IWM), que se mueven casi igual que el índice. Toca cualquier acción para ver su ficha.</p></div>`;
    dibujarMapa(); enlazarInstalar();
    $$(".fila[data-t]").forEach((b) => (b.onclick = () => ir({ fichaDe: b.dataset.t })));
  }

  // ── Noticias: top 5 del día (lo escribe Claude de lunes a viernes) + 10 que más suben y bajan
  const cargarNoticias = () => fetch("noticias.json?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((n) => { if (n) N = n; }).catch(() => {});
  function pintarNoticias() {
    const lista = (N?.noticias || []).slice(0, 5);
    const mov = M ? M.acciones.filter((a) => a.c && a.dp != null && !DUPLICADAS.has(a.t)) : [];
    const orden = mov.slice().sort((a, b) => (ladoMov === "sube" ? b.dp - a.dp : a.dp - b.dp)).slice(0, 10);
    const hora = M ? new Date(M.hora).toLocaleString("es", { weekday: "short", hour: "numeric", minute: "2-digit" }) : "";
    $("#app").innerHTML = cabeza(T("nav_noticias"), N?.fecha ? `Edición del ${fechaLarga(N.fecha)}` : "Lo más importante del día") + `<div class="contenedor">
      <div class="titulo-sec"><h2>Top 5 del día</h2><span class="tenue">${N?.hora ? esc(N.hora) : ""}</span></div>
      ${lista.length ? lista.map((x, i) => `<article class="nota-card"><div class="num-nota">${i + 1}</div><div>
          <h3 class="tit-nota">${esc(x.titulo)}</h3><p class="res-nota">${esc(x.resumen)}</p>
          <div class="pie-nota">${(x.tickers || []).map((t) => `<button class="chip-t" data-t="${esc(t)}">${esc(t)}</button>`).join("")}
          ${x.url && /^https:\/\//.test(x.url) ? `<a class="fuente" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.fuente || "Fuente")} ↗</a>` : `<span class="fuente">${esc(x.fuente || "")}</span>`}</div></div></article>`).join("")
        : `<div class="tarjeta tenue">${esc(N?.aviso || "La primera edición sale el próximo día hábil por la mañana.")}</div>`}
      ${N?.agenda?.length ? `<div class="tarjeta"><div class="etiqueta">Hoy en la agenda</div>${N.agenda.map((a) => `<p style="margin:8px 0 0">${esc(a)}</p>`).join("")}</div>` : ""}
      <div class="titulo-sec"><h2>Movimientos del día</h2><span class="tenue">S&P 500 · ${esc(hora)}</span></div>
      <div class="segmento"><button data-l="sube" class="${ladoMov === "sube" ? "activo" : ""}">Más suben</button><button data-l="baja" class="${ladoMov === "baja" ? "activo" : ""}">Más bajan</button></div>
      <div class="lista">${orden.map((a, i) => `<button class="fila" data-t="${esc(a.t)}"><span class="rk">${i + 1}</span><div><div class="tk">${esc(a.t)}</div><div class="nm">${esc(a.n)}</div></div><div class="c"><b>${dinero(a.c)}</b><small class="${a.dp >= 0 ? "sube" : "baja"}">${pctDia(a.dp)}</small></div></button>`).join("") || '<div class="fila tenue">Disponible con la foto del mercado.</div>'}</div>
      <p class="leyenda">Las noticias las selecciono y resumo cada mañana de lunes a viernes; toca la fuente para leer la nota completa. Los movimientos salen de la foto del S&P 500, que se actualiza cada 15 minutos con la bolsa abierta.</p></div>`;
    $$(".segmento button").forEach((b) => (b.onclick = () => { ladoMov = b.dataset.l; const y = scrollY; pintarNoticias(); enlazarCabeza(); scrollTo(0, y); }));
    $$(".fila[data-t], .chip-t").forEach((b) => (b.onclick = () => ir({ fichaDe: b.dataset.t })));
  }

  // ── Buscador (todas las acciones de EE. UU.)
  async function cargarSimbolos() {
    if (SIMS) return SIMS;
    try { SIMS = await fetch("simbolos.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())); }
    catch { SIMS = [...new Map([...(M?.acciones || []).map((a) => [a.t, [a.t, a.n]]), ...D.acciones.map((a) => [a.t, [a.t, a.n]])]).values()]; }
    return SIMS;
  }
  function pintarBuscar() {
    $("#app").innerHTML = cabeza("Buscar", "Todas las acciones de EE. UU.") + `<div class="contenedor"><input id="q" class="buscador" type="search" placeholder="Ticker o nombre (ej. AAPL, Nvidia)" autocomplete="off" autocapitalize="characters" spellcheck="false"><div id="res" class="lista"></div></div>`;
    const q = $("#q"), res = $("#res");
    const mostrar = async () => {
      const t = q.value.trim().toUpperCase(); if (!t) { res.innerHTML = '<div class="fila tenue">Escribe para buscar.</div>'; return; }
      const sims = await cargarSimbolos(), tn = t.toLowerCase();
      const exactos = sims.filter(([s]) => s === t), pref = sims.filter(([s]) => s !== t && s.startsWith(t)), nom = sims.filter(([s, n]) => !s.startsWith(t) && n.toLowerCase().includes(tn));
      const r = [...exactos, ...pref.sort((a, b) => a[0].length - b[0].length), ...nom].slice(0, 40);
      res.innerHTML = r.map(([s, n]) => `<button class="fila" data-t="${esc(s)}"><div><div class="tk">${esc(s)}</div><div class="nm">${esc(n)}</div></div>${D.acciones.some((a) => a.t === s) ? '<span class="chip">En tu portafolio</span>' : ""}</button>`).join("") || '<div class="fila tenue">Sin resultados.</div>';
    };
    q.oninput = mostrar; res.onclick = (e) => { const b = e.target.closest(".fila[data-t]"); if (b) ir({ fichaDe: b.dataset.t }); };
    mostrar(); setTimeout(() => q.focus(), 50);
  }

  // ── Ficha de cualquier acción
  async function cargarFicha(t) {
    if (!privado.finnhub) return;
    const f = (fichas[t] = fichas[t] || {});
    const [q, p, m] = await Promise.all([cotizar(t).catch(() => null), f.p ? f.p : api("stock/profile2", { symbol: t }).catch(() => null), f.m ? f.m : api("stock/metric", { symbol: t, metric: "all" }).catch(() => null)]);
    if (q?.c) vivos[t] = q; if (p) f.p = p; if (m) f.m = m; f.listo = true;
    if (fichaDe === t && !menuAbierto) { const y = scrollY; pintarFicha(t); scrollTo(0, y); }
  }
  function pintarFicha(t) {
    if (!F) { cargarFund().then(() => fichaDe === t && !menuAbierto && pintarFicha(t)); }
    const f = (fichas[t] = fichas[t] || {}); fichaDesdeFoto(t, f);
    const q = precioDe(t), p = f.p || {}, m = f.m?.metric || {}, base = M?.acciones.find((a) => a.t === t), enPort = D.acciones.find((a) => a.t === t);
    const nombre = p.name || base?.n || enPort?.n || (SIMS || []).find((x) => x[0] === t)?.[1] || t;
    const dato = (l, v) => `<div><span class="etiqueta">${l}</span><b class="num">${v ?? "—"}</b></div>`;
    const mc = p.marketCapitalization || m.marketCapitalization, mcTxt = mc ? (mc >= 1e6 ? "$" + (mc / 1e6).toFixed(2) + " billones" : mc >= 1e3 ? "$" + (mc / 1e3).toFixed(1) + " mil millones" : "$" + mc.toFixed(0) + " millones") : null;
    const pe = m.peTTM ?? m.peBasicExclExtraTTM ?? m.peNormalizedAnnual;
    $("#app").innerHTML = cabeza(esc(nombre), `${esc(t)}${p.exchange ? " · " + esc(p.exchange) : ""}${p.finnhubIndustry || base?.s ? " · " + esc(p.finnhubIndustry || base.s) : ""}`) + `<div class="contenedor">
      <div class="precio-grande"><b class="num">${dinero(q?.c)}</b><span class="${(q?.dp ?? 0) >= 0 ? "sube" : "baja"} num">${q?.d != null ? (q.d >= 0 ? "+" : "") + q.d.toFixed(2) + " " : ""}${pctDia(q?.dp)} hoy</span></div>
      ${bloqueValor(t, f, q, enPort)}
      <div class="tarjeta"><div class="datos">${dato("Apertura", q?.o ? dinero(q.o) : null)}${dato("Cierre anterior", q?.pc ? dinero(q.pc) : null)}${dato("Máximo del día", q?.h ? dinero(q.h) : null)}${dato("Mínimo del día", q?.l ? dinero(q.l) : null)}
        ${dato("Máximo 52 semanas", m["52WeekHigh"] ? dinero(m["52WeekHigh"]) : null)}${dato("Mínimo 52 semanas", m["52WeekLow"] ? dinero(m["52WeekLow"]) : null)}${dato("Capitalización", mcTxt)}${dato("P/E (12 meses)", pe ? pe.toFixed(1) + "×" : null)}
        ${dato("Beta", m.beta ? m.beta.toFixed(2) : null)}${dato("Dividendo anual", m.dividendYieldIndicatedAnnual ? m.dividendYieldIndicatedAnnual.toFixed(2) + "%" : "—")}</div></div>
      <p class="tenue">${f.listo ? (f.foto ? `Datos de Finnhub · precio de las ${M ? new Date(M.hora).toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" }) : ""} · cifras al cierre de ${F?.actualizado ? new Date(F.actualizado).toLocaleDateString("es", { day: "numeric", month: "short" }) : ""}` : "Datos de Finnhub en vivo.") : M?.acciones.some((a) => a.t === t) || privado.finnhub ? "Cargando datos…" : "Por ahora los datos completos están disponibles para las 500 empresas del S&amp;P 500."}</p></div>`;
    enlazarCabeza();
    $("#verValor") && ($("#verValor").onclick = () => { pila.push({ vista, detalleDe, fichaDe }); fichaDe = null; detalleDe = t; pintar(); });
    $("#usarCupo") && ($("#usarCupo").onclick = async () => { const c = cupo(); if (!c.tickers.includes(t) && c.tickers.length < LIMITE_GRATIS) c.tickers.push(t); privado.cupo = c; await guardarPrivado(); const y = scrollY; pintarFicha(t); scrollTo(0, y); });
    $("#irPrime") && ($("#irPrime").onclick = () => ir({ vista: "prime" }));
    if (privado.finnhub && !f.listo && !f.cargando) { f.cargando = true; fichas[t] = f; cargarFicha(t).finally(() => (f.cargando = false)); }
  }

  // ── Prime: membresía, cupo gratis y valoración automática del S&P 500
  // Plan gratis: 3 acciones distintas por mes (volver a ver una ya abierta no gasta cupo). Prime: ilimitado.
  // Mientras no haya pagos conectados, Prime se activa en modo de prueba solo en este teléfono.
  const LIMITE_GRATIS = 3;
  const esPrime = () => !!privado?.prime;
  const mesActual = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
  const nombreMes = () => new Date().toLocaleDateString("es", { month: "long" });
  const cupo = () => (privado.cupo?.mes === mesActual() ? privado.cupo : { mes: mesActual(), tickers: [] });
  const quedan = () => Math.max(0, LIMITE_GRATIS - cupo().tickers.length);
  const enSP500 = (t) => !!M?.acciones.some((a) => a.t === t);
  const puedeVer = (t) => esPrime() || cupo().tickers.includes(t);
  const cargarFund = () => (F ? Promise.resolve(F) : fetch("fundamentales.json?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((x) => (F = x?.acciones ? x : { acciones: {} })).catch(() => null));
  // Sin llave propia: usa la foto automática (precio cada 15 min y cifras de cada empresa al cierre).
  function fichaDesdeFoto(t, f) {
    const x = F?.acciones?.[t]; if (!x || f.m) return;
    const { series, sh, ...metric } = x, base = M?.acciones.find((a) => a.t === t);
    f.m = { metric, series: { annual: series || {} } }; f.p = { name: base?.n, shareOutstanding: sh, marketCapitalization: metric.marketCapitalization, finnhubIndustry: base?.s }; f.listo = true; f.foto = true;
  }
  const cargarPrime = () => fetch("prime.json?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((p) => { if (p) P = p; }).catch(() => {});
  const medianaSerie = (serie) => { const v = (serie || []).slice(0, 5).map((x) => x.v).filter((x) => x > 0 && isFinite(x)).sort((a, b) => a - b); if (v.length < 3) return null; const k = v.length >> 1; return +(v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2).toFixed(2); };
  // Arma los datos del motor con las cifras reales de Finnhub. Lo que Finnhub no trae (competidores, EPS estimado) se marca "no aplica".
  function datosAuto(t, f, q) {
    const m = f.m?.metric || {}, an = f.m?.series?.annual || {}, p = f.p || {}, precio = q?.c;
    const sh = p.shareOutstanding ? p.shareOutstanding / 1000 : null; if (!precio || !sh) return null;
    const eps = m.epsTTM ?? m.epsExclExtraItemsTTM ?? m.epsBasicExclExtraItemsTTM ?? null;
    const fcfAcc = m.pfcfShareTTM > 0 ? precio / m.pfcfShareTTM : m.pfcfShareTTM < 0 ? precio / m.pfcfShareTTM : null;
    const g5 = m.epsGrowth5Y ?? null, g3 = m.epsGrowth3Y ?? g5;
    return { t, n: p.name || t, price: precio, shares: sh, rev: m.revenuePerShareTTM != null ? m.revenuePerShareTTM * sh : 0, epsN: eps, epsFwd: null,
      fcf: fcfAcc != null ? fcfAcc * sh : 0, ebitda: null, cash: 0, debt: 0,
      bvps: m.bookValuePerShareQuarterly ?? m.bookValuePerShareAnnual ?? null, tbvps: m.tangibleBookValuePerShareQuarterly ?? m.tangibleBookValuePerShareAnnual ?? 0,
      beta: m.beta ?? 1, div: m.dividendPerShareTTM ?? m.dividendPerShareAnnual ?? m.dividendIndicatedAnnual ?? 0, roe: m.roeTTM ?? 0, roic: m.roiTTM ?? m.roeTTM ?? 0,
      epsG3: g3, gHist: g5, mPE: medianaSerie(an.pe), mPS: medianaSerie(an.ps), mPB: medianaSerie(an.pb), mPFCF: medianaSerie(an.pfcf), peers: [] };
  }
  function bloqueValor(t, f, q, enPort) {
    if (enPort) return '<button class="btn" id="verValor">Ver valor justo e intrínseco</button>';
    if (!enSP500(t)) return '<div class="aviso-caja">El valor justo e intrínseco se calcula para las 500 empresas del S&amp;P 500.</div>';
    if (!puedeVer(t)) return quedan() > 0
      ? `<button class="btn" id="usarCupo">Ver valor justo e intrínseco</button><p class="tenue cupo">Plan gratis: usa 1 de tus ${LIMITE_GRATIS} valoraciones de ${nombreMes()}. Te quedan ${quedan()}.</p>`
      : `<div class="tarjeta prime-candado">${IC.candado}<div><b>Ya usaste tus ${LIMITE_GRATIS} valoraciones de ${nombreMes()}</b><p class="tenue">Con Prime ves el valor justo e intrínseco de todo el S&amp;P 500, sin límite.</p></div></div><button class="btn prime" id="irPrime">Conoce Harlynk Prime</button>`;
    if (!f.listo || !q?.c) return '<div class="tarjeta tenue">Calculando el valor justo…</div>';
    const s = datosAuto(t, f, q); if (!s || !(s.epsN > 0 || s.fcf > 0)) return '<div class="aviso-caja">Finnhub no tiene suficientes datos de esta empresa para calcular su valor (por ejemplo, ganancias negativas).</div>';
    const r = calc(s), [v, c] = veredicto(r.fv, s.price), aplican = r.ms.filter((x) => x.used).length;
    return `<h2>Valor justo e intrínseco</h2><span class="chip ${c}">${v}${r.fv ? " · " + pct(r.fv / s.price - 1) : ""}</span>
      <div class="cifras"><div class="p"><span class="etiqueta">Precio</span><b>${dinero(s.price)}</b></div><div class="j ${tono(r.fv, s.price)}"><span class="etiqueta">Valor justo</span><b>${dinero(r.fv)}</b><small>${r.fv == null ? "" : pct(r.fv / s.price - 1)}</small></div><div class="i ${tono(r.vi, s.price)}"><span class="etiqueta">Intrínseco</span><b>${dinero(r.vi)}</b><small>${r.vi == null ? "" : pct(r.vi / s.price - 1)}</small></div></div>
      <div class="lista">${r.ms.map((m) => `<div class="modelo"><div class="n">${esc(m.name)}</div><div class="v">${m.val == null ? '<span class="tenue">No aplica</span>' : m.out ? `<span class="tachado">${dinero(m.val)}</span>` : dinero(m.val)}</div><div class="f">${esc(m.note)}${m.out ? " · Excluido por extremo" : ""}</div></div>`).join("")}</div>
      <p class="tenue">Valoración automática con datos de Finnhub: ${aplican} de ${r.ms.length} modelos aplican. No incluye competidores ni estimados de analistas, que sí tienen las acciones de tu portafolio. ${esPrime() ? "" : `Te quedan ${quedan()} de ${LIMITE_GRATIS} este mes.`}</p>`;
  }
  function tarjetaTop(x, i) {
    const enPort = D.acciones.find((a) => a.t === x.t), s = enPort ? accion(x.t) : null, r = s ? calc(s) : null;
    const precio = s?.price ?? precioDe(x.t)?.c, fv = x.valorJusto ?? r?.fv;
    return `<button class="top3" data-t="${esc(x.t)}"><span class="rango">${i + 1}</span><div class="cuerpo"><div class="tk">${esc(x.t)} <span class="nm">${esc(x.n || enPort?.n || "")}</span></div>
      ${x.tesis ? `<p class="tesis">${esc(x.tesis)}</p>` : ""}<div class="cifras-top"><span>Precio <b>${dinero(precio)}</b></span><span>Valor justo <b class="${tono(fv, precio)}">${dinero(fv)}</b></span>${fv && precio ? `<span class="${fv >= precio ? "sube" : "baja"}"><b>${pct(fv / precio - 1)}</b> potencial</span>` : ""}</div></div></button>`;
  }
  function pintarPrime() {
    const mes = nombreMes(), beneficios = [["Top 3 del mes", "Las tres acciones con mayor potencial según el valor justo, elegidas por el equipo de Harvey."], ["Alertas de Harvey", "Avisos de inversión de Harvey Shelby Ortiz, gestor del fondo Shelby Ortiz Capital."], ["Valor justo ilimitado", "Valor justo e intrínseco de las 500 empresas del S&P 500, sin límite."], ["Plan gratis", `${LIMITE_GRATIS} valoraciones por mes. Te quedan ${quedan()} en ${mes}.`]];
    if (!esPrime()) {
      $("#app").innerHTML = cabeza("Prime", "La membresía de Harlynk Prime") + `<div class="contenedor">
        <div class="prime-hero"><img src="iconos/prime-logo-exact.png?v=4" alt=""><h2 class="marca-p">HARLYNK <span>PRIME</span></h2><p>Investigación de nivel profesional para inversionistas serios.</p></div>
        <div class="lista">${beneficios.map(([b, d], i) => `<div class="beneficio">${i < 3 ? IC.prime : IC.candado}<div><b>${esc(b)}</b><p class="tenue">${esc(d)}</p></div></div>`).join("")}</div>
        <div class="tarjeta precio-prime"><span class="etiqueta">Precio</span><b>[PRECIO] / mes</b></div>
        <button class="btn prime" id="activarPrime">Activar Prime (modo de prueba)</button>
        <p class="tenue">Los pagos aún no están conectados: este botón activa Prime solo en este teléfono para probarlo.</p></div>`;
      $("#activarPrime").onclick = async () => { privado.prime = true; await guardarPrivado(); toast("Prime activado"); pintar(); };
      return;
    }
    const publicado = P?.top3?.length ? P.top3.slice(0, 3) : null;
    const auto = D.acciones.map((b) => { const s = accion(b.t), r = calc(s); return { t: s.t, n: s.n, d: r.fv ? r.fv / s.price - 1 : -9 }; }).filter((x) => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 3);
    const alertas = (P?.alertas || []).slice().sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    $("#app").innerHTML = cabeza("Prime", `<span class="insignia">${IC.prime}Miembro Prime</span>`) + `<div class="contenedor">
      <div class="titulo-sec"><h2>Top 3 de ${publicado && P.mes ? esc(new Date(P.mes + "-15").toLocaleDateString("es", { month: "long" })) : mes}</h2><span class="tenue">Mayor potencial</span></div>
      ${publicado ? "" : '<p class="tenue">Ranking automático por valor justo mientras Harvey publica el top 3 del mes.</p>'}
      <div class="lista">${(publicado || auto).map(tarjetaTop).join("") || '<div class="alerta tenue">Ninguna acción del portafolio está hoy por debajo de su valor justo.</div>'}</div>
      <div class="titulo-sec"><h2>Alertas de Harvey</h2><span class="tenue">Shelby Ortiz Capital</span></div>
      <div class="lista">${alertas.length ? alertas.map((x) => `<div class="alerta"><div class="fecha-a">${fechaLarga(x.fecha)}${x.t ? ` · <b>${esc(x.t)}</b>` : ""}</div><h3>${esc(x.titulo)}</h3><p>${esc(x.texto)}</p></div>`).join("") : '<div class="alerta tenue">Aún no hay alertas. Cuando Harvey publique una, aparecerá aquí.</div>'}</div>
      <div class="titulo-sec"><h2>Valor justo ilimitado</h2><span class="tenue">S&amp;P 500</span></div>
      <div class="tarjeta"><p style="margin:0 0 8px">Busca cualquiera de las 500 empresas del S&amp;P 500 y ve su valor justo e intrínseco al instante.</p><button class="btn prime" id="primeBuscar">Buscar una acción</button></div>
      <p class="tenue">Contenido informativo y general. No es una recomendación personalizada de compra o venta; cada quien decide según su situación.</p>
      <button class="btn secundario" id="salirPrime">Salir del modo de prueba</button></div>`;
    $$(".top3").forEach((b) => (b.onclick = () => (D.acciones.some((a) => a.t === b.dataset.t) ? ir({ detalleDe: b.dataset.t }) : ir({ fichaDe: b.dataset.t }))));
    $("#primeBuscar").onclick = () => ir({ vista: "buscar" });
    $("#salirPrime").onclick = async () => { privado.prime = false; await guardarPrivado(); pintar(); };
  }

  // ── Portafolio
  // Verde: el valor está 10% o más por encima del precio. Rojo: 10% o más por debajo. Amarillo: entre −9.99% y +9.99%.
  const tono = (v, p) => { if (v == null) return ""; const d = v / p - 1; return d >= 0.10 ? "t-verde" : d <= -0.10 ? "t-rojo" : "t-amar"; };
  const celda = (v, p) => `<div class="c ${tono(v, p)}"><b>${dinero(v)}</b><small>${v == null ? "" : pct(v / p - 1)}</small></div>`;
  function pintarPortafolio() {
    const filas = D.acciones.map((b) => { const s = accion(b.t), r = calc(s); return { s, r, d: r.fv != null ? r.fv / s.price - 1 : null }; });
    const bajo = filas.filter((f) => f.d != null && f.d > 0).length;
    const prom = filas.filter((f) => f.d != null).reduce((a, f) => a + f.d, 0) / filas.length;
    $("#app").innerHTML = cabeza(T("nav_portafolio"), horaVivo ? `<span class="punto"></span>Precios en vivo · ${horaVivo.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" })} · Valores al ${fechaLarga(D.actualizado)}` : `${M ? "Precios de las " + new Date(M.hora).toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" }) + " · " : ""}Valores al ${fechaLarga(D.actualizado)}`) + `<div class="contenedor">
      <div class="resumen"><div><b>${filas.length}</b><span>Acciones</span></div><div><b>${bajo}</b><span>Bajo su valor justo</span></div><div><b class="${prom >= 0 ? "sube" : "baja"}">${pct(prom)}</b><span>Potencial promedio</span></div></div>
      <div class="lista"><div class="enc"><span>Acción</span><span>Precio</span><span>Valor justo</span><span>Intrínseco</span></div>
      ${filas.map(({ s, r, d }) => `<button class="accion" data-t="${esc(s.t)}"><div><div class="tk">${esc(s.t)}</div><div class="nm">${esc(s.n)}</div></div>
        <div class="c"><b>${dinero(s.price)}</b>${s.enVivo ? `<small class="vivo ${s.enVivo.dp >= 0 ? "sube" : "baja"}">${s.enVivo.dp >= 0 ? "+" : ""}${(s.enVivo.dp ?? 0).toFixed(2)}% hoy</small>` : ""}</div>
        ${celda(r.fv, s.price)}${celda(r.vi, s.price)}</button>`).join("")}</div>
      <p class="leyenda"><span class="t-verde"><b>Verde</b></span>: el valor está 10% o más por encima del precio (barata). <span class="t-amar"><b>Amarillo</b></span>: a menos de 10%. <span class="t-rojo"><b>Rojo</b></span>: el precio está 10% o más por encima del valor (cara). Toca una acción para ver sus 13 modelos.</p></div>`;
    $$(".accion").forEach((b) => (b.onclick = () => ir({ detalleDe: b.dataset.t })));
  }

  // ── Detalle
  const CAMPOS = [["price", "Precio actual $"], ["epsN", "EPS normalizado $"], ["epsFwd", "EPS próximo año $"], ["epsG3", "Crec. EPS consenso 3 años %"], ["gHist", "Crec. histórico %"], ["fcf", "Flujo de caja libre (mil M $)"], ["beta", "Beta"], ["roe", "ROE %"], ["shares", "Acciones (mil M)"], ["moatYrs", "Años de ventaja (etapa II)"]];
  function franja(r, P) {
    const vals = r.ms.filter((m) => m.val != null).map((m) => m.val).concat([P]);
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.05 || 1;
    const x = (v) => (((v - lo + pad) / (hi - lo + 2 * pad)) * 100).toFixed(2) + "%";
    const ag = (v, c) => (v == null ? "" : `<span class="ag ${c}" style="left:${x(v)}"></span>`);
    return `<div class="franja" aria-hidden="true"><div class="eje"></div>${r.ms.filter((m) => m.val != null).map((m) => `<i style="left:${x(m.val)}"></i>`).join("")}${ag(r.vi, "i")}${ag(r.fv, "j")}${ag(P, "p")}</div>
      <div class="extremos"><span>${dinero(lo)}</span><span>${dinero(hi)}</span></div>
      <div class="ley"><span><i class="p"></i>Precio</span><span><i class="j"></i>Valor justo</span><span><i class="i"></i>Intrínseco</span><span><i></i>Cada modelo</span></div>`;
  }
  function pintarDetalle(t) {
    const s = accion(t), r = calc(s), [v, c] = veredicto(r.fv, s.price);
    const filas = (g) => r.ms.filter((m) => m.grp === g).map((m) => `<div class="modelo"><div class="n">${esc(m.name)}</div>
      <div class="v">${m.val == null ? '<span class="tenue">No aplica</span>' : m.out ? `<span class="tachado">${dinero(m.val)}</span>` : dinero(m.val)}</div>
      <div class="f">${esc(m.note)}${m.out ? " · Excluido por extremo" : ""}</div><div class="s">${esc(m.src)}</div></div>`).join("");
    $("#app").innerHTML = cabeza(esc(s.n), `${esc(s.t)} · ${s.enVivo ? "precio en vivo" : "precio al " + fechaLarga(s.pDate)}${privado.edits[t] ? " · con tus ajustes" : ""}`) + `<div class="contenedor">
      <span class="chip ${c}">${v}${r.fv ? " · " + pct(r.fv / s.price - 1) : ""}</span>
      <div class="cifras"><div class="p"><span class="etiqueta">Precio</span><b>${dinero(s.price)}</b></div><div class="j ${tono(r.fv, s.price)}"><span class="etiqueta">Valor justo</span><b>${dinero(r.fv)}</b><small>${r.fv == null ? "" : pct(r.fv / s.price - 1)}</small></div><div class="i ${tono(r.vi, s.price)}"><span class="etiqueta">Intrínseco</span><b>${dinero(r.vi)}</b><small>${r.vi == null ? "" : pct(r.vi / s.price - 1)}</small></div></div>
      ${franja(r, s.price)}
      <div class="tarjeta"><div class="etiqueta">Otras referencias</div><p style="margin:6px 0 0">Mediana de los modelos <b class="num">${dinero(r.med)}</b> · Método Alpha Spread <b class="num">${dinero(r.as)}</b> · Objetivo de analistas a 12 meses <b class="num">${dinero(s.target)}</b> <span class="tenue">(no entra en el cálculo)</span></p></div>
      <div class="aviso-caja">${esc(s.flag)}<div class="tenue" style="margin-top:6px">EPS usado: ${esc(s.epsNnote)}. Crecimiento: ${esc(s.gHistNote)}. Próximos resultados: ${esc(s.nextER)}.</div></div>
      <h2>Valor intrínseco</h2><p class="tenue">Promedio de los modelos absolutos: solo lo que el negocio gana y produce en efectivo.</p><div class="lista">${filas("int")}</div>
      <h2>Valoración relativa</h2><p class="tenue">Se suman a los anteriores para obtener el valor justo.</p><div class="lista">${filas("rel")}</div>
      <h2>Ajusta los números</h2><p class="tenue">Cambia un dato y todo se recalcula. Se guarda cifrado en este teléfono hasta la próxima actualización mensual.</p>
      <div class="tarjeta"><div class="campos">${CAMPOS.map(([k, l]) => `<div><label for="f-${k}">${l}</label><input id="f-${k}" data-k="${k}" type="number" step="any" inputmode="decimal" value="${s[k] ?? ""}" placeholder="${k === "moatYrs" ? "automático" : ""}"></div>`).join("")}</div>
      <button class="btn secundario" id="restaurar">Restaurar datos originales</button></div></div>`;
    enlazarCabeza();
    $("#restaurar").onclick = async () => { delete privado.edits[t]; await guardarPrivado(); pintar(); toast("Datos restaurados"); };
    $$("input[data-k]").forEach((i) => (i.onchange = async () => { privado.edits[t] = privado.edits[t] || {}; privado.edits[t][i.dataset.k] = i.value === "" ? null : +i.value; await guardarPrivado(); const y = scrollY; pintarDetalle(t); scrollTo(0, y); }));
  }

  // ── Historial
  function pintarHistorial() {
    const h = (D.historial || []).slice().reverse(), porFecha = {};
    h.forEach((e) => (porFecha[e.fecha] = porFecha[e.fecha] || []).push(e));
    $("#app").innerHTML = cabeza("Historial", "Cómo cambia el valor con cada actualización") + `<div class="contenedor">
      <p class="tenue">El día 20 de cada mes se revisan resultados trimestrales, precios, tasas, estimados de analistas, competidores y noticias, como hacen Morningstar, GuruFocus y Simply Wall St. Cada cambio queda aquí.</p>
      ${Object.entries(porFecha).map(([f, es]) => `<div class="fecha-hist">${fechaLarga(f)}</div><div class="lista"><div class="hist tenue" style="font-size:12px"><span>Acción</span><span class="r">Precio</span><span class="r">Justo</span><span class="r">Intrínseco</span></div>
        ${es.map((e) => `<div class="hist"><b>${esc(e.t)}</b><span class="r">${dinero(e.precio)}</span><span class="r" style="color:var(--oro)">${dinero(e.fv)}</span><span class="r">${dinero(e.vi)}</span><span class="motivo">${esc(e.motivo)}</span></div>`).join("")}</div>`).join("") || '<p class="tenue">Aún no hay actualizaciones.</p>'}
      <h2>Próximos resultados</h2><div class="lista">${D.acciones.map((s) => `<div class="hist"><b>${esc(s.t)}</b><span style="grid-column:2/-1" class="tenue">${esc(s.nextER)}</span></div>`).join("")}</div></div>`;
  }

  // ── Supuestos
  function pintarSupuestos() {
    const m = mercado();
    $("#app").innerHTML = cabeza("Supuestos", "Tasas que usan los modelos") + `<div class="contenedor">
      <div class="tarjeta"><div class="campos">
        <div><label for="rf">Tasa libre de riesgo %</label><input id="rf" type="number" step="0.01" inputmode="decimal" value="${m.rf}"></div>
        <div><label for="erp">Prima de riesgo %</label><input id="erp" type="number" step="0.01" inputmode="decimal" value="${m.erp}"></div>
        <div><label for="tg">Crecimiento perpetuo %</label><input id="tg" type="number" step="0.1" inputmode="decimal" value="${m.tg}"></div></div>
        <p class="tenue">${esc(D.mercado.rf_fuente)}. ${esc(D.mercado.erp_fuente)}. ${esc(D.mercado.tg_fuente)}.</p>
        <label class="interruptor"><span>Excluir resultados extremos (regla de InvestingPro: más de 100% arriba o 60% abajo del precio)</span><input type="checkbox" id="excl" ${privado.excl ? "checked" : ""}></label>
        <button class="btn secundario" id="reset">Volver a los valores originales</button></div>
</div>`;
    for (const k of ["rf", "erp", "tg"]) $("#" + k).onchange = async () => { privado.mkt = { ...mercado(), [k]: +$("#" + k).value }; privado.mktDe = D.actualizado; await guardarPrivado(); toast("Guardado"); };
    $("#excl").onchange = async () => { privado.excl = $("#excl").checked; await guardarPrivado(); toast("Guardado"); };
    $("#reset").onclick = async () => { privado.mkt = null; privado.excl = true; privado.edits = {}; await guardarPrivado(); pintar(); toast("Valores originales"); };
  }


  // ── Ajustes
  function pintarAjustes() {
    $("#app").innerHTML = cabeza("Ajustes", "Precios en vivo y seguridad") + `<div class="contenedor">
      <h2>Precios en vivo</h2><div class="tarjeta">
        <p class="tenue" style="margin:0 0 8px">Opcional. La app ya trae precios automáticos para todos (cada 15 minutos en horario de bolsa). Si quieres precios cada minuto, pega aquí tu llave gratuita de <b>Finnhub</b> (finnhub.io → API key). Se guarda cifrada en este teléfono.</p>
        <label for="fk">Llave de Finnhub (API key)</label><input id="fk" type="password" autocomplete="off" value="${esc(privado.finnhub || "")}">
        <div class="error" id="errk">${esc(privado.vivoError || "")}</div><button class="btn" id="guardarK">Guardar y conectar</button>
        ${privado.finnhub ? '<button class="btn secundario" id="quitarK">Desconectar precios en vivo</button>' : ""}</div>
      <h2>Seguridad</h2><div class="tarjeta"><p class="tenue" style="margin:0 0 8px">Tus datos se guardan cifrados (AES-256) en este teléfono. La app se bloquea sola después de 2 minutos en segundo plano.</p>
        <button class="btn" id="cambiarPin">Cambiar mi código de 4 dígitos</button>
        ${bov?.meta?.bio ? '<button class="btn secundario" id="bioOff">Desactivar cara o huella</button>' : '<button class="btn secundario" id="bioOn">Activar cara o huella</button>'}<div class="error" id="err"></div></div>
      <button class="btn peligro" id="bloq">Bloquear ahora</button></div>`;
    $("#guardarK").onclick = async () => { privado.finnhub = $("#fk").value.trim() || null; privado.vivoError = null; await guardarPrivado(); vivos = {}; horaVivo = null; toast(privado.finnhub ? "Conectando…" : "Guardado"); iniciarVivos(); setTimeout(() => vista === "ajustes" && pintar(), 2500); };
    $("#quitarK") && ($("#quitarK").onclick = async () => { privado.finnhub = null; clearInterval(relojVivo); vivos = {}; horaVivo = null; await guardarPrivado(); pintar(); });
    $("#cambiarPin").onclick = () => { $(".nav")?.remove(); nuevoPin(async (pin) => { await cambiarPin(pin); pintarNav(); pintar(); toast("Código cambiado"); }); };
    $("#bioOn") && ($("#bioOn").onclick = async () => { try { await activarBio(); toast(T("bioListo")); pintar(); } catch (e) { if (e?.name !== "NotAllowedError") $("#err").textContent = T("bioNoSoporta"); } });
    $("#bioOff") && ($("#bioOff").onclick = async () => { await quitarBio(); pintar(); });
    $("#bloq").onclick = bloquear;
  }

  // ── Perfil
  function pintarPerfil() {
    $("#app").innerHTML = cabeza("Perfil", "Tus datos en este teléfono") + `<div class="contenedor">
      <div class="tarjeta"><div class="datos"><div><span class="etiqueta">Cuenta</span><b>${esc(privado.correo || "—")}</b></div></div>
        ${esInstalada() ? "" : '<button class="btn secundario" id="verInstalar" style="margin-top:10px">Cómo instalar la app</button>'}<label for="pPais" style="margin-top:10px">País, idioma y moneda</label><select id="pPais">${PAISES.map((p) => `<option value="${p.c}" ${p.c === PAIS().c ? "selected" : ""}>${esc(p.es)} · ${p.moneda}</option>`).join("")}</select></div>
      <div class="tarjeta"><label for="nom">Tu nombre</label><input id="nom" type="text" autocomplete="given-name" value="${esc(privado.nombre || "")}" placeholder="Para saludarte en la pantalla principal">
      <button class="btn" id="gNom">Guardar</button></div>
      <div class="tarjeta"><div class="datos"><div><span class="etiqueta">Acciones en tu portafolio</span><b>${D.acciones.length}</b></div><div><span class="etiqueta">Plan</span><b>${esPrime() ? "Prime" : `Gratis · ${quedan()} de ${LIMITE_GRATIS} este mes`}</b></div><div><span class="etiqueta">Precios en vivo</span><b>${privado.finnhub ? "Conectados" : "Sin conectar"}</b></div>
      <div><span class="etiqueta">Última actualización de valores</span><b>${fechaLarga(D.actualizado)}</b></div><div><span class="etiqueta">Próxima actualización</span><b>Día 20 de cada mes</b></div></div></div>
      <p class="tenue">Todo lo de tu perfil se guarda cifrado solo en este teléfono.</p></div>`;
    $("#verInstalar") && ($("#verInstalar").onclick = async () => { privado.ocultarInstalar = false; await guardarPrivado(); ir({ vista: "mercado" }); });
    $("#pPais").onchange = async () => { privado.pais = $("#pPais").value; await guardarPrivado(); pintarNav(); pintar(); toast("Listo"); };
    $("#gNom").onclick = async () => { privado.nombre = $("#nom").value.trim().slice(0, 40) || null; await guardarPrivado(); toast("Guardado"); };
  }

  // ── Método
  const PARAMS = [["Flujo de caja libre futuro descontado (DCF)","✓","✓","✓","✓","✓"],["Ganancias por acción normalizadas","✓","✓","✓","✓","—"],["Tasa libre de riesgo (bono a 10 años)","✓","✓","—","✓","—"],["Prima de riesgo del mercado","✓","✓","—","✓","—"],["Beta / riesgo sistemático","✓","—","—","✓","—"],["Estimados de crecimiento de analistas","✓","✓","—","✓","✓"],["Crecimiento histórico","—","✓","—","✓","✓"],["Valor terminal / perpetuidad","✓","✓","✓","✓","✓"],["Horizonte de proyección 5–10 años","✓","✓","✓","✓","—"],["Ventaja competitiva: ROIC vs. costo del capital","✓","—","—","—","—"],["Múltiplos históricos propios","—","✓","—","—","✓"],["Múltiplos de competidores","—","—","✓","✓","✓"],["Valor en libros / tangible","—","✓","—","✓","—"],["Dividendos (modelo de descuento)","—","✓","✓","✓","—"],["Caja y deuda neta","✓","—","✓","—","✓"],["Acciones en circulación","✓","✓","✓","✓","✓"],["Escenarios bajista / base / alcista","✓","—","—","—","✓"],["Margen de seguridad / incertidumbre","✓","✓","—","✓","—"],["Excluir modelos que no aplican","✓","✓","✓","✓","—"],["Combinar varios modelos en una cifra","—","✓","✓","—","✓"]];
  function pintarMetodo() {
    $("#app").innerHTML = cabeza("Cómo se calcula", "Valor intrínseco y valor justo") + `<div class="contenedor">
      <div class="tarjeta"><div class="etiqueta">Valor intrínseco</div><p style="margin:6px 0 0">Lo que vale el negocio solo por lo que gana y produce en efectivo, sin mirar cómo cotizan otras acciones. Promedio de los modelos absolutos (DCF, EPV, Graham y dividendos). Es lo que Morningstar llama su “fair value estimate”.</p></div>
      <div class="tarjeta"><div class="etiqueta" style="color:var(--oro)">Valor justo</div><p style="margin:6px 0 0">Promedio simple de todos los modelos que aplican, absolutos y relativos (múltiplos históricos y de competidores), como InvestingPro (hasta 17 modelos) y Alpha Spread (DCF + valoración relativa).</p></div>
      <div class="tarjeta"><div class="etiqueta">Reglas</div><p style="margin:6px 0 0">Un modelo se omite si no aplica (por ejemplo, flujo de caja negativo o dividendo pequeño). Como InvestingPro, se excluyen resultados extremos (lo puedes cambiar en el menú → Supuestos). Veredicto según Simply Wall St: 20% bajo el valor = infravalorada; 40% = muy infravalorada.</p></div>
      <h2>Parámetros comunes</h2><p class="tenue">✓ documentado públicamente · — no lo publican. M Morningstar · G GuruFocus · I InvestingPro · S Simply Wall St · A Alpha Spread.</p>
      <div class="tarjeta" style="padding:6px 8px"><table class="tabla"><thead><tr><th>Parámetro</th><th>M</th><th>G</th><th>I</th><th>S</th><th>A</th></tr></thead><tbody>${PARAMS.map((p) => `<tr><td>${esc(p[0])}</td>${p.slice(1).map((x) => `<td class="m ${x === "✓" ? "ok" : "no"}">${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <h2>Los 13 modelos</h2><div class="lista">${models(D.acciones[0], D.mercado).map((m) => `<div class="modelo"><div class="n">${esc(m.name)}</div><div class="v tenue" style="font-weight:400">${m.grp === "int" ? "Intrínseco" : "Relativo"}</div><div class="s">${esc(m.src)}</div></div>`).join("")}</div>
      <p class="tenue">Los datos de las acciones son públicos (vienen de los reportes de cada empresa). Lo único privado son tus ajustes, que se guardan cifrados en este teléfono.</p></div>`;
  }

  // ── Arranque
  document.addEventListener("visibilitychange", () => { if (document.hidden) ocultoDesde = Date.now(); else if (llave && Date.now() - ocultoDesde > BLOQUEO_MS) bloquear(); else if (llave) cargarVivos(); });
  const cargarMercado = () => fetch("mercado.json?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((m) => { if (m?.acciones) M = m; }).catch(() => {});
  let tamAnt = innerWidth; addEventListener("resize", () => { if (innerWidth !== tamAnt) { tamAnt = innerWidth; dibujarMapa(); } });
  setInterval(() => !document.hidden && llave && Promise.all([cargarMercado(), cargarNoticias(), cargarPrime()]).then(() => { if (fichaDe || detalleDe || menuAbierto) return; if (vista === "mercado") dibujarMapa(); else if (vista === "noticias") { const y = scrollY; pintarNoticias(); enlazarCabeza(); scrollTo(0, y); } }), 5 * 60000);
  Promise.all([fetch("data.json?t=" + Date.now(), { cache: "no-store" }).then((r) => r.json()), cargarMercado(), cargarNoticias(), cargarPrime(), cargarFX()]).then(([d]) => { D = d; pintarBloqueo(); })
    .catch(() => { $("#app").innerHTML = '<div class="bloqueo"><h1 class="marca">HARLYNK <span>PRIME</span></h1><p class="tenue">No se pudieron cargar los datos. Revisa tu conexión y vuelve a abrir la app.</p></div>'; });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
