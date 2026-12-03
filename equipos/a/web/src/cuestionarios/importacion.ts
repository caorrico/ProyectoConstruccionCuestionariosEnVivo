// RF-05 / RF-06: estado de la vista previa de importación. M2 analiza el archivo y devuelve las
// preguntas con sus errores; aquí solo se arman las filas editables y se decide si se puede publicar.
import { motivoSinPublicar, type Pregunta } from './modelo';

export const LIMITE_MB = 5;
const EXTENSIONES = ['.txt', '.docx', '.pdf'];

export interface ResultadoImportacion {
  file_name: string;
  file_type: string;
  title: string | null;
  errors: string[];
  questions: { order: number; line: number; question: Pregunta; errors: Record<string, string> }[];
}
/** Una pregunta de la vista previa. Los errores son los del servidor; `editada` indica que ya no están al día. */
export interface Fila { p: Pregunta; linea: number | null; errores: string[]; editada: boolean }

/** Revisión rápida antes de subir; M2 vuelve a comprobar el tamaño y el tipo real del contenido. */
export function revisarArchivo(nombre: string, bytes: number): string | null {
  const punto = nombre.lastIndexOf('.');
  if (punto < 0 || !EXTENSIONES.includes(nombre.slice(punto).toLowerCase())) return 'Elige un archivo TXT, DOCX o PDF.';
  if (bytes === 0) return 'El archivo está vacío.';
  if (bytes > LIMITE_MB * 1048576) return `El archivo supera el máximo de ${LIMITE_MB} MB.`;
  return null;
}

export function filasDe(r: ResultadoImportacion): Fila[] {
  return r.questions.map(q => ({ p: q.question, linea: q.line, errores: Object.values(q.errors), editada: false }));
}

/** Título del archivo o, si no trae, el nombre del archivo sin extensión. */
export function tituloDe(r: ResultadoImportacion): string {
  return (r.title?.trim() || r.file_name.replace(/\.[^.]+$/, '') || 'Cuestionario importado').slice(0, 120);
}

/** Errores del cuestionario completo; se recalculan al quitar o agregar preguntas. */
export function erroresGenerales(titulo: string, filas: Fila[]): string[] {
  const errores: string[] = [];
  if (!titulo.trim()) errores.push('Escribe un título para el cuestionario.');
  if (filas.length === 0) errores.push('El cuestionario necesita al menos una pregunta.');
  if (filas.length > 50) errores.push(`Hay ${filas.length} preguntas; el máximo es 50. Quita ${filas.length - 50}.`);
  return errores;
}

/** RF-06: Publicar se deshabilita si quedan errores o hay cambios que el servidor no ha revisado. */
export function motivoVistaPrevia(titulo: string, filas: Fila[]): string | null {
  const valido = erroresGenerales(titulo, filas).length === 0 && filas.every(f => f.errores.length === 0);
  return motivoSinPublicar('BORRADOR', valido, filas.some(f => f.editada));
}

export function moverFila(filas: Fila[], i: number, paso: -1 | 1): Fila[] {
  const j = i + paso;
  if (j < 0 || j >= filas.length) return filas;
  const copia = [...filas];
  [copia[i], copia[j]] = [copia[j], copia[i]];
  return copia;
}
