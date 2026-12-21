# Avance B

## B1 — en preparación

El remoto consultado está vacío: no existe rama predeterminada con commits ni base para PR. Se creó `equipo-b/b1` en un clon separado. La autenticación de GitHub observada es inválida. No se ha publicado ni integrado trabajo.

Construidos: esquemas iniciales y ejecutor de migraciones, servicios mínimos con health check, composición PostgreSQL con tres bases y roles, y simulador de identidad y cuestionarios con JWT RSA efímero y datos mixtos. Pendiente: verificar instalación y arranque completo, pruebas de contrato y aislamiento, y revisar integridad antes de considerar B1 terminado. Las funciones de juego y experiencia visual pertenecen a B2–B5.

Fuente disponible: `Grupo03_Taller2_1.docx` (referencia complementaria v1.1); los otros originales enumerados en el encargo no estaban en la carpeta de esta conversación. Las condiciones explícitas del encargo se usan para completar el contexto.

Verificación parcial: Compose aceptó la configuración; el simulador respondió 200 a health, JWKS y emisión de token, y 401 al acceso interno sin credencial. La instalación de npm y el arranque de Compose no terminaron durante la sesión: falta package-lock.json y Dockerfile usa npm ci, por lo que aún no se puede afirmar que la composición construya. No se ejecutaron migraciones contra PostgreSQL ni pruebas de contrato. El intento de publicación se interrumpió; no se verificó ninguna rama remota nueva. Antes de publicar, establecer y sincronizar una rama base sin convertir la rama del corte en predeterminada.

## Primera ejecución posterior

Se inició Docker Desktop. PostgreSQL creó las tres bases con propietarios separados; se verificó que cada rol solo puede conectar a su propia base. Los tres SQL se ejecutaron correctamente dentro de transacciones revertidas. El simulador pasó dos pruebas de contrato, incluyendo JWT, roles y rechazo de producción. Se generó `package-lock.json`, actualizó NestJS y `npm audit` informó cero vulnerabilidades. La compilación TypeScript de la imagen pasó.

El remoto sigue vacío, sin rama base para un PR. GitHub ahora tiene autenticación activa; no se publicó la rama porque al ser el primer push se convertiría en la predeterminada y el encargo prohíbe empujar a ella. El frontend, las funciones de juego y la demo completa están pendientes.

La composición se construyó y arrancó con PostgreSQL, simulador y M3–M5. Los registros muestran aplicada una migración por servicio y los tres controles /health respondieron 200. El volumen fue inicializado antes de añadir las restricciones CONNECT; estas se aplicaron y verificaron también en el volumen existente. La guía de arranque usa .env.example: no usar esos secretos fuera de desarrollo.

Actualización: a petición del usuario se creó y publicó main como rama base con un commit inicial vacío; equipo-b/b1 se publicó por separado para revisión. Las referencias anteriores a la falta de rama base describen el estado previo.

## Verificación adicional B1

- `node --test test/simulator.test.js`: 3 pruebas aprobadas, con cuenta suspendida, credencial de servicio inválida, cuestionario no disponible, orden del snapshot y rechazo de staging y producción. El identificador de cuestionario privado usado en la prueba representa uno no disponible; aún falta una fixture explícita de cuestionario privado y la prueba del consumidor real.
- La prueba transaccional `test/m3_integrity.sql` comprobó PIN activo duplicado, invalidación del PIN al terminar, apodo duplicado sin distinguir mayúsculas, participante de otra partida y respuesta duplicada. Ejecutar desde la raíz con PostgreSQL iniciado: `Get-Content -Raw equipos/b/test/m3_integrity.sql | docker exec -i cuestionarios-b-postgres-1 psql -v ON_ERROR_STOP=1 -U m3 -d m3`. La transacción termina con ROLLBACK.
- Se ejecutó de nuevo el migrador de cada servicio en su contenedor; las tres bases conservaron una sola migración registrada. `npm run check` local no se completó porque las dependencias locales no están instaladas; se ejecutaron las pruebas del simulador directamente con Node.
- La consulta de GitHub por `gh` respondió HTTP 401 en esta ejecución. El estado remoto anterior debe verificarse al recuperar autenticación.

Actualización: la autenticación de GitHub funcionó al usar las credenciales del equipo; el PR #1 ya fue integrado en main. Estas pruebas se trasladaron a equipo-b/b1-verificacion desde la versión sincronizada de main para revisión independiente.

## B2 — apertura de rondas

PR #3 integrado. En `equipo-b/b2-rondas` se añadió una operación interna que verifica rol y propiedad, bloquea la partida durante la transición, usa el reloj de PostgreSQL y devuelve únicamente la pregunta pública. `npm run check` pasó 6 pruebas; la prueba de integración `rounds.integration.js` verificó dos aperturas simultáneas, propietario incorrecto, duración y ausencia de la solución. Pendientes: conectar a rutas y autorización real, cierre automático, respuestas, WebSocket, reconexión, moderación e interfaz; no existe aún partida jugable.

## B2 — recepción inicial de respuestas

Se añadió una operación interna que autentica al participante por hash de token, comprueba pertenencia y expulsión, valida el formato de los cinco tipos y registra como máximo una respuesta en la ronda vigente. El reloj y las fechas de PostgreSQL determinan el plazo; envíos tardíos o repetidos se rechazan. La operación aún no está conectada a rutas ni WebSocket y requiere límites de peticiones y expiración de sesión antes de exponerse.

Verificado: compilación TypeScript; prueba PostgreSQL de diez envíos simultáneos del mismo participante (uno aceptado), sesión inválida, respuesta booleana inválida y envío tardío. Los cinco formatos aún requieren pruebas de integración específicas; no se probó calificación, navegador ni carga p95.

## B2 — validación y moderación inicial

Se añadieron pruebas de integración para formatos válidos e inválidos de los cinco tipos. Se prepararon operaciones internas para bloquear o desbloquear la sala y expulsar a un participante; la expulsión invalida su hash de sesión. Se probó la propiedad, el bloqueo y la revocación. `npm run check` pasó 6 pruebas y tres pruebas de integración con PostgreSQL pasaron. El código de moderación aún no está conectado a rutas ni a la auditoría M5 y no debe exponerse hasta completar esa integración. Continúan pendientes cierre y puntuación, sesión y reconexión, WebSocket e interfaz.

## B2 — sesiones con vencimiento

La sesión de participante vence 12 horas después de unirse (valor inicial de desarrollo); la reanudación interna devuelve solo identificador, apodo y estado. Las respuestas y la reconexión rechazan tokens vencidos o revocados. La migración 003 invalida deliberadamente tokens anteriores sin vencimiento, por lo que sus participantes deben volver a entrar. Debe coordinarse esa transición antes de cualquier despliegue.

Se verificaron compilación y 6 pruebas unitarias, y 5 pruebas de integración contra una base PostgreSQL temporal independiente: reconexión, expiración, expulsión, respuestas tardías y simultáneas, moderación, capacidad y cinco tipos. La migración se aplicó dos veces sin duplicarse. La sesión aún no se expone por rutas o WebSocket; faltan limitación de peticiones y protección del transporte antes de hacerlo.

## Revisión e integración de identidad

La revisión sobre main 0e7b0f6 confirmó M1 real con JWKS y acceso interno; M2 aún no implementa catálogo ni snapshot. Se agregó configuración explícita y una ruta de lectura de sesión docente en M3, además de una prueba con M1 real y base temporal. `npm run check` pasó 7 pruebas; la integración con login, firma, estado y rol efectivo pasó tras ampliar el tiempo de arranque por lentitud local. Todavía no hay rutas de juego ni frontend. Véase `docs/estado-general.md` para pasos manuales y estimación; el contrato v1 no permite invalidar anticipadamente el JWT tras cambiar la contraseña sin acuerdo con A.

## B2 — consumo de snapshot del proveedor

Se preparó `fetchOwnedSnapshot` para consultar el snapshot publicado con credencial entre servicios y el UUID del docente verificado, validarlo y entregarlo internamente a la creación de sala. No expone el snapshot ni claves en la respuesta de creación. El proveedor debe implementar el contrato v1; el endpoint real de A no estaba disponible al momento de la prueba. Falta conectar este flujo a una ruta autenticada, controles CSRF y límites de peticiones; los módulos aún no permiten una partida manual completa.

La migración 004 impide modificar el snapshot y los identificadores de propiedad y versión tras crear la partida. En una base temporal se aplicaron las migraciones dos veces y se comprobó que un snapshot mixto del simulador se guarda, rechaza modificaciones y permite otras transiciones. Aún falta conectar las operaciones a una ruta autenticada y probar con M2 real.

## B2 — cierre interno de rondas

Se añadió cierre transaccional únicamente después de `closes_at` según PostgreSQL, con verificación de propietario y gestión idempotente de cierres simultáneos. Compilación y 9 pruebas unitarias pasaron; una base temporal validó cierre prematuro, propietario incorrecto, cierres concurrentes y rechazo de respuestas posteriores. La base temporal se descartó. La operación aún no está conectada a un temporizador, rutas, eventos ni puntuación; `ROUND_RANKING` es solamente una transición de estado y todavía no representa un ranking calculado.

## B2 — vista interna de reconexión

Se añadió una vista de participante que verifica token, vencimiento y expulsión, y devuelve la pregunta pública solo mientras el reloj de PostgreSQL indica que sigue abierta. Si el plazo pasó informa `QUESTION_EXPIRED` sin pregunta. Pasaron 9 pruebas unitarias y dos pruebas de integración sobre una base temporal (cierre y reconexión sin soluciones). Es una operación interna: aún no hay ruta ni WebSocket, no se ejecuta el cierre automáticamente y no se ha probado en navegador.

## B2 — protección de escrituras con cookie

Se preparó un validador interno que exige cookie y cabecera CSRF únicas y coincidentes, y un origen explícitamente configurado. Sin configuración o ante valores ambiguos falla cerrado. Todavía no está conectado a rutas: antes de exponer operaciones faltan guardas, límites de peticiones, auditoría y pruebas de transporte.

Para ejecutar `snapshot-provider.integration.js` y `snapshot-database.integration.js`, configure `SIMULATOR_TEST_ISSUER` con el emisor de desarrollo del simulador (`http://simulator-a:3000`); la segunda prueba también requiere `TEST_DATABASE_URL`. La comunicación HTTP se limita a estas pruebas locales; producción exige HTTPS. El cambio no ejecuta nuevamente la prueba con PostgreSQL.

## B2 — creación de partida para desarrollo

`POST /api/v1/games` permite crear una sala desde un snapshot del proveedor configurado solo con `NODE_ENV=development`. Comprueba cookie de acceso y rol/estado en A, origen configurado y doble envío CSRF; obtiene el snapshot con la identidad del docente y devuelve únicamente ID y PIN. Incluye un límite local por dirección, válido solo para una instancia; la ruta falla cerrada fuera de desarrollo hasta contar con controles de despliegue compartidos. M3 aún no está publicado por un gateway y faltan las rutas del estudiante, eventos, auditoría y una interfaz; todavía no hay partida jugable.

Verificado: 10 pruebas unitarias, compilación y una prueba HTTP con simulador y PostgreSQL temporal: creación correcta, rechazo de CSRF ausente, origen incorrecto y sesión ausente, sin revelar snapshot. No se probaron carga ni proveedor M2 real.

## B2 — rutas de desarrollo para estudiante

Se conectaron rutas HTTP de ingreso, apertura de ronda por docente, vista de participante y envío de respuesta con sesiones y comprobaciones existentes. La apertura exige CSRF y rol activo; las rutas de participante usan un token independiente en Authorization. Permanecen deshabilitadas fuera de desarrollo. El límite de 300 solicitudes por dirección por minuto es local a una instancia y debe sustituirse antes de desplegar. La prueba HTTP con simulador y PostgreSQL temporal cubrió creación, ingreso, apertura, lectura sin soluciones, respuesta y duplicado; `npm run check` pasó 10 pruebas. Faltan cierre automático y eventos, controles y auditoría de moderación, puntuación, gateway y frontend. No se ha probado rendimiento ni un recorrido completo en navegador.

## B2 — cierre automático en desarrollo

M3 consulta cada segundo las rondas vencidas y cambia su estado a `ROUND_RANKING` usando el reloj de PostgreSQL y la misma fila de partida que bloquean las respuestas. El proceso reintenta tras errores y se inicia solo en desarrollo. Todavía no calcula ranking ni publica eventos; para producción requiere supervisión y observabilidad. Pasaron la compilación, 10 pruebas unitarias y una prueba con PostgreSQL temporal que cubre cierre prematuro, concurrencia y ejecución del temporizador.

## B2 — interfaz inicial de estudiante

El frontend presenta PIN, apodo, espera y los cinco formatos de pregunta; consulta M3 cada dos segundos y conserva la sesión en la pestaña. La respuesta registrada se recupera desde M3 tras recargar, sin enviar su contenido. El tiempo mostrado depende del reloj del dispositivo y es orientativo; el servidor sigue decidiendo si recibe la respuesta. `B_CUENTAS_URL` configura en compilación el enlace a A y `B_WEB_HOST`/`B_WEB_PORT` el enlace del contenedor. Para una prueba LAN temporal se usó el puerto 3203 y M1/M2 reales; no es todavía el gateway integrado.

Se verificó compilación, las 10 pruebas unitarias de B, reconexión y respuesta guardada con PostgreSQL efímero y un recorrido real en navegador: ingreso, apertura de selección simple, envío y recarga. Cinco pruebas de navegador con API simulada cubrieron la interacción de los cinco tipos y la recarga a 360 px en Edge. Faltan pruebas integradas en navegador de los otros cuatro tipos, control docente, eventos WebSocket, ranking y podio; no se ha probado desde teléfono ni carga. La rama depende del PR #24.

## B2 — control docente inicial e integración local

La vista docente permite elegir un cuestionario publicado, crear la sala, mostrar PIN y jugadores, e iniciar la siguiente pregunta. El servicio consulta el estado y rol efectivos y limita la vista al propietario; no devuelve el snapshot ni soluciones. `B_QUIZZES_API_URL` configura el proxy del catálogo. En la demo LAN se enlazaron los frontends y se probaron en dos pestañas, con M1 y M2 reales: inicio de sesión, catálogo, creación de sala, ingreso del estudiante, lista de participantes, apertura y respuesta. Se probaron seis recorridos de navegador con API simulada a 360 px y pruebas PostgreSQL para propiedad y capacidad, más prueba HTTP de autenticación y CSRF.

La composición integrada de la demo usa configuración local externa; todavía faltan gateway reproducible, controles de moderación y auditoría, puntaje, ranking, reporte y prueba desde un teléfono. El sondeo local y su límite por IP no son adecuados para 30 jugadores detrás del mismo proxy; no se ha demostrado carga ni uso de producción.

## B2 — composición integrada de desarrollo

`compose.integrado.yml` y `equipos/b/gateway/nginx.conf` reúnen A y B tras un origen y mantienen las rutas internas privadas. La guía `demo-integrada.md` explica las variables y la carga idempotente del cuestionario mixto. La prueba con dos pestañas bajo el mismo origen cubrió login, catálogo de A, sala de B, PIN, estudiante, apertura y respuesta; el gateway devolvió 404 para una ruta interna. No se ha probado desde un teléfono físico.

El límite de desarrollo distingue las sesiones de participante por un hash del token para que el sondeo de muchas personas tras el gateway no comparta el mismo contador. Una prueba con 30 sesiones y 330 consultas de vista pasó en PostgreSQL efímero; no es una medición de p95 ni una protección distribuida. Siguen pendientes moderación auditada, puntaje, ranking, podio, reporte, WebSocket y despliegue seguro.

## Validación de main integrado — 19 de diciembre de 2026

Sobre el commit `61f52a1` se ejecutaron las migraciones en tres bases temporales, 12 pruebas unitarias y 12 de integración de B. La prueba de flujo con simulador cubrió cinco tipos, 30 jugadores, eventos SSE, puntaje, reporte, expulsión e interrupción auditada. Una prueba separada en la red privada de una composición aislada verificó el inicio de sesión de A real, JWKS y autorización entre servicios. La prueba de identidad real de la suite se omite explícitamente si no se configuran sus tres variables; una configuración parcial produce error.

Con A y B reales, una composición aislada y datos ficticios se ejecutaron tres partidas simultáneas de 30 clientes simulados, con tres preguntas cada una (selección simple, verdadero/falso y selección múltiple): 270 respuestas, cero errores y p95 de notificación de pregunta de 269 ms en ese equipo. La prueba no representa una medición de disponibilidad ni garantiza el mismo rendimiento en la red del aula. Siete pruebas de navegador a 360 px con API simulada pasaron en Edge. Quedan pendientes el recorrido completo desde un teléfono físico, la validación visual y de accesibilidad en otros navegadores, y las pruebas del piloto con personas.
