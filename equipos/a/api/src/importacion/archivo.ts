// RF-05 / RN-06: lectura segura de archivos de importación. El tipo se decide por el
// contenido (bytes iniciales), no por la extensión ni por el Content-Type del navegador,
// y un archivo cuyo contenido no coincide con su extensión se rechaza con un mensaje concreto.
import { analizarTexto, type ResultadoImportacion } from './analizador';

export const LIMITE_BYTES = 5 * 1024 * 1024;
export type TipoReal = 'TXT' | 'DOCX' | 'PDF';

export class ErrorImportacion extends Error {
  constructor(readonly codigo: string, mensaje: string) { super(mensaje); this.name = 'ErrorImportacion'; }
}

const empieza = (b: Buffer, firma: number[]) => firma.every((x, i) => b[i] === x);
// Formatos binarios frecuentes que se suben por error; se nombran en el mensaje.
const BINARIOS: [string, number[]][] = [
  ['un ejecutable', [0x4d, 0x5a]],
  ['una imagen PNG', [0x89, 0x50, 0x4e, 0x47]],
  ['una imagen JPEG', [0xff, 0xd8, 0xff]],
  ['una imagen GIF', [0x47, 0x49, 0x46, 0x38]],
  ['un documento de Word 97-2003 (.doc)', [0xd0, 0xcf, 0x11, 0xe0]],
  ['un archivo RAR', [0x52, 0x61, 0x72, 0x21]],
  ['un archivo 7z', [0x37, 0x7a, 0xbc, 0xaf]],
  ['un archivo comprimido gzip', [0x1f, 0x8b]],
];

/** Determina el tipo real por la firma del contenido. */
export function detectarTipo(b: Buffer): TipoReal {
  if (b.length === 0) throw new ErrorImportacion('ARCHIVO_VACIO', 'El archivo está vacío');
  if (empieza(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'PDF'; // %PDF-
  if (empieza(b, [0x50, 0x4b, 0x03, 0x04])) return 'DOCX'; // ZIP; el lector de DOCX valida su estructura
  const binario = BINARIOS.find(([, firma]) => empieza(b, firma));
  if (binario) throw new ErrorImportacion('TIPO_NO_ADMITIDO', `El archivo es ${binario[0]}; solo se admiten TXT, DOCX y PDF con texto`);
  decodificarTexto(b); // lanza si no es texto
  return 'TXT';
}

const EXTENSIONES: Record<string, TipoReal> = { txt: 'TXT', docx: 'DOCX', pdf: 'PDF' };

/** Valida tamaño, extensión y que el contenido coincida con la extensión declarada. */
export function verificarArchivo(nombre: string, b: Buffer): TipoReal {
  if (b.length > LIMITE_BYTES) throw new ErrorImportacion('ARCHIVO_GRANDE', `El archivo pesa ${(b.length / 1048576).toFixed(1)} MB; el máximo es 5 MB`);
  const ext = /\.([a-z0-9]+)$/i.exec(nombre)?.[1]?.toLowerCase() ?? '';
  const declarado = EXTENSIONES[ext];
  if (!declarado) throw new ErrorImportacion('TIPO_NO_ADMITIDO', `La extensión «.${ext || '(ninguna)'}» no se admite; usa .txt, .docx o .pdf`);
  const real = detectarTipo(b);
  if (real !== declarado) throw new ErrorImportacion('TIPO_FALSO', `El archivo dice ser .${ext} pero su contenido es ${real}; guárdalo con la extensión correcta`);
  return real;
}

/**
 * Decodifica texto plano: UTF-8 (con o sin BOM), UTF-16 con BOM o, si el UTF-8 no es
 * válido, Windows-1252 (frecuente en archivos guardados con el Bloc de notas antiguo).
 * Rechaza contenido con bytes de control, que indica un binario disfrazado.
 */
export function decodificarTexto(b: Buffer): string {
  let texto: string;
  if (empieza(b, [0xff, 0xfe])) texto = new TextDecoder('utf-16le').decode(b.subarray(2));
  else if (empieza(b, [0xfe, 0xff])) texto = new TextDecoder('utf-16be').decode(b.subarray(2));
  else {
    try { texto = new TextDecoder('utf-8', { fatal: true }).decode(b); }
    catch { texto = new TextDecoder('windows-1252').decode(b); }
  }
  // Detectar bytes de control es el objetivo de esta expresión (archivo binario renombrado, RNF-03).
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000E-\u001F\u007F]/.test(texto)) {
    throw new ErrorImportacion('ARCHIVO_CORRUPTO', 'El archivo contiene datos binarios; no es un texto válido');
  }
  return texto;
}

/** Importa un TXT ya verificado: decodifica y aplica el analizador determinista. */
export function importarTxt(b: Buffer): ResultadoImportacion {
  return analizarTexto(decodificarTexto(b));
}
