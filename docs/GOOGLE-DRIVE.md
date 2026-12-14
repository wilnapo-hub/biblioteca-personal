# Configurar la sincronización con Google Drive

Se hace **una sola vez** y lleva unos 10 minutos. Sirve para que la app pueda guardar tu biblioteca, cifrada,
en una carpeta privada de tu Google Drive. No cuesta nada.

## 1. Crear el proyecto

1. Entra en https://console.cloud.google.com con tu cuenta (wilnapo@gmail.com).
2. Arriba, junto al logotipo, pulsa el selector de proyectos → **Proyecto nuevo**. Nombre: `Biblioteca Personal` → **Crear**.
3. Asegúrate de que ese proyecto queda seleccionado arriba.

## 2. Activar la API de Google Drive

1. Menú ☰ → **APIs y servicios → Biblioteca**.
2. Busca **Google Drive API**, ábrela y pulsa **Habilitar**.

## 3. Pantalla de consentimiento

1. Menú ☰ → **APIs y servicios → Pantalla de consentimiento de OAuth** (en algunas versiones: **Google Auth Platform → Marca**).
2. Tipo de usuario: **Externo** → Crear.
3. Nombre de la aplicación: `Biblioteca Personal`. Correo de asistencia y de contacto: el tuyo. Guarda.
4. En **Acceso a los datos** (o **Permisos**), añade el permiso `.../auth/drive.appdata` («Ver y gestionar su propia información de configuración en Google Drive»).
5. En **Público** (o **Usuarios de prueba**), añade tu correo `wilnapo@gmail.com` como usuario de prueba. Deja la app en modo **Prueba**: es lo adecuado para uso personal.

## 4. Crear el identificador de cliente

1. Menú ☰ → **APIs y servicios → Credenciales** (o **Google Auth Platform → Clientes**) → **Crear credenciales → ID de cliente de OAuth**.
2. Tipo de aplicación: **Aplicación web**. Nombre: `Biblioteca Personal`.
3. **Orígenes de JavaScript autorizados:** `https://wilnapo-hub.github.io`
4. **URI de redireccionamiento autorizados:** `https://wilnapo-hub.github.io/biblioteca-personal/`
5. **Crear**. Copia el **ID de cliente** (termina en `.apps.googleusercontent.com`). No hace falta el «secreto».

## 5. Conectar la app

1. Abre la app → **Datos → Sincronización con Google Drive**.
2. Pega el ID de cliente y pulsa **Conectar con Google Drive**.
3. Google avisará de que la app «no está verificada»: es normal en una app personal. Pulsa **Continuar** y autoriza.
4. Elige tu **contraseña de sincronización** (apúntala).
5. En cada uno de los demás dispositivos: abre la app, pega el mismo ID de cliente, conecta y escribe la misma contraseña.

Si el identificador se guarda en el código de la app (archivo `src/lib/sync/config.ts`), ya no hay que pegarlo en cada dispositivo.

## Qué se guarda y dónde

- En la carpeta oculta de la app en tu Drive (no aparece en «Mi unidad»): `biblioteca.enc` (la base de datos) y un archivo `archivo-….enc` por cada portada o documento.
- Todo va cifrado con AES-256 usando tu contraseña de sincronización. Google no puede leerlo.
- La app solo tiene permiso sobre esa carpeta: no puede ver ni tocar el resto de tu Drive.
- Para borrar la copia de Drive: drive.google.com → ⚙ Configuración → **Gestionar aplicaciones** → Biblioteca Personal → **Eliminar datos ocultos de la aplicación**.

## Limitaciones

- Funciona en la versión web instalada (iPhone, iPad, Android, Windows y Mac desde el navegador). Google no permite iniciar sesión desde los programas instalados con archivo (.exe, .dmg, .apk).
- Al abrir la app, si la sesión de Google ha caducado (dura una hora), la app la renueva sola pasando un momento por Google. Si Google pide confirmar, aparecerá un aviso con el botón **Conectar**.
