// Portada privada: idioma y formulario de inicio de sesión (solo por invitación).
(function () {
  "use strict";
  var raiz = document.documentElement, $ = function (id) { return document.getElementById(id); };
  function ponerIdioma(l, guardar) { raiz.lang = l; if (guardar) try { localStorage.setItem("idioma-portada", l); } catch (x) {} }
  var guardado = null; try { guardado = localStorage.getItem("idioma-portada"); } catch (x) {}
  ponerIdioma(guardado || ((navigator.language || "es").toLowerCase().indexOf("es") === 0 ? "es" : "en"), false);
  $("idioma").addEventListener("click", function () { ponerIdioma(raiz.lang === "es" ? "en" : "es", true); });

  var A = window.HarlynkAcceso, form = $("entrar");
  var esApp = navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  var s = A.sesion();
  if (s) {
    if (esApp) return location.replace("app.html");
    form.innerHTML = '<h2><span class="es">Sesión iniciada</span><span class="en">Signed in</span></h2>' +
      '<p class="sub"><span class="es">Entraste como </span><span class="en">Signed in as </span><b></b></p>' +
      '<a class="btn btn-p" href="app.html" style="width:100%;margin-top:12px"><span class="es">Abrir la app</span><span class="en">Open the app</span></a>' +
      '<button class="btn btn-g" type="button" id="salir" style="width:100%;margin-top:10px;color:#17112b;border-color:#d9d4ea"><span class="es">Cerrar sesión</span><span class="en">Sign out</span></button>';
    form.querySelector("b").textContent = s.u;
    $("salir").addEventListener("click", function () { A.salir(); location.reload(); });
    return;
  }
  var intentos = 0, esperaHasta = 0;
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    var err = $("error"), btn = $("btnEntrar"), u = $("usuario").value, c = $("clave").value, es = raiz.lang === "es";
    err.textContent = "";
    if (!u.trim() || !c) { err.textContent = es ? "Escribe tu usuario y tu contraseña." : "Enter your username and password."; return; }
    if (Date.now() < esperaHasta) { var seg = Math.ceil((esperaHasta - Date.now()) / 1000); err.textContent = es ? "Espera " + seg + " segundos e inténtalo de nuevo." : "Wait " + seg + " seconds and try again."; return; }
    btn.disabled = true; btn.style.opacity = ".7";
    try { await A.entrar(u, c, $("recordar").checked); location.href = "app.html"; }
    catch (x) {
      intentos++; if (intentos >= 5) esperaHasta = Date.now() + 30000 * Math.pow(2, intentos - 5);
      err.textContent = x.message === "red" ? (es ? "No hay conexión. Inténtalo de nuevo." : "No connection. Please try again.") : (es ? "Usuario o contraseña incorrectos." : "Wrong username or password.");
      $("clave").value = ""; btn.disabled = false; btn.style.opacity = "";
    }
  });
})();
