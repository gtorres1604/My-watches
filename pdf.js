// Informe de reloj y catálogo en PDF (A4, formato de expediente)
const limpio = t => String(t ?? '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\n\x20-\x7e\xa0-\xff€]/g, '');

// Aplica el encuadre guardado, igual que en pantalla
async function recortada(blob, aj) {
  const u = URL.createObjectURL(blob), img = new Image();
  img.src = u;
  try {
    await img.decode();
    const S = 900, c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = S;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
    const k = S / Math.min(img.width, img.height);
    g.translate(S / 2 + aj.x * S / 100, S / 2 + aj.y * S / 100); g.rotate(aj.r * Math.PI / 180); g.scale(aj.z, aj.z);
    g.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k);
    return await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.88));
  } finally { URL.revokeObjectURL(u); }
}
async function fotoPDF({ id, ajuste }) {
  let blob = await bajar(id);
  if (ajuste) blob = await recortada(blob, ajuste);
  return new Promise((ok, mal) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = mal; f.readAsDataURL(blob); });
}

// Foto circular con los índices de un reloj, para la portada
async function medallon(f) {
  const S = 900, c = document.createElement('canvas'), g = c.getContext('2d'), M = S / 2;
  c.width = c.height = S;
  g.fillStyle = '#141418'; g.fillRect(0, 0, S, S);
  g.strokeStyle = '#d8bf8a';
  for (let i = 0; i < 60; i++) {
    const a = i * Math.PI / 30, hora = i % 5 === 0;
    g.lineWidth = hora ? 8 : 2.5; g.globalAlpha = hora ? 1 : 0.55;
    g.beginPath();
    g.moveTo(M + Math.sin(a) * (M - (hora ? 62 : 46)), M - Math.cos(a) * (M - (hora ? 62 : 46)));
    g.lineTo(M + Math.sin(a) * (M - 12), M - Math.cos(a) * (M - 12));
    g.stroke();
  }
  g.globalAlpha = 1;
  const R = M - 95;
  if (f) {
    const img = new Image(); img.src = await fotoPDF(f); await img.decode();
    // el encuadre ya viene aplicado; se recorta al cuadrado central
    const lado = Math.min(img.width, img.height);
    g.save(); g.beginPath(); g.arc(M, M, R, 0, 2 * Math.PI); g.clip();
    g.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, M - R, M - R, 2 * R, 2 * R);
    g.restore();
  }
  g.lineWidth = 5; g.beginPath(); g.arc(M, M, R, 0, 2 * Math.PI); g.stroke();
  return c.toDataURL('image/png');
}

async function componerPDF(relojes) {
  const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const TINTA = [28, 28, 32], GRIS = [105, 105, 110], LINEA = [205, 205, 208], ORO = [128, 102, 52];
  const X = 18, ANCHO = 174, FIN = 278;
  const hoy = new Date().toLocaleDateString('es-ES');
  let y;
  const letra = (tam, color = TINTA, estilo = 'normal', fuente = 'helvetica') => doc.setFont(fuente, estilo).setFontSize(tam).setTextColor(...color);
  const raya = (yy, x = X, ancho = ANCHO, color = LINEA) => doc.setDrawColor(...color).setLineWidth(0.2).line(x, yy, x + ancho, yy);
  const cabecera = titulo => {
    letra(13, TINTA, 'normal', 'times'); doc.text('MY WATCHES', X, 16, { charSpace: 0.8 });
    letra(8.5, GRIS); doc.text(limpio(titulo), 192, 13, { align: 'right' }); doc.text('Fecha de emisión: ' + hoy, 192, 17.5, { align: 'right' });
    doc.setDrawColor(...TINTA).setLineWidth(0.6).line(X, 21, 192, 21);
    y = 31;
  };
  const pagina = () => { doc.addPage(); cabecera('Expediente del reloj'); };
  const hueco = alto => { if (y + alto > FIN) pagina(); };
  const seccion = t => { hueco(22); y += 4; letra(10.5, ORO, 'bold'); doc.text(t, X, y); raya(y + 2, X, ANCHO, ORO); y += 7; };

  // Tabla con cabecera opcional; repite la cabecera al cambiar de página
  const tabla = (anchos, filas, titulos, x = X) => {
    const total = anchos.reduce((s, n) => s + n, 0);
    const encabezado = () => {
      if (!titulos) return;
      letra(8, GRIS, 'bold');
      let cx = x; titulos.forEach((t, i) => { doc.text(t, cx + 1, y); cx += anchos[i]; });
      raya(y + 2, x, total, TINTA); y += 6.5;
    };
    hueco(16); encabezado();
    for (const fila of filas) {
      letra(9);
      const celdas = fila.map((v, i) => doc.splitTextToSize(limpio(v), anchos[i] - 3));
      let resto = Math.max(...celdas.map(c => c.length)), desde = 0;
      while (resto > 0) {
        let caben = Math.floor((FIN - y - 1) / 4.2);
        if (caben < 1) { pagina(); encabezado(); caben = Math.floor((FIN - y - 1) / 4.2); }
        const n = Math.min(resto, caben);
        let cx = x;
        celdas.forEach((c, i) => {
          letra(9, !titulos && i === 0 && anchos.length > 1 ? GRIS : TINTA);
          c.slice(desde, desde + n).forEach((l, k) => doc.text(l, cx + 1, y + k * 4.2));
          cx += anchos[i];
        });
        y += n * 4.2; desde += n; resto -= n;
        if (!resto) raya(y - 2, x, total);
        y += 2.5;
      }
    }
  };
  const pares = (campos, r) => campos.filter(c => r[c[0]] && c[2] !== 'area').map(([k, etiqueta, tipo]) => [etiqueta, tipo === 'date' ? dia(r[k]) : r[k]]);
  const foto = async (f, x, yy, ancho, alto) => {
    const datos = await fotoPDF(f), p = doc.getImageProperties(datos), k = Math.min(ancho / p.width, alto / p.height);
    doc.addImage(datos, p.fileType, x + (ancho - p.width * k) / 2, yy + (alto - p.height * k) / 2, p.width * k, p.height * k);
    doc.setDrawColor(...LINEA).setLineWidth(0.2).rect(x, yy, ancho, alto);
  };

  const catalogo = relojes.length > 1;
  const portadaPDF = async () => {
    const CHAMPAN = [216, 191, 138], MARFIL = [243, 238, 225], HUMO = [165, 160, 150];
    const centro = (t, yy, tam, color, fuente = 'times', espaciado = 0) => {
      letra(tam, color, 'normal', fuente);
      // el centrado de jsPDF no tiene en cuenta el espaciado entre letras
      doc.text(t, 105 - (doc.getTextWidth(t) + espaciado * (t.length - 1)) / 2, yy, { charSpace: espaciado });
    };
    doc.setFillColor(20, 20, 24).rect(0, 0, 210, 297, 'F');
    doc.setDrawColor(...CHAMPAN).setLineWidth(0.6).rect(11, 11, 188, 275);
    doc.setLineWidth(0.2).rect(13.5, 13.5, 183, 270);
    centro('MY WATCHES', 45, 30, CHAMPAN, 'times', 3);
    centro('Mi colección privada', 55, 12, HUMO);
    doc.setDrawColor(...CHAMPAN).setLineWidth(0.3).line(85, 64, 125, 64);
    const unico = !catalogo && relojes[0];
    const foto1 = unico ? portada(unico) : relojes.map(portada).find(Boolean);
    doc.addImage(await medallon(foto1), 'PNG', 45, 76, 120, 120, undefined, 'FAST');
    let yy = 215;
    if (unico) {
      letra(25, MARFIL, 'normal', 'times');
      for (const l of doc.splitTextToSize(limpio(unico.marca), 160).slice(0, 2)) { centro(l, yy, 25, MARFIL); yy += 10; }
      letra(15, CHAMPAN, 'normal', 'times');
      for (const l of doc.splitTextToSize(limpio(unico.modelo), 160).slice(0, 2)) { centro(l, yy, 15, CHAMPAN); yy += 7; }
      const detalle = [unico.referencia && 'Referencia ' + unico.referencia, unico.serie && 'N.º de serie ' + unico.serie].filter(Boolean).join('     ');
      if (detalle) centro(limpio(detalle), yy + 3, 10, HUMO);
    } else {
      centro('Catálogo de la colección', yy, 23, MARFIL);
      centro(relojes.length + ' relojes', yy + 11, 13, CHAMPAN);
    }
    centro(unico ? 'Informe de reloj' : 'Catálogo', 261, 11, MARFIL);
    centro(new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }), 268, 9.5, HUMO);
    centro('Documento privado y confidencial', 275, 8, HUMO, 'helvetica');
  };
  await portadaPDF();
  if (catalogo) {
    doc.addPage();
    cabecera('Catálogo de la colección');
    letra(18, TINTA, 'normal', 'times'); doc.text('Relación de relojes', X, y); y += 10;
    tabla([10, 34, 56, 38, 36], relojes.map((r, i) => [i + 1, r.marca, r.modelo, r.referencia || '-', r.serie || '-']), ['N.º', 'Marca', 'Modelo', 'Referencia', 'N.º de serie']);
    y += 4; letra(9, GRIS); hueco(6); doc.text('Total de piezas: ' + relojes.length, X, y);
  }

  for (const [n, r] of relojes.entries()) {
    doc.addPage();
    cabecera(catalogo ? 'Ficha ' + (n + 1) + ' de ' + relojes.length : 'Informe de reloj');
    letra(18, TINTA, 'normal', 'times');
    for (const l of doc.splitTextToSize(limpio(r.marca + ' ' + r.modelo), ANCHO)) { doc.text(l, X, y); y += 8; }
    y += 1;
    // Bloque principal: datos de identificación y fotografía pequeña a la derecha
    const inicio = y, p = portada(r);
    const [identificacion, ...otras] = SECCIONES;
    tabla(p ? [42, 72] : [50, 124], pares(identificacion[1], r));
    if (p) {
      const despues = y, paginas = doc.getNumberOfPages();
      await foto(p, 140, inicio - 3, 52, 52);
      y = paginas === doc.getNumberOfPages() ? Math.max(despues, inicio + 54) : despues;
    }
    for (const [nombre, lista] of otras) {
      const filas = pares(lista, r);
      if (filas.length) { seccion(nombre); tabla([58, 116], filas); }
      for (const [k, etiqueta, tipo] of lista) if (tipo === 'area' && r[k]) { seccion(etiqueta); tabla([ANCHO], [[r[k]]]); }
    }
    if (r.mant?.length) {
      seccion('Historial de mantenimiento');
      tabla([22, 34, 62, 34, 22], [...r.mant].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '')).map(m => [
        dia(m.fecha), m.tipo, [m.descripcion, m.observaciones, m.proxima && 'Próxima revisión: ' + dia(m.proxima)].filter(Boolean).join('\n') || '-',
        m.relojero || '-', m.importe ? m.importe + ' ' + (m.moneda || '') : '-']), ['Fecha', 'Intervención', 'Descripción', 'Taller', 'Importe']);
    }
    if (r.acc?.length) {
      seccion('Correas y recambios');
      tabla([30, 34, 60, 26, 24], r.acc.map(a => [a.tipo, a.marca || '-',
        [a.material, a.color, a.original, a.estado, a.observaciones, a.fecha && 'Adquirido: ' + dia(a.fecha)].filter(Boolean).join(', ') || '-',
        a.precio ? a.precio + ' ' + (a.moneda || '') : '-', (a.fotos || []).length ? 'Ver anexo' : '-']), ['Tipo', 'Marca', 'Detalle', 'Precio', 'Fotos']);
    }
    const docs = [...(r.docs || []), ...(r.mant || []).flatMap(m => m.docs || [])];
    if (docs.length) {
      seccion('Documentación registrada');
      tabla([55, 90, 29], docs.map(d => [d.tipo || '-', d.nombre, dia(d.fecha)]), ['Tipo', 'Archivo', 'Añadido']);
    }
    const anexo = [
      ...(r.fotos || []).filter(f => f !== p).map(f => [f, f.tipo || 'Fotografía']),
      ...(r.acc || []).flatMap(a => (a.fotos || []).map(f => [f, a.tipo])),
      ...(r.mant || []).flatMap(m => (m.fotos || []).map(f => [f, m.tipo + ' ' + dia(m.fecha)]))];
    if (anexo.length) {
      hueco(62); seccion('Anexo fotográfico');
      for (let i = 0; i < anexo.length; i += 3) {
        hueco(52);
        for (const [c, [f, pie]] of anexo.slice(i, i + 3).entries()) {
          await foto(f, X + c * 59.5, y - 2, 55, 44);
          letra(8, GRIS); doc.text(limpio(pie), X + c * 59.5 + 27.5, y + 46, { align: 'center' });
        }
        y += 52;
      }
    }
  }
  const total = doc.getNumberOfPages();
  for (let i = 2; i <= total; i++) {
    doc.setPage(i); raya(284); letra(8, GRIS);
    doc.text('Documento privado y confidencial', X, 289); doc.text('Página ' + (i - 1) + ' de ' + (total - 1), 192, 289, { align: 'right' });
  }
  return doc;
}

async function crearPDF(relojes) {
  if (!relojes.length) return aviso('No hay relojes para incluir.');
  aviso('Creando el PDF…');
  try {
    const doc = await componerPDF(relojes);
    const nombre = relojes.length === 1 ? 'informe-' + (relojes[0].marca + '-' + relojes[0].modelo).replace(/[^\p{L}\p{N}]+/gu, '-') : 'catalogo-my-watches';
    entregar(doc.output('blob'), nombre + '.pdf');
    aviso('');
  } catch (e) { aviso('No se pudo crear el PDF: ' + e.message); }
}
