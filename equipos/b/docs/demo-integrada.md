# Demo integrada en LAN

Esta composición de desarrollo usa A real y B con un gateway común. Los servicios y bases se comunican por la red interna de Docker; solo el gateway se publica en la LAN. Mailpit se publica únicamente en la computadora. No es una configuración de producción.

Desde la raíz, cree un archivo de variables fuera del repositorio con `POSTGRES_PASSWORD`, `m1_PASSWORD`, `m2_PASSWORD`, `m3_PASSWORD`, `m4_PASSWORD`, `m5_PASSWORD`, `SERVICE_TOKEN`, `SEED_ADMIN_PASSWORD` y `SEED_DOCENTE_PASSWORD`. Use claves de desarrollo alfanuméricas independientes y un token de al menos 32 caracteres; las contraseñas de las cuentas deben cumplir las reglas de A. Use un archivo nuevo por entorno y no lo suba al repositorio.

En PowerShell, configure la IP Wi-Fi real de la computadora y el archivo local que acaba de crear:

```powershell
$env:PUBLIC_ORIGIN = 'http://192.168.1.120:3205' # Sustituya por su IP y puerto reales
$env:GATEWAY_HOST = '0.0.0.0'
$env:GATEWAY_PORT = '3205'
$env:MAILPIT_PORT = '8028'
docker compose -f compose.integrado.yml --env-file C:/ruta/privada/demo.env up -d --build
```

`PUBLIC_ORIGIN` debe coincidir exactamente con la dirección que abrirá el navegador: se usa para verificar CSRF. En otra terminal, publique el cuestionario de ejemplo con la misma contraseña elegida para el docente:

```powershell
./equipos/b/scripts/sembrar-demo.ps1 -Origen $env:PUBLIC_ORIGIN -ClaveDocente $env:SEED_DOCENTE_PASSWORD
```

Para esta última orden configure antes `SEED_DOCENTE_PASSWORD` en esa terminal. El script no modifica un cuestionario ya publicado con el mismo título. Ingrese como `docente@espe.edu.ec`, abra el cuestionario publicado y cree la sala. El estudiante abre `/jugar` bajo el mismo origen e introduce el PIN. La cuenta administrativa local es `admin@espe.edu.ec`. Mailpit queda en `http://127.0.0.1:8028` con el puerto de ejemplo.

La demo se verificó desde dos pestañas de la misma computadora con A real: login, catálogo, creación de sala, ingreso, apertura y respuesta. No se ha comprobado desde un teléfono, ni se han medido carga o latencia. El acceso desde otro dispositivo depende de la red y del firewall. Mantenga el equipo encendido, use solo datos ficticios y una red de confianza: las credenciales de prueba y el tráfico HTTP no están preparados para Internet.

`docker compose -f compose.integrado.yml --env-file C:/ruta/privada/demo.env down` detiene la demo y conserva sus volúmenes. Los datos de prueba de esta composición se guardan en volúmenes propios y no alteran las bases de las composiciones independientes. Al cambiar la contraseña de PostgreSQL en un volumen existente hay que actualizar también la base o crear un entorno limpio.

Faltan moderación auditada, resultados, reportes, administración de partidas, WebSocket, protección de despliegue y pruebas de carga. El límite de solicitudes es solo local a una instancia; no se debe usar en producción. El frontend aún utiliza sondeo y el reloj visual es aproximado.
