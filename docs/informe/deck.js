const pptxgen = require('pptxgenjs');
const { applyTheme } = require(process.env.APPLY_THEME || './apply_theme.js');
const IMG = '/home/claude/inf/img/';

const THEME = { name: 'Cuestionarios en Vivo', headFontFace: 'Calibri', bodyFontFace: 'Calibri',
  colors: { dk1: '1D1B2C', lt1: 'FFFFFF', dk2: '2E2471', lt2: 'F4F3FA', accent1: '4A3AA7', accent2: '0E7A69', accent3: 'C2452A', accent4: '946204',
    accent5: '6A55D8', accent6: '5C5872', hlink: '4A3AA7', folHlink: '6A55D8' } };
const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5
pres.author = 'Karla Ansatuña y Camilo Orrico';
pres.title = 'Cuestionarios en Vivo · Estado del sistema';
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;

pres.defineSlideMaster({ title: 'PORTADA', background: { color: THEME.colors.accent1 },
  objects: [{ placeholder: { options: { name: 'title', type: 'title', x: 0.7, y: 2.2, w: 7.2, h: 1.6, fontSize: 54, bold: true, color: C.background1, valign: 'bottom' }, text: '' } },
    { placeholder: { options: { name: 'body', type: 'body', x: 0.7, y: 3.9, w: 7.2, h: 2.6, fontSize: 18, color: C.background2, valign: 'top' }, text: '' } }] });
pres.defineSlideMaster({ title: 'CONTENIDO', background: { color: 'FFFFFF' },
  objects: [{ placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 0.35, w: 12.1, h: 0.9, fontSize: 32, bold: true, color: C.text1, valign: 'middle', margin: 0 }, text: '' } },
    { text: { text: 'Cuestionarios en Vivo · Karla Ansatuña · Camilo Orrico · ESPE', options: { x: 0.6, y: 7.0, w: 8, h: 0.3, fontSize: 10, color: C.accent6, margin: 0 } } }],
  slideNumber: { x: 12.3, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: C.accent6, align: 'right' } });

const nueva = (titulo, seccion) => { const s = pres.addSlide({ masterName: 'CONTENIDO', sectionTitle: seccion }); s.addText(titulo, { placeholder: 'title' }); return s; };
const img = (s, file, x, y, w, h, extra = {}) => s.addImage({ path: IMG + file, x, y, w, h, objectName: file, altText: file,
  shadow: { type: 'outer', color: '2E2471', opacity: 0.18, blur: 8, offset: 2, angle: 90 }, ...extra });
const telefono = (s, file, x, y, h) => { const w = h * 780 / 1180; s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x - 0.06, y: y - 0.06, w: w + 0.12, h: h + 0.12, rectRadius: 0.18, fill: { color: C.text1 }, line: { color: C.text1 }, objectName: 'marco ' + file }); s.addImage({ path: IMG + 'c_' + file, x, y, w, h, altText: file, objectName: file }); return w; };
const texto = (s, t, o) => s.addText(t, { isTextBox: true, fontSize: 16, color: C.text1, valign: 'top', margin: 0, ...o });
const nota = (s, t, o) => s.addText(t, { isTextBox: true, fontSize: 12, color: C.accent6, italic: true, margin: 0, ...o });
function tarjeta(s, x, y, w, h, numero, etiqueta, color = C.accent1) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.12, fill: { color: C.background2 }, line: { color: 'E2DFEE' }, objectName: 'tarjeta ' + etiqueta });
  s.addText(numero, { isTextBox: true, x: x + 0.25, y: y + 0.2, w: w - 0.5, h: h * 0.5, fontSize: 40, bold: true, color, margin: 0, valign: 'bottom' });
  s.addText(etiqueta, { isTextBox: true, x: x + 0.25, y: y + h * 0.58, w: w - 0.5, h: h * 0.36, fontSize: 14, color: C.text1, margin: 0, valign: 'top' });
}
function pasos(s, items, y, color = C.accent1) {
  const n = items.length, gap = 0.25, w = (12.1 - gap * (n - 1)) / n;
  items.forEach(([titulo, desc], i) => {
    const x = 0.6 + i * (w + gap);
    s.addShape(pres.shapes.OVAL, { x: x, y, w: 0.6, h: 0.6, fill: { color }, line: { color }, objectName: 'paso ' + (i + 1) });
    s.addText(String(i + 1), { isTextBox: true, x, y, w: 0.6, h: 0.6, align: 'center', valign: 'middle', fontSize: 18, bold: true, color: C.background1, margin: 0 });
    s.addText(titulo, { isTextBox: true, x, y: y + 0.75, w, h: 0.5, fontSize: 16, bold: true, color: C.text1, margin: 0 });
    s.addText(desc, { isTextBox: true, x, y: y + 1.25, w, h: 1.2, fontSize: 13, color: C.accent6, margin: 0, valign: 'top' });
  });
}

// 1 Portada
pres.addSection({ title: 'Inicio' });
let s = pres.addSlide({ masterName: 'PORTADA', sectionTitle: 'Inicio' });
s.addText('Cuestionarios en Vivo', { placeholder: 'title' });
s.addText([{ text: 'Estado del sistema: funcionalidades, pruebas y análisis', options: { breakLine: true, bold: true } },
  { text: ' ', options: { breakLine: true } },
  { text: 'Karla Ansatuña · Camilo Orrico', options: { breakLine: true } },
  { text: 'Tutora: Ing. Mayra Alvarez', options: { breakLine: true } },
  { text: 'Universidad de las Fuerzas Armadas ESPE · Construcción y Evolución del Software', options: { breakLine: true } },
  { text: '17 de diciembre de 2026' }], { placeholder: 'body' });
telefono(s, '24-movil-responder.png', 9.0, 0.8, 5.8);

// 2 Resumen
pres.addSection({ title: 'Resumen' });
s = nueva('El sistema está completo y funciona en local y en la red del aula', 'Resumen');
tarjeta(s, 0.6, 1.6, 2.85, 2.0, '12/12', 'requisitos funcionales funcionando');
tarjeta(s, 3.68, 1.6, 2.85, 2.0, '5', 'microservicios detrás de un gateway', C.accent2);
tarjeta(s, 6.76, 1.6, 2.85, 2.0, '174 ms', 'pregunta en 30 celulares (p95, meta ≤ 1 s)', C.accent3);
tarjeta(s, 9.84, 1.6, 2.86, 2.0, '173', 'pruebas automatizadas, 0 fallidas', C.accent4);
texto(s, [
  { text: 'Docente: ', options: { bold: true } }, { text: 'importa o crea cuestionarios, abre la sala con PIN, controla la partida y descarga el reporte.', options: { breakLine: true } },
  { text: 'Estudiante: ', options: { bold: true } }, { text: 'entra desde el celular con PIN y apodo, responde y ve su resultado y su posición.', options: { breakLine: true } },
  { text: 'Administrador: ', options: { bold: true } }, { text: 'aprueba cuentas, monitorea partidas activas y las cierra con motivo.' },
], { x: 0.6, y: 4.1, w: 12.1, h: 1.6, fontSize: 17, paraSpaceAfter: 8 });
nota(s, 'Probado con 3 partidas simultáneas de 30 jugadores (90 clientes): p95 de 274 ms y 0 errores.', { x: 0.6, y: 6.2, w: 12.1, h: 0.4 });

// 3 Arquitectura
pres.addSection({ title: 'Arquitectura' });
s = nueva('Un gateway reparte el trabajo entre 5 microservicios', 'Arquitectura');
s.addImage({ path: IMG + 'arquitectura.png', x: 0.6, y: 1.45, w: 8.45, h: 5.0, altText: 'Arquitectura', objectName: 'arquitectura' });
texto(s, [
  { text: 'Equipo A', options: { bold: true, color: C.accent1, breakLine: true } },
  { text: 'M1 Cuentas y acceso · M2 Cuestionarios', options: { breakLine: true } },
  { text: ' ', options: { breakLine: true, fontSize: 8 } },
  { text: 'Equipo B', options: { bold: true, color: C.accent1, breakLine: true } },
  { text: 'M3 Partidas en vivo · M4 Puntaje · M5 Administración', options: { breakLine: true } },
  { text: ' ', options: { breakLine: true, fontSize: 8 } },
  { text: 'Listo para la nube', options: { bold: true, color: C.accent1, breakLine: true } },
  { text: 'Eventos con LISTEN/NOTIFY: M3 escala a varias instancias. Falta HTTPS y una base administrada.' },
], { x: 9.4, y: 1.6, w: 3.3, h: 4.8, fontSize: 15 });

// 4 Arranque
s = nueva('Un comando levanta todo en la red del aula', 'Arquitectura');
pasos(s, [['Ejecutar iniciar.ps1', 'Crea .env con claves aleatorias y detecta la IP de la Wi-Fi.'],
  ['Docker Compose', 'Construye y levanta 10 contenedores con verificación de salud.'],
  ['Proyectar la sala', 'El docente abre http://IP:8080 y comparte el PIN.'],
  ['Celulares en /jugar', 'Hasta 30 estudiantes por partida, sin cuenta.']], 1.55);
img(s, '09-sala-espera-docente.png', 4.35, 4.1, 4.6, 2.76);
// (ajuste de proporción: la captura se recorta visualmente en la parte inferior)

// 5 Flujo general
pres.addSection({ title: 'Flujo del sistema' });
s = nueva('El repaso pasa del archivo del docente al podio en seis pasos', 'Flujo del sistema');
pasos(s, [['Preparar', 'Importar TXT, DOCX o PDF o crear a mano; revisar y publicar.'], ['Abrir sala', 'Se genera un PIN único; bloquear o expulsar.'],
  ['Entrar', 'PIN y apodo desde el celular; máximo 30.'], ['Responder', 'Opciones A–D; la correcta no llega antes del cierre.'],
  ['Resultados', 'Puntaje en el servidor, ranking y top 5.'], ['Podio y reporte', 'Acierto por pregunta en CSV e historial.']], 1.7);
nota(s, 'El administrador supervisa todas las partidas activas y puede cerrarlas con motivo; cada acción queda registrada.', { x: 0.6, y: 5.0, w: 12.1, h: 0.5 });

// 6 Docente cuestionarios
s = nueva('El docente prepara su cuestionario desde su propio archivo', 'Flujo del sistema');
img(s, '05-mis-cuestionarios.png', 0.6, 1.5, 6.0, 3.6);
img(s, '07-editor-cuestionario.png', 6.75, 1.5, 6.0, 3.6);
nota(s, 'Mis cuestionarios (PRT-09): estado y acceso directo a la partida', { x: 0.6, y: 5.25, w: 6.0, h: 0.4 });
nota(s, 'Editor y revisión (PRT-10, PRT-13): errores por pregunta antes de publicar', { x: 6.75, y: 5.25, w: 6.0, h: 0.4 });

// 7 Sala de espera
s = nueva('La sala se proyecta con el PIN y la dirección de la red', 'Flujo del sistema');
img(s, '09-sala-espera-docente.png', 0.6, 1.5, 8.0, 4.8);
img(s, '11-expulsar-jugador.png', 8.95, 1.5, 3.75, 2.25);
img(s, '10-sala-bloqueada.png', 8.95, 4.05, 3.75, 2.25);
nota(s, 'Expulsar con confirmación y bloquear la sala (RF-07)', { x: 8.95, y: 6.4, w: 3.75, h: 0.4 });

// 8 Estudiante
s = nueva('El estudiante entra en segundos desde su celular, sin cuenta', 'Flujo del sistema');
['20-movil-ingresar-pin.png', '21-movil-pin-no-valido.png', '22-movil-elegir-apodo.png', '23-movil-sala-espera.png'].forEach((f, i) => telefono(s, f, 0.85 + i * 3.1, 1.55, 4.3));
['Ingresar PIN', 'PIN no válido', 'Elegir apodo', 'Sala de espera'].forEach((t, i) => nota(s, t, { x: 0.85 + i * 3.1, y: 6.0, w: 2.84, h: 0.35, align: 'center', italic: false }));

// 9 Pregunta en vivo
s = nueva('La pregunta llega a todos a la vez y se responde con un toque', 'Flujo del sistema');
img(s, '12-pregunta-en-curso.png', 0.6, 1.6, 6.6, 3.96);
telefono(s, '24-movil-responder.png', 7.6, 1.6, 4.0);
telefono(s, '25-movil-correcto.png', 10.45, 1.6, 4.0);
nota(s, 'Proyector: tiempo y respuestas recibidas sin revelar la correcta (RNF-06) · Celular: opciones A–D y resultado inmediato', { x: 0.6, y: 6.3, w: 12.1, h: 0.4 });

// 10 Resultados
s = nueva('Al cerrar la pregunta todos ven la respuesta correcta y su puntaje', 'Flujo del sistema');
img(s, '13-resultado-pregunta.png', 0.6, 1.6, 6.6, 3.96);
telefono(s, '27-movil-incorrecto.png', 7.6, 1.6, 4.0);
telefono(s, '29-movil-expulsado.png', 10.45, 1.6, 4.0);
nota(s, 'Distribución por opción y top 5 · Resultado incorrecto con la solución · Aviso al estudiante expulsado', { x: 0.6, y: 6.3, w: 12.1, h: 0.4 });

// 11 Podio
s = nueva('El podio cierra la partida y el reporte muestra qué reforzar', 'Flujo del sistema');
img(s, '14-podio.png', 0.6, 1.5, 7.6, 4.56);
telefono(s, '28-movil-posicion-final.png', 9.3, 1.5, 4.6);
nota(s, 'Podio, métricas y acierto por pregunta con descarga CSV (RF-11); la partida queda en el historial del docente', { x: 0.6, y: 6.3, w: 12.1, h: 0.4 });

// 12 Administrador
s = nueva('El administrador supervisa partidas y registra cada acción', 'Flujo del sistema');
img(s, '18-admin-monitoreo.png', 0.6, 1.5, 6.0, 3.6);
img(s, '19b-admin-registro.png', 6.75, 1.5, 6.0, 3.6);
nota(s, 'Monitoreo cada 5 s con PIN, docente, jugadores y estado (PRT-34)', { x: 0.6, y: 5.25, w: 6.0, h: 0.4 });
nota(s, 'Registro de acciones: cierre con motivo, expulsiones y bloqueos (PRT-36)', { x: 6.75, y: 5.25, w: 6.0, h: 0.4 });

// 13 Carga
pres.addSection({ title: 'Resultados de pruebas' });
s = nueva('Con 90 clientes la pregunta llega en menos de 0,3 s', 'Resultados de pruebas');
s.addChart(pres.charts.BAR, [{ name: 'p95 (ms)', labels: ['1 partida', '3 partidas · 1', '3 partidas · 2', '3 partidas · 3'], values: [174, 232, 274, 158] }], {
  x: 0.6, y: 1.5, w: 7.6, h: 4.9, barDir: 'col', chartColors: [THEME.colors.accent1], showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 14,
  dataLabelColor: THEME.colors.dk1, dataLabelFontFace: '+mn-lt', valAxisMaxVal: 1000, valAxisMinVal: 0, valAxisMajorUnit: 250,
  showTitle: true, title: 'Tiempo hasta ver la pregunta, percentil 95 (ms) · meta RNF-01: 1000 ms', titleFontSize: 14, titleColor: THEME.colors.dk1, titleFontFace: '+mn-lt',
  catAxisLabelColor: THEME.colors.accent6, valAxisLabelColor: THEME.colors.accent6, catAxisLabelFontFace: '+mn-lt', valAxisLabelFontFace: '+mn-lt', catAxisLabelFontSize: 13, valAxisLabelFontSize: 12,
  valGridLine: { color: 'E2DFEE', size: 0.75 }, catGridLine: { style: 'none' }, showLegend: false, objectName: 'grafico carga' });
tarjeta(s, 8.6, 1.5, 4.1, 1.5, '0', 'errores en 1080 respuestas', C.accent2);
tarjeta(s, 8.6, 3.2, 4.1, 1.5, '100 %', 'de participación en cada pregunta', C.accent1);
tarjeta(s, 8.6, 4.9, 4.1, 1.5, '31.º', 'jugador recibe «sala llena»', C.accent3);

// 14 Pruebas automatizadas
s = nueva('173 pruebas automatizadas pasan sin fallos', 'Resultados de pruebas');
s.addChart(pres.charts.BAR, [{ name: 'Pruebas', labels: ['A · M1 y M2', 'A · interfaz', 'B · unitarias', 'B · integración', 'Compilación web'], values: [113, 34, 12, 12, 2] }], {
  x: 0.6, y: 1.5, w: 7.6, h: 4.9, barDir: 'bar', chartColors: [THEME.colors.accent2], showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 13,
  dataLabelColor: THEME.colors.dk1, dataLabelFontFace: '+mn-lt', showTitle: true, title: 'Pruebas por conjunto (todas aprobadas; 2 omitidas en A)', titleFontSize: 14, titleColor: THEME.colors.dk1, titleFontFace: '+mn-lt',
  catAxisLabelColor: THEME.colors.dk1, valAxisLabelColor: THEME.colors.accent6, catAxisLabelFontFace: '+mn-lt', valAxisLabelFontFace: '+mn-lt', catAxisLabelFontSize: 13, valAxisHidden: true,
  valGridLine: { style: 'none' }, catGridLine: { style: 'none' }, showLegend: false, objectName: 'grafico pruebas' });
tarjeta(s, 8.6, 1.5, 4.1, 1.5, '96,4 %', 'cobertura de líneas en M1 y M2', C.accent2);
tarjeta(s, 8.6, 3.2, 4.1, 1.5, '65,4 %', 'cobertura unitaria en M3 y M4', C.accent4);
tarjeta(s, 8.6, 4.9, 4.1, 1.5, '1', 'partida completa de 30 jugadores en integración', C.accent1);

// 15 Análisis estático
s = nueva('ESLint quedó limpio y SonarQube está listo para su análisis', 'Resultados de pruebas');
tarjeta(s, 0.6, 1.5, 2.9, 2.0, '11', 'hallazgos de ESLint en el primer análisis', C.accent3);
s.addShape(pres.shapes.RIGHT_ARROW, { x: 3.7, y: 2.2, w: 0.8, h: 0.6, fill: { color: C.accent6 }, line: { color: C.accent6 }, objectName: 'flecha eslint' });
tarjeta(s, 4.7, 1.5, 2.9, 2.0, '0', 'errores y advertencias tras corregir', C.accent2);
texto(s, [
  { text: 'Qué se corrigió', options: { bold: true, breakLine: true } },
  { text: 'Espacios irregulares en expresiones regulares', options: { bullet: true, breakLine: true } },
  { text: 'Expresión de control intencional, ahora justificada', options: { bullet: true, breakLine: true } },
  { text: 'Variables sin uso y tipos any', options: { bullet: true, breakLine: true } },
  { text: 'Dependencia de un hook de React', options: { bullet: true } },
], { x: 8.0, y: 1.5, w: 4.7, h: 2.3, fontSize: 15, paraSpaceAfter: 4 });
s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6, y: 4.1, w: 12.1, h: 2.4, rectRadius: 0.12, fill: { color: C.background2 }, line: { color: 'E2DFEE' }, objectName: 'sonar' });
texto(s, [
  { text: 'SonarQube Community (local, en Docker)', options: { bold: true, color: C.accent1, breakLine: true } },
  { text: 'scripts/sonar.ps1 levanta el servidor, crea el proyecto y el token, importa ESLint y la cobertura LCOV y guarda el Quality Gate en evidencias.', options: { breakLine: true } },
  { text: 'La primera ejecución levantó el servidor; el escáner falló por un argumento que PowerShell partió. Ya está corregido: falta la ejecución completa para publicar las métricas.' },
], { x: 0.9, y: 4.3, w: 11.5, h: 2.0, fontSize: 15, paraSpaceAfter: 6 });

// 16 Git
pres.addSection({ title: 'Cierre' });
s = nueva('Todo el trabajo queda versionado con CI, pull request y tag v1.0.0', 'Cierre');
pasos(s, [['main', 'Base con los equipos A y B integrados.'], ['feature/version-completa', 'Commits convencionales: feat, fix, test, style, chore.'],
  ['CI en GitHub Actions', 'Compila, prueba cada equipo y ejecuta ESLint en cada push.'], ['Pull request', 'Revisión e integración a main.'], ['Tag v1.0.0', 'Versión entregable del sistema.']], 1.7, C.accent1);
nota(s, 'Evidencias versionadas: capturas, resultados de pruebas, ESLint y pruebas de carga en la carpeta evidencias.', { x: 0.6, y: 5.0, w: 12.1, h: 0.5 });

// 17 Cierre
s = pres.addSlide({ masterName: 'PORTADA', sectionTitle: 'Cierre' });
s.addText('Siguientes pasos', { placeholder: 'title' });
s.addText([{ text: 'Ejecutar el análisis completo de SonarQube', options: { bullet: true, breakLine: true } },
  { text: 'Prueba de usabilidad con 3 docentes y 10 estudiantes', options: { bullet: true, breakLine: true } },
  { text: 'Medir la importación con 5 archivos reales', options: { bullet: true, breakLine: true } },
  { text: 'Piloto en el aula con teléfonos reales', options: { bullet: true, breakLine: true } },
  { text: 'Nube: HTTPS, base administrada y SMTP institucional', options: { bullet: true } }], { placeholder: 'body' });
telefono(s, '28-movil-posicion-final.png', 9.0, 0.8, 5.8);

(async () => {
  await pres.writeFile({ fileName: '/home/claude/inf/Presentacion_Cuestionarios_en_Vivo.pptx' });
  await applyTheme('/home/claude/inf/Presentacion_Cuestionarios_en_Vivo.pptx', THEME);
  console.log('ok');
})();
