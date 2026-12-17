# Cuestionarios en Vivo

Sistema web de cuestionarios interactivos en vivo para los repasos de la Universidad de las Fuerzas Armadas ESPE. El docente importa sus preguntas desde archivos TXT, DOCX o PDF (o las crea a mano), abre una partida con PIN y hasta 30 estudiantes responden desde el celular. El servidor califica, muestra el ranking y el podio y genera el reporte de acierto por pregunta.

## Arranque rápido (local y red del aula)

Requisitos: Docker Desktop (o Docker Engine con Compose v2).

```powershell
# Windows
.\iniciar.ps1
```

```sh
# Linux / macOS
./iniciar.sh
```

El script crea `.env` con claves aleatorias, detecta la IP de la red local, construye las imágenes y levanta todo. Al terminar muestra:

| Uso | Dirección |
| --- | --- |
| Docentes y administración | `http://<IP-del-equipo>:8080/cuentas/ingresar` |
| Estudiantes (celular, misma Wi-Fi) | `http://<IP-del-equipo>:8080/jugar` |
| Correo local (Mailpit) | `http://127.0.0.1:8025` (solo en el equipo) |

Cuentas de demostración: `docente@espe.edu.ec` / `DocenteLocal2026` y `admin@espe.edu.ec` / `AdminLocal2026`. Para publicar un cuestionario de ejemplo: `node scripts/demo.mjs --solo-sembrar`. Para detener: `.\iniciar.ps1 -Detener` (los datos se conservan en volúmenes de Docker).

Si los celulares no logran entrar, permite el puerto 8080 en el firewall (el script lo intenta si PowerShell se abre como administrador) y verifica que todos estén en la misma red.

## Arquitectura

Cinco microservicios Node.js/NestJS detrás de un único gateway nginx:

| Servicio | Responsabilidad | Base de datos |
| --- | --- | --- |
| **M1 Cuentas y acceso** (`equipos/a/api`, `SERVICE_NAME=m1`) | Registro con correo @espe.edu.ec, verificación, aprobación, inicio de sesión, bloqueo, recuperación, JWT RS256 y JWKS | `m1` (a-db) |
| **M2 Cuestionarios** (`equipos/a/api`, `SERVICE_NAME=m2`) | Editor, importación TXT/DOCX/PDF, validación, publicación y snapshot interno | `m2` (a-db) |
| **M3 Partidas en vivo** (`equipos/b`, `SERVICE_NAME=m3`) | PIN, sala (bloqueo y expulsión), rondas con reloj del servidor, respuestas, eventos en vivo (SSE), historial | `m3` (b-db) |
| **M4 Puntaje y reportes** (`equipos/b`, `SERVICE_NAME=m4`) | Calificación en el servidor (RN-08), ranking, podio y acierto por pregunta | `m4` (b-db) |
| **M5 Administración** (`equipos/b`, `SERVICE_NAME=m5`) | Monitoreo de partidas activas, cierre con motivo y registro de acciones | `m5` (b-db) |

El **gateway** (`gateway/`) compila las dos interfaces React (cuentas/cuestionarios y partidas) y las sirve como estáticos; las rutas `/internal` no se publican. Los servicios se comunican con tokens de servicio por la red interna de Docker. Los eventos en vivo usan `LISTEN/NOTIFY` de PostgreSQL, por lo que M3 puede escalar a varias instancias en la nube.

```
Navegador ──► gateway :8080 ─┬─ /api/v1/auth, /accounts ─► M1 ──► a-db
                             ├─ /api/v1/quizzes ─────────► M2 ──► a-db
                             ├─ /api/v1/games ───────────► M3 ──► b-db ◄── M4 (puntaje, interno)
                             ├─ /api/v1/games/admin ─────► M5 ──► M3 (interno)
                             └─ /jugar, /partidas, /admin, /cuentas, /cuestionarios (estáticos)
```

## Calidad

| Comando | Qué hace |
| --- | --- |
| `npm install && npm run lint` | ESLint en todo el repositorio |
| `cd equipos/a/api && npm run check` | Compilación y pruebas de M1 y M2 |
| `cd equipos/a/web && npm test` | Pruebas de interfaz y accesibilidad de A |
| `cd equipos/b && npm run build && npm test && npm run test:integracion` | Pruebas unitarias y de integración de M3, M4 y M5 (requieren PostgreSQL, ver `.github/workflows/ci.yml`) |
| `npm run carga` | Prueba de carga: partida completa con 30 estudiantes simulados (RNF-01) |
| `npm run carga:3x30` | Tres partidas simultáneas de 30 (RNF-02) |
| `.\scripts\sonar.ps1` | Levanta SonarQube local y analiza el código |

Las evidencias (resultados de pruebas, ESLint, SonarQube, carga y capturas) quedan en `evidencias/`.

## Despliegue en la nube

La misma composición sirve de base: definir `NODE_ENV=production`, `GAMES_ENABLED=true`, HTTPS delante del gateway (`COOKIE_SECURE=true`, `PUBLIC_ORIGIN=https://…`), `JWT_PRIVATE_KEY` fija, un SMTP real y PostgreSQL administrado. Con varias instancias de M3, el limitador de solicitudes local debe pasar a un almacén compartido; los eventos ya funcionan entre instancias.

## Documentación

- `docs/integracion.md`: contrato entre equipos.
- `docs/informe/`: informe de estado con capturas.
- `equipos/a/docs`, `equipos/b/docs`: avance y trazabilidad por equipo.
