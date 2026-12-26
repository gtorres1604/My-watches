// Dossier y catálogo en PDF
const limpio = t => String(t).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\n\x20-\x7e\xa0-\xff€]/g, '');

// Aplica el encuadre guardado, igual que en pantalla
async function recortada(blob, aj) {
  const u = URL.createObjectURL(blob), img = new Image();
  img.src = u;
  try {
    await img.decode();
    const S = 1200, c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = S;
    g.fillStyle = '#111114'; g.fillRect(0, 0, S, S);
    const k = S / Math.min(img.width, img.height);
    g.translate(S / 2 + aj.x * S / 100, S / 2 + aj.y * S / 100); g.rotate(aj.r * Math.PI / 180); g.scale(aj.z, aj.z);
    g.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k);
    return await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.88));
  } finally { URL.revokeObjectURL(u); }
}
async function fotoPDF({ id, ajuste }) {
  let blob = await bajar(id);
  if (ajuste) blob = await recortada(blob, ajuste);
  const u = await new Promise((ok, mal) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = mal; f.readAsDataURL(blob); });
  return u;
}

async function componerPDF(relojes) {
  const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const oro = [150, 122, 68], negro = [20, 20, 22];
  let y = 20;
  const hueco = alto => { if (y + alto > 282) { doc.addPage(); y = 20; } };
  const texto = (t, tam = 11, color = negro, fuente = 'helvetica', sangria = 0) => {
    doc.setFont(fuente, 'normal').setFontSize(tam).setTextColor(...color);
    for (const linea of doc.splitTextToSize(limpio(t), 174 - sangria)) { hueco(tam * 0.5); doc.text(linea, 18 + sangria, y); y += tam * 0.48; }
  };
  const titulo = t => { y += 5; hueco(25); texto(t, 14, oro, 'times'); doc.setDrawColor(...oro).line(18, y - 3, 192, y - 3); y += 4; };
  const campos = (lista, x) => {
    for (const [k, etiqueta, tipo] of lista) if (x[k]) { texto(etiqueta, 8, [110, 110, 110]); texto(tipo === 'date' ? dia(x[k]) : x[k]); y += 1.5; }
  };
  const colocar = (datos, x, yy, ancho, alto) => {
    const p = doc.getImageProperties(datos), k = Math.min(ancho / p.width, alto / p.height);
    doc.addImage(datos, p.fileType, x + (ancho - p.width * k) / 2, yy, p.width * k, p.height * k);
    return p.height * k;
  };
  const rejilla = async fotos => {
    for (let i = 0; i < (fotos || []).length; i += 2) {
      hueco(66);
      for (const [n, f] of fotos.slice(i, i + 2).entries()) {
        const x = 18 + n * 89;
        colocar(await fotoPDF(f), x, y, 85, 58);
        doc.setFontSize(8).setTextColor(110).text(limpio(f.tipo || ''), x + 42.5, y + 62, { align: 'center' });
      }
      y += 67;
    }
  };

  doc.setFillColor(...negro).rect(0, 0, 210, 297, 'F');
  doc.setFont('times', 'normal').setTextColor(205, 179, 124).setFontSize(34).text('MY WATCHES', 105, 125, { align: 'center', charSpace: 2 });
  doc.setFontSize(14).setTextColor(243, 239, 230).text('Mi colección privada', 105, 138, { align: 'center' });
  if (relojes.length === 1) doc.text(doc.splitTextToSize(limpio(relojes[0].marca + ' ' + relojes[0].modelo), 160), 105, 170, { align: 'center' });
  else doc.text(relojes.length + ' relojes', 105, 170, { align: 'center' });
  doc.setFontSize(10).text(new Date().toLocaleDateString('es-ES'), 105, 270, { align: 'center' });

  for (const r of relojes) {
    doc.addPage(); y = 22;
    texto(r.marca, 24, negro, 'times'); texto(r.modelo, 16, oro, 'times'); y += 4;
    const p = portada(r);
    if (p) y += colocar(await fotoPDF(p), 18, y, 174, 110) + 6;
    for (const [nombre, lista] of SECCIONES) if (lista.some(c => r[c[0]])) { titulo(nombre); campos(lista, r); }
    const otras = (r.fotos || []).filter(f => f !== p);
    if (otras.length) { titulo('Galería'); await rejilla(otras); }
    if (r.acc?.length) { titulo('Correas y recambios'); for (const a of r.acc) { campos(ACC, a); await rejilla(a.fotos); y += 4; } }
    if (r.docs?.length) { titulo('Documentación registrada'); for (const d of r.docs) texto('• ' + d.tipo + ': ' + d.nombre + ' (' + dia(d.fecha) + ')'); }
    if (r.mant?.length) {
      titulo('Historial de mantenimientos');
      for (const m of [...r.mant].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
        campos(MANT, m);
        for (const d of m.docs || []) texto('Justificante: ' + d.nombre, 9);
        await rejilla(m.fotos); y += 4;
      }
    }
  }
  const n = doc.getNumberOfPages();
  for (let i = 2; i <= n; i++) { doc.setPage(i); doc.setFontSize(8).setTextColor(130).text('MY WATCHES · ' + i + ' / ' + n, 105, 291, { align: 'center' }); }
  return doc;
}

async function crearPDF(relojes) {
  if (!relojes.length) return aviso('No hay relojes para incluir.');
  aviso('Creando el PDF…');
  try {
    const doc = await componerPDF(relojes);
    const nombre = relojes.length === 1 ? 'dossier-' + (relojes[0].marca + '-' + relojes[0].modelo).replace(/[^\p{L}\p{N}]+/gu, '-') : 'catalogo-my-watches';
    entregar(doc.output('blob'), nombre + '.pdf');
    aviso('');
  } catch (e) { aviso('No se pudo crear el PDF: ' + e.message); }
}
