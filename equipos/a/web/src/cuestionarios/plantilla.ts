// RF-05: plantilla TXT que el docente descarga desde «Importar archivo». Cubre los cinco tipos
// de pregunta que reconoce el analizador de M2 y pasa la importación sin errores.
export const PLANTILLA_TXT = "Título del cuestionario (la primera línea antes de la pregunta 1 es el título)\n\n1. Pregunta de opción única: marca la respuesta correcta con un asterisco al inicio.\nA) Primera opción\n*B) Opción correcta\nC) Tercera opción\nD) Cuarta opción\nTiempo: 30\n\n2. Pregunta de opción única indicando la respuesta con una línea «Respuesta:».\nA) Primera opción\nB) Segunda opción\nC) Opción correcta\nRespuesta: C\n\n3. Pregunta de opción múltiple: entre 3 y 6 opciones y al menos 2 correctas.\nA) Opción correcta 1\nB) Opción incorrecta 1\nC) Opción correcta 2\nD) Opción incorrecta 2\nRespuesta: A, C\nTiempo: 45\n\n4. Pregunta de verdadero o falso: sin opciones, solo la respuesta.\nRespuesta: Verdadero\n\n5. Pregunta de respuesta corta: escribe las respuestas aceptadas separadas por «|».\nRespuesta: respuesta | otra forma válida\nTiempo: 40\n";

export function descargarPlantilla(): void {
  const url = URL.createObjectURL(new Blob([PLANTILLA_TXT], { type: 'text/plain;charset=utf-8' }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = 'plantilla-cuestionario.txt';
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
