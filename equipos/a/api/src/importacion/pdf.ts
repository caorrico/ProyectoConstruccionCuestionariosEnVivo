// RF-05 / RN-06: lectura de PDF con texto mediante pdfjs-dist. Solo se extrae el texto de
// cada página: no se ejecutan los scripts del documento (pdfjs 6 no usa `eval` ni
// `new Function`), no se procesan formularios XFA ni se cargan fuentes, y el documento se
// destruye siempre, incluso si hay error. Un PDF sin texto seleccionable (escaneado) se rechaza con un mensaje concreto.
import { analizarLineas, type Linea, type ResultadoImportacion } from './analizador';
import { ErrorImportacion } from './archivo';

export const MAX_PAGINAS = 100;
// Por debajo de esta cantidad de letras por página el PDF se considera escaneado.
const MIN_LETRAS_POR_PAGINA = 10;

type ItemTexto = { str: string; transform: number[]; width: number; height: number; hasEOL: boolean };
type Pdfjs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

let pdfjs: Promise<Pdfjs> | undefined;
// pdfjs-dist es un módulo ES; se carga una vez y solo cuando se importa el primer PDF.
const cargarPdfjs = () => (pdfjs ??= import('pdfjs-dist/legacy/build/pdf.mjs'));

/**
 * Une los fragmentos de una página en líneas. Se abre una línea nueva cuando el fragmento
 * baja (o sube) más de media altura de letra o cuando pdfjs marca fin de línea; si hay un
 * hueco horizontal entre dos fragmentos de la misma línea se inserta un espacio.
 */
export function lineasDeItems(items: ItemTexto[]): string[] {
  const lineas: string[] = [];
  let actual = '', y: number | null = null, finX = 0;
  const cerrar = () => { lineas.push(actual); actual = ''; y = null; };
  for (const item of items) {
    const [, , , , x, yItem] = item.transform;
    const tolerancia = Math.max(item.height, 2) / 2;
    if (y !== null && Math.abs(yItem - y) > tolerancia && item.str.trim()) cerrar();
    if (actual && !/\s$/.test(actual) && !/^\s/.test(item.str) && x > finX + 1) actual += ' ';
    actual += item.str;
    if (item.str.trim()) { y ??= yItem; finX = x + item.width; }
    if (item.hasEOL) cerrar();
  }
  if (actual) lineas.push(actual);
  return lineas;
}

/** Extrae las líneas de texto de todas las páginas, con límite de páginas. */
export async function lineasDePdf(b: Buffer): Promise<Linea[]> {
  const { getDocument } = await cargarPdfjs();
  const tarea = getDocument({
    data: new Uint8Array(b),
    enableXfa: false,
    disableFontFace: true,
    useSystemFonts: false,
    stopAtErrors: true,
    verbosity: 0,
  });
  try {
    let doc;
    try { doc = await tarea.promise; }
    catch (e) {
      const nombre = (e as { name?: string }).name;
      if (nombre === 'PasswordException') throw new ErrorImportacion('ARCHIVO_CORRUPTO', 'El PDF está protegido con contraseña; guárdalo sin protección');
      throw new ErrorImportacion('ARCHIVO_CORRUPTO', 'El PDF está dañado o incompleto y no se puede leer');
    }
    if (doc.numPages > MAX_PAGINAS) throw new ErrorImportacion('ARCHIVO_GRANDE', `El PDF tiene ${doc.numPages} páginas; el máximo es ${MAX_PAGINAS}`);
    const lineas: Linea[] = [];
    let letras = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      let items: ItemTexto[];
      try {
        const pagina = await doc.getPage(n);
        items = (await pagina.getTextContent()).items.filter(i => 'str' in i) as ItemTexto[];
        pagina.cleanup();
      } catch {
        throw new ErrorImportacion('ARCHIVO_CORRUPTO', `La página ${n} del PDF está dañada y no se puede leer`);
      }
      for (const texto of lineasDeItems(items)) {
        letras += texto.replace(/[^\p{L}\p{N}]/gu, '').length;
        lineas.push({ texto });
      }
    }
    if (letras < MIN_LETRAS_POR_PAGINA * doc.numPages) {
      throw new ErrorImportacion('PDF_ESCANEADO', 'El PDF no tiene texto seleccionable (parece escaneado o solo contiene imágenes); exporta el documento original a PDF o usa TXT o DOCX');
    }
    return lineas;
  } finally {
    await tarea.destroy();
  }
}

/** Importa un PDF ya verificado: extrae el texto y aplica el analizador determinista. */
export async function importarPdf(b: Buffer): Promise<ResultadoImportacion> {
  return analizarLineas(await lineasDePdf(b));
}
