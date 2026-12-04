// Cifra la app (AES-256-GCM) para publicarla: node scripts/cifrar.mjs <fuente.js> <salida.bin>
// La llave viene de la variable APP_KEY (base64, 32 bytes), guardada como secreto del repositorio.
import { readFileSync, writeFileSync } from "node:fs";
import { webcrypto as c } from "node:crypto";
const [fuente, salida] = process.argv.slice(2);
const raw = Buffer.from(process.env.APP_KEY || "", "base64");
if (raw.length !== 32) { console.error("Falta APP_KEY"); process.exit(1); }
const k = await c.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
const iv = c.getRandomValues(new Uint8Array(12));
const ct = new Uint8Array(await c.subtle.encrypt({ name: "AES-GCM", iv }, k, readFileSync(fuente)));
writeFileSync(salida, Buffer.concat([Buffer.from(iv), Buffer.from(ct)]));
console.log(`${salida}: ${ct.length + 12} bytes`);
