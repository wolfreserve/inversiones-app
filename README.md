# Harlynk Prime (antes Inversiones)

App personal para ver el **valor intrínseco** y el **valor justo** de las acciones del portafolio.
Se instala en el iPhone desde Safari (Compartir → Agregar a pantalla de inicio).

- 13 modelos de valoración tomados de Morningstar, GuruFocus, InvestingPro, Simply Wall St y Alpha Spread.
- `data.json` se actualiza el día 20 de cada mes con los últimos resultados, precios, tasas y noticias; cada cambio queda en el historial.
- No guarda datos personales: los ajustes que hagas se quedan en tu teléfono.


## Fase privada (desde el 3-dic-2026)
- Harlynk Prime está en fase de prueba privada: solo por invitación, sin registro público.
- La portada (`index.html`) solo describe la app y tiene el inicio de sesión. No muestra datos en vivo.
- El código de la app vive en `_fuente/app.js` (GitHub Pages no publica carpetas que empiezan con "_").
  Lo que se publica es `app.bin`, la app cifrada con AES-256-GCM. `app.html` solo la abre con sesión iniciada.
- `acceso.json` guarda una línea cifrada por invitación (sin contraseñas). Para invitar a alguien: entra a
  `/invitar.html` con sesión iniciada, envía las credenciales desde harlynkapp@gmail.com y agrega la línea a `acceso.json`.
- Al cambiar `_fuente/app.js`, la acción "Cifrar la app" reconstruye `app.bin` (necesita el secreto `APP_KEY`).
