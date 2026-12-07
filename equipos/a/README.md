# Equipo A — Cuentas y cuestionarios

Mitad autónoma del sistema: **M1 Cuentas y acceso** y **M2 Cuestionarios e importación**. El contrato con el equipo B está en [docs/integracion.md](../../docs/integracion.md).

## Contenido

| Carpeta | Qué hay |
|---|---|
| `api/` | NestJS: M1 (registro, verificación, sesión JWT RS256, bloqueo, recuperación, administración, `/internal/v1/accounts`) y M2 (cuestionarios, validadores de los cinco tipos, publicación, catálogo, snapshot, analizador de importación) |
| `web/` | React + Vite en el puerto 3100: `/cuentas/*` y `/cuestionarios/*`, con pruebas de accesibilidad y de navegador (Playwright) |
| `db/` | `init.sh`: una base y un rol de mínimo privilegio por servicio |
| `test/fixtures/` | Datos de referencia para las pruebas de contrato con B |
| `docs/` | [Guía de arranque, demo y despliegue](docs/guia.md), [avance](docs/avance.md) y [trazabilidad](docs/trazabilidad.md) |

## Arranque local

Requiere Docker Compose. Desde `equipos/a`:

```powershell
Copy-Item .env.example .env   # y complete SERVICE_TOKEN
docker compose --env-file .env -f compose.yml up --build
```

| Servicio   | Dirección local          |
|------------|--------------------------|
| Web        | `http://127.0.0.1:3100/cuentas/ingresar` |
| PostgreSQL | `127.0.0.1:5541`         |
| Mailpit UI | `http://127.0.0.1:8025`  |

La demo paso a paso sin el equipo B y la migración a un PostgreSQL administrado están en [docs/guia.md](docs/guia.md).

Las variables de `.env.example` son solo para desarrollo local; no usarlas en staging ni producción. `docker compose down` conserva el volumen `a-postgres`.

## Datos semilla

Con `SEED_DEMO=true`, M1 crea tras migrar dos cuentas activas: `admin@espe.edu.ec` (ADMINISTRADOR) y `docente@espe.edu.ec` (DOCENTE). Las contraseñas salen de `SEED_ADMIN_PASSWORD` y `SEED_DOCENTE_PASSWORD`, deben cumplir RN-02 y se guardan con argon2id. La semilla es idempotente: si la cuenta ya existe no se modifica. Fuera de desarrollo, dejar `SEED_DEMO=false`.
