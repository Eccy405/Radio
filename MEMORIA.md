# MEMORIA DEL PROYECTO — Nexo FM

Este documento registra el contexto técnico, decisiones de arquitectura, reglas obligatorias, estado actual y pasos pendientes de **Nexo FM** para que cualquier agente o desarrollador que retome el repositorio continúe sin perder contexto.

---

## 1. Resumen del proyecto

- **Nombre:** Nexo FM
- **Objetivo:** Reproductor de radio online minimalista, ultrarrápido y privado que consume emisoras reales desde **Radio Browser API** (enfoque inicial en Colombia / Medellín) sin anuncios visuales, sin pop-ups ni rastreadores externos.
- **Repositorio Git:** `https://github.com/Eccy405/Radio.git`
- **Identidad Git local configurada:**
  - `user.name`: `Eccy405`
  - `user.email`: `estebancyepes.405@gmail.com`
  - Rama principal: `main`

---

## 2. Reglas innegociables (Seguridad, Privacidad y UX)

Cualquier cambio futuro debe respetar estrictamente estas reglas:

1. **Solo Radio Browser API con nodos explícitos y failover automático:**
   - `https://de1.api.radio-browser.info/json`
   - `https://at1.api.radio-browser.info/json`
   - `https://nl1.api.radio-browser.info/json`
2. **Parámetros obligatorios en toda consulta a `/stations/search`:**
   - `lastcheckok=1`
   - `hidebroken=true`
   - `order=clickcount`
   - `reverse=true`
   - `limit=60`
3. **Sanitización obligatoria en cliente:**
   - Solo aceptar streams cuya `url_resolved` empiece por `https://`.
   - Exigir `ssl_error === 0`.
   - Descartar URLs que terminen en `.m3u` o `.pls` (ignorando query strings).
   - Limpiar y renderizar metadatos siempre como texto plano (nunca `dangerouslySetInnerHTML`).
4. **Cero peticiones a terceros por imágenes:**
   - **NUNCA** usar `favicon` de la API en `<img>` ni en `MediaMetadata.artwork`.
   - Usar únicamente insignias locales deterministas (`StationBadge.tsx`).
5. **Reproducción prioritaria sin bloqueo CORS:**
   - Nunca forzar `crossOrigin="anonymous"` en un stream que no envíe cabeceras CORS (eso bloquea o silencia el audio en el navegador).
   - Mantener el modo dual en `useRadioPlayer.ts` y la onda reactiva alternativa en `AudioVisualizer.tsx`.
6. **Timeout de conexión de 8 segundos:**
   - Si una emisora permanece en `connecting` durante 8s sin emitir `playing`, pasar a estado `error` con acciones de **Reintentar** y **Siguiente emisora**.
7. **Estética:**
   - Modo oscuro profundo (`#09090b` / `#121216`) con acentos neón sutiles (cian/fucsia) estilo consola de radio nocturna.
   - Diseño *mobile-first* con la consola reproductora fija abajo sin tapar el listado de emisoras (`pb-44 md:pb-32` en `<main>`).

---

## 3. Decisiones de arquitectura implementadas

### 3.1. Modelo de datos único (`src/types/radio.ts`)
- `RadioStation` usa los campos normalizados: `id`, `name`, `streamUrl`, `country`, `countryCode`, `state`, `tags`, `codec`, `bitrate`, `clicks`, `votes`, `language`.
- **Importante:** `favicon` está omitido deliberadamente del tipo `RadioStation`.
- `PlaybackStatus`: `'idle' | 'connecting' | 'playing' | 'paused' | 'error'`.
- `VisualizerMode`: `'idle' | 'realtime' | 'reactive'`.
- `FavoritesBackupPayload`: `{ app: 'nexo-fm', version: 1, exportedAt: string, favorites: RadioStation[] }`.

### 3.2. Servicio Radio Browser (`src/services/radioBrowser.ts`)
- Mantiene en memoria el índice del último nodo sano (`activeNodeIndex`) y rota automáticamente si un nodo falla o tarda más de 6s.
- Incluye normalización de texto sin acentos (`Medellín` = `medellin`, `Electrónica` = `electronica`) y alias de géneros en español (`electronica` -> `electronic`, `noticias` -> `news`, `lofi` -> `lofi`).
- Filtra por región/ciudad buscando coincidencias en `state`, `name` y `tags`. Si una región en Colombia devuelve pocos resultados en la consulta general, realiza una consulta complementaria acotada y fusiona sin duplicados.

### 3.3. Motor de audio dual + Web Audio (`src/hooks/useRadioPlayer.ts` y `src/utils/radioStatic.ts`)
- Utiliza dos instancias separadas de `HTMLAudioElement`:
  - `plainAudioRef`: sin `crossOrigin`, nunca conectado a `createMediaElementSource` (garantiza que siempre haya sonido incluso sin CORS).
  - `corsAudioRef`: con `crossOrigin="anonymous"`, conectado a `AnalyserNode` para FFT real.
- Antes de reproducir, ejecuta un sondeo CORS rápido (`probeCorsSupport`, límite 450ms, abortado al recibir cabeceras).
  - Si el stream soporta CORS -> reproduce en `corsAudioRef` (`visualizerMode = 'realtime'`). Si llegara a fallar con `error`, hace fallback inmediato a `plainAudioRef`.
  - Si no soporta CORS -> reproduce directamente en `plainAudioRef` (`visualizerMode = 'reactive'`).
- Estática FM (`playTuningStatic`): genera un pulso de ~170ms de ruido blanco filtrado con pasabanda (1750 Hz) en Web Audio API cuando `staticEnabled` está activo y no está silenciado.
- Sincroniza `navigator.mediaSession` (`metadata`, `playbackState`, `play`, `pause`, `stop`, `previoustrack`, `nexttrack`).

### 3.4. Visualizador (`src/components/AudioVisualizer.tsx`)
- Renderizado sobre `<canvas>` con soporte `devicePixelRatio` y `ResizeObserver`.
- Si `mode === 'realtime'` y `AnalyserNode` entrega energía > 0, dibuja barras FFT reales; si detecta silencio prolongado (>45 frames) o `mode === 'reactive'`, dibuja una onda reactiva multi-armónica escalada por el volumen.
- En `connecting` dibuja un barrido tipo escáner de dial FM.

### 3.5. Persistencia y respaldo (`src/hooks/useLocalStorage.ts` y `src/utils/favoritesSchema.ts`)
- Claves en `localStorage`:
  - `nexo-fm:favorites`
  - `nexo-fm:recent` (máx. 20 emisoras)
  - `nexo-fm:volume`
  - `nexo-fm:static-sfx`
- `parseAndValidateFavoritesJson` valida JSON, verifica `app === 'nexo-fm'` y `version === 1`, valida cada emisora con `isValidSecureStreamUrl` (HTTPS y sin `.m3u`/`.pls`), deduplica y reporta cuántas emisoras se omitieron.

---

## 4. Registro cronológico del proceso

1. **Inicialización del entorno y Git:**
   - Repositorio inicializado en `c:\Radio` con rama `main`, usuario `Eccy405 <estebancyepes.405@gmail.com>` y remoto `origin = https://github.com/Eccy405/Radio.git`.
   - Proyecto configurado con React 19, TypeScript 5.8, Vite 6, Tailwind CSS 4 (`@tailwindcss/vite`) y Lucide React.
2. **Implementación completa del MVP:**
   - Tipos, servicio Radio Browser, motor de audio, estática sintética, visualizador Canvas, insignias locales, tarjetas, consola inferior, barra lateral de favoritos/recientes y atajos de teclado.
3. **Verificación de tipos:**
   - `npm run typecheck` (`tsc -b --noEmit`) ejecutado y validado con **0 errores**.
4. **Commit inicial:**
   - `a993b08` — `feat: initial Nexo FM online radio player MVP`.
5. **Documentación y memoria:**
   - Redacción completa de `README.md` y creación de `MEMORIA.md`.

---

## 5. Estado actual y bloqueos conocidos del entorno

- **TypeScript:** `npm run typecheck` pasa limpiamente (0 errores).
- **Bloqueo del entorno local (Windows App Control):**
  - Al ejecutar `vite` / `npm run build` en esta máquina Windows, la política de **Control de aplicaciones de Windows** bloquea la carga del módulo nativo:
    `node_modules/@rollup/rollup-win32-x64-msvc/rollup.win32-x64-msvc.node` (`ERR_DLOPEN_FAILED`).
  - **Importante para el siguiente agente:** No intentar evadir ni desactivar controles de seguridad del SO. El código compila correctamente a nivel de TypeScript; para probar en navegador o generar `dist/` en este equipo, el usuario debe permitir el binario o ejecutar en un entorno sin ese bloqueo (o en CI/GitHub Actions).
- **Push remoto pendiente:**
  - Los commits están en local (`main`). Aún no se ha ejecutado `git push -u origin main` (requiere autenticación del usuario en GitHub).

---

## 6. Siguientes pasos sugeridos (Backlog)

1. Hacer `git push -u origin main` para publicar el repositorio en GitHub.
2. Probar el servidor de desarrollo (`npm run dev`) y verificar visualmente en navegador una vez permitido el módulo nativo de Rollup en Windows (o en otro entorno).
3. Ideas de evolución post-MVP:
   - Temporizador de apagado automático (*Sleep Timer*: 15, 30, 60 min).
   - Selector de más países de Latinoamérica o filtros guardados.
   - Soporte PWA básico (manifest + iconos locales) para instalar Nexo FM como app de escritorio/móvil.
   - Pruebas unitarias (Vitest) para `radioBrowser.ts` (sanitización/failover) y `favoritesSchema.ts`.
