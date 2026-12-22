// Servicio que guarda la aplicación en el teléfono para abrirla sin internet, y aviso de versiones nuevas.
import { anotar, guardarYa } from './informe.js';

// puedeRecargar(): ¿se puede cargar ya la versión nueva sin molestar (nadie ha tocado nada ni se está leyendo)?
export function registrarServicio({ puedeRecargar }) {
  if (!('serviceWorker' in navigator)) { anotar('sistema', 'este navegador no puede guardar la aplicación para usarla sin internet'); return; }
  const sw = navigator.serviceWorker;
  const habia = !!sw.controller;
  let recargada = false;
  sw.addEventListener('controllerchange', () => {
    if (!habia || recargada) return;   // la primera instalación no cambia nada de lo que ya se ve
    if (puedeRecargar()) {
      recargada = true;
      anotar('sistema', 'versión nueva: se recarga la aplicación');
      guardarYa();
      location.reload();
    } else {
      anotar('sistema', 'versión nueva guardada: se usará la próxima vez que se abra');
    }
  });
  sw.register('sw.js', { updateViaCache: 'none' }).then(
    (registro) => { try { registro.update().catch(() => {}); } catch (e) { /* sin conexión */ } },
    (e) => anotar('error', 'no se pudo registrar el servicio sin conexión: ' + ((e && e.message) || e)),
  );
}

// { lista, version, archivos, faltan } o null si no hay servicio.
export async function estadoSinConexion() {
  if (!('serviceWorker' in navigator)) return null;
  const registro = await navigator.serviceWorker.getRegistration();
  if (!registro || !registro.active) return { lista: false };
  return new Promise((ok) => {
    const canal = new MessageChannel();
    const plazo = setTimeout(() => ok({ lista: false }), 2500);
    canal.port1.onmessage = (ev) => { clearTimeout(plazo); ok(ev.data || { lista: false }); };
    registro.active.postMessage({ tipo: 'estado' }, [canal.port2]);
  });
}
