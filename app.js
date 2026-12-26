const $ = id => document.getElementById(id);
const AQUI = location.origin + location.pathname.replace(/index\.html$/, '');
const API = 'https://www.googleapis.com/drive/v3/files';
const SUBIR = 'https://www.googleapis.com/upload/drive/v3/files';
const CARPETA = 'MY WATCHES', FICHERO = 'my-watches.json';
let carpetaId, ficheroId;

const leer = k => localStorage.getItem('mw_' + k);
const poner = (k, v) => localStorage.setItem('mw_' + k, v);
const quitar = k => localStorage.removeItem('mw_' + k);
const aviso = t => $('aviso').textContent = t;

function entrar() {
  const id = $('cliente').value.trim();
  if (!id.endsWith('.apps.googleusercontent.com')) return aviso('Pega el ID de cliente completo.');
  const estado = crypto.randomUUID();
  poner('cliente', id); poner('estado', estado);
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: id, redirect_uri: AQUI, response_type: 'token', state: estado,
    scope: 'https://www.googleapis.com/auth/drive.file'
  });
}

function recogerRespuesta() {
  if (!location.hash) return;
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname);
  if (p.get('error')) return aviso('Google no dio acceso: ' + p.get('error'));
  if (p.get('access_token') && p.get('state') === leer('estado')) {
    poner('token', p.get('access_token'));
    poner('caduca', Date.now() + (Number(p.get('expires_in')) - 60) * 1000);
  }
}

function mostrar(dentro) {
  $('coleccion').hidden = !dentro;
  $('acceso').hidden = dentro;
}

function cerrar() { quitar('token'); quitar('caduca'); carpetaId = ficheroId = undefined; mostrar(false); }

async function drive(url, opciones = {}) {
  const r = await fetch(url, { ...opciones, cache: 'no-store',
    headers: { ...opciones.headers, Authorization: 'Bearer ' + leer('token') } });
  if (r.status === 401) { cerrar(); throw new Error('La sesión ha caducado. Vuelve a entrar.'); }
  if (!r.ok) throw new Error('Error de Drive ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return r.json();
}

async function buscar(q) {
  const r = await drive(API + '?' + new URLSearchParams({ q: q + ' and trashed=false', orderBy: 'createdTime', fields: 'files(id)' }));
  return r.files[0]?.id;
}

const crear = meta => drive(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(meta) });

const escribir = datos => drive(SUBIR + '/' + ficheroId + '?uploadType=media',
  { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });

async function preparar() {
  const tipo = 'application/vnd.google-apps.folder';
  carpetaId = await buscar(`name='${CARPETA}' and mimeType='${tipo}'`) || (await crear({ name: CARPETA, mimeType: tipo })).id;
  ficheroId = await buscar(`name='${FICHERO}' and '${carpetaId}' in parents`);
  if (!ficheroId) {
    ficheroId = (await crear({ name: FICHERO, parents: [carpetaId], mimeType: 'application/json' })).id;
    await escribir({ version: 1, relojes: [] });
  }
}

async function descargar() {
  const r = await drive(API + '/' + ficheroId + '?alt=media');
  if (!Array.isArray(r.relojes)) throw new Error('El archivo de datos no es válido. No se ha modificado.');
  return r;
}

function pintar({ relojes }) {
  $('total').textContent = 'Relojes en tu colección: ' + relojes.length;
  $('lista').replaceChildren(...relojes.map(r => {
    const li = document.createElement('li');
    li.textContent = r.marca + ' · ' + r.modelo;
    return li;
  }));
}

async function guardar() {
  const marca = $('marca').value.trim(), modelo = $('modelo').value.trim();
  if (!marca || !modelo) return aviso('Escribe marca y modelo.');
  $('guardar').disabled = true; aviso('Guardando…');
  try {
    const datos = await descargar(); // lee lo último antes de escribir
    datos.relojes.push({ id: crypto.randomUUID(), marca, modelo, creado: new Date().toISOString() });
    await escribir(datos);
    pintar(datos);
    $('marca').value = $('modelo').value = '';
    aviso('Guardado en tu Drive.');
  } catch (e) { aviso(e.message); }
  $('guardar').disabled = false;
}

async function iniciar() {
  $('cliente').value = leer('cliente') || '';
  $('direccion').textContent = AQUI;
  $('entrar').onclick = entrar;
  $('guardar').onclick = guardar;
  $('salir').onclick = () => { cerrar(); aviso(''); };
  recogerRespuesta();
  if (!leer('token') || Date.now() > Number(leer('caduca'))) return mostrar(false);
  mostrar(true);
  $('guardar').disabled = true; aviso('Abriendo tu colección…');
  try { await preparar(); pintar(await descargar()); aviso(''); $('guardar').disabled = false; }
  catch (e) { aviso(e.message); }
}
iniciar();
