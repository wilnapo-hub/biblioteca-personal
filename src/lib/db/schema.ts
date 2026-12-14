// Esquema de la base de datos (SQLite). Versión 1.
// Todas las tablas: id UUID (texto), creado/modificado (ISO 8601) y borrado lógico.
// La documentación de cada tabla está en docs/modelo-datos.md.

export const SCHEMA_VERSION = 1;

const comunes = `
  id TEXT PRIMARY KEY,
  creado TEXT NOT NULL,
  modificado TEXT NOT NULL,
  borrado INTEGER NOT NULL DEFAULT 0`;

export const SCHEMA_V1 = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS obra (${comunes},
  titulo TEXT NOT NULL,
  titulo_original TEXT,
  idioma_original TEXT,
  resumen TEXT,
  genero TEXT
);

CREATE TABLE IF NOT EXISTS editorial (${comunes},
  nombre TEXT NOT NULL,
  nombre_norm TEXT NOT NULL,
  lugar TEXT,
  notas TEXT
);
CREATE INDEX IF NOT EXISTS ix_editorial_norm ON editorial(nombre_norm);

CREATE TABLE IF NOT EXISTS edicion (${comunes},
  obra_id TEXT NOT NULL REFERENCES obra(id),
  editorial_id TEXT REFERENCES editorial(id),
  isbn10 TEXT,
  isbn13 TEXT,
  titulo TEXT NOT NULL,
  subtitulo TEXT,
  numero_edicion TEXT,
  anio_publicacion INTEGER,
  anio_edicion INTEGER,
  lugar_publicacion TEXT,
  pais TEXT,
  idioma TEXT,
  paginas INTEGER,
  formato TEXT,
  encuadernacion TEXT,
  cdu TEXT,
  dewey TEXT,
  codigo_propio TEXT,
  sinopsis TEXT,
  indice TEXT,
  observaciones TEXT,
  pendiente_completar INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_edicion_isbn13 ON edicion(isbn13) WHERE isbn13 IS NOT NULL AND borrado = 0;
CREATE INDEX IF NOT EXISTS ix_edicion_obra ON edicion(obra_id);

CREATE TABLE IF NOT EXISTS ubicacion (${comunes},
  nombre TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('biblioteca','estanteria','modulo','balda','caja','otra')),
  padre_id TEXT REFERENCES ubicacion(id),
  notas TEXT
);

CREATE TABLE IF NOT EXISTS ejemplar (${comunes},
  edicion_id TEXT NOT NULL REFERENCES edicion(id),
  ubicacion_id TEXT REFERENCES ubicacion(id),
  codigo_barras TEXT,
  ubicacion_detalle TEXT,
  conservacion TEXT,
  disponibilidad TEXT NOT NULL DEFAULT 'disponible'
    CHECK (disponibilidad IN ('disponible','prestado','extraviado','danado','baja')),
  notas_privadas TEXT
);
CREATE INDEX IF NOT EXISTS ix_ejemplar_edicion ON ejemplar(edicion_id);

CREATE TABLE IF NOT EXISTS persona (${comunes},
  nombre TEXT NOT NULL,           -- forma de catálogo: "Apellidos, Nombre"
  nombre_norm TEXT NOT NULL,
  variantes TEXT,
  fechas TEXT,
  notas TEXT
);
CREATE INDEX IF NOT EXISTS ix_persona_norm ON persona(nombre_norm);

-- Función: autor, coautor, director, coordinador, editor, traductor, ilustrador, prologuista, otro
CREATE TABLE IF NOT EXISTS responsabilidad (${comunes},
  persona_id TEXT NOT NULL REFERENCES persona(id),
  obra_id TEXT REFERENCES obra(id),
  edicion_id TEXT REFERENCES edicion(id),
  funcion TEXT NOT NULL CHECK (funcion IN ('autor','coautor','director','coordinador','editor','traductor','ilustrador','prologuista','otro')),
  orden INTEGER NOT NULL DEFAULT 0,
  CHECK (obra_id IS NOT NULL OR edicion_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ix_resp_persona ON responsabilidad(persona_id);
CREATE INDEX IF NOT EXISTS ix_resp_obra ON responsabilidad(obra_id);
CREATE INDEX IF NOT EXISTS ix_resp_edicion ON responsabilidad(edicion_id);

CREATE TABLE IF NOT EXISTS coleccion (${comunes},
  titulo TEXT NOT NULL,
  titulo_norm TEXT NOT NULL,
  serie TEXT,
  editorial_id TEXT REFERENCES editorial(id)
);

CREATE TABLE IF NOT EXISTS edicion_coleccion (
  edicion_id TEXT NOT NULL REFERENCES edicion(id),
  coleccion_id TEXT NOT NULL REFERENCES coleccion(id),
  numero TEXT,
  volumen TEXT,
  PRIMARY KEY (edicion_id, coleccion_id)
);

-- Árbol de clasificación: area > ciencia > materia > tema > subtema
CREATE TABLE IF NOT EXISTS materia (${comunes},
  nombre TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('area','ciencia','materia','tema','subtema')),
  padre_id TEXT REFERENCES materia(id),
  cdu TEXT,
  orden INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS obra_materia (
  obra_id TEXT NOT NULL REFERENCES obra(id),
  materia_id TEXT NOT NULL REFERENCES materia(id),
  principal INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (obra_id, materia_id)
);

CREATE TABLE IF NOT EXISTS termino (${comunes},
  texto TEXT NOT NULL,
  texto_norm TEXT NOT NULL,
  clase TEXT NOT NULL CHECK (clase IN ('palabra_clave','etiqueta'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_termino ON termino(clase, texto_norm) WHERE borrado = 0;

CREATE TABLE IF NOT EXISTS obra_termino (
  obra_id TEXT NOT NULL REFERENCES obra(id),
  termino_id TEXT NOT NULL REFERENCES termino(id),
  PRIMARY KEY (obra_id, termino_id)
);

CREATE TABLE IF NOT EXISTS periodo (${comunes},
  nombre TEXT NOT NULL,
  desde INTEGER,
  hasta INTEGER
);
CREATE TABLE IF NOT EXISTS obra_periodo (
  obra_id TEXT NOT NULL REFERENCES obra(id),
  periodo_id TEXT NOT NULL REFERENCES periodo(id),
  PRIMARY KEY (obra_id, periodo_id)
);

CREATE TABLE IF NOT EXISTS prestatario (${comunes},
  nombre TEXT NOT NULL,
  telefono TEXT,
  correo TEXT,
  notas TEXT
);

CREATE TABLE IF NOT EXISTS prestamo (${comunes},
  ejemplar_id TEXT NOT NULL REFERENCES ejemplar(id),
  prestatario_id TEXT NOT NULL REFERENCES prestatario(id),
  fecha_prestamo TEXT NOT NULL,
  fecha_prevista TEXT,
  fecha_devolucion TEXT,
  estado TEXT NOT NULL DEFAULT 'prestado'
    CHECK (estado IN ('prestado','devuelto','extraviado','danado')),
  observaciones TEXT
);
-- Un ejemplar no puede tener dos préstamos abiertos a la vez.
CREATE UNIQUE INDEX IF NOT EXISTS ux_prestamo_abierto ON prestamo(ejemplar_id)
  WHERE estado = 'prestado' AND borrado = 0;

CREATE TABLE IF NOT EXISTS adquisicion (${comunes},
  ejemplar_id TEXT NOT NULL REFERENCES ejemplar(id),
  fecha TEXT,
  procedencia TEXT,
  precio REAL,
  moneda TEXT DEFAULT 'EUR',
  notas TEXT
);

CREATE TABLE IF NOT EXISTS lectura (${comunes},
  obra_id TEXT NOT NULL UNIQUE REFERENCES obra(id),
  estado TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente','leyendo','leido','abandonado','consulta')),
  fecha_inicio TEXT,
  fecha_fin TEXT,
  valoracion INTEGER CHECK (valoracion BETWEEN 1 AND 5),
  resena TEXT,
  favorito INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS deseo (${comunes},
  tipo TEXT NOT NULL CHECK (tipo IN ('adquirir','recomendada')),
  titulo TEXT NOT NULL,
  autor TEXT,
  isbn13 TEXT,
  edicion_id TEXT REFERENCES edicion(id),
  notas TEXT
);

-- Metadatos de archivos; el contenido binario se guarda aparte (almacén "archivos").
CREATE TABLE IF NOT EXISTS archivo (${comunes},
  edicion_id TEXT REFERENCES edicion(id),
  ejemplar_id TEXT REFERENCES ejemplar(id),
  clase TEXT NOT NULL CHECK (clase IN ('portada','contraportada','documento')),
  nombre TEXT,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL
);

-- Procedencia de cada dato importado
CREATE TABLE IF NOT EXISTS fuente_dato (
  id TEXT PRIMARY KEY,
  edicion_id TEXT NOT NULL REFERENCES edicion(id),
  campo TEXT NOT NULL,
  fuente TEXT NOT NULL,
  consultado TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS historial (
  id TEXT PRIMARY KEY,
  tabla TEXT NOT NULL,
  registro_id TEXT NOT NULL,
  campo TEXT NOT NULL,
  antes TEXT,
  despues TEXT,
  fecha TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_historial_reg ON historial(tabla, registro_id);

CREATE TABLE IF NOT EXISTS configuracion (
  clave TEXT PRIMARY KEY,
  valor TEXT
);

CREATE TABLE IF NOT EXISTS copia_seguridad (
  id TEXT PRIMARY KEY,
  fecha TEXT NOT NULL,
  tipo TEXT NOT NULL,
  detalle TEXT
);
`;
