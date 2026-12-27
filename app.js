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

async function drive(url, opciones = {}) {
  const r = await fetch(url, { ...opciones, cache: 'no-store',
    headers: { ...opciones.headers, Authorization: 'Bearer ' + leer('token') } });
  if (r.status === 401) { cerrar(); throw new Error('La sesión ha caducado. Vuelve a entrar.'); }
  if (!r.ok) throw new Error('Error de Drive ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return opciones.crudo ? r : r.json();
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
    ['lugar','Lugar de compra'],['tienda','Tienda o establecimiento'],['persona','Persona de la que procede'],['fechaCompra','Fecha de compra del reloj','date'],
    ['fecha','Fecha de entrada en mi colección','date'],['precio','Precio de compra','decimal'],['moneda','Moneda',['EUR','USD','GBP','CHF','JPY']]]],
  ['Valor, garantía y situación', [['valor','Valor estimado','decimal'],['valorMoneda','Moneda del valor',['EUR','USD','GBP','CHF','JPY']],
    ['garantia','Vencimiento de la garantía','date'],['prestadoA','Prestado a'],['prestadoFecha','Fecha del préstamo','date'],
    ['ventaFecha','Fecha de venta','date'],['ventaPrecio','Precio de venta','decimal'],['comprador','Comprador']]],
  ['Historia y notas', [['historia','Historia del reloj','area'],['observaciones','Observaciones','area']]]
];
const CAMPOS = SECCIONES.flatMap(s => s[1]);
const MONEDAS = ['EUR','USD','GBP','CHF','JPY'];
const MANT = [['fecha','Fecha','date'],['tipo','Tipo de intervención',['Revisión completa','Limpieza','Cambio de batería','Cambio de juntas','Pulido','Reparación','Ajuste del movimiento','Cambio de cristal','Otro']],
  ['descripcion','Qué se ha hecho','area'],['relojero','Relojero o establecimiento'],['importe','Importe','decimal'],['moneda','Moneda',MONEDAS],
  ['proxima','Próxima revisión','date'],['observaciones','Observaciones','area']];
const ACC = [['tipo','Tipo de accesorio',['Correa','Brazalete','Hebilla','Cierre','Eslabones','Corona','Otra pieza']],['marca','Marca'],['material','Material'],['color','Color'],
  ['original','Original o compatible',['Original','Compatible']],['estado','Estado'],['fecha','Fecha de adquisición','date'],['precio','Precio','decimal'],['moneda','Moneda',MONEDAS],['observaciones','Observaciones','area']];
const TIPOS_FOTO = ['Principal','Esfera','Parte trasera','Lateral','Cierre','Corona','Caja y estuche','Detalle'];
const TIPOS_DOC = ['Factura o ticket','Certificado de autenticidad','Tarjeta de garantía','Manual','Documentación original','Certificado de revisión','Otro'];
let datos = { relojes: [] }, verValor = false;

const nuevoEl = (tag, texto, clase) => { const e = document.createElement(tag); if (texto !== undefined) e.textContent = texto; if (clase) e.className = clase; return e; };
const boton = (texto, accion, clase) => { const b = nuevoEl('button', texto, clase); b.type = 'button'; b.onclick = accion; return b; };
const simple = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const dia = f => f ? f.split('-').reverse().join('/') : '';
const numero = t => { t = String(t || '').replace(/[^\d.,-]/g, ''); if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); return Number(t) || 0; };
let temporizador;
new MutationObserver(() => { clearTimeout(temporizador); if ($('aviso').textContent && !$('aviso').textContent.includes('…')) temporizador = setTimeout(() => aviso(''), 5000); }).observe($('aviso'), { childList: true });
const reloj = id => datos.relojes.find(x => x.id === id);

function vista(cual) {
  for (const id of ['inicio', 'ficha', 'formulario']) $(id).hidden = id !== cual;
  $('cabecera').hidden = cual !== 'inicio';
  $('barra').hidden = cual === 'formulario';
  if (cual === 'inicio') marcar('vInicio');
  window.scrollTo(0, 0);
}
function marcar(id) { for (const b of $('barra').children) b.id === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); }
function esfera(r, foto) {
  const d = nuevoEl('span', undefined, 'marco'), c = nuevoEl('span', undefined, 'cara'), p = foto && portada(r);
  if (p) c.append(conEncuadre(imagen(p.id, r.marca + ' ' + r.modelo), p.ajuste)); else c.textContent = ((r.marca[0] || '') + (r.modelo[0] || '')).toUpperCase();
  d.append(c); return d;
}
function andar() {
  const t = new Date(), s = t.getSeconds() + t.getMilliseconds() / 1000, m = t.getMinutes() + s / 60, h = t.getHours() % 12 + m / 60;
  for (const [id, g] of [['hh', h * 30], ['mm', m * 6], ['ss', s * 6]]) $(id).setAttribute('transform', `rotate(${g} 50 50)`);
  requestAnimationFrame(andar);
}

/* ---------- Guardado ---------- */
let cola = Promise.resolve();
// Lee la última versión de Drive, aplica el cambio y la guarda. Los cambios van en fila.
function cambiar(cambio, mensaje = 'Guardado en tu Drive.') {
  const tarea = cola.then(async () => {
    aviso('Guardando…');
    try {
      const ultimos = await descargar();
      cambio(ultimos.relojes);
      await escribir(ultimos);
      datos = ultimos; pintar(); aviso(mensaje);
      return true;
    } catch (e) { aviso(e.message); return false; }
  });
  cola = tarea;
  return tarea;
}
const enReloj = (id, f, m) => cambiar(l => { const r = l.find(x => x.id === id); if (!r) throw new Error('Ese reloj ya no existe.'); f(r); }, m);

/* ---------- Archivos ---------- */
const memoria = new Map();
async function bajar(id) {
  const clave = './archivo/' + id;
  const cache = window.caches ? await caches.open('mw') : null;
  const guardado = cache && await cache.match(clave);
  if (guardado) return guardado.blob();
  const r = await drive(API + '/' + id + '?alt=media', { crudo: true });
  if (cache) await cache.put(clave, r.clone());
  return r.blob();
}
function url(id) {
  if (!memoria.has(id)) memoria.set(id, bajar(id).then(b => URL.createObjectURL(b)).catch(e => { memoria.delete(id); throw e; }));
  return memoria.get(id);
}
function imagen(id, texto = '') { const i = nuevoEl('img'); i.alt = texto; url(id).then(u => i.src = u).catch(e => aviso(e.message)); return i; }

async function reducir(file) {
  if (!file.type.startsWith('image/')) return file;
  const u = URL.createObjectURL(file), img = new Image();
  img.src = u;
  try {
    await img.decode();
    const k = Math.min(1, 1800 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok, mal) => c.toBlob(b => b ? ok(b) : mal(new Error('No se pudo procesar la foto.')), 'image/jpeg', 0.85));
  } finally { URL.revokeObjectURL(u); }
}
async function subir(blob, nombre) {
  const mime = blob.type || 'application/octet-stream';
  const r = await drive(SUBIR + '?uploadType=resumable', { method: 'POST', crudo: true,
    headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': mime }, body: JSON.stringify({ name: nombre, parents: [carpetaId] }) });
  const f = await drive(r.headers.get('Location'), { method: 'PUT', headers: { 'Content-Type': mime }, body: blob });
  return { id: f.id, nombre, mime };
}
// Los archivos borrados van a la papelera de Drive (recuperables 30 días)
async function tirar(lista) {
  for (const a of lista) await drive(API + '/' + a.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"trashed":true}' }).catch(() => {});
}
const archivosDe = x => [...(x.fotos || []), ...(x.docs || []), ...(x.mant || []).flatMap(archivosDe), ...(x.acc || []).flatMap(archivosDe)];

function elegir(accept, alElegir) {
  const i = nuevoEl('input'); i.type = 'file'; i.accept = accept; i.multiple = true;
  i.onchange = () => alElegir([...i.files]);
  document.body.append(i); i.style.display = 'none'; i.click(); setTimeout(() => i.remove(), 600000);
}
// destino(reloj) devuelve el objeto (reloj, mantenimiento o accesorio) que recibe los archivos
function adjuntar(rid, destino, clave, accept, extra) {
  elegir(accept, async files => {
    const nuevos = [];
    try {
      for (const [n, f] of files.entries()) {
        aviso(`Subiendo ${n + 1} de ${files.length}…`);
        const blob = await reducir(f);
        const nombre = blob === f ? f.name : f.name.replace(/\.\w+$/, '') + '.jpg';
        nuevos.push({ ...(await subir(blob, nombre)), fecha: new Date().toISOString().slice(0, 10), ...extra() });
      }
    } catch (e) { aviso(e.message); }
    if (nuevos.length && await enReloj(rid, r => { const d = destino(r); d[clave] = [...(d[clave] || []), ...nuevos]; })) abrir(rid);
  });
}

/* ---------- Visor, compartir y descargar ---------- */
function visor(...partes) {
  $('visor').replaceChildren(boton('‹ Cerrar', () => $('visor').hidden = true, 'sec'), ...partes);
  $('visor').hidden = false;
}
function entregar(blob, nombre, extra = []) {
  const file = new File([blob], nombre, { type: blob.type });
  const u = URL.createObjectURL(blob), partes = [nuevoEl('p', nombre)];
  if (blob.type.startsWith('image/')) { const i = nuevoEl('img'); i.src = u; partes.push(i); }
  if (navigator.canShare?.({ files: [file] })) partes.push(boton('Abrir, compartir o imprimir', () => navigator.share({ files: [file] }).catch(() => {})));
  const a = nuevoEl('a', 'Descargar'); a.href = u; a.download = nombre; partes.push(a);
  visor(...partes, ...extra);
}
async function ver(a, extra) {
  aviso('Abriendo…');
  try { const b = await bajar(a.id); entregar(new Blob([b], { type: a.mime }), a.nombre, extra); aviso(''); }
  catch (e) { aviso(e.message); }
}
async function quitarArchivo(rid, a) {
  if (!confirm('¿Eliminar este archivo?')) return;
  try { await copiar(false); } catch (e) { return aviso('No se ha borrado: ' + e.message); }
  const limpiar = x => { for (const k of ['fotos', 'docs']) if (x[k]) x[k] = x[k].filter(y => y.id !== a.id); (x.mant || []).forEach(limpiar); (x.acc || []).forEach(limpiar); };
  if (await enReloj(rid, limpiar, 'Archivo eliminado.')) { await tirar([a]); $('visor').hidden = true; abrir(rid); }
}
/* ---------- Encuadre (no modifica la foto original) ---------- */
function encuadrar(img, aj) {
  if (!aj) return img.removeAttribute('style');
  if (!img.naturalWidth) return;
  const ancha = img.naturalWidth > img.naturalHeight;
  Object.assign(img.style, { position: 'absolute', maxWidth: 'none', aspectRatio: 'auto', borderRadius: '0',
    width: ancha ? 'auto' : '100%', height: ancha ? '100%' : 'auto',
    left: 50 + aj.x + '%', top: 50 + aj.y + '%', transform: `translate(-50%,-50%) rotate(${aj.r}deg) scale(${aj.z})` });
}
function conEncuadre(img, aj) { if (aj) img.addEventListener('load', () => encuadrar(img, aj)); return img; }
function ajustarFoto(rid, f) {
  const aj = { z: 1, x: 0, y: 0, r: 0, ...f.ajuste };
  const marco = nuevoEl('div', undefined, 'marco editor'), cara = nuevoEl('span', undefined, 'cara'), img = imagen(f.id, f.tipo || 'Foto');
  cara.append(img); marco.append(cara);
  const zoom = nuevoEl('input'); zoom.type = 'range'; zoom.min = 0.5; zoom.max = 4; zoom.step = 0.01; zoom.value = aj.z;
  const pintarEncuadre = () => encuadrar(img, aj);
  img.addEventListener('load', pintarEncuadre);
  zoom.oninput = () => { aj.z = Number(zoom.value); pintarEncuadre(); };
  const dedos = new Map();
  cara.onpointerdown = e => { e.preventDefault(); cara.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]); };
  cara.onpointerup = cara.onpointercancel = e => dedos.delete(e.pointerId);
  cara.onpointermove = e => {
    const antes = dedos.get(e.pointerId);
    if (!antes) return;
    const ahora = [e.clientX, e.clientY], otro = [...dedos].find(([k]) => k !== e.pointerId)?.[1];
    if (otro) { // pellizco
      const d = p => Math.hypot(p[0] - otro[0], p[1] - otro[1]);
      if (d(antes)) aj.z = Math.min(4, Math.max(0.5, aj.z * d(ahora) / d(antes)));
      zoom.value = aj.z;
    } else {
      aj.x += (ahora[0] - antes[0]) * 100 / cara.clientWidth;
      aj.y += (ahora[1] - antes[1]) * 100 / cara.clientHeight;
    }
    dedos.set(e.pointerId, ahora); pintarEncuadre();
  };
  const etiqueta = nuevoEl('label', 'Tamaño'); etiqueta.append(zoom);
  const guardar = async () => {
    const buscar = x => { for (const y of x.fotos || []) if (y.id === f.id) y.ajuste = aj; (x.mant || []).forEach(buscar); (x.acc || []).forEach(buscar); };
    if (await enReloj(rid, buscar, 'Encuadre guardado.')) { $('visor').hidden = true; abrir(rid); }
  };
  $('visor').replaceChildren(barraEditar('Cancelar', () => $('visor').hidden = true, 'Encuadre', boton('Guardar', guardar)), nuevoEl('p', 'Arrastra la foto para centrarla. Pellizca o usa la barra para cambiar el tamaño.'), marco, etiqueta,
    boton('Girar 90°', () => { aj.r = (aj.r + 90) % 360; pintarEncuadre(); }, 'sec'),
    boton('Restablecer', () => { Object.assign(aj, { z: 1, x: 0, y: 0, r: 0 }); zoom.value = 1; pintarEncuadre(); }, 'sec'));
  $('visor').hidden = false; $('visor').scrollTop = 0;
}
function galeria(rid, fotos, principal) {
  const g = nuevoEl('div', undefined, 'fotos');
  for (const f of fotos || []) {
    const fig = nuevoEl('figure'), i = conEncuadre(imagen(f.id, f.tipo || 'Foto'), f.ajuste), hueco = nuevoEl('div', undefined, 'recorte');
    hueco.append(i);
    i.onclick = () => ver(f, [
      boton('Ajustar encuadre', () => ajustarFoto(rid, f)),
      ...(principal ? [boton('Usar como principal', async () => { if (await enReloj(rid, r => r.principal = f.id)) { $('visor').hidden = true; abrir(rid); } }, 'sec')] : []),
      boton('Eliminar foto', () => quitarArchivo(rid, f), 'peligro')]);
    fig.append(hueco, nuevoEl('figcaption', f.tipo || '')); g.append(fig);
  }
  return g;
}
const portada = r => (r.fotos || []).find(f => f.id === r.principal) || (r.fotos || []).find(f => f.tipo === 'Principal') || r.fotos?.[0];
function listaDocs(rid, docs) {
  return (docs || []).map(d => boton((d.tipo ? d.tipo + ' · ' : '') + d.nombre, () => ver(d, [boton('Eliminar documento', () => quitarArchivo(rid, d), 'peligro')]), 'chico'));
}
function selector(valores) { const s = nuevoEl('select'); s.replaceChildren(...valores.map(v => nuevoEl('option', v))); return s; }

/* ---------- Formularios ---------- */
function barraEditar(salida, alSalir, titulo, principal) {
  const b = nuevoEl('div', undefined, 'barra-editar');
  b.append(boton(salida, alSalir, 'sec'), nuevoEl('span', titulo), principal);
  return b;
}
function formulario(secciones, inicial, clave, alGuardar, volver) {
  let valores = inicial;
  const borrador = JSON.parse(leer('borrador') || 'null');
  if (borrador?.clave === clave) valores = { ...inicial, ...borrador.valores };
  const controles = {};
  const actuales = () => Object.fromEntries(Object.entries(controles).map(([n, x]) => [n, x.value.trim()]));
  const ok = nuevoEl('button', 'Guardar'); ok.type = 'submit';
  const arriba = barraEditar('Cancelar', () => { quitar('borrador'); aviso(''); volver(); }, inicial.id ? 'Editar' : 'Nuevo', ok);
  const partes = [arriba];
  for (const [n, [titulo, campos]] of secciones.entries()) {
    const s = nuevoEl('section'), d = nuevoEl('details'), t = nuevoEl('summary', titulo);
    d.open = n === 0; d.append(t); s.append(d);
    for (const [k, etiqueta, tipo] of campos) {
      const lista = Array.isArray(tipo);
      const c = nuevoEl(lista ? 'select' : tipo === 'area' ? 'textarea' : 'input');
      if (lista) opciones(c, '—', tipo);
      else if (tipo === 'date') c.type = 'date';
      else if (tipo && tipo !== 'area') c.inputMode = tipo;
      c.value = valores[k] || '';
      c.oninput = () => poner('borrador', JSON.stringify({ clave, valores: actuales() }));
      controles[k] = c;
      const l = nuevoEl('label', etiqueta); l.append(c); d.append(l);
    }
    partes.push(s);
  }
  $('formulario').replaceChildren(...partes);
  $('formulario').onsubmit = async ev => {
    ev.preventDefault(); ok.disabled = true;
    if (await alGuardar(actuales())) quitar('borrador');
    ok.disabled = false;
  };
  vista('formulario');
}
function editar(r) {
  const b = JSON.parse(leer('borrador') || 'null');
  const id = r ? r.id : b?.clave.startsWith('nuevo:') ? b.clave.slice(6) : crypto.randomUUID();
  formulario(SECCIONES, r || { moneda: 'EUR', valorMoneda: 'EUR' }, (r ? 'reloj:' : 'nuevo:') + id, async v => {
    if (!v.marca || !v.modelo) { aviso('Escribe al menos marca y modelo.'); return false; }
    const ok = await cambiar(l => {
      const i = l.findIndex(x => x.id === id);
      if (i < 0) l.push({ id, creado: new Date().toISOString(), ...v }); else l[i] = { ...l[i], ...v, modificado: new Date().toISOString() };
    });
    if (ok) abrir(id);
    return ok;
  }, () => r ? abrir(id) : vista('inicio'));
}
// Mantenimientos (clave 'mant') y accesorios (clave 'acc')
function editarEntrada(r, clave, campos, titulo, e) {
  const id = e?.id || crypto.randomUUID();
  formulario([[titulo, campos]], e || { moneda: 'EUR' }, clave + ':' + r.id + ':' + (e?.id || 'nueva'), async v => {
    if (!v.tipo || (clave === 'mant' && !v.fecha)) { aviso(clave === 'mant' ? 'Indica fecha y tipo.' : 'Indica el tipo.'); return false; }
    const ok = await enReloj(r.id, x => {
      x[clave] = x[clave] || [];
      const i = x[clave].findIndex(y => y.id === id);
      if (i < 0) x[clave].push({ id, ...v }); else x[clave][i] = { ...x[clave][i], ...v };
    });
    if (ok) abrir(r.id);
    return ok;
  }, () => abrir(r.id));
}
async function borrarEntrada(rid, clave, e) {
  if (!confirm('¿Eliminar este registro y sus archivos?')) return;
  try { await copiar(false); } catch (e) { return aviso('No se ha borrado: ' + e.message); }
  if (await enReloj(rid, r => r[clave] = r[clave].filter(x => x.id !== e.id), 'Eliminado.')) { await tirar(archivosDe(e)); abrir(rid); }
}

/* ---------- Ficha ---------- */
function ficha(campos, x) {
  const dl = nuevoEl('dl');
  for (const [k, etiqueta, tipo] of campos) if (x[k]) { const c = tipo === 'area' ? 'ancho' : undefined; dl.append(nuevoEl('dt', etiqueta, c), nuevoEl('dd', tipo === 'date' ? dia(x[k]) : x[k], c)); }
  return dl;
}
function bloque(titulo, ...hijos) { const s = nuevoEl('section'); s.append(nuevoEl('h3', titulo), ...hijos); return s; }

const PESTANAS = ['Datos', 'Fotos', 'Documentos', 'Taller', 'Correas'];
let actual = { id: null, pestana: 'Datos' };
function abrir(id, pestana) {
  const r = reloj(id);
  if (!r) return vista('inicio');
  actual = { id, pestana: pestana || (actual.id === id ? actual.pestana : 'Datos') };
  const cabeza = nuevoEl('div', undefined, 'cabeza');
  cabeza.append(boton('‹ Colección', () => vista('inicio'), 'texto'), boton('Editar ficha', () => editar(r), 'chico'));
  const retrato = nuevoEl('div', undefined, 'retrato'), e = esfera(r, true);
  retrato.append(e, nuevoEl('h2', r.marca), nuevoEl('p', r.modelo + (r.referencia ? ', ref. ' + r.referencia : '')),
    boton('Crear informe PDF', () => crearPDF([r]), 'chico'));
  const barra = nuevoEl('div', undefined, 'pestanas'); barra.setAttribute('role', 'tablist');
  const cuerpo = nuevoEl('div');
  const entradas = (clave, campos, titulo, nombre, items, conFactura) => {
    const hijos = items.map(e => {
      const d = nuevoEl('div', undefined, 'item');
      const destino = x => x[clave].find(y => y.id === e.id);
      d.append(ficha(campos, e), galeria(id, e.fotos), ...listaDocs(id, e.docs),
        boton('Añadir fotos', () => adjuntar(id, destino, 'fotos', 'image/*', () => ({})), 'chico'));
      if (conFactura) d.append(boton('Adjuntar factura', () => adjuntar(id, destino, 'docs', 'image/*,application/pdf', () => ({ tipo: 'Factura o ticket' })), 'chico'));
      if (e.proxima) d.append(boton('Añadir revisión al calendario', () => calendario('Revisión ' + r.marca + ' ' + r.modelo, e.proxima), 'chico'));
      d.append(boton('Editar', () => editarEntrada(r, clave, campos, nombre, e), 'chico'), boton('Eliminar', () => borrarEntrada(id, clave, e), 'chico'));
      return d;
    });
    return bloque(titulo, ...hijos, boton('Añadir ' + nombre.toLowerCase(), () => editarEntrada(r, clave, campos, nombre), 'sec'));
  };
  const ver_ = nombre => {
    actual.pestana = nombre;
    for (const b of barra.children) b.setAttribute('aria-selected', b.textContent === nombre);
    let partes;
    if (nombre === 'Datos') {
      partes = SECCIONES.filter(([, c]) => c.some(x => r[x[0]])).map(([t, c]) => bloque(t, ficha(c, r)));
      if (r.garantia) partes.push(boton('Añadir fin de garantía al calendario', () => calendario('Fin de garantía ' + r.marca + ' ' + r.modelo, r.garantia), 'sec'));
      partes.push(boton('Eliminar reloj', () => eliminar(r), 'peligro'));
    } else if (nombre === 'Fotos') {
      const t = selector(TIPOS_FOTO);
      partes = [bloque('Fotografías', galeria(id, r.fotos, true), t, boton('Añadir fotos', () => adjuntar(id, x => x, 'fotos', 'image/*', () => ({ tipo: t.value }))))];
    } else if (nombre === 'Documentos') {
      const t = selector(TIPOS_DOC);
      partes = [bloque('Documentación', ...listaDocs(id, r.docs), t, boton('Adjuntar documento', () => adjuntar(id, x => x, 'docs', 'image/*,application/pdf', () => ({ tipo: t.value }))))];
    } else if (nombre === 'Taller') {
      partes = [entradas('mant', MANT, 'Mantenimientos y reparaciones', 'Intervención', [...(r.mant || [])].sort((a, b) => b.fecha.localeCompare(a.fecha)), true)];
    } else partes = [entradas('acc', ACC, 'Correas y recambios', 'Accesorio', r.acc || [], false)];
    cuerpo.replaceChildren(...partes);
  };
  for (const n of PESTANAS) { const b = boton(n, () => ver_(n)); b.setAttribute('role', 'tab'); barra.append(b); }
  $('ficha').replaceChildren(cabeza, retrato, barra, cuerpo);
  ver_(actual.pestana);
  marcar('vInicio');
  vista('ficha');
}
async function eliminar(r) {
  if (!confirm('¿Eliminar ' + r.marca + ' ' + r.modelo + ' con sus fotos y documentos? Para una venta, usa mejor "Fecha de venta".')) return;
  try { await copiar(false); } catch (e) { return aviso('No se ha borrado: ' + e.message); }
  if (await cambiar(l => { const i = l.findIndex(x => x.id === r.id); if (i >= 0) l.splice(i, 1); }, 'Reloj eliminado.')) {
    vista('inicio'); await tirar(archivosDe(r));
  }
}
function calendario(titulo, fecha) {
  const f = fecha.replace(/-/g, '');
  const sig = new Date(fecha + 'T12:00:00Z'); sig.setUTCDate(sig.getUTCDate() + 1);
  const ics = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//MY WATCHES//ES','BEGIN:VEVENT','UID:' + crypto.randomUUID(),
    'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''),'DTSTART;VALUE=DATE:' + f,'DTEND;VALUE=DATE:' + sig.toISOString().slice(0, 10).replace(/-/g, ''),
    'SUMMARY:' + titulo.replace(/([,;\\])/g, '\\$1'),'BEGIN:VALARM','TRIGGER:-P7D','ACTION:DISPLAY','DESCRIPTION:Aviso','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n');
  entregar(new Blob([ics], { type: 'text/calendar' }), 'aviso.ics');
}

/* ---------- Inicio ---------- */
function opciones(select, todas, valores) {
  const antes = select.value;
  select.replaceChildren(...['', ...valores].map(v => { const o = nuevoEl('option', v || todas); o.value = v; return o; }));
  select.value = valores.includes(antes) ? antes : '';
}
function avisosPendientes() {
  const limite = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10), hoy = new Date().toISOString().slice(0, 10);
  const lista = [];
  for (const r of datos.relojes.filter(x => !x.ventaFecha)) {
    if (r.garantia && r.garantia <= limite && r.garantia >= hoy) lista.push([r, 'Garantía vence el ' + dia(r.garantia)]);
    // cuenta la próxima revisión de la intervención más reciente
    const u = [...(r.mant || [])].sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    if (u?.proxima && u.proxima <= limite) lista.push([r, 'Revisión ' + (u.proxima < hoy ? 'pendiente desde ' : 'el ') + dia(u.proxima)]);
    if (r.prestadoA) lista.push([r, 'Prestado a ' + r.prestadoA]);
  }
  $('avisos').replaceChildren(...lista.map(([r, t]) => boton(r.marca + ' ' + r.modelo + ': ' + t, () => abrir(r.id), 'chico')));
  if (datos.relojes.length && Date.now() - Number(leer('exportado')) > 30 * 864e5) $('avisos').append(boton('Toca hacer una copia completa', ajustes, 'chico'));
}
function pintar() {
  const unicos = k => [...new Set(datos.relojes.map(r => r[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  opciones($('fMarca'), 'Todas las marcas', unicos('marca'));
  opciones($('fMov'), 'Todo movimiento', unicos('movimiento'));
  const q = simple($('buscar').value), m = $('fMarca').value, v = $('fMov').value, vendidos = $('fEstado').value === 'v';
  const nombre = r => r.marca + ' ' + r.modelo;
  const mios = datos.relojes.filter(r => !r.ventaFecha);
  const visibles = datos.relojes
    .filter(r => !!r.ventaFecha === vendidos && (!m || r.marca === m) && (!v || r.movimiento === v) && simple(nombre(r) + ' ' + (r.serie || '')).includes(q))
    .sort((a, b) => nombre(a).localeCompare(nombre(b), 'es') * ($('orden').value === 'za' ? -1 : 1));
  const sumas = {};
  for (const r of mios) if (numero(r.valor)) sumas[r.valorMoneda || 'EUR'] = (sumas[r.valorMoneda || 'EUR'] || 0) + numero(r.valor);
  const valor = Object.entries(sumas).map(([k, n]) => n.toLocaleString('es-ES') + ' ' + k).join(' + ');
  $('total').textContent = mios.length + (mios.length === 1 ? ' reloj' : ' relojes');
  if (verValor) $('total').textContent += ', valorados en ' + (valor || '0');
  $('verValor').textContent = verValor ? 'Ocultar valor' : 'Ver valor';
  const cuadricula = leer('vista') !== 'lista';
  $('lista').className = cuadricula ? 'cuadricula' : '';
  $('vista').textContent = cuadricula ? 'Ver en lista' : 'Ver en cuadrícula';
  $('lista').replaceChildren(...visibles.map(r => {
    const b = boton('', () => abrir(r.id, 'Datos'));
    b.append(esfera(r, true), nuevoEl('b', r.marca), nuevoEl('small', r.modelo));
    const li = nuevoEl('li'); li.append(b); return li;
  }));
  $('lista').hidden = !visibles.length;
  $('vacio').hidden = !!visibles.length;
  $('vacio').textContent = datos.relojes.length ? 'Ningún reloj coincide. Cambia la búsqueda o los filtros.' : 'Tu colección está vacía. Toca «Añadir reloj» para registrar el primero.';
  avisosPendientes();
}
const REGISTROS = {
  Taller: ['Mantenimientos', r => (r.mant || []).map(m => dia(m.fecha) + ', ' + m.tipo)],
  Documentos: ['Documentos', r => (r.docs || []).map(d => d.tipo + ': ' + d.nombre)],
  Correas: ['Correas', r => (r.acc || []).map(x => [x.tipo, x.marca, x.color].filter(Boolean).join(', '))]
};
function registros(cual = 'Taller') {
  const barra = nuevoEl('div', undefined, 'pestanas');
  for (const [k, [titulo]] of Object.entries(REGISTROS)) { const b = boton(titulo, () => registros(k)); b.setAttribute('aria-selected', k === cual); barra.append(b); }
  const filas = [];
  for (const r of datos.relojes) for (const t of REGISTROS[cual][1](r)) {
    const b = boton(r.marca + ' ' + r.modelo, () => abrir(r.id, cual), 'fila-reg'); b.append(nuevoEl('small', t)); filas.push(b);
  }
  if (!filas.length) filas.push(nuevoEl('p', 'Aún no hay nada aquí. Se añade desde la ficha de cada reloj.', 'vacio'));
  $('ficha').replaceChildren(nuevoEl('h2', 'Registros'), barra, ...filas); vista('ficha'); marcar('vReg');
}

/* ---------- Copias automáticas en Drive ---------- */
const CARPETA_COPIAS = 'Copias automáticas', MAXIMO_COPIAS = 30;
let copiasId;
async function carpetaCopias() {
  if (copiasId) return copiasId;
  const tipo = 'application/vnd.google-apps.folder';
  copiasId = await buscar(`name='${CARPETA_COPIAS}' and mimeType='${tipo}' and '${carpetaId}' in parents`)
    || (await crear({ name: CARPETA_COPIAS, mimeType: tipo, parents: [carpetaId] })).id;
  return copiasId;
}
async function listarCopias() {
  const q = `'${await carpetaCopias()}' in parents and trashed=false`;
  return (await drive(API + '?' + new URLSearchParams({ q, orderBy: 'name desc', pageSize: 100, fields: 'files(id,name)' }))).files;
}
const dos = n => String(n).padStart(2, '0');
// diaria: como mucho una al día al abrir la app. Antes de borrar o restaurar se fuerza otra.
async function copiar(diaria) {
  const t = new Date(), hoy = `${t.getFullYear()}-${dos(t.getMonth() + 1)}-${dos(t.getDate())}`;
  const lista = await listarCopias();
  if (diaria && lista[0]?.name.startsWith('copia-' + hoy)) return;
  const actuales = await descargar();
  if (!actuales.relojes.length) return;
  if (lista[0] && JSON.stringify(await drive(API + '/' + lista[0].id + '?alt=media')) === JSON.stringify(actuales)) return;
  const nombre = `copia-${hoy}-${dos(t.getHours())}${dos(t.getMinutes())}${dos(t.getSeconds())}.json`;
  const f = await crear({ name: nombre, parents: [copiasId], mimeType: 'application/json' });
  await drive(SUBIR + '/' + f.id + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(actuales) });
  await tirar(lista.slice(MAXIMO_COPIAS - 1));
}
const fechaCopia = n => n.replace(/^copia-(\d+)-(\d+)-(\d+)-(\d\d)(\d\d).*$/, '$3/$2/$1, $4:$5');
async function volverA(copia) {
  if (!confirm('¿Volver a la copia del ' + fechaCopia(copia.name) + '? Se guardará antes una copia de cómo está ahora.')) return;
  try {
    aviso('Restaurando…');
    const antigua = await drive(API + '/' + copia.id + '?alt=media');
    if (!Array.isArray(antigua.relojes)) throw new Error('La copia no es válida.');
    await copiar(false);
    // saca de la papelera las fotos y documentos que usa esa copia
    let perdidos = 0;
    for (const f of antigua.relojes.flatMap(archivosDe)) {
      await drive(API + '/' + f.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"trashed":false}' }).catch(() => perdidos++);
    }
    if (await cambiar(l => l.splice(0, l.length, ...antigua.relojes), perdidos ? `Restaurado. Faltan ${perdidos} archivos que ya no están en Drive.` : 'Copia restaurada.')) vista('inicio');
  } catch (e) { aviso(e.message); }
}
async function pintarCopias(hueco) {
  try {
    const lista = await listarCopias();
    hueco.replaceChildren(...(lista.length ? lista.map(c => boton('Volver al ' + fechaCopia(c.name), () => volverA(c), 'chico'))
      : [nuevoEl('p', 'Aún no hay copias. Se crea una al abrir la app cuando hay relojes guardados.')]));
  } catch (e) { hueco.textContent = e.message; }
}

/* ---------- Copias y seguridad ---------- */
async function exportar() {
  try {
    const d = await descargar(), zip = { 'datos.json': fflate.strToU8(JSON.stringify(d)) };
    const todos = d.relojes.flatMap(archivosDe);
    for (const [n, a] of todos.entries()) { aviso(`Copiando archivo ${n + 1} de ${todos.length}…`); zip['archivos/' + a.id] = new Uint8Array(await (await bajar(a.id)).arrayBuffer()); }
    entregar(new Blob([fflate.zipSync(zip, { level: 0 })], { type: 'application/zip' }), 'copia-my-watches-' + new Date().toISOString().slice(0, 10) + '.zip');
    poner('exportado', Date.now());
    aviso('Copia preparada. Guárdala en Archivos (iCloud Drive).');
  } catch (e) { aviso(e.message); }
}
// Recupera solo los relojes que no estén ya, para no duplicar
function restaurar() {
  elegir('.zip,application/zip', async ([f]) => {
    try {
      const zip = fflate.unzipSync(new Uint8Array(await f.arrayBuffer()));
      const copia = JSON.parse(fflate.strFromU8(zip['datos.json']));
      const faltan = copia.relojes.filter(r => !reloj(r.id));
      for (const [n, r] of faltan.entries()) {
        aviso(`Restaurando reloj ${n + 1} de ${faltan.length}…`);
        for (const a of archivosDe(r)) {
          const bytes = zip['archivos/' + a.id];
          if (!bytes) throw new Error('La copia está incompleta.');
          const nuevo = await subir(new Blob([bytes], { type: a.mime }), a.nombre);
          if (r.principal === a.id) r.principal = nuevo.id;
          a.id = nuevo.id;
        }
        if (!await cambiar(l => { if (!l.some(x => x.id === r.id)) l.push(r); })) return;
      }
      aviso('Relojes recuperados: ' + faltan.length);
    } catch (e) { aviso('No se pudo restaurar: ' + e.message); }
  });
}
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const deB64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const azar = () => crypto.getRandomValues(new Uint8Array(32));
async function activarFaceID() {
  try {
    const c = await navigator.credentials.create({ publicKey: { challenge: azar(), rp: { name: 'MY WATCHES' },
      user: { id: azar(), name: 'MY WATCHES', displayName: 'MY WATCHES' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' } } });
    poner('faceid', b64(c.rawId)); aviso('Face ID activado en este iPhone.');
  } catch { aviso('No se ha podido activar Face ID.'); }
}
async function pedirFaceID() {
  try {
    await navigator.credentials.get({ publicKey: { challenge: azar(), userVerification: 'required', allowCredentials: [{ type: 'public-key', id: deB64(leer('faceid')) }] } });
    return true;
  } catch { return false; }
}
function ajustes() {
  const historial = nuevoEl('div', 'Buscando copias…'); pintarCopias(historial);
  $('ficha').replaceChildren(nuevoEl('h2', 'Ajustes'), nuevoEl('p'),
    bloque('Copias automáticas', nuevoEl('p', 'Se guardan en tu Drive. Se conservan las 30 últimas.'), historial),
    bloque('Copia completa, con fotos y documentos', boton('Exportar copia completa', exportar), boton('Restaurar una copia', restaurar, 'sec')),
    bloque('Catálogo', boton('Crear catálogo PDF de la colección', () => crearPDF(datos.relojes.filter(r => !r.ventaFecha)))),
    bloque('Bloqueo', leer('faceid') ? boton('Desactivar Face ID', async () => { if (await pedirFaceID()) { quitar('faceid'); ajustes(); } }, 'sec')
      : boton('Activar Face ID', async () => { await activarFaceID(); ajustes(); })),
    boton('Cerrar sesión', salir, 'peligro'));
  vista('ficha'); marcar('vAjustes');
}

/* ---------- Arranque ---------- */
function cerrar() { $('cabecera').hidden = false; quitar('token'); quitar('caduca'); carpetaId = ficheroId = copiasId = undefined; $('candado').hidden = true; $('visor').hidden = true; mostrar(false); }
async function salir() {
  cerrar(); quitar('borrador'); memoria.clear(); datos = { relojes: [] };
  $('lista').replaceChildren(); $('ficha').replaceChildren(); $('avisos').replaceChildren(); aviso('');
  if (window.caches) await caches.delete('mw');
}
async function cargar() {
  mostrar(true); vista('inicio');
  $('nuevo').disabled = true; aviso('Abriendo tu colección…');
  try {
    await preparar(); datos = await descargar(); pintar(); $('nuevo').disabled = false;
    copiar(true).catch(e => aviso('No se pudo hacer la copia automática: ' + e.message));
    aviso(leer('borrador') ? 'Tienes algo sin guardar: vuelve a abrir ese formulario para recuperarlo.' : '');
  } catch (e) { aviso(e.message); }
}
function bloquear() {
  $('coleccion').hidden = $('acceso').hidden = true; $('visor').hidden = true; $('candado').hidden = false;
}
async function iniciar() {
  $('cliente').value = leer('cliente') || '';
  $('direccion').textContent = AQUI;
  $('entrar').onclick = entrar;
  $('nuevo').onclick = () => { aviso(''); editar(null); };
  $('salirCandado').onclick = salir;
  $('vInicio').onclick = () => vista('inicio');
  $('verValor').onclick = () => { verValor = !verValor; pintar(); };
  andar();
  $('buscar').oninput = $('fMarca').onchange = $('fMov').onchange = $('orden').onchange = $('fEstado').onchange = pintar;
  $('vista').onclick = () => { poner('vista', leer('vista') === 'lista' ? 'cuadricula' : 'lista'); pintar(); };
  $('vReg').onclick = () => registros();
  $('vAjustes').onclick = ajustes;
  $('desbloquear').onclick = async () => { if (await pedirFaceID()) { $('candado').hidden = true; cargar(); } };
  recogerRespuesta();
  if (!leer('token') || Date.now() > Number(leer('caduca'))) return mostrar(false);
  if (leer('faceid')) return bloquear();
  await cargar();
}
iniciar();
