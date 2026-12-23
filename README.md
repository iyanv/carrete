![Carrete: carretes de película Gold 200, Portra 160, Ultra 400, 800T y TX 400 con el lema «Dispara ahora. Mira después.»](docs/assets/carrete-hero.jpg)

# Carrete

**Dispara ahora. Mira después.**

### 👉 [carrete.iyanvigil.es](https://carrete.iyanvigil.es)

## Qué es

Carrete es una web app de cámara analógica para el móvil. Eliges un carrete, disparas sin ver las fotos y, pasadas unas horas, las revelas y descubres qué ha salido. Como con una cámara de carrete de verdad, pero en el bolsillo.

Nació como un experimento personal: me gustaba la idea de recuperar la espera y la sorpresa que se pierden cuando ves la foto al instante.

## Cómo funciona

1. **Estantería.** Eliges entre ocho películas, cada una con su carácter: Gold 200, Portra 160, Ultra 400, Color 800, 800T, TX 400, D3200 y Caducado 200.
2. **Carga.** Decides cuántas fotos tiene el carrete (12, 24 o 36) y cuánto tardará en revelarse: de inmediato, 1 hora, 24 horas o 3 días.
3. **Disparo a ciegas.** La cámara no te enseña lo que has hecho. Solo hay un contador que baja. Tienes cuadrícula de tercios y flash (con la linterna, donde el navegador lo permite), sin zoom. Como en un carrete, una foto hecha con el móvil tumbado sale girada 90°.
4. **Laboratorio.** Cuando acaba el tiempo, entregas el carrete y lo ves revelarse foto a foto.
5. **Hoja de contactos.** Un carrete revelado se puede ver como una tira de negativos, con todas las fotos juntas.
6. **Exportación.** Guardas las fotos o la hoja de contactos como JPEG: con Compartir o con Descargar, según lo que permita tu navegador.

## Películas y tecnología

- **Vite + TypeScript**, sin framework de interfaz.
- **WebGL2** para el revelado (color, grano, halación, viñeta), con reserva en Canvas 2D si no hay WebGL.
- **IndexedDB** para guardar carretes y fotos, y un **service worker** para que funcione sin conexión.
- **Todo local**: las fotos nunca salen del dispositivo. No hay cuentas, ni servidor para las fotos, ni analíticas.
- El color de siete de las películas viene de tablas 3D (LUT) del proyecto M-Film; Caducado 200 usa una receta propia con fugas de luz.

## Instalar como app

Instalada, el navegador conserva mejor tus fotos. Abre [carrete.iyanvigil.es](https://carrete.iyanvigil.es):

- **iPhone / iPad:** hazlo desde **Safari**. Toca Compartir y luego «Añadir a pantalla de inicio». Desde otros navegadores de iOS la instalación completa no está disponible.
- **Android con Chrome:** toca «Instalar Carrete» si aparece. Si no, menú ⋮ → «Instalar aplicación» o «Añadir a pantalla de inicio».
- **Otros navegadores de Android:** Samsung Internet, menú ≡ → «Añadir página a» → «Pantalla de inicio». Firefox, menú ⋮ → «Instalar».
- **Escritorio:** funciona para probarla, pero está pensada para el móvil.

Si abres el enlace desde el navegador integrado de otra app (Instagram, X, etc.), ábrelo antes en Safari o Chrome: la cámara no es fiable allí.

## Desarrollo local

Necesitas Node.js y npm.

```bash
npm install        # dependencias
npm run dev        # servidor de desarrollo (Vite, accesible en la red local)
npm test           # tests (Vitest)
npm run build      # comprobación de tipos + build de producción en dist/
npm run preview    # sirve el build de producción
```

La cámara en el móvil necesita HTTPS (o `localhost`).

## Créditos y licencias

Las tablas de color de las películas son una adaptación de trabajo ajeno y se distribuyen bajo **[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)**, con atribución a:

- **[M-Film / HNGSeries](https://github.com/HNGSeries/mfilm-sony-film-simulation)**: catálogo, parámetros y tablas.
- **[Pat David](https://patdavid.net)**: tablas de emulación de película.
- **[spektrafilm](https://github.com/andreavolpato/spektrafilm)** (Andrea Volpato): tablas derivadas.

Los detalles, qué viene de dónde y los cambios hechos para Carrete están en [THIRD_PARTY.md](THIRD_PARTY.md). Los textos legales están en [`public/luts/`](public/luts). Las tipografías (Barlow, Courier Prime) usan SIL OFL 1.1. Los nombres de película se usan de forma descriptiva; Carrete no está afiliada a ningún fabricante.

El código de Carrete **no tiene licencia todavía**.

## Autor

**Iyán Vigil**

[Web](https://iyanvigil.es) · [X](https://x.com/unmajete) · [Instagram](https://www.instagram.com/vgsc94/) · [LinkedIn](https://www.linkedin.com/in/iyanvigil/) · [Substack](https://iyanvigil.substack.com/)
