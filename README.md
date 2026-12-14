# Biblioteca Personal

Aplicación para catalogar y gestionar una biblioteca particular. Funciona **sin conexión**, guarda todo **en el propio dispositivo** y no necesita servidores ni suscripciones.

- **Móvil y tableta (iPhone, iPad, Android):** aplicación instalable desde el navegador (PWA).
- **Windows y macOS:** programa instalado (Tauri). **Android:** APK (Capacitor). Instaladores en Releases; ver docs/INSTALACION.md.
- **Datos:** SQLite, un formato abierto y documentado. Exportable en cualquier momento.

Diseño técnico completo: documento de la Fase 1 (arquitectura, modelo de datos, navegación).

## Estado

| Fase | Contenido | Estado |
| --- | --- | --- |
| 1 | Análisis y arquitectura | Terminada |
| 2 | Base de datos y catalogación | Terminada (0.2) |
| 3 | Préstamos, consulta avanzada, importación CSV, sincronización con Google Drive | **En curso (0.3)** · faltan estadísticas, Excel y PDF |
| 4 | Diseño final e instaladores de escritorio | Pendiente |
| 5 | Pruebas y entrega | Pendiente |

### Lo que ya funciona (Fase 2)

- Alta de libros por **escáner de código de barras** (cámara), **ISBN escrito**, **búsqueda por título, autor o editorial**, o **a mano** sin ISBN.
- Consulta de metadatos en **Open Library** y **Google Books**, con las discrepancias entre fuentes a la vista. Nada se rellena por suposición; sin conexión, la ficha se guarda y queda «pendiente de completar».
- Validación del ISBN (dígito de control) y conversión ISBN-10 ↔ ISBN-13.
- Distinción **obra / edición / ejemplar**: varios ejemplares por edición, con ubicación, conservación y adquisición.
- Registro único de **autores y colaboradores** (con función: autor, traductor, prologuista…), **editoriales** y **colecciones**, con unión de duplicados.
- **Clasificación jerárquica editable** (área › ciencia › materia › tema › subtema) sembrada con 26 grandes áreas y su clase CDU; varias materias por libro.
- **Ubicaciones jerárquicas** (biblioteca › estantería › módulo › balda › caja).
- Detección de **ISBN duplicado** y de **posibles duplicados por título y autor**.
- Portada y contraportada (desde la fuente o con foto), documentos PDF adjuntos, palabras clave, etiquetas.
- **Historial de modificaciones** de cada ficha.
- Búsqueda rápida en todos los campos, vista en tabla o en tarjetas, modo claro y oscuro.
- **Importación desde CSV** (Excel, LibreOffice, Google Sheets u otros programas): reconoce las columnas, admite UTF-8 y Windows-1252, separador automático, vista previa, control de duplicados e informe. Plantilla descargable.
- **Exportación del catálogo a CSV** con las mismas columnas (el archivo puede volver a importarse).
- **Completar datos automáticamente** por ISBN (también tras importar una lista): solo rellena campos vacíos y descarga portadas; cada dato queda anotado con su fuente.
- **Consulta avanzada** con filtros combinados (autor, editorial, colección, materia con sus subramas, ubicación, idioma, años, lectura, préstamo, palabras clave) y exportación de resultados.
- **Préstamos:** registro, devoluciones (en buen estado, dañado, extraviado), un ejemplar prestado no puede volver a prestarse sin devolución, alertas de vencidos, historial por persona y por libro, justificante imprimible.
- **Mi lectura:** estado, valoración, favorito y reseña personal.
- **Sincronización con Google Drive** (opcional), cifrada con AES-256 y sin servidor propio: ver docs/GOOGLE-DRIVE.md.
- Copia y restauración de la base de datos en un archivo `.sqlite` (sin imágenes; la copia completa cifrada llega en la Fase 3).

## Desarrollo

```bash
npm install
npm run dev      # servidor de desarrollo
npm test         # pruebas automáticas
npm run build    # compilación para producción (carpeta dist/)
```

Estructura:

```
src/lib/db/        esquema SQLite, apertura, migraciones y almacenamiento en el dispositivo
src/lib/domain/    reglas puras: ISBN, normalización de textos, clasificación inicial
src/lib/repo/      operaciones sobre los datos (fichas, registros, archivos)
src/lib/metadata/  consulta a Open Library y Google Books
src/components/    pantallas (Svelte)
tests/             pruebas automáticas (Vitest)
docs/              documentación
```
