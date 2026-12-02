// RF-05 / RN-06: lectura de DOCX sin dependencias externas. Solo se abre `word/document.xml`
// con un lector ZIP mínimo que limita la descompresión (bombas ZIP) y comprueba el CRC; el
// XML se recorre con expresiones regulares, sin DTD ni entidades externas, y nunca se
// ejecuta contenido activo (macros, objetos incrustados): esas partes ni siquiera se leen.
import { crc32, inflateRawSync } from 'node:zlib';
import { analizarLineas, type Linea, type ResultadoImportacion } from './analizador';
import { ErrorImportacion } from './archivo';

export const LIMITE_XML = 20 * 1024 * 1024;
const MAX_ENTRADAS = 2000;
const corrupto = (detalle: string) => new ErrorImportacion('ARCHIVO_CORRUPTO', `El DOCX está dañado: ${detalle}`);

/** Extrae una entrada del ZIP, sin descomprimir más de `limite` bytes. */
export function leerEntradaZip(b: Buffer, nombre: string, limite = LIMITE_XML): Buffer {
  // Fin del directorio central: firma PK\5\6 en los últimos 22 + 65535 bytes.
  let fin = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw corrupto('no tiene el índice ZIP (¿archivo incompleto?)');
  const total = b.readUInt16LE(fin + 10);
  if (total > MAX_ENTRADAS) throw corrupto(`tiene ${total} partes internas`);
  let p = b.readUInt32LE(fin + 16);
  for (let n = 0; n < total; n++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) throw corrupto('el índice ZIP no es válido');
    const flags = b.readUInt16LE(p + 8), metodo = b.readUInt16LE(p + 10), crc = b.readUInt32LE(p + 16);
    const comprimido = b.readUInt32LE(p + 20), real = b.readUInt32LE(p + 24);
    const largoNombre = b.readUInt16LE(p + 28), extra = b.readUInt16LE(p + 30), comentario = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const actual = b.toString('utf8', p + 46, p + 46 + largoNombre);
    p += 46 + largoNombre + extra + comentario;
    if (actual !== nombre) continue;

    if (flags & 1) throw new ErrorImportacion('ARCHIVO_CORRUPTO', 'El DOCX está protegido con contraseña; guárdalo sin protección');
    if (real > limite) throw new ErrorImportacion('DESCOMPRESION_EXCEDIDA', 'El texto del DOCX ocupa demasiado al descomprimirse');
    if (local + 30 > b.length || b.readUInt32LE(local) !== 0x04034b50) throw corrupto('una parte interna no es válida');
    const inicio = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    if (inicio + comprimido > b.length) throw corrupto('el contenido está truncado');
    const datos = b.subarray(inicio, inicio + comprimido);
    let salida: Buffer;
    if (metodo === 0) salida = datos;
    else if (metodo === 8) {
      try { salida = inflateRawSync(datos, { maxOutputLength: limite }); }
      catch (e) {
        if (e instanceof RangeError || (e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') {
          throw new ErrorImportacion('DESCOMPRESION_EXCEDIDA', 'El texto del DOCX ocupa demasiado al descomprimirse');
        }
        throw corrupto('no se pudo descomprimir el texto');
      }
    } else throw corrupto(`usa un método de compresión no admitido (${metodo})`);
    if (salida.length !== real || crc32(salida) !== crc) throw corrupto('la suma de comprobación no coincide');
    return salida;
  }
  throw new ErrorImportacion('ARCHIVO_CORRUPTO', 'El archivo ZIP no es un documento de Word (falta word/document.xml)');
}

const ENTIDADES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
function decodificar(s: string): string {
  return s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (m, hex?: string, dec?: string, nombre?: string) => {
    const codigo = hex ? Number.parseInt(hex, 16) : dec ? Number.parseInt(dec, 10) : -1;
    if (codigo >= 0) return codigo <= 0x10ffff ? String.fromCodePoint(codigo) : m;
    return ENTIDADES[nombre ?? ''] ?? m;
  });
}

// `<w:b/>` o `<w:b w:val="true|1|on"/>` activa la negrita; `w:val="false|0|off"` la anula.
const NEGRITA = /<w:b(?:\s+w:val="([^"]*)")?\s*\/>/;
const esNegrita = (rPr: string) => { const m = NEGRITA.exec(rPr); return Boolean(m) && !/^(false|0|off)$/i.test(m?.[1] ?? ''); };
const PREFIJO_OPCION = /^\s*\*?\s*[A-F]\s*[.)]\s*/i;

/**
 * Convierte cada párrafo (`<w:p>`) en una línea. Un párrafo es negrita si todo su texto
 * visible lo es, sin contar el prefijo «A)» de una opción (que puede no estar en negrita).
 */
export function lineasDeDocumento(xml: string): Linea[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw corrupto('contiene declaraciones DTD no permitidas');
  const lineas: Linea[] = [];
  // El párrafo vacío `<w:p/>` va primero para que no se trague al párrafo siguiente.
  for (const [parrafo] of xml.matchAll(/<w:p(?:\s[^>]*)?\/>|<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)) {
    let texto = '';
    const negritas: boolean[] = [];
    for (const [, cuerpo] of parrafo.matchAll(/<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g)) {
      const negrita = esNegrita(/<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(cuerpo)?.[1] ?? '');
      // `<w:t>` aporta texto; tabulaciones y saltos manuales cuentan como un espacio.
      for (const [, contenido] of cuerpo.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br(?:\s[^>]*)?\/>/g)) {
        const t = contenido === undefined ? ' ' : decodificar(contenido);
        texto += t;
        for (let i = 0; i < t.length; i++) negritas.push(negrita);
      }
    }
    const prefijo = PREFIJO_OPCION.exec(texto)?.[0].length ?? 0;
    const visibles = texto.split('').map((c, i) => ({ c, b: negritas[i] })).slice(prefijo).filter(x => x.c.trim());
    lineas.push({ texto, negrita: visibles.length > 0 && visibles.every(x => x.b) });
  }
  return lineas;
}

/** Importa un DOCX ya verificado: extrae los párrafos y aplica el analizador determinista. */
export function importarDocx(b: Buffer): ResultadoImportacion {
  return analizarLineas(lineasDeDocumento(leerEntradaZip(b, 'word/document.xml').toString('utf8')));
}
