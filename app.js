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

const SECCIONES = [
  ['Identificación', [['marca','Marca'],['modelo','Modelo'],['referencia','Referencia'],['serie','Número de serie'],
    ['movimiento','Movimiento',['Automático','Manual','Cuarzo','Solar','Otro']],['calibre','Calibre'],['material','Material de la caja'],
    ['diametro','Diámetro de la caja (mm)','decimal'],['cristal','Tipo de cristal'],['resistencia','Resistencia al agua'],
    ['anio','Año de fabricación','numeric'],['estado','Estado de conservación',['Nuevo','Excelente','Muy bueno','Bueno','Regular','Necesita reparación']]]],
  ['Adquisición y procedencia', [['obtenido','Cómo llegó',['Comprado','Heredado','Regalo','Subasta','Otro']],['procedencia','Procedencia'],
    ['lugar','Lugar de compra'],['tienda','Tienda o establecimiento'],['persona','Persona de la que procede'],['fecha','Fecha de adquisición','date'],
    ['precio','Precio de compra','decimal'],['moneda','Moneda',['EUR','USD','GBP','CHF','JPY']]]],
  ['Historia y notas', [['historia','Historia del reloj','area'],['observaciones','Observaciones','area']]]
];
const CAMPOS = SECCIONES.flatMap(s => s[1]);
let datos = { relojes: [] }, editando = null;

const nuevoEl = (tag, texto, clase) => {
  const e = document.createElement(tag);
  if (texto !== undefined) e.textContent = texto;
  if (clase) e.className = clase;
  return e;
};
const boton = (texto, accion, clase) => { const b = nuevoEl('button', texto, clase); b.type = 'button'; b.onclick = accion; return b; };
const simple = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function vista(cual) {
  for (const id of ['inicio', 'ficha', 'formulario']) $(id).hidden = id !== cual;
  window.scrollTo(0, 0);
}

function opciones(select, todas, valores) {
  const antes = select.value;
  select.replaceChildren(...['', ...valores].map(v => { const o = nuevoEl('option', v || todas); o.value = v; return o; }));
  select.value = valores.includes(antes) ? antes : '';
}

function pintar() {
  const unicos = k => [...new Set(datos.relojes.map(r => r[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  opciones($('fMarca'), 'Todas las marcas', unicos('marca'));
  opciones($('fMov'), 'Todo movimiento', unicos('movimiento'));
  const q = simple($('buscar').value), m = $('fMarca').value, v = $('fMov').value;
  const nombre = r => r.marca + ' ' + r.modelo;
  const visibles = datos.relojes
    .filter(r => (!m || r.marca === m) && (!v || r.movimiento === v) && simple(nombre(r) + ' ' + (r.serie || '')).includes(q))
    .sort((a, b) => nombre(a).localeCompare(nombre(b), 'es') * ($('orden').value === 'za' ? -1 : 1));
  const total = datos.relojes.length;
  $('total').textContent = 'Relojes en tu colección: ' + total + (visibles.length < total ? ' · mostrando ' + visibles.length : '');
  const cuadricula = leer('vista') !== 'lista';
  $('lista').className = cuadricula ? 'cuadricula' : '';
  $('vista').textContent = cuadricula ? 'Ver en lista' : 'Ver en cuadrícula';
  $('lista').replaceChildren(...visibles.map(r => {
    const b = boton('', () => abrir(r.id));
    b.append(nuevoEl('span', (r.marca[0] || '') + (r.modelo[0] || ''), 'esfera'), nuevoEl('b', r.marca), nuevoEl('span', r.modelo));
    const li = nuevoEl('li'); li.append(b); return li;
  }));
}

function abrir(id) {
  const r = datos.relojes.find(x => x.id === id);
  if (!r) return;
  const partes = [boton('‹ Colección', () => vista('inicio'), 'sec')];
  for (const [titulo, campos] of SECCIONES) {
    const llenos = campos.filter(([k]) => r[k]);
    if (!llenos.length) continue;
    const s = nuevoEl('section'), dl = nuevoEl('dl');
    for (const [k, etiqueta, tipo] of llenos)
      dl.append(nuevoEl('dt', etiqueta), nuevoEl('dd', tipo === 'date' ? r[k].split('-').reverse().join('/') : r[k]));
    s.append(nuevoEl('h2', titulo), dl); partes.push(s);
  }
  partes.push(boton('Editar ficha', () => editar(r)), boton('Eliminar reloj', () => eliminar(r), 'peligro'));
  $('ficha').replaceChildren(...partes);
  vista('ficha');
}

function editar(r) {
  const borrador = JSON.parse(leer('borrador') || 'null');
  editando = r ? r.id : crypto.randomUUID();
  const valores = borrador && (r ? borrador.id === r.id : borrador.nuevo) ? borrador.valores : (r || { moneda: 'EUR' });
  if (!r && borrador?.nuevo) editando = borrador.id;
  const controles = {};
  const partes = [boton('‹ Cancelar', () => { quitar('borrador'); r ? abrir(r.id) : vista('inicio'); }, 'sec')];
  for (const [titulo, campos] of SECCIONES) {
    const s = nuevoEl('section'); s.append(nuevoEl('h2', titulo));
    for (const [k, etiqueta, tipo] of campos) {
      const lista = Array.isArray(tipo);
      const c = nuevoEl(lista ? 'select' : tipo === 'area' ? 'textarea' : 'input');
      if (lista) opciones(c, '—', tipo);
      else if (tipo === 'date') c.type = 'date';
      else if (tipo) { if (tipo !== 'area') c.inputMode = tipo; }
      c.value = valores[k] || '';
      c.oninput = () => poner('borrador', JSON.stringify({ id: editando, nuevo: !r,
        valores: Object.fromEntries(Object.entries(controles).map(([n, x]) => [n, x.value])) }));
      controles[k] = c;
      const l = nuevoEl('label', etiqueta); l.append(c); s.append(l);
    }
    partes.push(s);
  }
  const guardarB = nuevoEl('button', 'Guardar ficha'); guardarB.type = 'submit';
  partes.push(guardarB);
  $('formulario').replaceChildren(...partes);
  $('formulario').onsubmit = async ev => {
    ev.preventDefault();
    const valores = Object.fromEntries(Object.entries(controles).map(([n, x]) => [n, x.value.trim()]));
    if (!valores.marca || !valores.modelo) return aviso('Escribe al menos marca y modelo.');
    const id = editando;
    guardarB.disabled = true;
    const ok = await cambiar(lista => {
      const i = lista.findIndex(x => x.id === id);
      if (i < 0) lista.push({ id, creado: new Date().toISOString(), ...valores });
      else lista[i] = { ...lista[i], ...valores, modificado: new Date().toISOString() };
    }, 'Guardado en tu Drive.');
    guardarB.disabled = false;
    if (ok) { quitar('borrador'); abrir(id); }
  };
  vista('formulario');
}

// Lee la última versión de Drive, aplica el cambio y la vuelve a guardar
async function cambiar(cambio, mensaje) {
  aviso('Guardando…');
  try {
    const ultimos = await descargar();
    cambio(ultimos.relojes);
    await escribir(ultimos);
    datos = ultimos; pintar(); aviso(mensaje);
    return true;
  } catch (e) { aviso(e.message); return false; }
}

async function eliminar(r) {
  if (!confirm('¿Eliminar ' + r.marca + ' ' + r.modelo + '? No se puede deshacer.')) return;
  const ok = await cambiar(lista => {
    const i = lista.findIndex(x => x.id === r.id);
    if (i >= 0) lista.splice(i, 1);
  }, 'Reloj eliminado.');
  if (ok) vista('inicio');
}

async function iniciar() {
  $('cliente').value = leer('cliente') || '';
  $('direccion').textContent = AQUI;
  $('entrar').onclick = entrar;
  $('nuevo').onclick = () => { aviso(''); editar(null); };
  $('salir').onclick = () => { cerrar(); aviso(''); };
  $('buscar').oninput = $('fMarca').onchange = $('fMov').onchange = $('orden').onchange = pintar;
  $('vista').onclick = () => { poner('vista', leer('vista') === 'lista' ? 'cuadricula' : 'lista'); pintar(); };
  recogerRespuesta();
  if (!leer('token') || Date.now() > Number(leer('caduca'))) return mostrar(false);
  mostrar(true); vista('inicio');
  $('nuevo').disabled = true; aviso('Abriendo tu colección…');
  try {
    await preparar(); datos = await descargar(); pintar(); $('nuevo').disabled = false;
    aviso(leer('borrador') ? 'Tienes una ficha sin guardar: ábrela de nuevo para recuperarla.' : '');
  } catch (e) { aviso(e.message); }
}
iniciar();
