# MEMORIA DEL PROYECTO — Black Dragon FM

> **Propósito de este archivo:** Registrar el historial completo, las decisiones de arquitectura, los contratos de datos, las restricciones de seguridad y el estado actual del entorno para que cualquier agente o desarrollador que retome el proyecto pueda continuar sin perder contexto ni romper invariantes.

---

## 1. Resumen ejecutivo

- **Proyecto:** Black Dragon FM *(anteriormente Nexo FM)* — Reproductor de radio online minimalista, ultrarrápido y privado.
- **Enfoque inicial:** Emisoras verificadas de **Colombia / Medellín** (`countrycode=CO`) con conmutador a modo **Global**.
- **Principio rector:** Cero anuncios visuales, cero pop-ups, cero rastreadores externos y cero peticiones a dominios de terceros para imágenes/favicons.
- **Repositorio remoto:** `https://github.com/Eccy405/Radio.git`
- **Configuración Git local:**
  - Rama principal: `main`
  - `user.name`: `Eccy405`
  - `user.email`: `estebancyepes.405@gmail.com`
  - **Estado del push / regla de flujo:** Rama `main` vinculada con `origin/main` en GitHub. **Instrucción del usuario:** ejecutar `git push origin main` automáticamente tras cada commit verificado.

---

## 2. Bitácora cronológica del proceso

1. **Inspección inicial del workspace (`c:\Radio`):**
   - Directorio inicialmente vacío.
   - Entorno detectado: Windows, PowerShell, Node.js `v24.19.0`, npm `11.17.0`, Git `2.55.0`.
2. **Inicialización de Git y proyecto base:**
   - `git init -b main` + configuración de usuario local (`Eccy405`, `estebancyepes.405@gmail.com`) y remoto `origin`.
   - Configuración de Vite + React 19 + TypeScript + Tailwind CSS v4 (`@tailwindcss/vite`) + Lucide React.
3. **Capa de tipos y servicio Radio Browser API (`src/types/radio.ts`, `src/services/radioBrowser.ts`):**
   - Implementado failover automático entre 3 nodos explícitos:
     - `https://de1.api.radio-browser.info/json`
     - `https://at1.api.radio-browser.info/json`
     - `https://nl1.api.radio-browser.info/json`
   - Se recuerda el último nodo saludable en memoria para acelerar consultas consecutivas.
   - Parámetros forzados en toda consulta a `/stations/search`: `lastcheckok=1`, `hidebroken=true`, `order=clickcount`, `reverse=true`, `limit=60`.
   - Sanitización estricta en cliente: `url_resolved` debe iniciar en `https://`, `ssl_error === 0`, y no terminar en `.m3u`, `.m3u8` o `.pls`.
   - `favicon` se omite deliberadamente del tipo `RadioStation` para hacer imposible renderizar favicons externos.
4. **Motor de audio, estática FM y visualizador (`src/hooks/useRadioPlayer.ts`, `src/utils/radioStatic.ts`, `src/components/AudioVisualizer.tsx`):**
   - Se resolvió el problema clásico de Web Audio API + CORS usando **dos elementos `<audio>`**:
     - `plainAudioRef`: sin atributo `crossOrigin` y **nunca** conectado a `createMediaElementSource` (garantiza que los streams sin cabeceras CORS siempre suenen y no sean silenciados por el navegador).
     - `corsAudioRef`: con `crossOrigin="anonymous"` conectado a `AnalyserNode` para FFT real.
   - Al sintonizar una emisora, `probeCorsSupport()` hace un sondeo `fetch(..., { mode: 'cors' })` con límite de `450ms` y aborta inmediatamente al recibir cabeceras:
     - Si hay CORS -> reproduce en `corsAudioRef` (`visualizerMode = 'realtime'`). Si falla al reproducir, hace fallback inmediato a `plainAudioRef`.
     - Si no hay CORS o vence el sondeo -> reproduce en `plainAudioRef` (`visualizerMode = 'reactive'`).
   - Implementado *timeout* estricto de **8 segundos** en estado `connecting`.
   - Implementado efecto de estática FM sintética (`playTuningStatic`) con `AudioBuffer` de ruido blanco + filtro pasabanda (`1750 Hz`, `Q = 1.15`).
   - Integrado `navigator.mediaSession` con metadatos de texto plano y acciones (`play`, `pause`, `stop`, `previoustrack`, `nexttrack`), sin `artwork` externo.
5. **Persistencia y respaldo JSON (`src/hooks/useLocalStorage.ts`, `src/utils/favoritesSchema.ts`):**
   - Claves vigentes en `localStorage` (con migración silenciosa automática desde `nexo-fm:*` en `src/utils/storageMigration.ts`):
     - `black-dragon-fm:favorites` (`RadioStation[]`)
     - `black-dragon-fm:recent` (`RadioStation[]`, máximo 20)
     - `black-dragon-fm:last-station` (`RadioStation`, restaurada en estado `'paused'` sin autoplay)
     - `black-dragon-fm:volume` (`number` entre `0` y `1`)
     - `black-dragon-fm:static-sfx` (`'true' | 'false'`)
     - `black-dragon-fm:mono` (`'true' | 'false'`, por defecto `'false'`)
     - `black-dragon-fm:quick-dial` (`QuickDialSlots`, arreglo de 5 posiciones `RadioStation | null`)
     - `bdfm_catalog_v1_<SCOPE>` (caché persistente stale-while-revalidate por país/Global con timestamp `updatedAt`)
   - Exportación/importación `.json` (`black-dragon-fm-favorites.json`) con esquema `{ app: 'black-dragon-fm', version: 1, exportedAt, favorites }` (retrocompatible al importar con `app: 'nexo-fm'`) y validación estricta de cada registro (revalida HTTPS y bloquea `.m3u`/`.pls`).
6. **Interfaz nocturna y orquestación (`src/App.tsx`, `src/components/*`, `src/index.css`):**
   - Estética oscura (`#09090b` / `#121216`) con acentos neón cian/fucsia.
   - `StationBadge.tsx` genera avatares deterministas con hash FNV-1a (detecta frecuencias FM como `99.9` en el nombre o usa iniciales).
   - Atajos globales (`Espacio`, `ArrowLeft`, `ArrowRight`, `M`) que se desactivan cuando el foco está en `INPUT`, `TEXTAREA`, `SELECT` o `contentEditable`.
7. **Verificación inicial y hallazgos (v1.0):**
   - `npm run typecheck` (`tsc -b --noEmit`) **pasó con 0 errores**.
   - Se detectó y corrigió que `tailwindcss` y `@tailwindcss/vite` figuraban como `extraneous` en `node_modules` sin estar declarados en `package.json`; se agregaron explícitamente a `devDependencies`.
   - Se detectó bloqueo de Windows App Control (WDAC) sobre `rollup.win32-x64-msvc.node`.
8. **Resolución de Rollup en Windows y mejoras v1.1:**
   - Se verificó `rollup@4.69.3` (con `vite@6.4.6`) en `package-lock.json` y se configuró `"overrides": { "rollup": "npm:@rollup/wasm-node@4.69.3" }` en `package.json`, alineando rangos de `devDependencies` con el lockfile.
   - Tras reinstalación limpia (`node_modules` + `package-lock.json`), tanto `npm run typecheck` como `npm run build` (`vite build`) compilaron con éxito en ~2.3s sin errores `ERR_DLOPEN_FAILED`.
   - **Selector rápido de país:** `RegionScope` ampliado a `'GLOBAL' | 'CO' | 'ES' | 'MX' | 'AR' | 'US' | 'JP'` en `src/types/radio.ts`, propagado en `src/services/radioBrowser.ts` y expuesto como `<select>` compacto en el explorador (`src/App.tsx`), manteniendo `CO` por defecto y sus filtros regionales.
   - **Sleep Timer (Temporizador de apagado):** creado hook modular `src/hooks/useSleepTimer.ts` (opciones `15`, `30`, `60` min y `Off`) con cuenta regresiva `MM:SS` en `src/components/PlayerConsole.tsx` que invoca `player.pause()` automáticamente al expirar.
   - **Recuperación de última emisora:** `src/hooks/useRadioPlayer.ts` guarda la última emisora en `localStorage` bajo `nexo-fm:last-station` y la restaura al recargar validando nuevamente `https://` y sanitización, cargándola en estado `'paused'` (sin autoplay invasivo).
9. **Pulido visual v1.1.1:**
   - En `src/components/StationCard.tsx`, el overlay de Play/Pause sobre `StationBadge` usa `bg-zinc-950/90 backdrop-blur-xs` para evitar solapamiento visual con la frecuencia FM.
   - En `src/App.tsx`, la barra lateral `FavoritesSidebar` pasa a `self-start lg:sticky lg:top-6` en escritorio manteniendo `pb-44 md:pb-32` en `<main>` para despejar `PlayerConsole`.
   - En `src/components/PlayerConsole.tsx`, el botón de estática FM incorpora microetiqueta visible (`FX` en móvil y `Dial FX` en escritorio).
10. **v1.2 — Fluidez, emisoras personalizadas, PWA ligera y blindaje CSP:**
    - **Paginación y caché en memoria (`src/services/radioBrowser.ts`, `src/App.tsx`):** agregado `offset` en `StationSearchFilters` y botón **"Cargar más emisoras"** (deduplicando por `id` y `streamUrl`). Implementado caché en memoria `Map` con TTL de **5 minutos** por `(scope, query, region, tag, offset)`.
    - **Emisora personalizada HTTPS (`src/utils/favoritesSchema.ts`, `src/components/FavoritesSidebar.tsx`):** añadido `createCustomStation()` reutilizando la validación estricta (`https://`, sin `.m3u`/`.pls`, texto plano) y formulario compacto en la barra lateral de Favoritos con etiqueta discreta `Manual` (`isCustom: true`).
    - **Visualizador en reposo (`src/components/AudioVisualizer.tsx`):** en estado `paused`/`idle` (y especialmente con emisora cargada) dibuja barras mínimas tenues con perfil suave y se redibuja ante `ResizeObserver`, evitando un recuadro vacío.
    - **Favicon SVG y PWA ligera (`public/favicon.svg`, `public/manifest.webmanifest`, `public/sw.js`, `index.html`, `src/main.tsx`, `src/vite-env.d.ts`):** ícono vectorial propio, manifiesto instalable y Service Worker minimalista (registrado solo en producción) que **nunca** intercepta ni cachea peticiones externas (ni streams de audio ni APIs de Radio Browser).
    - **Blindaje estático (`public/_headers` y `vercel.json`):** política `Content-Security-Policy` estricta (`img-src 'self' data: blob:; object-src 'none'; media-src https: blob:; connect-src 'self' https://*.api.radio-browser.info https:;`) más `X-Content-Type-Options`, `Referrer-Policy` y `Permissions-Policy`. `vercel.json` añade además rewrites SPA, caché inmutable para `/assets/*`, `no-cache` para `/sw.js` y `Content-Type` para `/manifest.webmanifest`. `"engines": { "node": ">=20.0.0" }` en `package.json`.
11. **Rebranding oficial a Black Dragon FM:**
    - Renombrado oficial en `package.json` (`black-dragon-fm`), `index.html`, `src/App.tsx`, `src/components/PlayerConsole.tsx`, `src/hooks/useRadioPlayer.ts` (`MediaSession`), `src/types/radio.ts`, `src/utils/favoritesSchema.ts` (`black-dragon-fm-favorites.json`, retrocompatible al importar con `nexo-fm`), `README.md` y `MEMORIA.md`.
    - Rediseño desde cero de `public/favicon.svg` (silueta estilizada de dragón oscuro + ondas FM neón) integrado también en el header como recurso local del mismo origen (`/favicon.svg`).
    - Actualizados `public/manifest.webmanifest` (`Black Dragon FM` / `Black Dragon`) y `public/sw.js` (`black-dragon-fm-static-v1`), manteniendo intacta la regla de nunca interceptar peticiones externas ni streams de audio.
    - Migración silenciosa de `localStorage` en `src/utils/storageMigration.ts` ejecutada en `src/main.tsx` antes del render inicial (`nexo-fm:*` -> `black-dragon-fm:*`) para conservar favoritos, emisoras personalizadas y preferencias.
12. **Emblema oficial transparente en PNG 512×512 (`public/black-dragon-icon.png`):**
    - Procesado localmente con `.NET System.Drawing` mediante flood-fill BFS desde los bordes (eliminando únicamente el fondo exterior sin afectar los negros internos del dragón), auto-crop ajustado y centrado en lienzo transparente `512x512` con ~4% de margen.
    - Eliminado el archivo anterior `public/black-dragon-icon.jpg.jpg` (y cualquier script temporal).
    - Actualizados `index.html` (`/black-dragon-icon.png?v=2` en `icon` y `apple-touch-icon`), `public/manifest.webmanifest` (`512x512`, `image/png`), `src/App.tsx` (logo del header `h-12 w-12 object-contain` sin caja oscura y con `drop-shadow` morado sutil) y `public/sw.js` (precaché de `/black-dragon-icon.png` en `black-dragon-fm-static-v3`).
13. **Soporte HLS (`hls.js`), filtrado de códecs `UNKNOWN` y protección contra falsos "En vivo":**
    - Instalado `hls.js` (JS puro, sin binarios nativos) y preservada la bandera `isHls?: boolean` en `src/types/radio.ts`, `src/services/radioBrowser.ts` y `src/utils/favoritesSchema.ts` (`raw.hls === 1` o URL `.m3u8`).
    - `sanitizeStation()` descarta emisoras con `codec` vacío o `UNKNOWN` salvo que sean streams HLS válidos (`isHls === true`, etiquetados como `HLS` si el códec venía vacío/`UNKNOWN`).
    - En `src/hooks/useRadioPlayer.ts`, cuando una emisora es HLS y el navegador no soporta `application/vnd.apple.mpegurl` nativamente, inicializa `Hls` con `{ enableWorker: false }` (compatible con la CSP de Vercel sin `worker-src blob:`), maneja errores fatales pasando a `error` y destruye la instancia al cambiar de emisora, pausar o desmontar.
    - Añadida verificación de reproducción real (`readyState >= 3` + avance de `currentTime` en los primeros 3.5 s mediante watchdog); si un stream se queda estancado sin decodificar audio, transiciona automáticamente a `error` con mensaje `"Stream sin audio o incompatible."`.
14. **Filtro de región/ciudad para todos los países (`COUNTRY_REGIONS`):**
    - Definidos `SpecificCountryCode` y `RegionOption` en `src/types/radio.ts`, y exportado `COUNTRY_REGIONS` en `src/services/radioBrowser.ts` con ciudades y alias normalizados (sin tildes ni mayúsculas) para `CO`, `ES`, `MX`, `AR`, `US` y `JP`.
    - `searchStations()` extiende las búsquedas por región, caché TTL de 5 min y paginación (`offset`) a cualquier país específico (`scope !== 'GLOBAL'`).
    - En `src/App.tsx`, la fila `REGIÓN:` se muestra dinámicamente para todo país seleccionado (oculta en `GLOBAL`) y resetea automáticamente la región a `Todas` al cambiar de país.
15. **Corrección de transición a `playing` en streams `AAC+` (`src/hooks/useRadioPlayer.ts`):**
    - Eliminada la exigencia de `readyState >= 3` (que bloqueaba streams `AAC+` en vivo que oscilan en `readyState === 2`).
    - `ontimeupdate` garantiza la transición de `connecting` a `playing` (y cancela el timeout de conexión) en cuanto `!audio.paused && audio.currentTime > startTime + 0.15`, y restaura `playing` automáticamente tras microcortes de `waiting`, manteniendo el watchdog anti-falsos "En vivo" basado en el avance real de `currentTime`.
16. **Nuevos filtros de género multi-tag (`Programas / Talk` y `Podcasts`):**
    - Añadida interfaz `GenreOption` en `src/types/radio.ts` y nuevos chips **Programas / Talk** (`programas`) y **Podcasts** (`podcasts`) en `src/App.tsx`.
    - En `src/services/radioBrowser.ts`, implementado soporte `MULTI_API_TAGS` y alias normalizados sin tildes en `TAG_SYNONYMS` (`talk`, `entretenimiento`, `entertainment`, `entrevistas`, `humor`, `comedy`, `cultura`, `debate`; `podcast`, `podcasts`, `spoken word`, `mystery`, `paranormal`, `storytelling`), combinando respuestas paralelas deduplicadas por `stationuuid` y manteniendo intactos caché TTL de 5 min, país, región y paginación (`offset`).
17. **Blindaje de despliegue en Vercel (`vercel.json` + `public/sw.js`):**
    - Ajustado el *rewrite* SPA en `vercel.json` a `/((?!assets/|.*\\..*).*)` -> `/index.html` para que `/assets/*` y archivos con extensión nunca reciban `text/html` (evitando errores de MIME en módulos JS antiguos) y añadido `Cache-Control: no-cache, no-store, must-revalidate` en `/` y `/index.html`.
    - Actualizado `public/sw.js` a `black-dragon-fm-static-v4` con estrategia Network-First (`cache: 'no-store'`) para navegación e `/index.html`, `skipWaiting()` + `clients.claim()` y limpieza de cachés obsoletos, manteniendo intacta la regla de nunca interceptar peticiones externas ni streams.
18. **Búsqueda inteligente (fuzzy + frecuencias), catálogo ampliado y UX móvil:**
    - Creado `src/utils/stationSearch.ts` con normalización sin tildes/puntuación/comas (`104,9` -> `104.9`), extracción de frecuencias FM/AM, distancia de Levenshtein acotada (1 error en 4–6 letras, 2 errores en 7+ letras) y ranking por relevancia (frecuencia/nombre exacto > prefijo > parcial > difusa > popularidad).
    - En `src/services/radioBrowser.ts`, ampliado el catálogo por país específico a `limit=300` (`COUNTRY_CATALOG_LIMIT`) cacheado en memoria durante 5 minutos (`countryCatalogCache`), combinando con búsqueda remota normalizada cuando es necesario y manteniendo sanitización estricta HTTPS.
    - En `src/App.tsx` y `src/components/PlayerConsole.tsx`: buscador `type="text"` sin doble `x`, sticky compacto arriba en móvil (`< md`), filtros `REGIÓN` / `GÉNERO` / país colapsables tras botón **"Filtros"** con badge contador que se pliega automáticamente al enfocar el buscador, y ocultamiento temporal de `PlayerConsole` en móvil cuando el buscador tiene foco o el teclado virtual reduce `visualViewport`.
19. **Sugerencia de búsqueda en todo el país en estado vacío:**
    - Añadido `countCountryWideMatches(scope, query)` en `src/services/radioBrowser.ts` sobre `countryCatalogCache` (0 llamadas extra a la API).
    - En `src/App.tsx`, cuando una búsqueda con filtro de región o género activo devuelve `0` emisoras, muestra el botón principal **"Buscar «[query]» en todo [País] (N)"** que limpia únicamente `region` y `tag` conservando el texto buscado, manteniendo **Ver todas** y **Buscar en Global** como acciones secundarias.
20. **Catálogo local curado de emisoras HTTPS (`src/data/curatedStations.ts`):**
    - Creado `CURATED_STATIONS: RadioStation[]` con soporte para emisoras verificadas ausentes en Radio Browser, iniciando con **Caracol Radio Medellín - 90.3 FM / 750 AM** (`curated-co-caracol-medellin`, `AAC+`, `32 kbps`, `isHls: false`).
    - `src/services/radioBrowser.ts` fusiona transparentemente las emisoras curadas por país (y en `GLOBAL`) antes de aplicar filtros de región, género y `rankStationsByQuery`, deduplicando por `id` y por `streamUrl` normalizada.
21. **Preparación móvil real y base lista para APK / TWA (`PWABuilder` / `Capacitor`):**
    - **`navigator.mediaSession` completo (`src/hooks/useRadioPlayer.ts`):** `metadata` actualizado con `title`, `artist` (`ciudad, país` o `Black Dragon FM`), `album` (`Black Dragon FM · En vivo`) y `artwork` exclusivamente con íconos PNG locales resueltos sobre `window.location.origin` (`192x192`, `maskable 512x512`, `512x512`), `playbackState` sincronizado y action handlers defensivos (`play`, `pause`, `stop`, `previoustrack`, `nexttrack`).
    - **Resiliencia en segundo plano y red móvil (`src/hooks/useRadioPlayer.ts`, `src/components/AudioVisualizer.tsx`):** `AudioVisualizer` detiene el bucle `requestAnimationFrame` cuando `document.visibilityState === 'hidden'` y lo reanuda al volver a `'visible'`. Los `<audio>` usan `playsInline`, en segundo plano (cambio de emisora por Bluetooth/pantalla bloqueada) se usa `plainAudioRef` sin `AudioContext`, al volver a primer plano se reanuda `AudioContext` si estaba suspendido, y ante cortes/cambios de red (`offline` → `online`) reconecta automáticamente hasta 2 veces antes de mostrar error definitivo.
    - **Pulido nativo y manifiesto TWA/APK (`index.html`, `src/index.css`, `src/App.tsx`, `src/components/PlayerConsole.tsx`, `public/manifest.webmanifest`, `public/sw.js`):** añadido `viewport-fit=cover`, safe-areas `env(safe-area-inset-top/bottom)`, `overscroll-behavior-y: contain`, `touch-action: manipulation` y `select-none` en consola; generados `public/black-dragon-icon-192.png` y `public/black-dragon-icon-maskable-512.png`; manifiesto completado (`id`, `orientation: "portrait-primary"`, íconos `any` y `maskable`) y Service Worker subido a `black-dragon-fm-static-v5`.
22. **Blindaje de canales Web Audio y modo Mono opcional (`src/hooks/useRadioPlayer.ts`, `src/components/PlayerConsole.tsx`, `src/App.tsx`):**
    - Configurado `channelInterpretation = 'speakers'` en `source`, `analyser`, `outputGainNode` y `audioContext.destination` (con `channelCount = Math.min(2, audioContext.destination.maxChannelCount)`).
    - Insertado `outputGainNode` (`GainNode` dedicado) entre `analyser` y `audioContext.destination` para controlar la mezcla estéreo/mono (`channelCount = 1`, `channelCountMode = 'explicit'` y compensación suave `1.1` en modo Mono; `channelCount = 2`, `channelCountMode = 'max'` y ganancia `1.0` en estéreo).
    - Expuestos `isMono` (persistido en `black-dragon-fm:mono`), `toggleMono()` y `canToggleMono` (`true` solo cuando el stream activo pasa por Web Audio / CORS), reaplicando el enrutamiento al cambiar de emisora y al reanudar tras `visibilitychange`.
    - Añadido botón compacto **`Mono`** junto a `Dial FX` en `PlayerConsole.tsx` (escritorio y móvil), atenuado/deshabilitado con tooltip explicativo cuando la emisora corre en fallback directo sin CORS.
23. **Mejoras de calidad de vida y rendimiento móvil previas a APK (`src/hooks/useRadioPlayer.ts`, `src/services/radioBrowser.ts`, `src/components/QuickDial.tsx`, `src/utils/favoritesSchema.ts`, `src/data/curatedStations.ts`, `src/App.tsx`):**
    - **Reconexión limpia al reanudar (`useRadioPlayer.ts`):** `pause()` detiene la carga del búfer en segundo plano (`destroyHls()` + `stopAudioElement()` sin perder `currentStation`); al reanudar (`togglePlayPause` o `MediaSession.play`), `tuneStation(..., { isResume: true })` fuerza una conexión fresca en vivo (`src` + `load()` o reinicio de `hls.js`), respetando el modo CORS vs. directo conocido (`preferredEngineRef`) y reaplicando `isMono` y volumen.
    - **Caché persistente stale-while-revalidate (`radioBrowser.ts`, `App.tsx`):** guardado compacto por país/Global bajo `bdfm_catalog_v1_<SCOPE>` con `try/catch` (protección contra `QuotaExceededError`). `getCachedStationsSnapshot()` muestra el catálogo fusionado con `CURATED_STATIONS` al instante sin pantalla de espera, y si supera el TTL de 5 minutos revalida en segundo plano sin interrumpir la reproducción.
    - **Dial rápido 1–5 (`QuickDial.tsx`, `App.tsx`, `favoritesSchema.ts`, `FavoritesSidebar.tsx`):** barra compacta de 5 memorias fijas (scroll horizontal en móvil, fila única en PC), sintonización inmediata, guardado de la emisora actual al tocar un espacio vacío, botón discreto `×`, atajos de teclado `1`–`5` en PC y persistencia en `black-dragon-fm:quick-dial` incluida de forma retrocompatible en Exportar/Importar JSON (`quickDial`).
    - **Respaldo de stream (`fallbackStreamUrl`) y plantilla curada (`types/radio.ts`, `curatedStations.ts`, `useRadioPlayer.ts`):** añadido `fallbackStreamUrl?: string` en `RadioStation`; si falla la URL principal, `useRadioPlayer.ts` intenta automáticamente una vez la URL de respaldo (validando `https://`) antes de mostrar error, manteniendo `Caracol Radio Medellín` activa junto con plantilla documentada en `curatedStations.ts`.

---

## 3. Contratos de datos vigentes (NO romper sin actualizar consumidores)

Definidos en `src/types/radio.ts`:

- **`RadioStation`:**
  - `id: string` (proveniente de `stationuuid`)
  - `name: string`
  - `streamUrl: string` (proveniente de `url_resolved`, siempre `https://`)
  - `fallbackStreamUrl?: string` (opcional, siempre `https://`, intento automático único si falla `streamUrl`)
  - `country: string`, `countryCode: string`, `state: string`
  - `tags: string[]` (máx. 6, minúsculas, sanitizadas)
  - `codec: string`, `bitrate: number`, `clicks: number`, `votes: number`, `language: string`, `isHls?: boolean`, `isCustom?: boolean`
- **`PlaybackStatus`:** `'idle' | 'connecting' | 'playing' | 'paused' | 'error'`
- **`VisualizerMode`:** `'idle' | 'realtime' | 'reactive'`
- **`RegionScope`:** `'GLOBAL' | 'CO' | 'ES' | 'MX' | 'AR' | 'US' | 'JP'`
- **`SleepTimerMinutes`:** `0 | 15 | 30 | 60`
- **`FavoritesBackupPayload`:** `{ app: 'black-dragon-fm', version: 1, exportedAt: string, favorites: RadioStation[], quickDial?: (RadioStation | null)[] }`

---

## 4. Reglas inquebrantables para futuros agentes

1. **Nunca renderizar favicons externos** (`<img>` con URLs de la API) ni agregar fuentes/scripts de terceros (Google Fonts, CDNs de analytics, etc.).
2. **Nunca forzar `crossOrigin="anonymous"` en el `<audio>` principal** ni conectar un `<audio>` sin CORS a `createMediaElementSource` (silenciaría el audio). Mantener la arquitectura dual de `useRadioPlayer.ts`.
3. **Nunca usar `dangerouslySetInnerHTML`** para metadatos de emisoras.
4. **Mantener las reglas de Radio Browser API:** nodos explícitos con fallback, `lastcheckok=1`, `hidebroken=true`, `order=clickcount`, `reverse=true`, `limit=60`, `https://`, `ssl_error === 0`, sin `.m3u`/`.pls`.
5. **No ignorar el bloqueo de Windows App Control intentando hacks inseguros:** si se necesita verificar el bundle de Vite en este equipo, consultar con el usuario si prefiere probar en WSL/CI o cambiar la política local.

---

## 5. Próximos pasos sugeridos (Backlog)

- [x] Resolver bloqueo de Rollup en Windows con `@rollup/wasm-node` y verificar `npm run build`.
- [x] Añadir selector rápido de país (CO, Global, ES, MX, AR, US, JP).
- [x] Agregar Sleep Timer (15, 30, 60 min, Off) y recuperación de última emisora sin autoplay.
- [ ] Hacer `git push -u origin main` para publicar el repositorio en GitHub.
- [ ] (Opcional) Añadir tests unitarios con Vitest para `sanitizeStation`, `parseAndValidateFavoritesJson` y `useSleepTimer`.
- [ ] (Opcional) Configurar GitHub Actions (`.github/workflows/ci.yml`) para ejecutar `npm run typecheck` y `npm run build` en cada push.
