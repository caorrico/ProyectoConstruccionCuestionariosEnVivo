const fs = require('fs');
const path = require('path');
const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, ImageRun, Table, TableRow, TableCell, WidthType,
  ShadingType, BorderStyle, LevelFormat, PageBreak, Footer, Header, PageNumber, TableOfContents, VerticalAlign } = require('docx');

const IMG = '/home/claude/inf/img/';
const PRIMARIO = '4A3AA7', TENUE = '5C5872', BORDE = 'D9D5EA', SUAVE = 'ECEBFA';
const FONT = 'Arial';
const ANCHO = 9026; // A4 con márgenes de 1": 11906 - 2*1440

const t = (text, o = {}) => new TextRun({ text, font: FONT, ...o });
const p = (children, o = {}) => new Paragraph({ children: Array.isArray(children) ? children : [t(children)], spacing: { after: 120, line: 276 }, ...o });
const h1 = text => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [t(text)] });
const h2 = text => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [t(text)] });
const bullet = (text, nivel = 0) => new Paragraph({ numbering: { reference: 'vinetas', level: nivel }, spacing: { after: 60 },
  children: Array.isArray(text) ? text : [t(text)] });
const leyenda = text => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 240 }, children: [t(text, { italics: true, size: 18, color: TENUE })] });

function imagen(file, anchoPx, altoPx, maxW = 600) {
  const w = Math.min(maxW, anchoPx), h = Math.round(altoPx * w / anchoPx);
  return new ImageRun({ type: 'png', data: fs.readFileSync(IMG + file), transformation: { width: w, height: h },
    altText: { title: file, description: file, name: file } });
}
const figura = (file, w, h, texto, maxW) => [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120 }, children: [imagen(file, w, h, maxW)] }), leyenda(texto)];

const bordes = { top: { style: BorderStyle.SINGLE, size: 4, color: BORDE }, bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDE },
  left: { style: BorderStyle.SINGLE, size: 4, color: BORDE }, right: { style: BorderStyle.SINGLE, size: 4, color: BORDE } };
function tabla(cabecera, filas, anchos) {
  const total = anchos.reduce((a, b) => a + b, 0);
  const celda = (texto, w, cab) => new TableCell({ width: { size: w, type: WidthType.DXA }, borders: bordes,
    shading: cab ? { fill: PRIMARIO, type: ShadingType.CLEAR, color: 'auto' } : undefined,
    margins: { top: 70, bottom: 70, left: 110, right: 110 },
    children: [new Paragraph({ children: [t(String(texto), cab ? { bold: true, color: 'FFFFFF', size: 18 } : { size: 18 })] })] });
  return new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: anchos,
    rows: [new TableRow({ tableHeader: true, children: cabecera.map((c, i) => celda(c, anchos[i], true)) }),
      ...filas.map(f => new TableRow({ cantSplit: true, children: f.map((c, i) => celda(c, anchos[i], false)) }))] });
}
const espacio = () => new Paragraph({ spacing: { after: 120 }, children: [] });

// Dos capturas de celular lado a lado, con su leyenda debajo de cada una.
function pares(items) {
  const filas = [];
  for (let i = 0; i < items.length; i += 2) {
    const par = items.slice(i, i + 2);
    filas.push(new TableRow({ cantSplit: true, children: [0, 1].map(k => {
      const it = par[k];
      return new TableCell({ width: { size: ANCHO / 2, type: WidthType.DXA }, borders: { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } },
        children: it ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [imagen(it[0], 780, 1180, 230)] }), leyenda(it[1])] : [new Paragraph({ children: [] })] });
    }) }));
  }
  return new Table({ width: { size: ANCHO, type: WidthType.DXA }, columnWidths: [ANCHO / 2, ANCHO / 2], rows: filas });
}

const contenido = [];
// ---------- Portada
contenido.push(
  new Paragraph({ spacing: { before: 1800, after: 120 }, children: [t('UNIVERSIDAD DE LAS FUERZAS ARMADAS ESPE', { bold: true, color: PRIMARIO, size: 22 })] }),
  new Paragraph({ spacing: { after: 600 }, children: [t('Construcción y Evolución del Software', { color: TENUE, size: 22 })] }),
  new Paragraph({ spacing: { after: 200 }, children: [t('Cuestionarios en Vivo', { bold: true, size: 64 })] }),
  new Paragraph({ spacing: { after: 800 }, children: [t('Informe de estado del sistema: funcionalidades, pruebas, análisis estático y despliegue local/LAN', { size: 28, color: TENUE })] }),
  tabla(['Campo', 'Detalle'], [
    ['Autores', 'Karla Ansatuña · Camilo Orrico'],
    ['Grupo / código', 'GR03_36847'],
    ['Tutora', 'Ing. Mayra Alvarez'],
    ['Fecha', '17 de diciembre de 2026'],
    ['Versión del sistema', '1.0.0 (rama feature/version-completa)'],
    ['Repositorio', 'github.com/caorrico/ProyectoConstruccionCuestionariosEnVivo'],
  ], [2600, ANCHO - 2600]),
  new Paragraph({ children: [new PageBreak()] }),
);

// ---------- Índice
contenido.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [t('Contenido')] }),
  ...['1. Resumen ejecutivo', '2. Arquitectura', '3. Requisitos funcionales', '4. Flujo del sistema con capturas', '5. Rendimiento y requisitos no funcionales', '6. Pruebas automatizadas y análisis estático', '7. Flujo de trabajo con Git', '8. Pendientes y recomendaciones'].map(x => p(x)), new Paragraph({ children: [new PageBreak()] }));

// ---------- 1 Resumen
contenido.push(h1('1. Resumen ejecutivo'),
  p('El sistema Cuestionarios en Vivo está completo y funcionando en un equipo local y en la red del aula (LAN). Los 12 requisitos funcionales de la especificación v1.1 están implementados y se demostraron en un recorrido real con navegador: un docente, una estudiante desde el celular, 15 estudiantes simulados y el administrador jugaron una partida completa.'),
  tabla(['Indicador', 'Resultado'], [
    ['Requisitos funcionales (RF-01 a RF-12)', '12 de 12 funcionando'],
    ['Microservicios', '5 (M1 Cuentas, M2 Cuestionarios, M3 Partidas, M4 Puntaje, M5 Administración)'],
    ['Pregunta visible en todos los dispositivos (p95, 30 jugadores)', '174 ms (meta RNF-01: ≤ 1 s)'],
    ['3 partidas simultáneas de 30 jugadores (90 clientes)', 'p95 274 ms, 0 errores, 100 % de participación'],
    ['Pruebas automatizadas', '173 pruebas: 171 aprobadas, 2 omitidas, 0 fallidas'],
    ['Cobertura de líneas (M1/M2 · M3/M4 unitarias)', '96,4 % · 65,4 %'],
    ['ESLint (todo el repositorio)', '0 errores y 0 advertencias tras las correcciones'],
    ['SonarQube', 'Servidor local y escáner configurados; análisis pendiente de su primera ejecución completa'],
  ], [4600, ANCHO - 4600]),
  espacio(),
  p([t('Arranque: ', { bold: true }), t('en Windows se ejecuta '), t('.\\iniciar.ps1', { font: 'Courier New' }), t(' (en Linux o macOS, '), t('./iniciar.sh', { font: 'Courier New' }), t('). El script genera las claves, detecta la IP de la red, construye las imágenes de Docker y muestra las direcciones.')]),
  tabla(['Uso', 'Dirección'], [
    ['Docentes y administración', 'http://<IP-del-equipo>:8080/cuentas/ingresar'],
    ['Estudiantes (celular en la misma Wi-Fi)', 'http://<IP-del-equipo>:8080/jugar'],
    ['Correo local (Mailpit)', 'http://127.0.0.1:8125 (solo en el equipo)'],
    ['Cuenta docente de demostración', 'docente@espe.edu.ec / DocenteLocal2026'],
    ['Cuenta de administrador de demostración', 'admin@espe.edu.ec / AdminLocal2026'],
  ], [3600, ANCHO - 3600]),
  new Paragraph({ children: [new PageBreak()] }));

// ---------- 2 Arquitectura
contenido.push(h1('2. Arquitectura'),
  p('El sistema corre como 10 contenedores de Docker Compose: 5 microservicios NestJS, 2 bases PostgreSQL (una por equipo, con una base y un rol por servicio), el gateway nginx y Mailpit. Solo el gateway publica un puerto en la red; las rutas /internal nunca salen del equipo.'),
  ...figura('arquitectura.png', 1520, 900, 'Figura 1. Arquitectura: gateway único, cinco microservicios y dos bases de datos'),
  tabla(['Microservicio', 'Responsabilidad', 'Requisitos'], [
    ['M1 Cuentas y acceso', 'Registro @espe.edu.ec, verificación de 24 h, aprobación, inicio de sesión, bloqueo tras 5 intentos, recuperación de 1 h, JWT RS256 y JWKS', 'RF-01, RF-02, RF-03'],
    ['M2 Cuestionarios', 'Editor manual, importación TXT/DOCX/PDF, validación, publicación y snapshot interno para partidas', 'RF-04, RF-05, RF-06'],
    ['M3 Partidas en vivo', 'PIN, sala, bloqueo, expulsión, rondas con reloj del servidor, respuestas, eventos en vivo (SSE) e historial', 'RF-07, RF-08, RF-09'],
    ['M4 Puntaje y reportes', 'Calificación en el servidor (RN-08), ranking, podio y acierto por pregunta', 'RF-10, RF-11'],
    ['M5 Administración', 'Monitoreo cada 5 s, cierre con motivo y registro de acciones', 'RF-12'],
  ], [2100, 5226, 1700]),
  espacio(),
  h2('Preparado para la nube'),
  bullet('Los eventos en vivo usan LISTEN/NOTIFY de PostgreSQL: M3 puede tener varias instancias detrás de un balanceador.'),
  bullet('Para publicar en Internet basta con HTTPS delante del gateway, NODE_ENV=production, GAMES_ENABLED=true, una llave JWT fija, SMTP real y PostgreSQL administrado.'),
  bullet('El limitador de solicitudes es local a cada proceso; con varias instancias debe pasar a un almacén compartido.'),
  new Paragraph({ children: [new PageBreak()] }));

// ---------- 3 RF
contenido.push(h1('3. Requisitos funcionales'),
  p('Estado de los 12 requisitos de la especificación v1.1 (Grupo03_Taller2). La columna Evidencia remite a las pruebas automatizadas y a las figuras de la sección 4.'),
  tabla(['RF', 'Requisito', 'Estado', 'Evidencia'], [
    ['RF-01', 'Registro con correo @espe.edu.ec y verificación de 24 h', 'Funciona', 'Pruebas de registro y verificación; Fig. 3'],
    ['RF-02', 'Aprobar, rechazar, suspender y reactivar cuentas', 'Funciona', 'Pruebas de administración; Fig. 21'],
    ['RF-03', 'Inicio de sesión, bloqueo y recuperación de contraseña', 'Funciona', 'Pruebas de bloqueo y recuperación; Fig. 2 y 4'],
    ['RF-04', 'Crear y editar cuestionarios de 1 a 50 preguntas', 'Funciona', 'Pruebas del editor; Fig. 7'],
    ['RF-05', 'Importar TXT, DOCX y PDF con texto de hasta 5 MB', 'Funciona', 'Pruebas de importación y precisión; Fig. 6'],
    ['RF-06', 'Vista previa con errores y publicación bloqueada', 'Funciona', 'Pruebas de validación y accesibilidad'],
    ['RF-07', 'PIN único, bloquear sala y expulsar', 'Funciona', 'Integración de moderación; Fig. 9 a 11'],
    ['RF-08', 'Ingreso con PIN y apodo, máximo 30 jugadores', 'Funciona', 'El jugador 31 recibe «sala llena»; Fig. 12 a 14'],
    ['RF-09', 'Pregunta en curso y una sola respuesta a tiempo', 'Funciona', 'Integración de rondas; Fig. 15 y 16'],
    ['RF-10', 'Puntaje en el servidor, ranking y podio', 'Funciona', 'Integración de puntaje; Fig. 17 a 20'],
    ['RF-11', 'Reporte de acierto por pregunta descargable', 'Funciona', 'Reporte CSV; Fig. 19'],
    ['RF-12', 'Monitoreo de partidas y cierre con motivo', 'Funciona', 'Flujo con M5; Fig. 22 a 24'],
  ], [800, 4126, 1100, 3000]),
  espacio(),
  p('Además funcionan las pantallas de apoyo del prototipo: historial de partidas (PRT-20), aviso al docente cuando el administrador cierra su partida (PRT-21) y la pantalla del estudiante expulsado (PRT-31). La pregunta se cierra sola cuando todos responden, sin alterar el cálculo del puntaje.'),
  new Paragraph({ children: [new PageBreak()] }));

// ---------- 4 Flujo con capturas
contenido.push(h1('4. Flujo del sistema con capturas'),
  p('Las capturas provienen de un recorrido automatizado con Google Chrome (scripts/capturas.mjs) contra el sistema levantado en la red local (192.168.1.120:8080). Las pantallas de escritorio son de 1366 × 820 px y las de celular de 390 px de ancho.'),
  h2('4.1 Acceso'),
  ...figura('01-inicio-sesion.png', 1366, 820, 'Figura 2. Inicio de sesión (PRT-05)'),
  ...figura('02-registro-validacion.png', 1366, 820, 'Figura 3. Registro: solo correos @espe.edu.ec y contraseña segura (RN-01)'),
  ...figura('04-error-inicio-sesion.png', 1366, 820, 'Figura 4. Error de inicio de sesión (PRT-06)'),
  h2('4.2 Docente: cuestionarios'),
  ...figura('05-mis-cuestionarios.png', 1366, 820, 'Figura 5. Mis cuestionarios (PRT-09)'),
  ...figura('06-importar-archivo.png', 1366, 820, 'Figura 6. Importar preguntas desde TXT, DOCX o PDF (PRT-11)'),
  ...figura('07-editor-cuestionario.png', 1366, 820, 'Figura 7. Editor y revisión del cuestionario (PRT-10, PRT-13)'),
  h2('4.3 Docente: sala de espera'),
  ...figura('08-nueva-partida.png', 1366, 820, 'Figura 8. Elegir el cuestionario y abrir la sala'),
  ...figura('09-sala-espera-docente.png', 1366, 820, 'Figura 9. Sala de espera proyectable con PIN, dirección LAN y jugadores (PRT-15)'),
  ...figura('10-sala-bloqueada.png', 1366, 820, 'Figura 10. Sala bloqueada por el docente (RF-07)'),
  ...figura('11-expulsar-jugador.png', 1366, 820, 'Figura 11. Confirmación para expulsar a un jugador (RF-07)'),
  h2('4.4 Estudiante: ingreso desde el celular'),
  pares([['c_20-movil-ingresar-pin.png', 'Figura 12. Ingresar PIN (PRT-22)'], ['c_21-movil-pin-no-valido.png', 'Figura 13. PIN no válido (PRT-23)'],
    ['c_22-movil-elegir-apodo.png', 'Figura 14a. Elegir apodo (PRT-24)'], ['c_23-movil-sala-espera.png', 'Figura 14b. Sala de espera (PRT-25)']]),
  h2('4.5 Pregunta en curso y resultados'),
  ...figura('12-pregunta-en-curso.png', 1366, 820, 'Figura 15. Pregunta proyectada: tiempo y respuestas, sin revelar la correcta (PRT-16)'),
  pares([['c_24-movil-responder.png', 'Figura 16. Responder con opciones A–D (PRT-26)'], ['c_25-movil-correcto.png', 'Figura 17. Resultado correcto con puntos y posición (PRT-28)'],
    ['c_27-movil-incorrecto.png', 'Figura 18a. Resultado incorrecto (PRT-29)'], ['c_29-movil-expulsado.png', 'Figura 18b. Estudiante expulsado (PRT-31)']]),
  ...figura('13-resultado-pregunta.png', 1366, 820, 'Figura 18c. Resultado de la pregunta: correcta, distribución y top 5 (PRT-17)'),
  h2('4.6 Podio, reporte e historial'),
  ...figura('14-podio.png', 1366, 820, 'Figura 19. Podio, métricas y reporte de acierto por pregunta con descarga CSV (PRT-18, PRT-19)'),
  pares([['c_28-movil-posicion-final.png', 'Figura 20. Posición final en el celular (PRT-30)'], ['c_32-movil-historial.png', 'Figura 20b. Historial en el celular']]),
  ...figura('16-historial.png', 1366, 820, 'Figura 20c. Historial y reportes del docente (PRT-20)'),
  h2('4.7 Administrador'),
  ...figura('17-admin-cuentas.png', 1366, 820, 'Figura 21. Administración de cuentas docentes (PRT-32)'),
  ...figura('18-admin-monitoreo.png', 1366, 820, 'Figura 22. Monitoreo de partidas activas, actualizado cada 5 s (PRT-34)'),
  ...figura('19-admin-finalizar.png', 1366, 820, 'Figura 23. Finalizar una partida indicando el motivo (PRT-35)'),
  ...figura('19b-admin-registro.png', 1366, 820, 'Figura 24. Registro de acciones auditadas (PRT-36)'),
  ...figura('16b-partida-finalizada-admin.png', 1366, 820, 'Figura 25. Aviso al docente: partida finalizada por el administrador (PRT-21)'),
  new Paragraph({ children: [new PageBreak()] }));

// ---------- 5 RNF y carga
contenido.push(h1('5. Rendimiento y requisitos no funcionales'),
  p('La prueba de carga (scripts/demo.mjs) abre la sala, une a 30 estudiantes simulados que escuchan los eventos en vivo igual que el navegador, juega las 12 preguntas, finaliza y comprueba el podio. Se ejecutó contra la IP de la red local.'),
  tabla(['Escenario', 'Jugadores', 'Respuestas', 'Participación', 'p50', 'p95', 'Máx.', 'Errores'], [
    ['1 partida', '30', '360', '100 %', '82 ms', '174 ms', '207 ms', '0'],
    ['3 partidas · 1', '30', '360', '100 %', '79 ms', '232 ms', '266 ms', '0'],
    ['3 partidas · 2', '30', '360', '100 %', '86 ms', '274 ms', '338 ms', '0'],
    ['3 partidas · 3', '30', '360', '100 %', '82 ms', '158 ms', '176 ms', '0'],
  ], [1626, 1050, 1150, 1250, 950, 1000, 1000, 1000]),
  espacio(),
  p('En todas las partidas el jugador número 31 recibió «La sala está llena». Durante la prueba los contenedores del sistema usaron menos de 500 MB de memoria en total.'),
  tabla(['RNF', 'Exigencia', 'Resultado'], [
    ['RNF-01 Rendimiento', 'Pregunta visible en ≤ 1 s (p95) con 30 jugadores', 'Cumple: 174 ms; 274 ms con 90 clientes'],
    ['RNF-02 Seguridad de acceso', 'Hash de contraseñas, bloqueo tras 5 intentos, permisos por rol', 'Cumple en pruebas; en la LAN se usa HTTP, la nube requiere HTTPS'],
    ['RNF-03 Archivos', 'Solo TXT, DOCX y PDF de hasta 5 MB verificados por contenido', 'Cumple (pruebas de importación)'],
    ['RNF-04 Usabilidad', 'Pantallas desde 360 px en celular y escritorio', 'Cumple en capturas de 390 px; falta la prueba con 3 docentes y 10 estudiantes'],
    ['RNF-05 Importación', '≥ 95 % de preguntas reconocidas', 'Cumple con archivos de prueba; falta medir con 5 archivos reales'],
    ['RNF-06 Integridad del juego', 'La respuesta correcta no llega antes del cierre', 'Cumple: verificado en pruebas de integración'],
    ['RNF-07 Privacidad', 'Solo PIN y apodo; borrado a los 6 meses', 'Cumple: depuración automática a los 180 días'],
  ], [2300, 3400, 3326]),
  new Paragraph({ children: [new PageBreak()] }));

// ---------- 6 Calidad
contenido.push(h1('6. Pruebas automatizadas y análisis estático'),
  p('Las pruebas se ejecutan en contenedores con scripts/pruebas.ps1, sin instalar Node ni PostgreSQL en el equipo. Los resultados completos están en la carpeta evidencias del repositorio.'),
  tabla(['Conjunto', 'Tipo', 'Pruebas', 'Aprobadas', 'Fallidas', 'Cobertura de líneas'], [
    ['Equipo A · M1 y M2', 'Unitarias, contrato e importación', '113', '111 (2 omitidas)', '0', '96,4 %'],
    ['Equipo A · interfaz', 'Componentes y accesibilidad WCAG', '34', '34', '0', '—'],
    ['Equipo B · M3 y M4', 'Unitarias', '12', '12', '0', '65,4 %'],
    ['Equipo B · M3, M4 y M5', 'Integración con PostgreSQL (incluye partida de 30 jugadores)', '12', '12', '0', '—'],
    ['Interfaces A y B', 'Compilación y verificación de tipos', '2', '2', '0', '—'],
  ], [2100, 2726, 900, 1300, 900, 1100]),
  espacio(),
  h2('ESLint'),
  p('Se configuró ESLint 9 con typescript-eslint y las reglas de hooks de React para todo el repositorio (eslint.config.mjs). El primer análisis encontró 11 problemas (7 errores y 4 advertencias): espacios irregulares en expresiones regulares, una expresión de control intencional sin justificar, variables sin uso, tipos any y una dependencia de hook. Todos se corrigieron y el último análisis terminó sin errores ni advertencias.'),
  h2('SonarQube'),
  p('El script scripts/sonar.ps1 levanta SonarQube Community en Docker, crea el proyecto y su token, importa el reporte de ESLint y la cobertura (formato LCOV) y guarda las medidas y el estado del Quality Gate en evidencias. La primera ejecución levantó el servidor, pero el escáner falló porque PowerShell partió un argumento -D; el script ya está corregido y queda pendiente su ejecución completa para incorporar las métricas a este informe.'),
  new Paragraph({ children: [new PageBreak()] }));

// ---------- 7 Git
contenido.push(h1('7. Flujo de trabajo con Git'),
  p('Los cambios se integraron en la rama feature/version-completa a partir de main y de la rama equipo-b/b2-cierre-automatico (que contenía el PR #25), con commits convencionales por tema. La rama se publica en GitHub con un pull request hacia main y la versión se marca con la etiqueta v1.0.0. El flujo de integración continua (.github/workflows/ci.yml) compila y prueba cada equipo y ejecuta ESLint en cada push y pull request.'),
  tabla(['Commit', 'Contenido'], [
    ['wip(b)', 'Avance local de puntajes (b3-puntajes) incorporado sin pérdidas'],
    ['feat(b)', 'Controles de sala, revelado tras el cierre, historial, monitoreo M5, eventos SSE y auditoría'],
    ['feat(web)', 'Nueva interfaz web y móvil alineada al prototipo PRT-01 a PRT-36'],
    ['chore', 'Arranque local/LAN, gateway estático, CI, ESLint, SonarQube y prueba de carga'],
    ['fix / test / style', 'Ajustes de scripts de Windows, puertos, selectores, correcciones de ESLint y evidencias'],
  ], [2200, ANCHO - 2200]),
  espacio(),
  h1('8. Pendientes y recomendaciones'),
  bullet('Ejecutar .\\scripts\\sonar.ps1 completo y anexar el Quality Gate y las métricas de SonarQube.'),
  bullet('Hacer la prueba de usabilidad con 3 docentes y 10 estudiantes reales (RNF-04) y la medición de importación con 5 archivos reales (RNF-05).'),
  bullet('Probar en teléfonos reales de la red del aula y abrir el puerto 8080 en el firewall de Windows si es necesario.'),
  bullet('Antes de la nube: HTTPS, llave JWT fija, SMTP institucional y limitador compartido si M3 escala a varias instancias.'),
);

const doc = new Document({
  creator: 'Karla Ansatuña y Camilo Orrico', title: 'Informe de estado: Cuestionarios en Vivo', description: 'Informe del sistema Cuestionarios en Vivo',
  styles: {
    default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 34, bold: true, color: PRIMARIO }, paragraph: { spacing: { before: 240, after: 160 }, keepNext: true, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 26, bold: true, color: '1D1B2C' }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{ reference: 'vinetas', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
  sections: [{
    properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [t('Cuestionarios en Vivo · Informe de estado', { size: 16, color: TENUE })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [t('Karla Ansatuña · Camilo Orrico · ESPE · Página ', { size: 16, color: TENUE }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: TENUE, font: FONT })] })] }) },
    children: contenido,
  }],
});
Packer.toBuffer(doc).then(b => { fs.writeFileSync('/home/claude/inf/Informe_Cuestionarios_en_Vivo.docx', b); console.log('ok'); });
