// Acceso privado por invitación (Harlynk Prime y Harlynk Worth).
// La app viaja cifrada (app.bin, AES-256-GCM). Solo quien tiene usuario y contraseña de invitación
// puede descifrar la llave de la app guardada en acceso.json (PBKDF2-SHA256, 600.000 iteraciones).
// Nadie puede registrarse: las cuentas las agrega Harvey, que envía las invitaciones desde harlynkapp@gmail.com.
(function () {
  "use strict";
  var ITER = 600000, SESION = "harlynk-sesion", enc = new TextEncoder();
  function b64(buf) { var u = new Uint8Array(buf), s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function de64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function norm(u) { return String(u || "").trim().toLowerCase(); }
  function idDe(usuario, salApp) { return crypto.subtle.digest("SHA-256", enc.encode(salApp + ":" + norm(usuario))).then(b64); }
  function derivar(usuario, clave, sal) {
    return crypto.subtle.importKey("raw", enc.encode(norm(usuario) + "\u0000" + clave), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: sal, iterations: ITER, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function lista() { return fetch("acceso.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("red"); return r.json(); }); }
  async function entrar(usuario, clave, recordar) {
    var a = await lista(), id = await idDe(usuario, a.sal), e = a.usuarios.find(function (x) { return x.id === id; });
    if (!e) { await derivar("x", "x", new Uint8Array(16)); throw new Error("credenciales"); }
    var raw;
    try { var k = await derivar(usuario, clave, de64(e.sal)); raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: de64(e.iv) }, k, de64(e.ct)); }
    catch (x) { throw new Error("credenciales"); }
    var s = JSON.stringify({ k: b64(raw), u: norm(usuario), hasta: Date.now() + (recordar ? 30 : 1) * 864e5 });
    salirSinIr(); (recordar ? localStorage : sessionStorage).setItem(SESION, s);
    return true;
  }
  function sesion() {
    var almacenes = [sessionStorage, localStorage];
    for (var i = 0; i < almacenes.length; i++) {
      try { var s = JSON.parse(almacenes[i].getItem(SESION) || "null"); if (s && s.hasta > Date.now()) return s; if (s) almacenes[i].removeItem(SESION); } catch (x) {}
    }
    return null;
  }
  function salirSinIr() { try { localStorage.removeItem(SESION); sessionStorage.removeItem(SESION); } catch (x) {} }
  function salir() { salirSinIr(); location.replace("./#entrar"); }
  // Abre la app: sin sesión válida vuelve a la portada; con sesión descifra app.bin y lo ejecuta.
  async function cargarApp(archivo) {
    var s = sesion();
    if (!s) return location.replace("./#entrar");
    try {
      var k = await crypto.subtle.importKey("raw", de64(s.k), "AES-GCM", false, ["decrypt"]);
      var b = new Uint8Array(await (await fetch(archivo, { cache: "no-cache" })).arrayBuffer());
      var js = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, k, b.slice(12));
      var sc = document.createElement("script");
      sc.src = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
      document.body.appendChild(sc);
    } catch (x) { salir(); }
  }
  // Para invitar: con la sesión de Harvey, genera la línea que se agrega a acceso.json.
  async function crearInvitacion(usuario, clave) {
    var s = sesion(); if (!s) throw new Error("sesion");
    var a = await lista(), sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    var k = await derivar(usuario, clave, sal);
    var ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, de64(s.k));
    return { id: await idDe(usuario, a.sal), sal: b64(sal), iv: b64(iv), ct: b64(ct) };
  }
  window.HarlynkAcceso = { entrar: entrar, sesion: sesion, salir: salir, cargarApp: cargarApp, crearInvitacion: crearInvitacion };
})();
