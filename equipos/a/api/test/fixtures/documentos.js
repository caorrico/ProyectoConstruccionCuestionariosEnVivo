// Generadores de documentos en memoria para las pruebas de importación (sin dependencias).
const { crc32, deflateRawSync } = require('node:zlib');

// ZIP mínimo (método deflate) con las entradas dadas, como los que guarda Word.
function zip(entradas) {
  const locales = [], central = [];
  let desplazamiento = 0;
  for (const [nombre, contenido] of Object.entries(entradas)) {
    const datos = Buffer.from(contenido), comprimido = deflateRawSync(datos), n = Buffer.from(nombre);
    const cabecera = Buffer.alloc(30);
    cabecera.writeUInt32LE(0x04034b50, 0); cabecera.writeUInt16LE(8, 8);
    cabecera.writeUInt32LE(crc32(datos), 14); cabecera.writeUInt32LE(comprimido.length, 18);
    cabecera.writeUInt32LE(datos.length, 22); cabecera.writeUInt16LE(n.length, 26);
    const indice = Buffer.alloc(46);
    indice.writeUInt32LE(0x02014b50, 0); indice.writeUInt16LE(8, 10);
    indice.writeUInt32LE(crc32(datos), 16); indice.writeUInt32LE(comprimido.length, 20);
    indice.writeUInt32LE(datos.length, 24); indice.writeUInt16LE(n.length, 28);
    indice.writeUInt32LE(desplazamiento, 42);
    locales.push(cabecera, n, comprimido); central.push(indice, n);
    desplazamiento += 30 + n.length + comprimido.length;
  }
  const dir = Buffer.concat(central), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(central.length / 2, 8); fin.writeUInt16LE(central.length / 2, 10);
  fin.writeUInt32LE(dir.length, 12); fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, dir, fin]);
}

// PDF mínimo con Helvetica (WinAnsi, admite tildes y ñ). Cada página es una lista de
// líneas de texto; `null` deja la página sin texto, como un escaneo (solo un rectángulo).
function pdf(paginas, { extra = '' } = {}) {
  const escapar = s => s.replace(/[\\()]/g, c => `\\${c}`);
  const objetos = ['<< /Type /Catalog /Pages 2 0 R >>', null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  const hijos = [];
  for (const lineas of paginas) {
    const flujo = lineas
      ? `BT /F1 12 Tf 14 TL 50 780 Td ${lineas.map(l => `(${escapar(l)}) Tj T*`).join(' ')} ET`
      : '0.5 g 50 50 500 700 re f';
    objetos.push(`<< /Length ${Buffer.byteLength(flujo, 'latin1')} >>\nstream\n${flujo}\nendstream`);
    objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objetos.length} 0 R ${extra} >>`);
    hijos.push(`${objetos.length} 0 R`);
  }
  objetos[1] = `<< /Type /Pages /Kids [${hijos.join(' ')}] /Count ${hijos.length} >>`;
  let salida = '%PDF-1.4\n';
  const desplazamientos = objetos.map((o, i) => { const d = Buffer.byteLength(salida, 'latin1'); salida += `${i + 1} 0 obj\n${o}\nendobj\n`; return d; });
  const xref = Buffer.byteLength(salida, 'latin1');
  salida += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${desplazamientos.map(d => `${String(d).padStart(10, '0')} 00000 n \n`).join('')}`;
  salida += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(salida, 'latin1');
}

module.exports = { zip, pdf };
