# Casa Renara — migración independiente
Código de desarrollo basado en V69, adaptado para Supabase y Cloudflare Workers. Este repositorio es público por decisión del propietario. No contiene datos de residentes, trabajadores, pagos reales, documentos históricos, usuarios de producción ni credenciales. No es una copia de la base de datos.

## Arquitectura
- Interfaz HTML/JavaScript original y módulos de negocio, con referencias privadas sustituidas por configuración obtenida del estado autorizado.
- Backend Cloudflare Worker en `src/worker.mjs`, con identidad verificada mediante Supabase Auth.
- PostgreSQL `public.caja` (id, rev, body). Se conserva la revisión y el JSON en texto; las escrituras comparan la revisión.
- Storage privado `renara-documents`; los archivos se sirven solo tras comprobar los roles del servidor. No hay URLs públicas de documentos.
- El código no crea registros iniciales ni reconstruye datos históricos al entrar. Si falta la fila original, responde 503.

## Desarrollo y pruebas
Requiere Node.js, npm, Python 3 y Wrangler. Instalar las dependencias de desarrollo mediante `npm install`. Ejecutar:
```sh
npm run build
npm test
```
Los tests son locales con datos ficticios; no acceden a un proyecto real. El backend se genera a partir del código depurado; no copiar el Worker de la versión anterior, que contenía información histórica. Para desarrollar localmente utiliza un proyecto de pruebas y configura `.dev.vars` a partir de `.dev.vars.example`. El formulario de acceso utiliza cookies seguras y sesiones cortas; utiliza HTTPS en un despliegue de pruebas. No se admite el registro público desde la aplicación.

## Preparar el proyecto Supabase
1. Aplicar las migraciones de `supabase/migrations` exclusivamente a un proyecto nuevo o confirmar que ya están aplicadas; no ejecutar dos veces sobre tablas existentes.
2. Verificar RLS habilitado y que anon/authenticated no tengan privilegios en caja. Mantener el bucket privado sin políticas de lectura/escritura para clientes.
3. Deshabilitar el registro público en Authentication, crear/invitar solamente usuarios autorizados y configurar recuperación de contraseñas con los mecanismos de Supabase. El acceso efectivo se verifica con el correo confirmado y los permisos internos restaurados. No se crean usuarios automáticamente.
4. Configurar los parámetros privados en Secrets del Worker, no en GitHub ni en archivos de código:
   - SUPABASE_URL (API del proyecto)
   - SUPABASE_PUBLISHABLE_KEY (clave de cliente para verificar identidad)
   - SUPABASE_SERVICE_ROLE_KEY (clave de servicio JWT, solo servidor)
   - RENARA_ADMIN_EMAIL (correo de administrador autorizado)
5. No permitir registros reales hasta configurar y verificar los controles de autenticación y roles.

## Alojamiento
Conectar el repositorio con un Worker independiente en la cuenta autorizada de Cloudflare. Establecer comando de build `npm run build` y deploy `npx wrangler deploy`; usar un Worker exclusivo de pruebas con un nombre distinto de producción. Configurar todos los secretos mediante Cloudflare, no como variables públicas de frontend. El directorio de assets es `dist/client`, con el Worker ejecutándose primero para comprobar identidad. Si falta un secreto o la restauración de datos, el acceso debe fallar de forma segura.

## Restauración de producción — pendiente
No hay una exportación completa de la base D1 ni de los objetos R2 disponibles. Las migraciones SQL incluidas solo crean el esquema y el bucket, no sustituyen ningún respaldo. La copia exacta V69 y sus fuentes históricas se conservan fuera de este repositorio, cifradas.
- Recuperar la fila original de D1 con id, rev y body íntegros, y todos los documentos de R2, preservando sus claves y sus hashes.
- Hacer un respaldo inmutable de los datos originales antes de adaptar una copia.
- Recuperar las configuraciones históricas que estaban en el código privado: catálogo, participantes, programación habitual, equivalencias de personal, fechas importantes, recibo original e historial. En la copia adaptada, añadirlas como configuración privada en renaraPrivate (contributors, catalog, legacyPocketOwner, defaultDayRoster, rosterAliases y legacyOriginalFolio), y conservar los eventos existentes. El origen exacto es el respaldo privado V69; no inferir ni crear entradas nuevas.
- Importar archive.json y el PDF histórico a las rutas privadas legacy/archive.json y legacy/original.pdf del bucket, junto con los objetos R2. No usar la plantilla antigua del recibo como imagen pública. Esta versión incorpora una plantilla vacía genérica.
- Revisar las correcciones históricas específicas de V69 en la copia privada y contrastarlas con los registros existentes. No se ejecutan automáticamente al acceder. Nunca aplicar ajustes que creen pagos duplicados.
- Verificar saldos, conteos, identificadores, hashes, permisos y acceso real de cada colaborador antes del corte.

No modificar el sitio original, sus datos ni su dominio hasta aprobar y verificar una réplica íntegra.
