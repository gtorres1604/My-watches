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

// ID de cliente: identifica a la app, no a la persona; no es una contraseña.
const CLIENTE_FIJO = '614845491635-md3jnmn3q34u6d2cjeosm0516ud3smcf.apps.googleusercontent.com';
function entrar() {
  if (!navigator.onLine) return aviso('Sin conexión: para entrar con Google necesitas internet.');
  const id = CLIENTE_FIJO || $('cliente').value.trim();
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

let sinRed = false;
const SOLO_CONSULTA = 'Sin conexión: puedes consultar, pero no guardar cambios.';
const sesionValida = () => leer('token') && Date.now() < Number(leer('caduca'));
async function guardarLocal() {
  try { if (window.caches) await (await caches.open('mw')).put('./datos-locales.json', new Response(JSON.stringify(datos))); } catch {}
}
async function leerLocal() {
  const r = window.caches && await (await caches.open('mw')).match('./datos-locales.json');
  return r ? r.json() : null;
}
// Descarga en segundo plano las fotos y documentos que falten, para tenerlos sin conexión.
async function guardarArchivos() {
  if (!window.caches) return;
  for (const a of [...datos.relojes, ...(datos.deseos || [])].flatMap(archivosDe)) {
    if (sinRed || !sesionValida()) return;
    try { await bajar(a.id); } catch {}
  }
}
function modoSinRed(activo) {
  sinRed = activo; $('sinred').hidden = !activo; $('nuevo').disabled = activo;
}
async function abrirSinRed() {
  const local = await leerLocal();
  if (!local) { mostrar(false); return aviso('Todavía no hay datos guardados en este móvil. Entra una vez con internet.'); }
  mostrar(true); vista('dash'); datos = local; modoSinRed(true); pintar(); aviso('');
}
async function drive(url, opciones = {}) {
  if (sinRed) throw new Error(SOLO_CONSULTA);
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
  ['Identificación', [['marca','Marca'],['modelo','Modelo'],['mote','Nombre por el que se conoce (mote)'],['referencia','Referencia'],['refCaja','Referencia de la caja'],['serie','Número de serie'],
    ['movimiento','Movimiento',['Automático','Manual','Cuarzo','Digital','Solar','Otro']],['pila','Tipo de pila'],['calibre','Calibre'],['precision','Precisión oficial del movimiento'],['complicaciones','Complicaciones','multi'],['material','Material de la caja'],
    ['diametro','Diámetro de la caja (mm)','decimal'],['anchoCorrea','Ancho de la correa (mm)','decimal'],['cristal','Tipo de cristal'],['resistencia','Resistencia al agua'],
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
  ['descripcion','Qué se ha hecho','area'],['relojero','Relojería o relojero','taller'],['importe','Importe','decimal'],['moneda','Moneda',MONEDAS],
  ['refFactura','Número de factura'],['garantiaMeses','Garantía (meses)','numeric'],['garantiaHasta','Garantía hasta','vence'],
  ['proxima','Próxima revisión','date'],['observaciones','Observaciones','area']];
const ACC = [['tipo','Tipo de accesorio',['Correa','Brazalete','Hebilla','Cierre','Eslabones','Corona','Otra pieza']],['marca','Marca'],['referencia','Referencia'],['ancho','Ancho en mm (correas)','decimal'],['tienda','Tienda'],['material','Material'],['color','Color'],
  ['original','Original o compatible',['Original','Compatible']],['estado','Estado'],['fecha','Fecha de adquisición','date'],['precio','Precio','decimal'],['moneda','Moneda',MONEDAS],['observaciones','Observaciones','area']];
const COMPLICACIONES = ['Fecha','Indicador de día','Gran fecha','Cronógrafo','Taquímetro','Telémetro','Pulsómetro','Fase lunar','GMT o doble huso','Hora mundial','Reserva de marcha','Calendario anual','Calendario perpetuo','Segundero pequeño','Alarma','Bisel giratorio','Tourbillon','Repetidor de minutos'];
const TIPOS_FOTO = ['Principal','Esfera','Parte trasera','Tapa','Movimiento','Lateral','Cierre','Corona','Caja y estuche','Detalle'];
const FACTURA_TALLER = 'Factura de mantenimiento o revisión';
const TIPOS_DOC = ['Factura de compra', FACTURA_TALLER,'Certificado de autenticidad','Tarjeta de garantía','Manual','Documentación original','Certificado de revisión','Otro'];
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
  for (const id of ['dash', 'estad', 'inicio', 'ficha', 'formulario']) $(id).hidden = id !== cual;
  $(cual).classList.remove('entra'); void $(cual).offsetWidth; $(cual).classList.add('entra');
  $('cabecera').hidden = cual !== 'dash';
  $('ajustar').hidden = false;
  $('barra').hidden = cual === 'formulario';
  if (cual === 'inicio') marcar('vInicio');
  if (cual === 'dash') marcar('vDash');
  if (cual === 'estad') marcar('vEst');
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
const cambiar = (cambio, mensaje) => cambiarTodo(d => cambio(d.relojes), mensaje);
function cambiarTodo(cambio, mensaje = 'Guardado en tu Drive.') {
  const tarea = cola.then(async () => {
    aviso('Guardando…');
    try {
      const ultimos = await descargar();
      cambio(ultimos);
      await escribir(ultimos);
      datos = ultimos; guardarLocal(); pintar(); aviso(mensaje);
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
function imagen(id, texto = '') { const i = nuevoEl('img'); i.alt = texto; i.addEventListener('load', () => i.classList.add('cargada')); url(id).then(u => i.src = u).catch(e => aviso(e.message)); return i; }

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
async function subir(blob, nombre, padre = carpetaId) {
  const mime = blob.type || 'application/octet-stream';
  const r = await drive(SUBIR + '?uploadType=resumable', { method: 'POST', crudo: true,
    headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': mime }, body: JSON.stringify({ name: nombre, parents: [padre] }) });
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
function pedirNumero(valor = '') {
  return new Promise(ok => {
    const caja = nuevoEl('div'), i = nuevoEl('input'), l = nuevoEl('label', 'Número de factura (opcional)');
    i.value = valor; l.append(i);
    const fin = v => { $('dialogo').hidden = true; ok(v); };
    caja.append(l, boton('Guardar', () => fin(i.value.trim())), boton('Ahora no', () => fin(null), 'texto'));
    $('dialogo').replaceChildren(caja); $('dialogo').hidden = false;
  });
}
const intervencionDe = d => datos.relojes.flatMap(r => r.mant || []).find(m => (m.docs || []).some(x => x.id === d.id));
const numeroDe = d => intervencionDe(d)?.refFactura || d.numero || '';
async function cambiarNumero(rid, d) {
  const n = await pedirNumero(numeroDe(d));
  if (n === null) return;
  await enReloj(rid, r => {
    const m = (r.mant || []).find(x => (x.docs || []).some(y => y.id === d.id));
    if (m) m.refFactura = n;
    const poner_ = x => { for (const y of x.docs || []) if (y.id === d.id) y.numero = n; (x.mant || []).forEach(poner_); (x.acc || []).forEach(poner_); };
    poner_(r);
  }, 'Número de factura guardado.');
  abrir(rid);
}
// Nombre claro de cada documento: si es de una intervención se dice de cuál
function claseDoc(d, m = intervencionDe(d)) {
  const tipo = d.tipo || 'Documento';
  if (!m) return tipo;
  const de = m.tipo && m.tipo !== 'Otro' ? m.tipo.toLowerCase() : 'mantenimiento';
  return (/^Factura/.test(tipo) ? 'Factura de ' + de : tipo + ', ' + de) + (m.fecha ? ' (' + dia(m.fecha) + ')' : '');
}
// Pregunta a qué intervención corresponde una factura, o permite anotar una nueva
function pedirIntervencion(r) {
  return new Promise(ok => {
    const caja = nuevoEl('div'), s = nuevoEl('select'), l = nuevoEl('label', '¿De qué mantenimiento o revisión es?');
    for (const m of [...(r.mant || [])].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))) {
      const o = nuevoEl('option', m.tipo + ', ' + dia(m.fecha)); o.value = m.id; s.append(o);
    }
    const otra = nuevoEl('option', 'Otra: anotarla ahora'); otra.value = ''; s.append(otra); l.append(s);
    const fecha = nuevoEl('input'); fecha.type = 'date'; fecha.value = hoyISO();
    const lf = nuevoEl('label', 'Fecha de la intervención'); lf.append(fecha);
    const tipo = selector(MANT.find(c => c[0] === 'tipo')[2]), lt = nuevoEl('label', 'Qué fue'); lt.append(tipo);
    const ver_ = () => lf.hidden = lt.hidden = !!s.value;
    s.onchange = ver_; ver_();
    const fin = v => { $('dialogo').hidden = true; ok(v); };
    caja.append(l, lf, lt, boton('Continuar', () => fin(s.value ? { id: s.value } : { fecha: fecha.value || hoyISO(), tipo: tipo.value || 'Otro' })), boton('Cancelar', () => fin(null), 'texto'));
    $('dialogo').replaceChildren(caja); $('dialogo').hidden = false;
  });
}
// Devuelve la intervención elegida, creándola si es nueva
function intervencionElegida(r, e) {
  let m = (r.mant || []).find(x => x.id === e.id);
  if (!m) { m = { id: crypto.randomUUID(), fecha: e.fecha, tipo: e.tipo }; r.mant = [...(r.mant || []), m]; }
  return m;
}
// Corrige el tipo de un documento ya subido y lo coloca donde corresponde
async function cambiarTipo(rid, d) {
  const tipo = await new Promise(ok => {
    const caja = nuevoEl('div'), s = selector(TIPOS_DOC), l = nuevoEl('label', 'Tipo de documento'); l.append(s);
    if (TIPOS_DOC.includes(d.tipo)) s.value = d.tipo;
    const fin = v => { $('dialogo').hidden = true; ok(v); };
    caja.append(l, boton('Guardar', () => fin(s.value)), boton('Cancelar', () => fin(null), 'texto'));
    $('dialogo').replaceChildren(caja); $('dialogo').hidden = false;
  });
  if (!tipo) return;
  let elegida = null;
  if (tipo === FACTURA_TALLER && !(elegida = await pedirIntervencion(reloj(rid)))) return;
  if (await enReloj(rid, r => {
    const origen = (r.mant || []).find(m => (m.docs || []).some(x => x.id === d.id));
    const doc = [r, ...(r.mant || [])].flatMap(x => x.docs || []).find(x => x.id === d.id);
    if (!doc) return;
    doc.tipo = tipo;
    // una factura de compra no pertenece a ninguna intervención
    const destino = elegida ? intervencionElegida(r, elegida) : tipo === 'Factura de compra' ? r : origen || r;
    if (destino === (origen || r)) return;
    const de = origen || r;
    if (origen?.refFactura && origen.docs.length === 1) { doc.numero = origen.refFactura; delete origen.refFactura; }
    de.docs = de.docs.filter(x => x.id !== d.id);
    destino.docs = [...(destino.docs || []), doc];
    if (destino !== r && doc.numero && !destino.refFactura) destino.refFactura = doc.numero;
  }, 'Documento actualizado.')) abrir(rid);
}
function adjuntar(rid, destino, clave, accept, extra) {
  elegir(accept, async files => {
    const nuevos = [];
    let elegida = null;
    if (clave === 'docs' && extra().tipo === FACTURA_TALLER && destino(reloj(rid)) === reloj(rid)) {
      elegida = await pedirIntervencion(reloj(rid));
      if (!elegida) return aviso('No se ha subido nada.');
    }
    try {
      const r0 = reloj(rid), listas = clave === 'fotos' ? await prepararFotos(files, destino(r0) === r0 && !portada(r0)) : null;
      if (clave === 'fotos' && !listas) return;
      for (const [n, f] of files.entries()) {
        aviso(`Subiendo ${n + 1} de ${files.length}…`);
        const blob = listas ? listas[n].blob : await reducir(f);
        const nombre = listas ? listas[n].nombre : blob === f ? f.name : conExtension(f.name);
        nuevos.push({ ...(await subir(blob, nombre)), fecha: new Date().toISOString().slice(0, 10), ...extra() });
      }
    } catch (e) { aviso(e.message); }
    let numero = null;
    if (nuevos.length && clave === 'docs' && nuevos[0].tipo?.startsWith('Factura')) {
      aviso('');
      const r = reloj(rid); numero = await pedirNumero((elegida ? r.mant?.find(m => m.id === elegida.id) : destino(r))?.refFactura || '');
    }
    if (nuevos.length && await enReloj(rid, r => {
      const d = elegida ? intervencionElegida(r, elegida) : destino(r);
      if (numero) { if ((r.mant || []).includes(d)) d.refFactura = numero; else for (const x of nuevos) x.numero = numero; }
      d[clave] = [...(d[clave] || []), ...nuevos];
    })) abrir(rid);
  });
}

/* ---------- Confirmación ---------- */
function confirmar(texto, si = 'Eliminar') {
  return new Promise(ok => {
    const caja = nuevoEl('div'), cerrarD = v => { $('dialogo').hidden = true; ok(v); };
    caja.append(nuevoEl('p', texto), boton(si, () => cerrarD(true)), boton('Cancelar', () => cerrarD(false), 'texto'));
    $('dialogo').replaceChildren(caja); $('dialogo').hidden = false;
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
  if (!await confirmar('¿Eliminar este archivo?')) return;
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
// Antes de subir: cada foto pasa por el encuadre y se guarda ya recortada y girada.
const conExtension = n => n.replace(/\.\w+$/, '') + '.jpg';
function encuadrarNueva(blob, titulo, redondo) {
  return new Promise(ok => {
    const u = URL.createObjectURL(blob), img = nuevoEl('img'), aj = { z: 1, x: 0, y: 0, r: 0 };
    aviso(''); img.alt = 'Foto nueva'; img.addEventListener('load', () => img.classList.add('cargada')); img.src = u;
    const fin = v => { $('visor').hidden = true; $('visor').replaceChildren(); URL.revokeObjectURL(u); ok(v); };
    editorEncuadre(img, aj, redondo, titulo, () => fin(null), boton('Subir', () => fin(aj)), boton('Subir la original', () => fin({ z: 1, x: 0, y: 0, r: 0 }), 'texto'));
  });
}
async function hornear(blob, aj) {
  const u = URL.createObjectURL(blob), img = new Image(); img.src = u;
  try {
    await img.decode();
    const lado = Math.min(img.width, img.height), S = Math.max(800, Math.min(1800, Math.round(lado / Math.max(1, aj.z))));
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = S;
    // el hueco que pueda quedar al girar o reducir se rellena con el color medio de la foto
    g.drawImage(img, 0, 0, 1, 1); const [r, v, a] = g.getImageData(0, 0, 1, 1).data;
    g.fillStyle = `rgb(${r},${v},${a})`; g.fillRect(0, 0, S, S);
    const k = S / lado;
    g.translate(S / 2 + aj.x * S / 100, S / 2 + aj.y * S / 100); g.rotate(aj.r * Math.PI / 180); g.scale(aj.z, aj.z);
    g.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k);
    return await new Promise((ok, mal) => c.toBlob(b => b ? ok(b) : mal(new Error('No se pudo procesar la foto.')), 'image/jpeg', 0.88));
  } finally { URL.revokeObjectURL(u); }
}
// Devuelve las fotos listas para subir, o null si se cancela.
// primeraEsPrincipal: la primera foto de un reloj que aún no tiene ninguna
async function prepararFotos(files, primeraEsPrincipal) {
  const listas = [];
  for (const [n, f] of files.entries()) {
    let blob = await reducir(f), nombre = blob === f ? f.name : conExtension(f.name);
    const aj = await encuadrarNueva(blob, files.length > 1 ? `Foto ${n + 1} de ${files.length}` : 'Encuadre', primeraEsPrincipal && !n);
    if (!aj) { aviso('No se ha subido ninguna foto.'); return null; }
    if (aj.z !== 1 || aj.x || aj.y || aj.r % 360) { blob = await hornear(blob, aj); nombre = conExtension(nombre); }
    listas.push({ blob, nombre });
  }
  return listas;
}
function conEncuadre(img, aj) { if (aj) img.addEventListener('load', () => encuadrar(img, aj)); return img; }
function ajustarFoto(rid, f) {
  const aj = { z: 1, x: 0, y: 0, r: 0, ...f.ajuste };
  const guardar = async () => {
    const buscar = x => { for (const y of x.fotos || []) if (y.id === f.id) y.ajuste = aj; (x.mant || []).forEach(buscar); (x.acc || []).forEach(buscar); };
    if (await enReloj(rid, buscar, 'Encuadre guardado.')) { $('visor').hidden = true; abrir(rid); }
  };
  editorEncuadre(imagen(f.id, f.tipo || 'Foto'), aj, f.id === portada(reloj(rid))?.id, 'Encuadre', () => $('visor').hidden = true, boton('Guardar', guardar));
}
function editorEncuadre(img, aj, redondo, titulo, alCancelar, principal, ...extra) {
  const marco = nuevoEl('div', undefined, 'marco editor'), cara = nuevoEl('span', undefined, 'cara');
  if (!redondo) marco.classList.add('cuadrado');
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
      // giro con dos dedos
      const ang = p => Math.atan2(p[1] - otro[1], p[0] - otro[0]) * 180 / Math.PI;
      aj.r += ((ang(ahora) - ang(antes) + 540) % 360) - 180;
      cuarto = base(); ponerGiro();
    } else {
      aj.x += (ahora[0] - antes[0]) * 100 / cara.clientWidth;
      aj.y += (ahora[1] - antes[1]) * 100 / cara.clientHeight;
    }
    dedos.set(e.pointerId, ahora); pintarEncuadre();
  };
  const etiqueta = nuevoEl('label', 'Tamaño'); etiqueta.append(zoom);
  const giro = nuevoEl('input'); giro.type = 'range'; giro.min = -45; giro.max = 45; giro.step = 0.5;
  const base = () => Math.round(aj.r / 90) * 90, ponerGiro = () => giro.value = aj.r - base();
  let cuarto = base(); ponerGiro();
  giro.oninput = () => { aj.r = cuarto + Number(giro.value); pintarEncuadre(); };
  const etiquetaGiro = nuevoEl('label', 'Inclinación'); etiquetaGiro.append(giro);
  $('visor').replaceChildren(barraEditar('Cancelar', alCancelar, titulo, principal), nuevoEl('p', 'Arrastra la foto para centrarla. Con dos dedos puedes ampliarla y girarla, o usa las barras.'), marco, etiqueta, etiquetaGiro,
    boton('Girar 90°', () => { aj.r = (aj.r + 90) % 360; cuarto = base(); ponerGiro(); pintarEncuadre(); }, 'sec'),
    boton('Restablecer', () => { Object.assign(aj, { z: 1, x: 0, y: 0, r: 0 }); zoom.value = 1; cuarto = 0; ponerGiro(); pintarEncuadre(); }, 'sec'), ...extra);
  $('visor').hidden = false; $('visor').scrollTop = 0;
}
function ampliar(rid, fotos, n, principal) {
  const f = fotos[n], ir = d => ampliar(rid, fotos, (n + d + fotos.length) % fotos.length, principal);
  const img = imagen(f.id, f.tipo || 'Foto'); img.className = 'grande';
  let x0 = null;
  img.onpointerdown = e => x0 = e.clientX;
  img.onpointerup = e => { if (x0 !== null && Math.abs(e.clientX - x0) > 50 && fotos.length > 1) ir(e.clientX < x0 ? 1 : -1); x0 = null; };
  const partes = [img];
  if (fotos.length > 1) {
    const paso = nuevoEl('div', undefined, 'paso'), tira = nuevoEl('div', undefined, 'tira');
    paso.append(boton('‹', () => ir(-1), 'sec'), nuevoEl('span', (f.tipo || 'Foto') + ', ' + (n + 1) + ' de ' + fotos.length), boton('›', () => ir(1), 'sec'));
    fotos.forEach((g, i) => { const b = boton('', () => ampliar(rid, fotos, i, principal)); b.append(imagen(g.id)); b.setAttribute('aria-current', i === n); b.setAttribute('aria-label', 'Foto ' + (i + 1)); tira.append(b); });
    partes.push(paso, tira);
  }
  const borrar = () => quitarArchivo(rid, f);
  const categoria = nuevoEl('select'); opciones(categoria, 'Sin categoría', TIPOS_FOTO); categoria.value = f.tipo || '';
  categoria.onchange = async () => {
    const tipo = categoria.value; categoria.disabled = true;
    const ok = await enReloj(rid, r => {
      const marcar_ = x => { for (const y of x.fotos || []) if (y.id === f.id) y.tipo = tipo; (x.mant || []).forEach(marcar_); (x.acc || []).forEach(marcar_); };
      marcar_(r);
      if (tipo === 'Principal' && r.fotos?.some(y => y.id === f.id)) r.principal = f.id;
    }, 'Categoría guardada.');
    if (ok) { f.tipo = tipo; abrir(rid); ampliar(rid, fotos, n, principal); } else { categoria.disabled = false; categoria.value = f.tipo || ''; }
  };
  const etiqueta = nuevoEl('label', 'Categoría de la foto'); etiqueta.append(categoria); partes.push(etiqueta);
  partes.push(boton('Ajustar encuadre', () => ajustarFoto(rid, f)));
  if (principal) partes.push(boton('Usar como principal', async () => { if (await enReloj(rid, r => r.principal = f.id)) { $('visor').hidden = true; abrir(rid); } }, 'sec'));
  partes.push(boton('Compartir o descargar', () => ver(f, [boton('Eliminar foto', borrar, 'peligro')]), 'sec'), boton('Eliminar foto', borrar, 'peligro'));
  visor(...partes);
}
function galeria(rid, fotos, principal) {
  const g = nuevoEl('div', undefined, 'fotos');
  (fotos || []).forEach((f, n) => {
    const fig = nuevoEl('figure'), i = conEncuadre(imagen(f.id, f.tipo || 'Foto'), f.ajuste), hueco = nuevoEl('div', undefined, 'recorte');
    hueco.append(i); hueco.tabIndex = 0; hueco.setAttribute('role', 'button'); hueco.setAttribute('aria-label', 'Ampliar ' + (f.tipo || 'foto'));
    hueco.onclick = () => ampliar(rid, fotos, n, principal);
    hueco.onkeydown = e => { if (e.key === 'Enter') hueco.onclick(); };
    fig.append(hueco, nuevoEl('figcaption', f.tipo || '')); g.append(fig);
  });
  return g;
}
const portada = r => (r.fotos || []).find(f => f.id === r.principal) || (r.fotos || []).find(f => f.tipo === 'Principal') || r.fotos?.[0];
function documento(d, alAbrir, titulo) {
  const b = boton('', alAbrir, 'documento sec');
  const ext = (d.nombre.split('.').pop() || '').slice(0, 4).toUpperCase();
  b.append(nuevoEl('i', ext), nuevoEl('b', titulo || claseDoc(d)), ...(numeroDe(d) ? [nuevoEl('small', 'Factura n.º ' + numeroDe(d))] : []), nuevoEl('small', d.nombre), nuevoEl('small', dia(d.fecha)));
  return b;
}
function listaDocs(rid, docs) {
  if (!docs?.length) return [];
  const g = nuevoEl('div', undefined, 'biblioteca');
  g.append(...docs.map(d => documento(d, () => ver(d, [boton('Número de factura', () => { $('visor').hidden = true; cambiarNumero(rid, d); }, 'sec'), boton('Cambiar tipo', () => { $('visor').hidden = true; cambiarTipo(rid, d); }, 'sec'), boton('Eliminar documento', () => quitarArchivo(rid, d), 'peligro')]))));
  return [g];
}
function selector(valores) { const s = nuevoEl('select'); s.replaceChildren(...valores.map(v => nuevoEl('option', v))); return s; }

/* ---------- Formularios ---------- */
// Fecha de vencimiento: la de la intervención más los meses. Si ese mes no tiene el día, el último.
function sumarMeses(fecha, meses) {
  const n = parseInt(meses, 10);
  if (!fecha || !(n > 0) || n > 600) return '';
  const [a, m, d] = fecha.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m - 1 + n + 1, 0));
  ultimo.setUTCDate(Math.min(d, ultimo.getUTCDate()));
  return ultimo.toISOString().slice(0, 10);
}
function barraEditar(salida, alSalir, titulo, principal) {
  const b = nuevoEl('div', undefined, 'barra-editar');
  b.append(boton(salida, alSalir, 'sec'), nuevoEl('span', titulo), principal);
  return b;
}
function formulario(secciones, inicial, clave, alGuardar, volver, conFotos) {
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
      if (tipo === 'multi') {
        const caja = nuevoEl('fieldset', undefined, 'chips'), elegidas = (valores[k] || '').split(', ').filter(Boolean);
        caja.append(nuevoEl('legend', etiqueta));
        for (const nombre of [...new Set([...COMPLICACIONES, ...elegidas])]) {
          const l = nuevoEl('label'), i = nuevoEl('input'); i.type = 'checkbox'; i.value = nombre; i.checked = elegidas.includes(nombre);
          l.append(i, nuevoEl('span', nombre)); caja.append(l);
        }
        Object.defineProperty(caja, 'value', { get: () => [...caja.querySelectorAll('input:checked')].map(i => i.value).join(', ') });
        caja.onchange = () => poner('borrador', JSON.stringify({ clave, valores: actuales() }));
        controles[k] = caja; d.append(caja);
        continue;
      }
      if (tipo === 'vence') {
        const texto = nuevoEl('p', undefined, 'total');
        const calcular = () => {
          const fin = sumarMeses(controles.fecha?.value, controles.garantiaMeses?.value);
          texto.textContent = fin ? 'Garantía hasta el ' + dia(fin) : 'Pon la fecha y los meses de garantía para calcular cuándo vence.';
          return fin;
        };
        Object.defineProperty(texto, 'value', { get: calcular });
        controles[k] = texto; d.append(texto);
        for (const x of [controles.fecha, controles.garantiaMeses]) x?.addEventListener('input', calcular);
        calcular();
        continue;
      }
      if (tipo === 'taller') {
        const c = nuevoEl('select'), nombres = relojerias().map(x => x.nombre);
        if (valores[k] && valores[k] !== '__nueva' && !nombres.includes(valores[k])) nombres.push(valores[k]);
        opciones(c, '—', nombres);
        const o = nuevoEl('option', '+ Registrar nueva relojería'); o.value = '__nueva'; c.append(o);
        c.value = valores[k] || '';
        const alta = nuevoEl('div');
        const guardarBorrador = () => poner('borrador', JSON.stringify({ clave, valores: actuales() }));
        for (const [n2, et, modo] of [['nueva_nombre', 'Nombre de la relojería'], ['nueva_telefono', 'Teléfono', 'tel'], ['nueva_direccion', 'Dirección']]) {
          const i = nuevoEl('input'); if (modo) i.inputMode = modo; i.value = valores[n2] || ''; i.oninput = guardarBorrador; controles[n2] = i;
          const l2 = nuevoEl('label', et); l2.append(i); alta.append(l2);
        }
        alta.hidden = c.value !== '__nueva';
        c.oninput = () => { alta.hidden = c.value !== '__nueva'; guardarBorrador(); };
        controles[k] = c;
        const l = nuevoEl('label', etiqueta); l.append(c); d.append(l, alta);
        continue;
      }
      const lista = Array.isArray(tipo);
      const c = nuevoEl(lista ? 'select' : tipo === 'area' ? 'textarea' : 'input');
      if (lista) opciones(c, '—', tipo);
      else if (tipo === 'date') c.type = 'date';
      else if (tipo && tipo !== 'area') c.inputMode = tipo;
      if (k === 'pila') c.placeholder = 'Ej.: SR626SW (377)';
      if (k === 'precision') c.placeholder = 'Ej.: -2/+2 segundos al día';
      c.value = valores[k] || '';
      c.oninput = () => poner('borrador', JSON.stringify({ clave, valores: actuales() }));
      controles[k] = c;
      const l = nuevoEl('label', etiqueta); l.append(c); d.append(l);
    }
    partes.push(s);
  }
  // la pila solo se pide en relojes de cuarzo o digitales
  if (controles.pila) {
    const verPila = () => controles.pila.parentElement.hidden = !conPila(controles.movimiento.value);
    controles.movimiento.addEventListener('input', verPila); verPila();
  }
  let archivos = null;
  if (conFotos) {
    archivos = nuevoEl('input'); archivos.type = 'file'; archivos.accept = 'image/*'; archivos.multiple = true;
    const l = nuevoEl('label', 'Añadir fotos de este elemento'); l.append(archivos);
    const s = nuevoEl('section'); s.append(l); partes.push(s);
  }
  $('formulario').replaceChildren(...partes);
  $('formulario').onsubmit = async ev => {
    ev.preventDefault(); ok.disabled = true;
    if (await alGuardar(actuales(), [...(archivos?.files || [])])) quitar('borrador');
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
  formulario([[titulo, campos]], e || { moneda: 'EUR' }, clave + ':' + r.id + ':' + (e?.id || 'nueva'), async (v, archivos) => {
    if (!v.tipo || (clave === 'mant' && !v.fecha)) { aviso(clave === 'mant' ? 'Indica fecha y tipo.' : 'Indica el tipo.'); return false; }
    let alta = null;
    if (v.relojero === '__nueva') {
      if (!v.nueva_nombre) { aviso('Escribe el nombre de la relojería.'); return false; }
      alta = { id: crypto.randomUUID(), nombre: v.nueva_nombre, telefono: v.nueva_telefono, direccion: v.nueva_direccion };
      v.relojero = alta.nombre;
    }
    for (const k of Object.keys(v)) if (k.startsWith('nueva_')) delete v[k];
    const nuevas = [];
    try {
      const listas = await prepararFotos(archivos);
      if (!listas) return false;
      for (const [n, { blob, nombre }] of listas.entries()) {
        aviso(`Subiendo foto ${n + 1} de ${listas.length}…`);
        nuevas.push({ ...(await subir(blob, nombre)), fecha: new Date().toISOString().slice(0, 10) });
      }
    } catch (err) { aviso('No se pudo subir la foto: ' + err.message); return false; }
    const ok = await cambiarTodo(t => {
      const x = t.relojes.find(y => y.id === r.id);
      if (!x) throw new Error('Ese reloj ya no existe.');
      if (alta && !(t.relojerias || []).some(y => simple(y.nombre) === simple(alta.nombre))) t.relojerias = [...(t.relojerias || []), alta];
      x[clave] = x[clave] || [];
      const i = x[clave].findIndex(y => y.id === id);
      if (i < 0) x[clave].push({ id, ...v, ...(nuevas.length ? { fotos: nuevas } : {}) });
      else x[clave][i] = { ...x[clave][i], ...v, ...(nuevas.length ? { fotos: [...(x[clave][i].fotos || []), ...nuevas] } : {}) };
    });
    if (ok) abrir(r.id);
    return ok;
  }, () => abrir(r.id), clave === 'acc');
}
async function borrarEntrada(rid, clave, e) {
  if (!await confirmar('¿Eliminar este registro y sus archivos?')) return;
  try { await copiar(false); } catch (e) { return aviso('No se ha borrado: ' + e.message); }
  if (await enReloj(rid, r => r[clave] = r[clave].filter(x => x.id !== e.id), 'Eliminado.')) { await tirar(archivosDe(e)); abrir(rid); }
}

/* ---------- Relojerías ---------- */
const TALLER = [['nombre','Nombre'],['telefono','Teléfono','tel'],['direccion','Dirección'],['email','Correo electrónico','email'],['web','Página web','url'],['notas','Notas','area']];
const relojerias = () => [...(datos.relojerias || [])].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
function enlace(texto, href) { const a = nuevoEl('a', texto, 'contacto'); a.href = href; if (href.startsWith('http')) { a.target = '_blank'; a.rel = 'noopener'; } return a; }
function contacto(t) {
  const c = nuevoEl('div', undefined, 'contactos');
  if (t.telefono) c.append(enlace('Llamar al ' + t.telefono, 'tel:' + t.telefono.replace(/[^\d+]/g, '')));
  if (t.direccion) c.append(enlace(t.direccion, 'https://maps.apple.com/?q=' + encodeURIComponent(t.direccion)));
  if (t.email) c.append(enlace(t.email, 'mailto:' + encodeURIComponent(t.email).replace('%40', '@')));
  if (t.web) c.append(enlace(t.web, /^https?:\/\//i.test(t.web) ? t.web : 'https://' + t.web));
  return c;
}
function editarTaller(t) {
  const id = t?.id || crypto.randomUUID();
  formulario([['Relojería', TALLER]], t || {}, 'taller:' + (t?.id || 'nueva'), async v => {
    if (!v.nombre) { aviso('Escribe el nombre.'); return false; }
    if (relojerias().some(x => x.id !== id && simple(x.nombre) === simple(v.nombre))) { aviso('Ya tienes una relojería con ese nombre.'); return false; }
    const ok = await cambiarTodo(d => {
      d.relojerias = d.relojerias || [];
      const i = d.relojerias.findIndex(x => x.id === id);
      if (i < 0) return d.relojerias.push({ id, ...v });
      const antes = d.relojerias[i].nombre;
      d.relojerias[i] = { ...d.relojerias[i], ...v };
      for (const r of d.relojes) for (const m of r.mant || []) if (m.relojero === antes) m.relojero = v.nombre;
    });
    if (ok) registros('Relojerías');
    return ok;
  }, () => registros('Relojerías'));
}
async function borrarTaller(t) {
  if (!await confirmar('¿Eliminar ' + t.nombre + '? El nombre seguirá en los mantenimientos ya registrados.')) return;
  if (await cambiarTodo(d => d.relojerias = (d.relojerias || []).filter(x => x.id !== t.id), 'Eliminada.')) registros('Relojerías');
}
function listaTalleres() {
  const cuerpo = nuevoEl('div');
  for (const t of relojerias()) {
    const s = nuevoEl('section'), acc = nuevoEl('div', undefined, 'acciones');
    const n = datos.relojes.reduce((s_, r) => s_ + (r.mant || []).filter(m => m.relojero === t.nombre).length, 0);
    s.append(nuevoEl('h3', t.nombre), contacto(t));
    if (t.notas) s.append(nuevoEl('p', t.notas));
    if (n) s.append(nuevoEl('p', n + (n === 1 ? ' intervención registrada' : ' intervenciones registradas'), 'total'));
    acc.append(boton('Editar', () => editarTaller(t), 'chico'), boton('Eliminar', () => borrarTaller(t), 'chico'));
    s.append(acc); cuerpo.append(s);
  }
  if (!relojerias().length) cuerpo.append(nuevoEl('p', 'Guarda aquí tus relojerías para elegirlas al anotar un mantenimiento.', 'vacio'));
  cuerpo.append(boton('Añadir relojería', () => editarTaller()));
  return cuerpo;
}

/* ---------- Acceso directo a facturas y documentos ---------- */
const documentosDe = r => [
  ...(r.docs || []).map(d => [d, d.tipo || 'Documento']),
  ...(r.mant || []).flatMap(m => (m.docs || []).map(d => [d, claseDoc(d, m)])),
  ...(r.acc || []).flatMap(a => (a.docs || []).map(d => [d, a.tipo]))];
function verDocumentos(rid) {
  const r = reloj(rid), docs = documentosDe(r), g = nuevoEl('div', undefined, 'biblioteca');
  g.append(...docs.map(([d, titulo]) => documento(d, () => ver(d, [
    boton('Volver a los documentos', () => verDocumentos(rid), 'sec'),
    boton('Número de factura', () => { $('visor').hidden = true; cambiarNumero(rid, d); }, 'sec'),
    boton('Cambiar tipo', () => { $('visor').hidden = true; cambiarTipo(rid, d); }, 'sec'),
    boton('Eliminar documento', () => quitarArchivo(rid, d), 'peligro')]), titulo)));
  const t = selector(TIPOS_DOC), l = nuevoEl('label', 'Tipo del nuevo documento'); l.append(t);
  visor(nuevoEl('h2', 'Facturas y documentos'), nuevoEl('p', r.marca + ' ' + r.modelo, 'total'),
    docs.length ? g : nuevoEl('p', 'Aún no hay documentos de este reloj.', 'vacio'), l,
    boton('Adjuntar documento', () => { $('visor').hidden = true; adjuntar(rid, x => x, 'docs', 'image/*,application/pdf', () => ({ tipo: t.value })); }));
}

/* ---------- Ficha ---------- */
// Campos con contenido. La moneda acompaña al importe y no se muestra sola.
const conPila = movimiento => ['Cuarzo', 'Digital'].includes(movimiento);
const presentables = (campos, x) => campos.filter(([k]) => x[k] && (k !== 'pila' || conPila(x.movimiento)) && k !== 'moneda' && k !== 'valorMoneda').map(([k, etiqueta, tipo]) =>
  [etiqueta, tipo === 'date' || tipo === 'vence' ? dia(x[k]) : k === 'precio' ? x[k] + ' ' + (x.moneda || '') : k === 'valor' ? x[k] + ' ' + (x.valorMoneda || '') : x[k], tipo]);
function ficha(campos, x) {
  const dl = nuevoEl('dl');
  for (const [etiqueta, valor, tipo] of presentables(campos, x)) { const c = tipo === 'area' ? 'ancho' : undefined; dl.append(nuevoEl('dt', etiqueta, c), nuevoEl('dd', valor, c)); }
  return dl;
}
function bloque(titulo, ...hijos) { const s = nuevoEl('section'); s.append(nuevoEl('h3', titulo), ...hijos); return s; }

// Correas guardadas con otros relojes que tienen el mismo ancho que este
const milimetros = v => parseFloat(String(v || '').replace(',', '.'));
function compatibles(r) {
  const ancho = milimetros(r.anchoCorrea);
  if (!ancho) return bloque('Correas compatibles', nuevoEl('p', 'Añade el ancho de la correa en Editar ficha para ver cuáles de tus correas le sirven.'));
  const caja = bloque('Correas compatibles (' + r.anchoCorrea + ' mm)');
  for (const o of datos.relojes) {
    if (o.id === r.id || o.ventaFecha) continue;
    for (const a of o.acc || []) {
      // si la correa no tiene ancho anotado, se toma el del reloj con el que está guardada
      if (a.tipo !== 'Correa' || milimetros(a.ancho || o.anchoCorrea) !== ancho) continue;
      const b = boton('', () => abrir(o.id), 'fila-reg cristal');
      b.append(nuevoEl('b', ['Correa', a.marca, a.material, a.color].filter(Boolean).join(' ')), nuevoEl('small', 'Guardada con ' + o.marca + ' ' + o.modelo + (a.ancho ? '' : ' (ancho según ese reloj)')));
      caja.append(b);
    }
  }
  if (caja.children.length < 2) caja.append(nuevoEl('p', 'Ninguna correa de tus otros relojes tiene este ancho.'));
  return caja;
}
const PESTANAS = ['Datos', 'Fotos', 'Documentos', 'Taller', 'Correas'];
let actual = { id: null, pestana: 'Datos' };
const vacio = (texto, etiqueta, accion) => { const d = nuevoEl('div', texto, 'vacio'); if (etiqueta) { d.append(nuevoEl('br'), boton(etiqueta, accion)); } return d; };
function menu(...opcionesM) {
  const d = nuevoEl('details', undefined, 'menu'), s = nuevoEl('summary', '•••'), c = nuevoEl('div');
  s.setAttribute('aria-label', 'Más acciones'); c.append(...opcionesM); c.onclick = () => d.open = false; d.append(s, c); return d;
}
function abrir(id, pestana) {
  const r = reloj(id);
  if (!r) return vista('inicio');
  actual = { id, pestana: pestana || (actual.id === id ? actual.pestana : 'Datos') };
  const cabeza = nuevoEl('div', undefined, 'cabeza');
  cabeza.append(boton('‹ Colección', () => vista('inicio'), 'texto'),
    menu(boton('Editar ficha', () => editar(r)), boton('Crear informe PDF', () => crearPDF([r])), boton('Eliminar reloj', () => eliminar(r), 'peligro')));
  const retrato = nuevoEl('div', undefined, 'retrato'), acciones = nuevoEl('div', undefined, 'fila');
  acciones.append(boton('Editar ficha', () => editar(r), 'sec'), boton('Crear informe PDF', () => crearPDF([r])));
  retrato.append(esfera(r, true), nuevoEl('h2', r.marca), nuevoEl('p', r.modelo + (r.referencia ? ', ref. ' + r.referencia : '')));
  if (r.mote) retrato.append(nuevoEl('p', '«' + r.mote + '»', 'mote'));
  const puestoN = diasPuesto(id, hoyISO().slice(0, 4));
  if (puestoN) retrato.append(nuevoEl('p', 'Puesto ' + puestoN + (puestoN === 1 ? ' día' : ' días') + ' este año', 'total'));
  const cifras = [['diametro', 'Caja', ' mm'], ['anchoCorrea', 'Correa', ' mm'], ['movimiento', 'Movimiento', ''], ['anio', 'Año', '']].filter(([k]) => r[k]);
  if (cifras.length) {
    const c = nuevoEl('div', undefined, 'cifras cristal');
    for (const [k, t, u] of cifras) { const d = nuevoEl('div'); d.append(nuevoEl('b', String(r[k]).replace(/\s*mm$/i, '') + u), nuevoEl('span', t)); c.append(d); }
    retrato.append(c);
  }
  const nDocs = documentosDe(r).length;
  retrato.append(acciones, boton('Facturas y documentos' + (nDocs ? ' (' + nDocs + ')' : ''), () => verDocumentos(id), 'sec directo'));
  const barra = nuevoEl('div', undefined, 'pestanas'); barra.setAttribute('role', 'tablist');
  const cuerpo = nuevoEl('div');
  const entradas = (clave, campos, nombre, items, esMant) => {
    const hijos = items.map(e => {
      const destino = x => x[clave].find(y => y.id === e.id);
      const caja = nuevoEl('article', undefined, 'cristal'), cab = nuevoEl('header'), t = nuevoEl('div');
      if (e.fecha) t.append(nuevoEl('time', dia(e.fecha)));
      t.append(nuevoEl('h3', e.tipo));
      const coste = esMant ? e.importe : e.precio;
      if (coste) t.append(nuevoEl('span', coste + ' ' + (e.moneda || ''), 'coste'));
      const extra = [boton('Editar', () => editarEntrada(r, clave, campos, nombre, e))];
      if (e.garantiaHasta) extra.push(boton('Añadir fin de garantía al calendario', () => calendario('Fin de garantía: ' + e.tipo + ', ' + r.marca + ' ' + r.modelo, e.garantiaHasta)));
      if (e.proxima) extra.push(boton('Añadir revisión al calendario', () => calendario('Revisión ' + r.marca + ' ' + r.modelo, e.proxima)));
      extra.push(boton('Eliminar', () => borrarEntrada(id, clave, e), 'peligro'));
      cab.append(t, menu(...extra));
      const resto = campos.filter(([k]) => !['fecha', 'tipo', 'moneda', esMant ? 'importe' : 'precio'].includes(k) || (k === 'fecha' && !esMant));
      const acc = nuevoEl('div', undefined, 'acciones');
      acc.append(boton('Añadir fotos', () => adjuntar(id, destino, 'fotos', 'image/*', () => ({})), 'chico'));
      if (esMant) acc.append(boton('Adjuntar factura', () => adjuntar(id, destino, 'docs', 'image/*,application/pdf', () => ({ tipo: FACTURA_TALLER })), 'chico'));
      const t_ = esMant && relojerias().find(x => x.nombre === e.relojero);
      caja.append(cab, ficha(resto, e), ...(t_ ? [contacto(t_)] : []), galeria(id, e.fotos), ...listaDocs(id, e.docs), acc);
      const h = nuevoEl('div', undefined, esMant ? 'hito' : 'pieza'); h.append(caja); return h;
    });
    const cont = nuevoEl('div', undefined, esMant ? 'cronologia' : undefined); cont.append(...hijos);
    const crearE = () => editarEntrada(r, clave, campos, nombre);
    if (!items.length) return [vacio(esMant ? 'Sin intervenciones todavía.' : 'Sin correas ni recambios todavía.', 'Añadir ' + nombre.toLowerCase(), crearE)];
    return [cont, boton('Añadir ' + nombre.toLowerCase(), crearE, 'sec')];
  };
  const ver_ = nombre => {
    actual.pestana = nombre;
    for (const b of barra.children) b.setAttribute('aria-selected', b.textContent === nombre);
    let partes;
    if (nombre === 'Datos') {
      partes = SECCIONES.filter(([, c]) => presentables(c, r).length).map(([t, c]) => bloque(t, ficha(c, r)));
      if (r.garantia) partes.push(boton('Añadir fin de garantía al calendario', () => calendario('Fin de garantía ' + r.marca + ' ' + r.modelo, r.garantia), 'sec'));
      partes.push(boton('Eliminar reloj', () => eliminar(r), 'peligro'));
    } else if (nombre === 'Fotos') {
      const t = selector(TIPOS_FOTO);
      partes = [bloque('Fotografías', r.fotos?.length ? galeria(id, r.fotos, true) : vacio('Aún no hay fotos de este reloj.'), t, boton('Añadir fotos', () => adjuntar(id, x => x, 'fotos', 'image/*', () => ({ tipo: t.value }))))];
    } else if (nombre === 'Documentos') {
      const t = selector(TIPOS_DOC);
      partes = [bloque('Documentación', ...(r.docs?.length ? listaDocs(id, r.docs) : [vacio('Guarda aquí facturas, certificados, garantías y manuales.')]), t, boton('Adjuntar documento', () => adjuntar(id, x => x, 'docs', 'image/*,application/pdf', () => ({ tipo: t.value }))))];
    } else if (nombre === 'Taller') {
      partes = entradas('mant', MANT, 'Intervención', [...(r.mant || [])].sort((a, b) => b.fecha.localeCompare(a.fecha)), true);
    } else partes = [...entradas('acc', ACC, 'Accesorio', r.acc || [], false), compatibles(r)];
    cuerpo.replaceChildren(...partes);
    cuerpo.classList.remove('entra'); void cuerpo.offsetWidth; cuerpo.classList.add('entra');
  };
  for (const n of PESTANAS) { const b = boton(n, () => ver_(n)); b.setAttribute('role', 'tab'); barra.append(b); }
  const detalle = nuevoEl('div', undefined, 'detalle'), lado = nuevoEl('div', undefined, 'lado'), princ = nuevoEl('div');
  lado.append(retrato); princ.append(barra, cuerpo); detalle.append(cabeza, lado, princ);
  $('ficha').replaceChildren(detalle);
  ver_(actual.pestana);
  vista('ficha');
  marcar('vInicio');
}
async function eliminar(r) {
  if (!await confirmar('¿Eliminar ' + r.marca + ' ' + r.modelo + ' con sus fotos y documentos? Para una venta, usa mejor "Fecha de venta".')) return;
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
    for (const m of r.mant || []) if (m.garantiaHasta && m.garantiaHasta <= limite && m.garantiaHasta >= hoy) lista.push([r, 'Garantía de ' + m.tipo.toLowerCase() + ' vence el ' + dia(m.garantiaHasta)]);
    // cuenta la próxima revisión de la intervención más reciente
    const u = [...(r.mant || [])].sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    if (u?.proxima && u.proxima <= limite) lista.push([r, 'Revisión ' + (u.proxima < hoy ? 'pendiente desde ' : 'el ') + dia(u.proxima)]);
    if (r.prestadoA) lista.push([r, 'Prestado a ' + r.prestadoA]);
  }
  $('avisos').replaceChildren(...lista.map(([r, t]) => boton(r.marca + ' ' + r.modelo + ': ' + t, () => abrir(r.id), 'chico')));
}
function pintar() {
  const unicos = k => [...new Set(datos.relojes.map(r => r[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  opciones($('fMarca'), 'Todas las marcas', unicos('marca'));
  opciones($('fMov'), 'Todo movimiento', unicos('movimiento'));
  const q = simple($('buscar').value), m = $('fMarca').value, v = $('fMov').value;
  const nombre = r => r.marca + ' ' + r.modelo;
  const mios = datos.relojes.filter(r => !r.ventaFecha);
  const visibles = datos.relojes
    .filter(r => (!m || r.marca === m) && (!v || r.movimiento === v) && simple([nombre(r), r.mote, r.serie].join(' ')).includes(q))
    .sort((a, b) => nombre(a).localeCompare(nombre(b), 'es') * ($('orden').value === 'za' ? -1 : 1));
  const valor = importes(sumar(mios, 'valor', 'valorMoneda'));
  $('total').textContent = mios.length + (mios.length === 1 ? ' reloj' : ' relojes');
  if (verValor) $('total').textContent += ', valorados en ' + (valor || '0');
  $('verValor').textContent = verValor ? 'Ocultar valor' : 'Ver valor';
  const cuadricula = leer('vista') !== 'lista';
  $('lista').className = cuadricula ? 'cuadricula' : '';
  $('vista').textContent = cuadricula ? 'Ver en lista' : 'Ver en cuadrícula';
  $('lista').replaceChildren(...visibles.map(r => {
    const b = boton('', () => abrir(r.id, 'Datos'), 'tarjeta');
    b.append(esfera(r, true), nuevoEl('b', r.marca), nuevoEl('small', r.modelo));
    if (r.ventaFecha) b.append(nuevoEl('small', 'Vendido'));
    const li = nuevoEl('li'); li.append(b); return li;
  }));
  $('pdfCol').hidden = !mios.length;
  $('lista').hidden = !visibles.length;
  $('vacio').hidden = !!visibles.length;
  $('vacio').replaceChildren(nuevoEl('p', datos.relojes.length ? 'Ningún reloj coincide. Cambia la búsqueda o los filtros.' : 'Tu colección está vacía.'),
    ...(datos.relojes.length ? [] : [boton('Añadir mi primer reloj', () => editar(null))]));
  avisosPendientes();
  pintarPanel();
  pintarEstadisticas();
}
/* ---------- Inicio ---------- */
// Nunca se mezclan monedas distintas en una suma
function sumar(lista, campo, moneda) {
  const s = {};
  for (const x of lista) if (numero(x[campo])) s[x[moneda] || 'EUR'] = (s[x[moneda] || 'EUR'] || 0) + numero(x[campo]);
  return s;
}
const cifra = (n, m) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' ' + m;
const importes = s => Object.entries(s).map(([m, n]) => cifra(n, m)).join(' + ');
const enColeccion = () => datos.relojes.filter(r => !r.ventaFecha);
function tarjeta(r, clase) {
  const b = boton('', () => abrir(r.id, 'Datos'), 'tarjeta ' + clase);
  b.append(esfera(r, true), nuevoEl('b', r.marca), nuevoEl('small', r.modelo));
  return b;
}
function titular(titulo, enlace, accion) { const d = nuevoEl('div', undefined, 'titulo-fila'); d.append(nuevoEl('h3', titulo)); if (enlace) d.append(boton(enlace, accion, 'texto')); return d; }
function pintarPanel() {
  const mios = enColeccion();
  if (!mios.length) return $('panel').replaceChildren(vacio('Tu colección privada empieza con la primera pieza.', 'Añadir mi primer reloj', () => editar(null)));
  const dato = (valor, etiqueta, accion) => { const b = boton('', accion, 'dato cristal' + (String(valor).length > 8 ? ' largo' : '')); b.append(nuevoEl('span', etiqueta), nuevoEl('strong', valor)); return b; };
  const mosaico = nuevoEl('div', undefined, 'mosaico');
  mosaico.append(
    dato(mios.length, mios.length === 1 ? 'Reloj' : 'Relojes', () => vista('inicio')),
    dato(new Set(mios.map(r => r.marca)).size, 'Marcas', estadisticas),
    dato(verValor ? importes(sumar(mios, 'valor', 'valorMoneda')) || 'Sin datos' : '••••', verValor ? 'Valor estimado, toca para ocultar' : 'Valor estimado, toca para ver', () => { verValor = !verValor; pintar(); }),
    dato(datos.relojes.reduce((n, r) => n + (r.mant?.length || 0), 0), 'Intervenciones de taller', () => registros('Taller')));
  $('panel').replaceChildren(mosaico, bloqueHoy(mios), ...datosDeUso(mios));
}

/* ---------- Uso diario ---------- */
let diaUso = null, anioUso = null;
const hoyISO = () => { const t = new Date(); return `${t.getFullYear()}-${dos(t.getMonth() + 1)}-${dos(t.getDate())}`; };
const diasPuesto = (id, anio) => Object.entries(datos.uso || {}).filter(([f, ids]) => f.startsWith(anio + '-') && ids.includes(id)).length;
function alternarUso(id, fecha) {
  return cambiarTodo(d => {
    d.uso = d.uso || {};
    const lista = d.uso[fecha] || [];
    d.uso[fecha] = lista.includes(id) ? lista.filter(x => x !== id) : [...lista, id];
    if (!d.uso[fecha].length) delete d.uso[fecha];
  });
}
function bloqueHoy(mios) {
  const fecha = diaUso || hoyISO(), puestos = datos.uso?.[fecha] || [];
  const hoy = bloque(fecha === hoyISO() ? '¿Qué reloj llevas hoy?' : '¿Qué reloj llevaste el ' + dia(fecha) + '?');
  hoy.className = 'uso';
  const selector_ = nuevoEl('input'); selector_.type = 'date'; selector_.value = fecha; selector_.max = hoyISO();
  selector_.onchange = () => { diaUso = selector_.value && selector_.value < hoyISO() ? selector_.value : null; pintar(); };
  const etiqueta = nuevoEl('label', 'Día'); etiqueta.append(selector_);
  const fila = nuevoEl('div', undefined, 'carrusel elegir');
  const antes = $('panel').querySelector('.elegir')?.scrollLeft || 0;
  for (const r of mios) {
    const b = boton('', () => alternarUso(r.id, fecha), 'cristal');
    b.setAttribute('aria-pressed', puestos.includes(r.id));
    b.append(esfera(r, true), nuevoEl('b', r.marca), nuevoEl('small', r.modelo));
    fila.append(b);
  }
  requestAnimationFrame(() => fila.scrollLeft = antes);
  hoy.append(nuevoEl('p', 'Toca el reloj para marcarlo. Puedes marcar más de uno.'), fila, etiqueta);
  return hoy;
}
function datosDeUso(mios) {
  if (!Object.keys(datos.uso || {}).length) return [];
  const anio = hoyISO().slice(0, 4), nombre = r => r.marca + ' ' + r.modelo, dias = n => n + (n === 1 ? ' día' : ' días');
  const caja = bloque('Para tener en cuenta'); caja.className = 'uso';
  const dato = (etiqueta, r, detalle) => { const b = boton('', () => abrir(r.id), 'fila-reg cristal'); b.append(nuevoEl('small', etiqueta), nuevoEl('b', nombre(r)), nuevoEl('small', detalle)); caja.append(b); };
  const masUsado = mios.map(r => [r, diasPuesto(r.id, anio)]).filter(x => x[1]).sort((a, b) => b[1] - a[1])[0];
  if (masUsado) dato('El que más llevas este año', masUsado[0], dias(masUsado[1]));
  if (mios.length > 1) {
    const ultimo = id => Object.keys(datos.uso).filter(f => datos.uso[f].includes(id)).sort().pop() || '';
    const [r, f] = mios.map(x => [x, ultimo(x.id)]).sort((a, b) => a[1].localeCompare(b[1]))[0];
    const hace = f ? Math.round((new Date(hoyISO()) - new Date(f)) / 864e5) : 0;
    if (!f) dato('Pide muñeca', r, 'Aún no lo has marcado ningún día');
    else if (hace > 0) dato('El que lleva más tiempo guardado', r, 'Hace ' + dias(hace) + ' que no te lo pones');
  }
  return caja.children.length > 1 ? [caja] : [];
}
function usoAnual() {
  const actualAnio = hoyISO().slice(0, 4);
  const anios = [...new Set([actualAnio, ...Object.keys(datos.uso || {}).map(f => f.slice(0, 4))])].sort().reverse();
  const anio = anios.includes(anioUso) ? anioUso : actualAnio;
  const cuanto = bloque('Días de uso en ' + anio);
  if (anios.length > 1) {
    const s = nuevoEl('select'); s.setAttribute('aria-label', 'Año');
    for (const a of anios) { const o = nuevoEl('option', a); o.value = a; s.append(o); }
    s.value = anio; s.onchange = () => { anioUso = s.value; pintar(); };
    cuanto.append(s);
  }
  const pares = datos.relojes.map(r => [r.marca + ' ' + r.modelo, diasPuesto(r.id, anio), !r.ventaFecha])
    .filter(([, n, mio]) => n || mio).map(([t, n]) => [t, n]);
  if (pares.some(p => p[1])) cuanto.append(...barras(pares, n => n + (n === 1 ? ' día' : ' días')));
  else cuanto.append(nuevoEl('p', 'Aún no has marcado ningún día.'));
  return cuanto;
}

/* ---------- Estadísticas ---------- */
function barras(pares, formato = n => n) {
  const max = Math.max(...pares.map(p => p[1]));
  return pares.sort((a, b) => b[1] - a[1]).map(([t, n]) => {
    const d = nuevoEl('div', undefined, 'barra'), p = nuevoEl('p'), i = nuevoEl('i');
    p.append(nuevoEl('span', t), nuevoEl('span', formato(n))); i.style.setProperty('--p', (100 * n / max) + '%'); d.append(p, i); return d;
  });
}
const contar = (lista, k, sin = 'Sin indicar') => Object.entries(lista.reduce((s, x) => { const v = x[k] || sin; s[v] = (s[v] || 0) + 1; return s; }, {}));
function anillo(pares) {
  const colores = ['var(--champan)', 'var(--plata)', 'var(--titanio)', 'var(--tinta)', 'var(--borde)'];
  const total = pares.reduce((s, p) => s + p[1], 0), d = nuevoEl('div', undefined, 'anillo'), g = nuevoEl('div'), ul = nuevoEl('ul');
  let desde = 0;
  g.style.background = 'conic-gradient(' + pares.map(([, n], i) => { const a = desde; desde += 360 * n / total; return `${colores[i % 5]} ${a}deg ${desde}deg`; }).join(',') + ')';
  pares.forEach(([t, n], i) => { const li = nuevoEl('li'), m = nuevoEl('i'); m.style.background = colores[i % 5]; li.append(m, t, nuevoEl('span', n)); ul.append(li); });
  d.append(g, ul); return d;
}
function estadisticas() { vista('estad'); }
function pintarEstadisticas() {
  const mios = enColeccion(), partes = [nuevoEl('h2', 'Estadísticas')], rejilla = nuevoEl('div', undefined, 'estadisticas');
  if (!mios.length) return $('estad').replaceChildren(nuevoEl('h2', 'Estadísticas'), vacio('Las estadísticas aparecerán cuando añadas relojes.', 'Añadir reloj', () => editar(null)));
  else {
    const valores = sumar(mios, 'valor', 'valorMoneda');
    const tarjetaValor = bloque('Valor de la colección');
    if (!Object.keys(valores).length) tarjetaValor.append(nuevoEl('p', 'Añade el valor estimado en la ficha de cada reloj.'));
    else if (!verValor) tarjetaValor.append(boton('Mostrar valores', () => { verValor = true; pintar(); }, 'sec'));
    else for (const [m] of Object.entries(valores)) {
      const enM = mios.filter(r => numero(r.valor) && (r.valorMoneda || 'EUR') === m);
      const porMarca = {}; for (const r of enM) porMarca[r.marca] = (porMarca[r.marca] || 0) + numero(r.valor);
      tarjetaValor.append(nuevoEl('p', cifra(valores[m], m), 'coste'), ...barras(Object.entries(porMarca), n => cifra(n, m)));
    }
    rejilla.append(usoAnual(), tarjetaValor, bloque('Por marca', ...barras(contar(mios, 'marca'))),
      bloque('Por movimiento', anillo(contar(mios, 'movimiento').sort((a, b) => b[1] - a[1]))),
      bloque('Estado de conservación', ...barras(contar(mios, 'estado'))));
    const anios = contar(mios.filter(r => r.fecha).map(r => ({ a: r.fecha.slice(0, 4) })), 'a').sort((a, b) => a[0].localeCompare(b[0]));
    if (anios.length) {
      const c = nuevoEl('div', undefined, 'columnas'), max = Math.max(...anios.map(x => x[1]));
      for (const [a, n] of anios) { const col = nuevoEl('div'), i = nuevoEl('i'); i.style.height = (75 * n / max) + '%'; col.append(nuevoEl('span', n), i, nuevoEl('span', a)); c.append(col); }
      rejilla.append(bloque('Entradas en la colección por año', c));
    }
    const coste = sumar(datos.relojes.flatMap(r => r.mant || []), 'importe', 'moneda');
    if (Object.keys(coste).length) rejilla.append(bloque('Gasto en taller', nuevoEl('p', importes(coste), 'coste')));
    const anchos = contar(mios.filter(r => r.anchoCorrea).map(r => ({ w: String(r.anchoCorrea).replace(/\s*mm$/i, '') + ' mm' })), 'w');
    if (anchos.length) rejilla.append(bloque('Anchos de correa', ...barras(anchos)));
    partes.push(rejilla);
  }
  $('estad').replaceChildren(...partes);
}

/* ---------- Lista de deseos ---------- */
const DESEO = [['marca','Marca'],['modelo','Modelo'],['referencia','Referencia'],['precio','Precio aproximado','decimal'],['moneda','Moneda',['EUR','USD','GBP','CHF','JPY']],
  ['enlace','Enlace (web donde lo has visto)','url'],['notas','Notas','area']];
const DESEO_TECNICA = ['movimiento','pila','calibre','precision','complicaciones','material','diametro','anchoCorrea','cristal','resistencia','refCaja','anio']
  .map(k => SECCIONES[0][1].find(c => c[0] === k));
async function quitarFotoDeseo(w, f) {
  if (!await confirmar('¿Eliminar esta foto?')) return;
  try { await copiar(false); } catch (e) { return aviso('No se ha borrado: ' + e.message); }
  if (await cambiarTodo(d => { const x = (d.deseos || []).find(y => y.id === w.id); if (x) x.fotos = (x.fotos || []).filter(y => y.id !== f.id); }, 'Foto eliminada.')) { deseos(); await tirar([f]); }
}
function deseos() {
  const partes = [nuevoEl('h2', 'Lista de deseos')], lista = datos.deseos || [];
  if (!lista.length) partes.push(vacio('Apunta aquí los relojes que te gustaría tener.', 'Añadir un deseo', () => editarDeseo()));
  else {
    for (const w of lista) {
      const s = nuevoEl('section', undefined, 'deseo'), acc = nuevoEl('div', undefined, 'acciones');
      s.append(nuevoEl('h3', w.marca + ' ' + w.modelo));
      if (w.fotos?.length) {
        const fotos = nuevoEl('div', undefined, 'fotos-deseo');
        for (const f of w.fotos) {
          const marco = nuevoEl('figure');
          marco.append(imagen(f.id, w.marca + ' ' + w.modelo), boton('Eliminar foto', () => quitarFotoDeseo(w, f), 'chico'));
          fotos.append(marco);
        }
        s.append(fotos);
      }
      if (w.referencia) s.append(nuevoEl('p', 'Ref. ' + w.referencia));
      if (w.precio) s.append(nuevoEl('p', w.precio + ' ' + (w.moneda || ''), 'coste'));
      if (presentables(DESEO_TECNICA, w).length) s.append(ficha(DESEO_TECNICA, w));
      if (w.notas) s.append(nuevoEl('p', w.notas));
      if (w.enlace) {
        const a = nuevoEl('a', 'Abrir enlace'); a.href = /^https?:/i.test(w.enlace) ? w.enlace : 'https://' + w.enlace; a.target = '_blank'; a.rel = 'noopener';
        const p = nuevoEl('p'); p.append(a); s.append(p);
      }
      acc.append(boton('Ya lo tengo', () => conseguido(w), 'chico'), boton('Editar', () => editarDeseo(w), 'chico'), boton('Eliminar', () => borrarDeseo(w), 'chico'));
      s.append(acc); partes.push(s);
    }
    partes.push(boton('Añadir un deseo', () => editarDeseo()));
  }
  $('ficha').replaceChildren(...partes); vista('ficha'); marcar('vDes');
}
function editarDeseo(w) {
  const id = w?.id || crypto.randomUUID();
  formulario([['Reloj deseado', DESEO], ['Características', DESEO_TECNICA]], w || { moneda: 'EUR' }, 'deseo:' + (w?.id || 'nuevo'), async (v, archivos) => {
    if (!v.marca || !v.modelo) { aviso('Escribe al menos marca y modelo.'); return false; }
    const nuevas = [];
    try {
      const listas = await prepararFotos(archivos);
      if (!listas) return false;
      for (const [n, { blob, nombre }] of listas.entries()) {
        aviso(`Subiendo foto ${n + 1} de ${listas.length}…`);
        nuevas.push({ ...(await subir(blob, nombre)), fecha: hoyISO() });
      }
    } catch (err) { aviso('No se pudo subir la foto: ' + err.message); return false; }
    const ok = await cambiarTodo(d => {
      d.deseos = d.deseos || [];
      const i = d.deseos.findIndex(x => x.id === id), fotos = [...(d.deseos[i]?.fotos || []), ...nuevas];
      const entrada = { ...d.deseos[i], id, ...v, fotos };
      if (i < 0) d.deseos.push(entrada); else d.deseos[i] = entrada;
    });
    if (ok) deseos();
    return ok;
  }, deseos, true);
}
async function borrarDeseo(w) {
  if (!await confirmar('¿Quitar ' + w.marca + ' ' + w.modelo + ' de tu lista de deseos?')) return;
  if (await cambiarTodo(d => d.deseos = (d.deseos || []).filter(x => x.id !== w.id), 'Quitado de la lista.')) { deseos(); await tirar(w.fotos || []); }
}
async function conseguido(w) {
  if (!await confirmar('¿Pasar ' + w.marca + ' ' + w.modelo + ' a tu colección?', 'Sí, ya lo tengo')) return;
  const id = crypto.randomUUID();
  const ok = await cambiarTodo(d => {
    d.relojes.push({ id, creado: new Date().toISOString(), marca: w.marca, modelo: w.modelo, referencia: w.referencia || '', precio: w.precio || '', moneda: w.moneda || 'EUR',
      ...Object.fromEntries(DESEO_TECNICA.map(([k]) => [k, w[k] || ''])), valorMoneda: 'EUR', fecha: hoyISO(), historia: w.notas || '', fotos: w.fotos || [] });
    d.deseos = (d.deseos || []).filter(x => x.id !== w.id);
  }, 'Añadido a tu colección.');
  if (ok) abrir(id);
}

const REGISTROS = {
  Taller: ['Mantenimientos', r => (r.mant || []).map(m => dia(m.fecha) + ', ' + m.tipo)],
  Documentos: ['Documentos', r => (r.docs || []).map(d => d.tipo + ': ' + d.nombre)],
  Correas: ['Correas', r => (r.acc || []).map(x => [x.tipo, x.marca, x.color].filter(Boolean).join(', '))],
  Relojerías: ['Relojerías']
};
function registros(cual = 'Taller') {
  const barra = nuevoEl('div', undefined, 'pestanas');
  for (const [k, [titulo]] of Object.entries(REGISTROS)) { const b = boton(titulo, () => registros(k)); b.setAttribute('aria-selected', k === cual); barra.append(b); }
  const nombre = r => r.marca + ' ' + r.modelo;
  let cuerpo;
  if (cual === 'Relojerías') cuerpo = listaTalleres();
  else if (cual === 'Taller') {
    const todas = datos.relojes.flatMap(r => (r.mant || []).map(m => [r, m])).sort((a, b) => (b[1].fecha || '').localeCompare(a[1].fecha || ''));
    cuerpo = nuevoEl('div', undefined, 'cronologia');
    for (const [r, m] of todas) {
      const h = nuevoEl('div', undefined, 'hito'), b = boton('', () => abrir(r.id, 'Taller'), 'fila-reg cristal');
      b.append(nuevoEl('small', dia(m.fecha)), nuevoEl('b', m.tipo), nuevoEl('small', nombre(r) + (m.relojero ? ', ' + m.relojero : '')));
      if (m.importe) b.append(nuevoEl('span', m.importe + ' ' + (m.moneda || ''), 'coste'));
      h.append(b); cuerpo.append(h);
    }
  } else if (cual === 'Documentos') {
    cuerpo = nuevoEl('div', undefined, 'biblioteca');
    for (const r of datos.relojes) for (const d of r.docs || []) cuerpo.append(documento(d, () => abrir(r.id, 'Documentos'), d.tipo + ' de ' + nombre(r)));
  } else {
    cuerpo = nuevoEl('div');
    for (const r of datos.relojes) for (const t of REGISTROS[cual][1](r)) { const b = boton(nombre(r), () => abrir(r.id, cual), 'fila-reg cristal'); b.append(nuevoEl('small', t)); cuerpo.append(b); }
  }
  if (!cuerpo.children.length) cuerpo = vacio('Aún no hay nada aquí. Se añade desde la ficha de cada reloj.');
  $('ficha').replaceChildren(nuevoEl('h2', 'Registros'), barra, cuerpo); vista('ficha'); marcar('vReg');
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
  if (!actuales.relojes.length && !actuales.relojerias?.length && !actuales.deseos?.length) return;
  if (lista[0] && JSON.stringify(await drive(API + '/' + lista[0].id + '?alt=media')) === JSON.stringify(actuales)) return;
  const nombre = `copia-${hoy}-${dos(t.getHours())}${dos(t.getMinutes())}${dos(t.getSeconds())}.json`;
  const f = await crear({ name: nombre, parents: [copiasId], mimeType: 'application/json' });
  await drive(SUBIR + '/' + f.id + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(actuales) });
  await tirar(lista.slice(MAXIMO_COPIAS - 1));
}
const fechaCopia = n => n.replace(/^copia-(\d+)-(\d+)-(\d+)-(\d\d)(\d\d).*$/, '$3/$2/$1, $4:$5');
async function volverA(copia) {
  if (!await confirmar('¿Volver a la copia del ' + fechaCopia(copia.name) + '? Se guardará antes una copia de cómo está ahora.', 'Restaurar')) return;
  try {
    aviso('Restaurando…');
    const antigua = await drive(API + '/' + copia.id + '?alt=media');
    if (!Array.isArray(antigua.relojes)) throw new Error('La copia no es válida.');
    await copiar(false);
    // saca de la papelera las fotos y documentos que usa esa copia
    let perdidos = 0;
    for (const f of [...[...antigua.relojes, ...(antigua.deseos || [])].flatMap(archivosDe), ...(antigua.fondo ? [antigua.fondo] : [])]) {
      await drive(API + '/' + f.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"trashed":false}' }).catch(() => perdidos++);
    }
    if (await cambiarTodo(d => { d.relojes = antigua.relojes; if (antigua.relojerias) d.relojerias = antigua.relojerias; if (antigua.deseos) d.deseos = antigua.deseos; if (antigua.uso) d.uso = antigua.uso; if ('fondo' in antigua) d.fondo = antigua.fondo; }, perdidos ? `Restaurado. Faltan ${perdidos} archivos que ya no están en Drive.` : 'Copia restaurada.')) { await sincronizarFondo(); vista('inicio'); }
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
const CARPETA_COMPLETAS = 'Copias completas';
let completasId, copiando = false;
async function carpetaCompletas() {
  if (completasId) return completasId;
  const tipo = 'application/vnd.google-apps.folder';
  completasId = await buscar(`name='${CARPETA_COMPLETAS}' and mimeType='${tipo}' and '${carpetaId}' in parents`)
    || (await crear({ name: CARPETA_COMPLETAS, mimeType: tipo, parents: [carpetaId] })).id;
  return completasId;
}
async function listarCompletas() {
  const q = `'${await carpetaCompletas()}' in parents and trashed=false`;
  return (await drive(API + '?' + new URLSearchParams({ q, orderBy: 'name desc', pageSize: 100, fields: 'files(id,name)' }))).files;
}
const fechaCompleta = n => (n.match(/\d{4}-\d\d-\d\d/)?.[0] || '').split('-').reverse().join('/');
async function crearZip(d) {
  const zip = { 'datos.json': fflate.strToU8(JSON.stringify(d)) };
  const todos = [...[...d.relojes, ...(d.deseos || [])].flatMap(archivosDe), ...(d.fondo ? [d.fondo] : [])];
  for (const [n, a] of todos.entries()) { aviso(`Copiando archivo ${n + 1} de ${todos.length}…`); zip['archivos/' + a.id] = new Uint8Array(await (await bajar(a.id)).arrayBuffer()); }
  return new Blob([fflate.zipSync(zip, { level: 0 })], { type: 'application/zip' });
}
// Sin "manual" solo actúa si la última tiene más de 30 días. Se conservan las 3 últimas.
async function copiaCompleta(manual) {
  if (copiando) return;
  copiando = true;
  try {
    const lista = await listarCompletas();
    const ultima = lista[0]?.name.match(/\d{4}-\d\d-\d\d/)?.[0];
    if (!manual && ultima && Date.now() - new Date(ultima) < 30 * 864e5) return;
    const d = await descargar();
    if (!d.relojes.length && !d.deseos?.length) { if (manual) aviso('Todavía no hay relojes que copiar.'); return; }
    const blob = await crearZip(d), ahora = new Date().toISOString();
    await subir(blob, 'copia-completa-' + ahora.slice(0, 10) + '-' + ahora.slice(11, 19).replace(/:/g, '') + '.zip', completasId);
    await tirar(lista.slice(2));
    aviso('Copia completa guardada en tu Drive.');
  } catch (e) { aviso('No se pudo hacer la copia completa: ' + e.message); }
  finally { copiando = false; }
}
async function exportar() {
  try {
    entregar(await crearZip(await descargar()), 'copia-my-watches-' + new Date().toISOString().slice(0, 10) + '.zip');
    aviso('');
  } catch (e) { aviso(e.message); }
}
// Recupera solo los relojes que no estén ya, para no duplicar
async function restaurarZip(bytesZip) {
  try {
    const zip = fflate.unzipSync(new Uint8Array(bytesZip));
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
    const talleres = (copia.relojerias || []).filter(t => !relojerias().some(x => x.id === t.id || simple(x.nombre) === simple(t.nombre)));
    if (talleres.length && !await cambiarTodo(d => d.relojerias = [...(d.relojerias || []), ...talleres])) return;
    const deseosFaltan = (copia.deseos || []).filter(w => !(datos.deseos || []).some(x => x.id === w.id) && !reloj(w.id));
    for (const w of deseosFaltan) for (const a of w.fotos || []) {
      const bytes = zip['archivos/' + a.id];
      if (!bytes) throw new Error('La copia está incompleta.');
      a.id = (await subir(new Blob([bytes], { type: a.mime }), a.nombre)).id;
    }
    if ((deseosFaltan.length || copia.uso) && !await cambiarTodo(d => {
      if (deseosFaltan.length) d.deseos = [...(d.deseos || []), ...deseosFaltan];
      for (const [f, ids] of Object.entries(copia.uso || {})) { d.uso = d.uso || {}; d.uso[f] = [...new Set([...(d.uso[f] || []), ...ids])]; }
    })) return;
    const bytesFondo = !datos.fondo && copia.fondo && zip['archivos/' + copia.fondo.id];
    if (bytesFondo) {
      const nuevo = await subir(new Blob([bytesFondo], { type: copia.fondo.mime }), copia.fondo.nombre);
      if (!await cambiarTodo(d => d.fondo = nuevo)) return;
      quitar('fondo'); quitar('fondoId'); await sincronizarFondo();
    }
    aviso('Relojes recuperados: ' + faltan.length);
  } catch (e) { aviso('No se pudo restaurar: ' + e.message); }
}
function restaurar() { elegir('.zip,application/zip', async ([f]) => restaurarZip(await f.arrayBuffer())); }
async function pintarCompletas(hueco) {
  try {
    const lista = await listarCompletas();
    hueco.replaceChildren(...(lista.length ? lista.map(c => boton('Recuperar relojes de la copia del ' + fechaCompleta(c.name), async () => {
      if (!await confirmar('Se añadirán los relojes de esa copia que ahora falten. No se duplica ni se borra nada.', 'Recuperar')) return;
      aviso('Abriendo la copia…');
      try { await restaurarZip(await (await drive(API + '/' + c.id + '?alt=media', { crudo: true })).arrayBuffer()); } catch (e) { aviso(e.message); }
    }, 'chico')) : [nuevoEl('p', 'Aún no hay copias completas.')]));
  } catch (e) { hueco.textContent = e.message; }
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
function ponerTema(t) {
  poner('tema', t);
  const claro = t === 'claro' || (t === 'auto' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.tema = claro ? 'claro' : 'oscuro';
  document.querySelector('meta[name=theme-color]').content = claro ? '#e9e8e5' : '#0e0f11';
}
function ponerFondo() {
  const f = leer('fondo');
  document.documentElement.classList.toggle('con-fondo', !!f);
  $('papel').style.backgroundImage = f ? `url("${f}")` : '';
}
// El fondo se guarda en Drive (así entra en las copias) y en el móvil, para verlo al momento.
async function guardarFondo(dato) {
  try {
    aviso('Guardando el fondo…');
    const blob = await (await fetch(dato)).blob(), antes = datos.fondo;
    const nuevo = await subir(blob, 'fondo-de-pantalla.jpg');
    if (!await cambiarTodo(d => d.fondo = nuevo, 'Fondo guardado en tu Drive.')) return;
    poner('fondoId', nuevo.id);
    if (antes) await tirar([antes]);
  } catch (e) { aviso('El fondo se ve en este móvil, pero no se ha guardado en Drive: ' + e.message); }
}
async function quitarFondo() {
  const antes = datos.fondo;
  if (!await cambiarTodo(d => d.fondo = null, 'Fondo quitado.')) return;
  quitar('fondo'); quitar('fondoId'); ponerFondo(); ajustes();
  if (antes) await tirar([antes]);
}
async function sincronizarFondo() {
  const local = leer('fondo');
  // fondo puesto antes de que se guardara en Drive, o que no se pudo subir
  if (local && !leer('fondoId')) return guardarFondo(local);
  if (datos.fondo && datos.fondo.id !== leer('fondoId')) {
    const blob = await bajar(datos.fondo.id);
    const dato = await new Promise((ok, mal) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = mal; l.readAsDataURL(blob); });
    poner('fondo', dato); poner('fondoId', datos.fondo.id);
  } else if (!datos.fondo && local) { quitar('fondo'); quitar('fondoId'); }
  ponerFondo();
}
function elegirFondo() {
  elegir('image/*', async ([file]) => {
    const u = URL.createObjectURL(file), img = new Image(); img.src = u;
    try {
      await img.decode();
      const k = Math.min(1, 1200 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const dato = c.toDataURL('image/jpeg', 0.72);
      poner('fondo', dato); quitar('fondoId');
      ponerFondo(); ajustes();
      await guardarFondo(dato);
    } catch { aviso('No se ha podido usar esa imagen como fondo.'); }
    finally { URL.revokeObjectURL(u); }
  });
}
function apariencia() {
  const f = nuevoEl('div', undefined, 'fila'), actualT = leer('tema') || 'auto';
  for (const [k, t] of [['auto', 'Automático'], ['claro', 'Claro'], ['oscuro', 'Oscuro']]) {
    const b = boton(t, () => { ponerTema(k); ajustes(); }, k === actualT ? 'chico elegido' : 'chico sec');
    b.setAttribute('aria-pressed', k === actualT); f.append(b);
  }
  return bloque('Apariencia', f, boton(leer('fondo') ? 'Cambiar fondo de pantalla' : 'Elegir fondo de pantalla', elegirFondo, 'sec'),
    ...(leer('fondo') ? [boton('Quitar fondo', quitarFondo, 'peligro')] : []));
}
function ajustes() {
  const historial = nuevoEl('div', 'Buscando copias…'); pintarCopias(historial);
  const completas = nuevoEl('div', 'Buscando copias…'); pintarCompletas(completas);
  $('ficha').replaceChildren(nuevoEl('h2', 'Ajustes'), apariencia(),
    bloque('Copias automáticas', nuevoEl('p', 'Se guardan en tu Drive. Se conservan las 30 últimas.'), historial),
    bloque('Copia completa, con fotos y documentos', nuevoEl('p', 'Se guarda sola en tu Drive, en MY WATCHES, carpeta Copias completas. Una cada 30 días; se conservan las 3 últimas.'),
      boton('Hacer una copia ahora', async () => { await copiaCompleta(true); pintarCompletas(completas); }), completas,
      boton('Descargar una copia al iPhone', exportar, 'texto'), boton('Recuperar desde un archivo', restaurar, 'texto')),
    bloque('Bloqueo', leer('faceid') ? boton('Desactivar Face ID', async () => { if (await pedirFaceID()) { quitar('faceid'); ajustes(); } }, 'sec')
      : boton('Activar Face ID', async () => { await activarFaceID(); ajustes(); })),
    boton('Cerrar sesión', salir, 'peligro'), nuevoEl('p', 'Versión 25', 'total'));
  vista('ficha'); marcar('vAjustes');
}

/* ---------- Arranque ---------- */
function cerrar() { $('cabecera').hidden = false; $('ajustar').hidden = true; $('dialogo').hidden = true; quitar('token'); quitar('caduca'); carpetaId = ficheroId = copiasId = completasId = undefined; $('candado').hidden = true; $('visor').hidden = true; mostrar(false); }
async function salir() {
  cerrar(); quitar('borrador'); if (leer('fondoId')) { quitar('fondo'); quitar('fondoId'); ponerFondo(); } memoria.clear(); datos = { relojes: [] };
  $('panel').replaceChildren(); $('lista').replaceChildren(); $('ficha').replaceChildren(); $('estad').replaceChildren(); $('avisos').replaceChildren(); aviso('');
  modoSinRed(false); $('consultar').hidden = true;
  if (window.caches) await caches.delete('mw');
}
async function cargar() {
  if (!sesionValida() || !navigator.onLine) return abrirSinRed();
  modoSinRed(false); mostrar(true); vista('dash');
  $('nuevo').disabled = true; aviso('Abriendo tu colección…');
  $('panel').replaceChildren(...[104, 104, 190].map(h => { const d = nuevoEl('div', undefined, 'cristal hueso'); d.style.height = h + 'px'; return d; }));
  try {
    await preparar(); datos = await descargar(); guardarLocal(); pintar(); $('nuevo').disabled = false;
    await sincronizarFondo().catch(e => aviso('No se pudo cargar el fondo: ' + e.message));
    copiar(true).then(() => copiaCompleta(false)).then(guardarArchivos).catch(e => aviso('No se pudo hacer la copia automática: ' + e.message));
    aviso(leer('borrador') ? 'Tienes algo sin guardar: vuelve a abrir ese formulario para recuperarlo.' : '');
  } catch (e) {
    // fallo de red (no de Drive): se abre lo guardado en el móvil
    if (e instanceof TypeError && await leerLocal()) return abrirSinRed();
    $('panel').replaceChildren(vacio('No se ha podido abrir la colección.', 'Reintentar', cargar)); aviso(e.message);
  }
}
function bloquear() {
  $('coleccion').hidden = $('acceso').hidden = true; $('visor').hidden = true; $('candado').hidden = false;
}
async function iniciar() {
  ponerFondo();
  $('cliente').value = leer('cliente') || '';
  $('direccion').textContent = AQUI;
  $('entrar').onclick = entrar;
  $('nuevo').onclick = () => { aviso(''); editar(null); };
  $('salirCandado').onclick = salir;
  $('vInicio').onclick = () => vista('inicio');
  $('vDash').onclick = () => vista('dash');
  $('vDes').onclick = deseos;
  $('vEst').onclick = estadisticas;
  $('ajustar').onclick = ajustes;
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if ((leer('tema') || 'auto') === 'auto') ponerTema('auto'); });
  document.addEventListener('click', e => { for (const m of document.querySelectorAll('.menu[open]')) if (!m.contains(e.target)) m.open = false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('dialogo').hidden) $('dialogo').querySelector('.texto').click(); else $('visor').hidden = true; } });
  $('verValor').onclick = () => { verValor = !verValor; pintar(); };
  andar();
  $('buscar').oninput = $('fMarca').onchange = $('fMov').onchange = $('orden').onchange = pintar;
  $('pdfCol').onclick = () => crearPDF(enColeccion(), true);
  $('vista').onclick = () => { poner('vista', leer('vista') === 'lista' ? 'cuadricula' : 'lista'); pintar(); };
  $('vReg').onclick = () => registros();
  $('vAjustes').onclick = ajustes;
  $('desbloquear').onclick = async () => { if (await pedirFaceID()) { $('candado').hidden = true; cargar(); } };
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (CLIENTE_FIJO) $('cliente').closest('label').hidden = $('direccion').closest('label').hidden = true;
  $('conectar').onclick = () => sesionValida() ? cargar() : entrar();
  $('consultar').onclick = () => leer('faceid') ? bloquear() : abrirSinRed();
  addEventListener('offline', () => { if (!$('coleccion').hidden) modoSinRed(true); });
  addEventListener('online', () => { if (sinRed && sesionValida()) cargar(); });
  recogerRespuesta();
  const hayCopia = !!(await leerLocal().catch(() => null));
  $('consultar').hidden = !hayCopia;
  if (!sesionValida() && !(hayCopia && !navigator.onLine)) return mostrar(false);
  if (leer('faceid')) return bloquear();
  await cargar();
}
iniciar();
