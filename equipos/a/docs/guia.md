# Guía de arranque, demo y despliegue — equipo A

Cubre M1 (Cuentas y acceso), M2 (Cuestionarios) y la web de `equipos/a`. El contrato con B está en [docs/integracion.md](../../../docs/integracion.md).

## 1. Requisitos

- Node.js ≥ 22.18 (la web ejecuta sus pruebas `.ts` directamente con `node --test`).
- Docker con Compose v2 para levantar PostgreSQL, Mailpit, M1, M2 y la web.
- Para las pruebas de navegador: Edge (viene con Windows) o `npx playwright install chromium`.

## 2. Arranque local con Docker

Desde `equipos/a`:

```powershell
Copy-Item .env.example .env
# Genere un SERVICE_TOKEN (mínimo 32 caracteres) y péguelo en .env:
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
docker compose --env-file .env up -d --build
docker compose logs -f m1 m2   # «Aplicada m1/001_cuentas.sql…», «Semilla creada…»
```

| Servicio | Dirección | Notas |
|---|---|---|
| Web (`/cuentas`, `/cuestionarios`) | `http://127.0.0.1:3100` | Reenvía `/api/v1/auth` y `/api/v1/accounts` a M1 y `/api/v1/quizzes` a M2 |
| Mailpit | `http://127.0.0.1:8025` | Enlaces de verificación y recuperación |
| PostgreSQL | `127.0.0.1:5541` | Bases `m1` y `m2`, cada una con su rol |
| M1 y M2 | solo red interna (`m1:3000`, `m2:3000`) | `/internal/v1` no se publica al host |

Cada servicio migra al arrancar (`node dist/migrate.js`) con un bloqueo consultivo, así que varias réplicas no aplican dos veces la misma migración. `docker compose down` conserva el volumen; `docker compose down -v` lo borra y la semilla se vuelve a crear.

## 3. Desarrollo sin Docker

Con un PostgreSQL propio que tenga las bases `m1` y `m2` (ver `db/init.sh`):

```powershell
cd api; npm ci; npm run build
$env:SERVICE_NAME='m1'; $env:DATABASE_URL='postgres://m1:...@127.0.0.1:5541/m1'; npm run migrate; npm start
```

`main.ts` escucha siempre en el puerto 3000, así que en una misma máquina sin contenedores solo cabe un servicio a la vez. Para trabajar en la web contra él: `cd web; npm ci --ignore-scripts; $env:M1_URL='http://localhost:3000'; npm run dev` (o `M2_URL`). Para tener los dos, use Docker.

Comprobaciones sin base de datos:

```powershell
cd api; npm run build; npm test          # pool y correo en memoria
cd web; npm run build; npm test; npm run test:e2e
```

Las pruebas de esquema (`api/test/schema.test.js`) se omiten salvo que exista `DATABASE_URL`.

## 4. Demo autónoma (sin el equipo B)

A funciona sola: B solo consume el catálogo, el snapshot y la consulta de acceso. Con `SEED_DEMO=true` (valor de `.env.example`):

1. **Registro (RF-01).** En `/cuentas/registro` cree un docente `@espe.edu.ec`. Abra Mailpit, siga el enlace de verificación y la cuenta queda `PENDIENTE`.
2. **Administración (RF-02).** Ingrese como `admin@espe.edu.ec` (`SEED_ADMIN_PASSWORD`). En `/cuentas/administracion` apruebe la cuenta; llega un correo a Mailpit. Pruebe también suspender (pide motivo) y reactivar.
3. **Bloqueo (RN-04).** Cinco contraseñas erróneas seguidas muestran el bloqueo de 15 minutos, aunque luego se escriba la correcta.
4. **Editor (RF-04, RF-06).** Ingrese como `docente@espe.edu.ec` (`SEED_DOCENTE_PASSWORD`), cree un borrador y agregue preguntas de los cinco tipos. Publicar sigue deshabilitado, con el motivo escrito, mientras haya errores o cambios sin guardar.
5. **Catálogo.** Tras publicar, «Listos para una partida» enlaza a `/partidas/nueva?quiz_id=<UUID>` (base `PARTIDAS_URL`). Sin B, el enlace termina en la pantalla de ingreso.
6. **Lo que vería B.** Desde `equipos/a`:

```powershell
$cuerpo = '{"correo":"docente@espe.edu.ec","contrasena":"DocenteLocal2026"}'
Invoke-RestMethod -Method Post http://127.0.0.1:3100/api/v1/auth/login -ContentType 'application/json' -Body $cuerpo -SessionVariable sesion
Invoke-RestMethod 'http://127.0.0.1:3100/api/v1/quizzes?status=PUBLICADO' -WebSession $sesion | ConvertTo-Json -Depth 4   # {items:[{quiz_id,title}]}
$owner = docker compose exec -T postgres psql -U postgres -d m1 -tAc "SELECT id FROM usuarios WHERE correo='docente@espe.edu.ec'"
$quiz  = docker compose exec -T postgres psql -U postgres -d m2 -tAc "SELECT id FROM cuestionarios WHERE estado='PUBLICADO' LIMIT 1"
docker compose exec -T m2 node -e "fetch('http://localhost:3000/internal/v1/quizzes/'+process.argv[1]+'/published-snapshot?owner_id='+process.argv[2],{headers:{authorization:'Bearer '+process.env.SERVICE_TOKEN}}).then(r=>r.text()).then(console.log)" $quiz $owner
```

El snapshot tiene el formato del contrato v1. Con otro `owner_id` responde 404 y sin el token, 401.

Sin Docker, `cd web; npm run test:e2e` recorre en un navegador real los flujos del docente y del administrador, con M1 y M2 simulados (`web/e2e/simulado.ts`).

## 5. Migración a PostgreSQL administrado

Sirve para Azure Database for PostgreSQL, Amazon RDS, Cloud SQL, Neon u otro servicio equivalente con PostgreSQL ≥ 13 (`gen_random_uuid()` es nativo desde esa versión; no hace falta ninguna extensión).

1. **Bases y roles.** Repita a mano lo que hace `db/init.sh`: un rol y una base por servicio, con el rol como dueño, y `REVOKE CONNECT … FROM PUBLIC`. Así M1 no puede leer la base de M2 ni al revés. El rol debe ser dueño de la base porque las migraciones crean tablas, funciones y triggers.
2. **Conexión cifrada.** Use `DATABASE_URL=postgres://m1:<clave>@<host>:5432/m1?sslmode=verify-full&sslrootcert=/ruta/ca.pem` con el certificado raíz del proveedor montado en el contenedor. No use `sslmode=disable` fuera de la máquina local.
3. **Pooler.** Si el proveedor ofrece PgBouncer en modo *transaction*, conecte la migración directamente al servidor: `pg_advisory_lock` y la transacción por archivo necesitan una sesión estable. Los servicios pueden usar el pooler.
4. **Migración de datos (opcional).** Para llevar los datos locales: `pg_dump -Fc -h 127.0.0.1 -p 5541 -U postgres m1 > m1.dump` y `pg_restore --no-owner --role=m1 -d <url de m1> m1.dump`, y lo mismo con `m2`. La tabla `schema_migrations` viaja con los datos, así que el arranque siguiente no reaplica nada. Una instalación nueva no necesita este paso: las migraciones se aplican solas.
5. **Variables de producción.**

| Variable | Valor fuera de desarrollo |
|---|---|
| `NODE_ENV` | `production` (ya lo fija la imagen; sin `JWT_PRIVATE_KEY` M1 no arranca) |
| `JWT_PRIVATE_KEY` | RSA ≥ 2048 bits en PEM de una línea con `\n`, guardada en el gestor de secretos |
| `JWT_ISSUER` / `JWT_AUDIENCE` | Iguales a `A_JWT_ISSUER` / `A_JWT_AUDIENCE` de B |
| `SERVICE_TOKEN` | Aleatorio, ≥ 32 caracteres, el mismo que `A_SERVICE_TOKEN` de B |
| `SEED_DEMO` | `false` |
| `SMTP_URL` | `smtp://` con STARTTLS o `smtps://` y credenciales; sin `SMTP_SIN_TLS` |
| `APP_BASE_URL` | `https://…`; activa las cookies `Secure` (o `COOKIE_SECURE=true`) |
| `PARTIDAS_URL` | Base https del frontend de B, al construir la imagen web |

6. **Red.** Publique solo la web (o un gateway) por HTTPS. `/internal/v1` de M1 y M2 debe quedar en red privada, alcanzable por B y no desde Internet.
7. **Respaldo.** Active los respaldos automáticos del proveedor con restauración a un punto en el tiempo y pruebe una restauración antes de la demo final.

## 6. Pendientes conocidos

- La importación desde PDF, el endpoint de carga y la vista previa (puntos 25–28) están en `equipo-a/a4` y aún no en `main`.
- Las consultas SQL se probaron con un pool en memoria; falta ejecutarlas contra PostgreSQL real.
