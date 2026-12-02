# Black Dragon FM

Reproductor de radio online **minimalista, ultrarrápido y privado** que consume emisoras reales de todo el mundo (con enfoque inicial en **Colombia / Medellín**), diseñado **sin anuncios visuales, sin pop-ups y sin rastreadores externos**.

---

## Características principales

- **Sintonizador y explorador en vivo**
  - Carga por defecto emisoras verificadas de **Colombia** (`countrycode=CO`) con selector rápido de país (**Colombia, Global / Todos, España, México, Argentina, Estados Unidos y Japón**).
  - Filtros rápidos por **región/ciudad** (Medellín, Antioquia, Bogotá, Cali, Barranquilla) buscando coincidencias insensibles a acentos en `state`, `name` y `tags`.
  - Filtros por **género/etiquetas** (Salsa, Rock, Electrónica, Noticias, Lo-Fi, Pop, Jazz, Reggaetón) y búsqueda en tiempo real con *debounce* (`320ms`).
  - **Paginación con `offset`** (botón *"Cargar más emisoras"* sin duplicados) y **caché en memoria con TTL de 5 minutos** para cambios instantáneos entre filtros/países.
  - Botón **Sintonizar al azar** (Modo Exploración) para saltar a una emisora activa aleatoria.
- **Consola nocturna moderna (estilo dial FM)**
  - Controles de **Play/Pause**, emisora anterior/siguiente, volumen con silencio rápido (`Mute`), **Sleep Timer** (15, 30, 60 min y Off con cuenta regresiva) y barra fija inferior *mobile-first*.
  - **Recuperación automática de la última emisora** al recargar (en estado `Pausado`, sin autoplay invasivo).
  - **Visualizador de audio en tiempo real** sobre `HTML5 Canvas`:
    - Usa `Web Audio API` (`AnalyserNode`) para renderizar espectro FFT real cuando el servidor del stream soporta CORS.
    - Si el stream no envía cabeceras CORS, reproduce el audio directamente **sin `crossOrigin` forzado** y activa una onda reactiva fluida para no bloquear jamás la reproducción.
    - En estado `Pausado` o en reposo dibuja barras mínimas tenues para mantener equilibrada la consola.
  - **Estática FM sintética opcional (`Dial FX`)** al cambiar de emisora (generada con ruido blanco y filtro pasabanda en Web Audio API, sin archivos externos).
  - Integración con **`navigator.mediaSession`** para controles multimedia del sistema operativo (sin URLs externas de portadas).
  - Estados claros de conexión: `Conectando...` (con *timeout* de **8 segundos**), `En vivo`, `Pausado` y `Error de stream` con botones directos de **Reintentar** y **Siguiente emisora**.
- **Gestión personal, streams propios y PWA ligera**
  - **Favoritos**, **historial reciente** (hasta 20 emisoras) y preferencias de volumen/estática persistidos en `localStorage`.
  - **Emisoras personalizadas HTTPS:** formulario compacto en Favoritos para agregar streams propios validados estrictamente (`https://`, sin `.m3u`/`.pls`) con etiqueta `Manual`.
  - **Exportar e importar favoritos en `.json`** con validación estricta de esquema, deduplicación y sanitización HTTPS.
  - **PWA instalable ligera:** favicon vectorial SVG propio, `manifest.webmanifest` y Service Worker minimalista (`public/sw.js`) que nunca intercepta ni cachea peticiones externas ni streams de audio.

---

## Privacidad y reglas de seguridad

Black Dragon FM aplica controles estrictos en cada consulta a la API pública de **Radio Browser**:

1. **Nodos explícitos con failover automático:** `https://de1.api.radio-browser.info/json`, `https://at1.api.radio-browser.info/json` y `https://nl1.api.radio-browser.info/json`.
2. **Parámetros obligatorios en `/stations/search`:** siempre incluye `lastcheckok=1`, `hidebroken=true`, `order=clickcount`, `reverse=true` y `limit=60`.
3. **Sanitización en el cliente:** acepta únicamente streams cuya propiedad `url_resolved` comience con `https://`, tenga `ssl_error === 0` y no termine en listas `.m3u`, `.m3u8` o `.pls`.
4. **Cero peticiones a terceros por favicons:** nunca renderiza URLs externas de `favicon` en etiquetas `<img>`. Cada emisora genera una insignia/dial FM local determinista en `StationBadge.tsx`.
5. **Metadatos seguros:** nombre, ubicación y etiquetas se sanitizan y renderizan como texto plano sin inyección HTML.
6. **Blindaje CSP para despliegue estático (`vercel.json` y `public/_headers`):** incluye `Content-Security-Policy` estricta que bloquea imágenes externas (`img-src 'self' data: blob:; object-src 'none';`), habilita streams HTTPS (`media-src https: blob:`) y consultas a Radio Browser (`connect-src 'self' https://*.api.radio-browser.info https:`).

---

## Despliegue en Vercel

El proyecto está listo para despliegue directo en **Vercel** mediante [`vercel.json`](./vercel.json):

1. Importa el repositorio `https://github.com/Eccy405/Radio.git` en [Vercel](https://vercel.com/new).
2. Vercel detectará automáticamente:
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. No requiere variables de entorno. Las cabeceras CSP, caché de `assets/`, `manifest.webmanifest`, `sw.js` y el *rewrite* SPA se aplican automáticamente desde `vercel.json`.

---

## Atajos de teclado

Los atajos se ignoran automáticamente cuando el cursor está dentro de un campo de entrada (`<input>`, `<textarea>`, `<select>` o elementos editables).

| Tecla | Acción |
| --- | --- |
| `Espacio` | Reproducir / Pausar |
| `←` | Emisora anterior |
| `→` | Siguiente emisora |
| `M` | Silenciar / Activar sonido |

---

## Stack técnico

- **Framework:** React 19 + TypeScript + Vite
- **Estilos e iconografía:** Tailwind CSS v4 (`@tailwindcss/vite`) + Lucide React
- **Audio y visualización:** HTML5 `<audio>`, Web Audio API (`AnalyserNode`, ruido blanco sintético), HTML5 `<canvas>` y `navigator.mediaSession`
- **Persistencia:** `localStorage` + respaldo `.json` validado

---

## Estructura del proyecto

```text
c:/Radio/
├── index.html
├── package.json
├── vite.config.ts
├── README.md
├── MEMORIA.md                     # Bitácora técnica y contexto para continuidad entre agentes
└── src/
    ├── types/
    │   └── radio.ts               # Tipos de dominio, estados y esquema de respaldo JSON
    ├── services/
    │   └── radioBrowser.ts        # Cliente Radio Browser API con failover y sanitización
    ├── hooks/
    │   ├── useDebounce.ts         # Debounce para búsqueda en tiempo real
    │   ├── useLocalStorage.ts     # Persistencia reactiva en localStorage
    │   └── useRadioPlayer.ts      # Motor dual <audio>, sondeo CORS, AnalyserNode, timeout 8s y MediaSession
    ├── utils/
    │   ├── radioStatic.ts         # Generador sintético de estática FM en Web Audio API
    │   └── favoritesSchema.ts     # Exportación/importación .json con validación de esquema
    ├── components/
    │   ├── AudioVisualizer.tsx    # Visualizador Canvas (FFT real + onda reactiva fallback)
    │   ├── FavoritesSidebar.tsx   # Panel de Favoritos, Recientes y respaldo JSON
    │   ├── PlayerConsole.tsx      # Consola fija inferior estilo nocturno
    │   ├── StationBadge.tsx       # Insignia/dial FM local determinista
    │   └── StationCard.tsx        # Tarjeta de emisora
    ├── App.tsx                    # Orquestador principal, filtros y atajos
    ├── index.css                  # Tema oscuro profundo (#09090b / #121216)
    └── main.tsx
```

---

## Instalación y desarrollo local

### Requisitos
- **Node.js 20+** (probado en Node.js 24)
- **npm 10+**

### Pasos

```bash
# 1. Clonar el repositorio
git clone https://github.com/Eccy405/Radio.git
cd Radio

# 2. Instalar dependencias
npm install

# 3. Verificar tipos TypeScript
npm run typecheck

# 4. Iniciar servidor de desarrollo
npm run dev

# 5. Compilar para producción
npm run build

# 6. Previsualizar compilación de producción
npm run preview
```

### Nota sobre Windows (Control de aplicaciones / Smart App Control)
El proyecto incluye en `package.json` un `override` oficial a `@rollup/wasm-node` (`"rollup": "npm:@rollup/wasm-node@4.69.3"`) para evitar la carga de binarios nativos `.node` bloqueados por Windows Smart App Control / WDAC, permitiendo compilar con `npm run build` sin errores `ERR_DLOPEN_FAILED`.

---

## Formato de respaldo JSON (Favoritos)

El archivo exportado (`black-dragon-fm-favorites.json`) utiliza un esquema versionado validado al importar (mantiene retrocompatibilidad con respaldos legados de `nexo-fm`):

```json
{
  "app": "black-dragon-fm",
  "version": 1,
  "exportedAt": "2026-12-02T15:30:00.000Z",
  "favorites": [
    {
      "id": "uuid-de-la-emisora",
      "name": "Nombre de la Emisora",
      "streamUrl": "https://ejemplo.com/stream",
      "country": "Colombia",
      "countryCode": "CO",
      "state": "Antioquia",
      "tags": ["salsa", "medellin"],
      "codec": "MP3",
      "bitrate": 128,
      "clicks": 1500,
      "votes": 42,
      "language": "spanish"
    }
  ]
}
```

---

## Repositorio

- **GitHub:** [https://github.com/Eccy405/Radio.git](https://github.com/Eccy405/Radio.git)
- **Memoria técnica para colaboradores y agentes:** consulta [MEMORIA.md](./MEMORIA.md) antes de realizar cambios estructurales.
