# Trazabilidad del equipo A

Matriz requisito → implementación → prueba. Se actualiza en cada commit que toca un requisito.
Estado: **Implementado** (hay código y prueba automática), **Parcial** (solo esquema o base),
**Pendiente** (planificado en un corte posterior).

| Requisito | Implementación | Prueba | Estado |
|---|---|---|---|
| RF-01 / RN-01 dominio `@espe.edu.ec` para docentes | `api/src/cuentas/reglas.ts` (`esCorreoDocente`), `registro.dto.ts`; trigger `usuario_roles_dominio` en `001_cuentas.sql` | `api/test/registro.test.js`, `api/test/schema.test.js` (M1) | Implementado |
| RF-01 verificación de correo de un solo uso (24 h) y reenvío | `api/migrations/m1/002_tokens.sql`, `api/src/cuentas/tokens.ts`, `cuentas.service.ts` (`verificar`, `reenviarVerificacion`), `api/src/correo.ts` | `api/test/verificacion.test.js` | Implementado |
| RF-01 / RN-02 contraseña ≥ 8, mayúscula y número | `api/src/cuentas/reglas.ts` (`passwordIssue`), `registro.dto.ts` | `api/test/registro.test.js`, `api/test/seed.test.js` | Implementado |
| RF-01 registro `POST /api/v1/auth/register` | `api/src/cuentas/cuentas.module.ts`, `cuentas.service.ts` | `api/test/registro.test.js` | Implementado |
| RF-02 / RN-03 estados de cuenta | `api/migrations/m1/001_cuentas.sql` (`usuarios.estado`, `verificado_en`) | `api/test/schema.test.js` (M1) | Implementado |
| RF-02 / RN-03 aprobar, rechazar, suspender y reactivar con auditoría y aviso por correo | `api/src/cuentas/administracion.ts`, `autenticacion.ts` (`AdministradorGuard`), `api/migrations/m1/003_auditoria.sql` | `api/test/administracion.test.js` | Implementado |
| RF-02 / RN-03 panel de administración (listado por estado y resoluciones con motivo) | `api/src/cuentas/administracion.ts` (`GET /api/v1/accounts`), `web/src/cuentas/Administracion.tsx`, `web/src/cuentas/acciones.ts` | `api/test/administracion.test.js`, `web/test/administracion.test.ts` | Implementado |
| RF-03 inicio de sesión, JWT RS256 en cookie HttpOnly y JWKS | `api/src/cuentas/jwt.ts`, `sesion.service.ts`, `cuentas.module.ts` (`login`, `logout`, `jwks`) | `api/test/sesion.test.js` | Implementado |
| RF-03 / RN-04 bloqueo de 15 min tras 5 fallos seguidos, independiente del estado | `api/src/cuentas/sesion.service.ts` (`registrarFallo`, `MAX_INTENTOS`, `BLOQUEO_MS`), `api/src/reloj.ts`; columnas `intentos_fallidos`, `bloqueado_hasta` | `api/test/bloqueo.test.js` | Implementado |
| RF-03 recuperación de contraseña con enlace de un solo uso (1 h) | `api/src/cuentas/cuentas.service.ts` (`solicitarRecuperacion`, `restablecer`), `tokens.ts` (`RECUPERACION`), `registro.dto.ts` (`RestablecerDto`) | `api/test/recuperacion.test.js` | Implementado |
| RF-03 / RN-04 invalidación de sesiones (`version_sesion`) | `api/migrations/m1/001_cuentas.sql` (`version_sesion`), claim `sv` en `jwt.ts`, incremento en `restablecer` y al suspender, rechazo de `sv` antiguo en `AdministradorGuard` | `api/test/recuperacion.test.js`, `api/test/administracion.test.js` | Implementado en A; en B la suspensión se ve por `status`, pero el `sv` antiguo tras un restablecimiento requiere ampliar el contrato (pedido en `avance.md`) |
| RF-01 / RF-03 pantallas de registro, verificación (con reenvío) e inicio de sesión | `web/src/cuentas/Pantallas.tsx`, `web/src/api.ts` (CSRF de doble envío) | `web/test/cuentas.test.ts`, `web/e2e/docente.spec.ts`, `web/e2e/administrador.spec.ts` (Playwright) | Implementado |
| RF-04 CRUD de borradores con control de propiedad (solo docentes ACTIVA) | `api/src/cuestionarios/cuestionarios.module.ts`, `identidad.ts` (`DocenteGuard`: JWKS y consulta interna de M1) | `api/test/cuestionarios.test.js` | Implementado |
| RF-04 / RN-05 1–50 preguntas, 5–120 s, cinco tipos | `api/migrations/m2/001_cuestionarios.sql` (`preguntas`), `api/src/cuestionarios/validacion.ts`, `cuestionarios.module.ts` (`PUT /api/v1/quizzes/{id}`), `web/src/cuestionarios/Editor.tsx`, `modelo.ts` | `api/test/schema.test.js` (M2), `api/test/validacion.test.js`, `api/test/cuestionarios.test.js`, `web/test/editor.test.ts` | Implementado |
| RF-04 publicar, archivar y copiar; versiones publicadas inmutables | `api/migrations/m2/001_cuestionarios.sql` (trigger `versiones_publicadas_inmutables`), `cuestionarios.module.ts` (`publish`, `archive`, `copy`), `web/src/cuestionarios/Editor.tsx` | `api/test/schema.test.js` (M2), `api/test/cuestionarios.test.js` | Implementado; sin prueba contra PostgreSQL real |
| RF-05 / RN-06 importación TXT, DOCX y PDF | `api/src/importacion/analizador.ts` (reglas deterministas: numeración, opciones A–F, `*`, negrita, `Respuesta:`), `api/src/importacion/archivo.ts` (5 MB, tipo real, lector TXT), `api/src/importacion/docx.ts` (ZIP con límite de descompresión, negrita), `api/src/importacion/pdf.ts` (`pdfjs-dist`, solo texto, rechazo de escaneados, máximo 100 páginas), `api/src/importacion/carga.ts` (`POST /api/v1/quizzes/import`, carpeta temporal por solicitud que se borra también con error) | `api/test/analizador.test.js`, `api/test/importacion-txt.test.js`, `api/test/importacion-docx.test.js`, `api/test/importacion-pdf.test.js`, `api/test/importacion-carga.test.js`, `api/test/importacion-precision.test.js` (corpus de 100 preguntas en `api/test/fixtures/importacion/corpus.json`; exige ≥ 95 % por formato) | Implementado; precisión medida: 100/100 en TXT, DOCX y PDF |
| RF-06 errores por pregunta y Publicar deshabilitado con errores | `cuestionarios.module.ts` (`validation` en GET, 422 al publicar), `web/src/cuestionarios/Editor.tsx`, `modelo.ts` (`motivoSinPublicar`) | `api/test/cuestionarios.test.js`, `web/test/editor.test.ts`, `web/test/accesibilidad.test.ts`, `web/test/importacion.test.ts` | Implementado en el editor y en la vista previa de importación (`web/src/cuestionarios/Importar.tsx`) |
| Interfaz accesible: nombres de controles, grupos con legend, errores y avisos con texto, contraste AA | `web/src/cuestionarios/Editor.tsx`, `Lista.tsx`, `web/src/cuentas/Pantallas.tsx` (`Mensaje`), `web/src/estilos.css` | `web/test/accesibilidad.test.ts` (HTML renderizado con `react-dom/server` y contraste calculado sobre `estilos.css`) | Implementado en el editor; recorrido con teclado en navegador real en el punto 32 |
| Contrato v1: JWKS | `api/src/cuentas/cuentas.module.ts` (`jwks`), `jwt.ts` | `api/test/sesion.test.js` | Implementado |
| Contrato v1: acceso interno con token de servicio en tiempo constante | `api/src/cuentas/acceso-interno.ts` (`ServicioGuard`, `AccesoInternoController`) | `api/test/acceso-interno.test.js` | Implementado |
| Contrato v1: identidad consumida como B (cuentas activa, suspendida y pendiente) | `test/fixtures/identidad-v1.json`; `jwt.ts`, `sesion.service.ts`, `acceso-interno.ts` | `api/test/contrato-identidad.test.js` | Implementado |
| Contrato v1: catálogo `GET /api/v1/quizzes?status=PUBLICADO` → `{items:[{quiz_id, title}]}` (cookie o Bearer) y enlace a `/partidas/nueva?quiz_id=` con base configurable | `api/src/cuestionarios/cuestionarios.module.ts` (`listar`), `identidad.ts` (`DocenteGuard`), `web/src/cuestionarios/Lista.tsx` (`Catalogo`), `web/src/rutas.ts` (`enlacePartida`) | `api/test/cuestionarios.test.js`, `api/test/contrato-cuestionarios.test.js` (fixture `test/fixtures/cuestionarios-v1.json`), `web/test/catalogo.test.ts` | Implementado |
| Contrato v1: snapshot `GET /internal/v1/quizzes/{id}/published-snapshot?owner_id=` (token de servicio; 404 si no está publicado o es de otro docente) | `api/src/cuestionarios/snapshot.ts` (`SnapshotController`, `aSnapshot`), `api/src/cuentas/acceso-interno.ts` (`ServicioGuard`) | `api/test/snapshot.test.js`, `api/test/contrato-cuestionarios.test.js` (publicar → snapshot validado con la réplica de `validateSnapshot` de B) | Implementado; sin prueba contra PostgreSQL real |
| Infraestructura: migraciones únicas, ordenadas y transaccionales | `api/src/migrate.ts` (`pendingFiles`, `applyMigrations`) | `api/test/migrate.test.js` | Implementado |
| Datos de demostración idempotentes | `api/src/seed.ts` | `api/test/seed.test.js` | Implementado |
| Arranque, demo sin B y despliegue en PostgreSQL administrado | `docs/guia.md`, `README.md` | Revisión manual de los comandos contra `compose.yml`, `vite.config.ts` y `migrate.ts` | Documentado; la demo con Docker no se ejecutó en la máquina de desarrollo |

## Cómo ejecutar las pruebas

```sh
cd equipos/a/api
npm run build && npm test
# Pruebas de esquema contra PostgreSQL (se omiten sin DATABASE_URL):
DATABASE_URL=postgres://m1:<clave>@127.0.0.1:5541/m1 npm test

cd ../web
npm run build && npm test   # Node ≥ 22.18; test/jsx.ts compila los .tsx con TypeScript
npm run test:e2e            # Playwright: Edge en Windows; en otros, npx playwright install chromium
```
