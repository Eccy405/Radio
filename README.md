# Nexo FM

Reproductor de radio online minimalista, ultrarrápido y privado que consume emisoras reales de todo el mundo (con enfoque inicial en **Colombia / Medellín**) **sin anuncios visuales, sin pop-ups y sin rastreadores externos**.

---

## Características principales

- **Sintonizador y explorador en vivo:**
  - Carga por defecto emisoras verificadas de **Colombia** (`countrycode=CO`) con cambio rápido a modo **Global**.
  - Filtros por ciudad/región (Medellín, Antioquia, Bogotá, Cali, Barranquilla) buscando coincidencias en `state`, `name` y `tags`.
  - Filtros por género/etiquetas (Salsa, Rock, Electrónica, Noticias, Lo-Fi, Pop, Jazz, Reggaetón) y búsqueda en tiempo real con *debounce*.
  - Botón **Sintonizar al azar** (Modo Exploración).
- **Consola moderna estilo dial nocturno:**
  - Controles de Play/Pause, emisora anterior/siguiente, volumen y silencio rápido (`Mute`).
  - **Visualizador en tiempo real** sobre `HTML5 Canvas` con `Web Audio API` (`AnalyserNode` para FFT real cuando el stream soporta CORS) y animación de onda reactiva alternativa cuando el stream no envía cabeceras CORS, garantizando que el audio nunca se bloquee.
  - Efecto sonoro opcional y sutil de **estática FM** sintetizado localmente con ruido blanco en Web Audio API (sin archivos externos).
  - Integración con `navigator.mediaSession` para controles multimedia del sistema operativo (sin URLs externas de portadas).
  - Indicador de estado claro (`Conectando...` con *timeout* de 8 segundos, `En vivo`, `Error de stream` con botones de **Reintentar** y **Siguiente emisora**).
- **Gestión personal y respaldo local:**
  - **Favoritos**, **historial reciente** y preferencias de volumen/estática guardados en `localStorage`.
  - **Exportar e importar favoritos en `.json`** con validación estricta de esquema y sanitización HTTPS.

---

## Privacidad y seguridad

Nexo FM aplica reglas estrictas al consumir la API pública de **Radio Browser**:

1. **Nodos explícitos con fallback automático:** `de1.api.radio-browser.info`, `at1.api.radio-browser.info` y `nl1.api.radio-browser.info`.
2. **Parámetros obligatorios en `/stations/search`:** `lastcheckok=1`, `hidebroken=true`, `order=clickcount`, `reverse=true` y `limit=60`.
3. **Filtrado estricto en cliente:** solo se aceptan emisoras con `url_resolved` iniciando en `https://`, `ssl_error === 0` y sin listas `.m3u` o `.pls`.
4. **Cero peticiones a favicons de terceros:** nunca se renderizan URLs externas en etiquetas `<img>`; cada emisora genera una insignia local determinista estilo dial FM.
5. **Metadatos seguros:** todos los textos (nombre, región, etiquetas) se sanitizan y renderizan como texto plano sin inyección HTML.

---

## Atajos de teclado

Los atajos se desactivan automáticamente cuando el foco está dentro de un campo de texto (`<input>`, `<textarea>`, `<select>`).

| Tecla | Acción |
| --- | --- |
| `Espacio` | Reproducir / Pausar |
| `←` | Emisora anterior |
| `→` | Siguiente emisora |
| `M` | Silenciar / Activar sonido |

---

## Stack técnico

- **Frontend:** React 19 + TypeScript + Vite
- **Estilos e iconos:** Tailwind CSS v4 (`@tailwindcss/vite`) + Lucide React
- **Audio:** HTML5 `<audio>`, Web Audio API (`AnalyserNode`, ruido blanco sintético) y `MediaSession`
- **Persistencia:** `localStorage` + respaldo `.json` validado

---

## Estructura del proyecto

```text
src/
├── types/
│   └── radio.ts                   # Tipos de dominio, estados de reproducción y esquema de respaldo
├── services/
│   └── radioBrowser.ts            # Cliente Radio Browser con failover de nodos y sanitización
├── hooks/
│   ├── useDebounce.ts             # Debounce para búsqueda en tiempo real
│   ├── useLocalStorage.ts         # Persistencia reactiva en localStorage
│   └── useRadioPlayer.ts          # Motor de audio dual (CORS/directo), timeout 8s y MediaSession
├── utils/
│   ├── radioStatic.ts             # Generador sintético de estática FM en Web Audio API
│   └── favoritesSchema.ts         # Exportación e importación .json con validación de esquema
├── components/
│   ├── AudioVisualizer.tsx        # Visualizador HTML5 Canvas (FFT real + onda reactiva)
│   ├── FavoritesSidebar.tsx       # Panel de Favoritos, Recientes y respaldo JSON
│   ├── PlayerConsole.tsx          # Consola inferior fija responsive
│   ├── StationBadge.tsx           # Avatar/dial FM determinista local
│   └── StationCard.tsx            # Tarjeta de emisora
├── App.tsx                        # Vista principal, filtros y atajos de teclado
├── index.css                      # Tema oscuro profundo (#09090b / #121216)
└── main.tsx
```

---

## Instalación y desarrollo local

### Requisitos
- Node.js 20+ (probado en Node.js 24)
- npm 10+

### Comandos

```bash
# 1. Instalar dependencias
npm install

# 2. Verificar tipos TypeScript
npm run typecheck

# 3. Levantar servidor de desarrollo
npm run dev

# 4. Compilar para producción
npm run build

# 5. Previsualizar compilación de producción
npm run preview
```

> **Nota para Windows con Control de aplicaciones (Smart App Control / WDAC):**  
> Si Windows bloquea el binario nativo `node_modules/@rollup/rollup-win32-x64-msvc/rollup.win32-x64-msvc.node` con `ERR_DLOPEN_FAILED`, deberás permitir ese archivo en la directiva de Control de aplicaciones o ejecutar Vite en un entorno donde se permitan módulos nativos `.node`.

---

## Formato de respaldo JSON (Favoritos)

El archivo exportado (`nexo-fm-favoritos-YYYY-MM-DD.json`) sigue este esquema versionado:

```json
{
  "app": "nexo-fm",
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
