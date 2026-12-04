// Página para preparar una invitación (solo con sesión iniciada). No envía nada: Harvey manda las
// credenciales por correo desde harlynkapp@gmail.com y le pasa a Claude la línea para acceso.json.
(function () {
  if (!window.HarlynkAcceso.sesion()) return location.replace("./#entrar");
  var $ = function (id) { return document.getElementById(id); };
  $("bloque").hidden = false;
  function clave() {
    var abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789", r = crypto.getRandomValues(new Uint8Array(20)), s = "";
    for (var i = 0; i < 20; i++) { s += abc[r[i] % abc.length]; if (i % 5 === 4 && i < 19) s += "-"; }
    return s;
  }
  $("form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var u = $("usuario").value.trim(); if (!u) return;
    var c = clave(); $("salida").hidden = true; $("boton").disabled = true;
    try {
      var linea = await window.HarlynkAcceso.crearInvitacion(u, c);
      $("cred").textContent = "Usuario: " + u.toLowerCase() + "\nContraseña: " + c;
      $("linea").textContent = JSON.stringify(linea);
      $("salida").hidden = false;
    } catch (x) { alert("No se pudo crear la invitación. Inicia sesión de nuevo."); }
    $("boton").disabled = false;
  });
})();
