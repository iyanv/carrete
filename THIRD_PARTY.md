# Créditos y licencias de terceros

## Tablas de color y datos de películas — M-Film for Sony (HNGSeries)

Origen: https://github.com/HNGSeries/mfilm-sony-film-simulation (commit `3340a0b7a328d15630ead078f627c1978888f0f3`).

De ese proyecto se han tomado **datos**, no código:

- Datos de 7 películas del catálogo de 79 (clave, ISO, proceso, grupo) — `FilmCatalog.java`. Los textos en español son propios.
- Parámetros por película (exposición del escáner, halación, grano, monocromo) — `FilmLook.java`. M-Film indica que son números propios de M-Film.
- Tablas de color `public/luts/<clave>.lutz` (33×33×33, RGB 8 bits) — `app/assets/looks/*.lut`.

### Licencia de las tablas: CC BY-SA 4.0

Las tablas están bajo Creative Commons Atribución-CompartirIgual 4.0 Internacional (https://creativecommons.org/licenses/by-sa/4.0/), no bajo la GPL-3.0 del código de M-Film. Según `TABLES.txt` de M-Film:

| Origen | Tablas | Autoría |
|---|---|---|
| `lut` | 2 (Color 800, D3200) | Adaptadas de tablas de emulación de película de **Pat David** (https://patdavid.net), CC BY-SA 4.0. |
| `spektrafilm` | 3 (Gold 200, Portra 160, Ultra 400) | Derivadas de **spektrafilm** de **Andrea Volpato** (https://github.com/andreavolpato/spektrafilm), CC BY-SA 4.0; renderizadas y modificadas por M-Film (ver `public/luts/SPEKTRAFILM_CHANGELOG.txt`). |
| `look` | 2 (800T, TX 400) | Propias de M-Film (modelo de película de M-Film). |

**Adaptación para Carrete:** a cada tabla se le ha quitado la cabecera de 8 bytes (`FOL1` + hash) y se ha comprimido con gzip (`scripts/py/build_films.py`). Los valores de color no se han modificado. Las tablas de Carrete se distribuyen bajo la misma licencia CC BY-SA 4.0. Son *looks*, no mediciones de las películas reales.

Se incluyen sin modificar `public/luts/SPEKTRAFILM_LICENSE.txt` (texto legal completo de CC BY-SA 4.0 y preámbulo), `SPEKTRAFILM_CHANGELOG.txt` y `TABLES.txt`. La app los enlaza en «Créditos y licencias».

### Código de M-Film: GPL-3.0

El código de M-Film es GPL-3.0. **Carrete no incluye ni traduce ese código.** El revelado (`src/mfilm.ts`, `src/develop.ts`) es una implementación propia a partir de la descripción del proceso (linealización del JPEG, código Cineon de entrada de la tabla, resplandor, grano según tono). Los números de `FilmLook.java` se usan como datos de parámetros.

## Tipografías (SIL Open Font License 1.1)

Barlow, Barlow Condensed y Courier Prime, empaquetadas con `@fontsource/*`.

## Nombres de película

Se usan de forma descriptiva, sin logotipos ni marcas de fabricante en la interfaz. Carrete no está afiliada ni respaldada por Kodak, Fujifilm, Ilford, Agfa, CineStill, Lomography, Rollei u otros.
