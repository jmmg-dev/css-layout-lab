# Cómo funciona la aplicación

Guía para seguir el código de CSS Layout Lab sin conocer Next.js. Explica qué hace el framework por su cuenta, qué ficheros usa cada página y cómo se pasan datos entre ellos.

Para instalar y arrancar el proyecto, los tests y el despliegue, lee el [README](../README.md).

English version: [app-flow.en.md](app-flow.en.md).

## Índice

1. [Lo mínimo de Next.js](#lo-mínimo-de-nextjs)
2. [Mapa del proyecto](#mapa-del-proyecto)
3. [Cómo se encajan layouts y páginas](#cómo-se-encajan-layouts-y-páginas)
4. [Cómo se comunican](#cómo-se-comunican)
5. [Recorrido completo: `/es/float`](#recorrido-completo-esfloat)
6. [Las demás rutas](#las-demás-rutas)
7. [Paso a paso: añadir una página](#paso-a-paso-añadir-una-página)
8. [Qué tocar para cada cambio](#qué-tocar-para-cada-cambio)
9. [Errores típicos](#errores-típicos)
10. [Librerías](#librerías)
11. [Glosario](#glosario)

## Lo mínimo de Next.js

Next.js es un framework sobre React. React pinta componentes; Next.js decide **qué componente corresponde a cada URL**, lo convierte en HTML y lo sirve. Este proyecto usa el App Router: todo lo que hay en `src/app` define rutas.

### Las carpetas son la URL

No hay un fichero con la lista de rutas. Cada carpeta dentro de `src/app` es un trozo de la URL, con tres formas especiales:

| Carpeta     | Nombre               | Qué significa                                                                      |
| ----------- | -------------------- | ---------------------------------------------------------------------------------- |
| `mcp`       | Segmento fijo        | La URL contiene exactamente `mcp`                                                  |
| `[locale]`  | Segmento dinámico    | Acepta cualquier valor y lo entrega como parámetro: en `/es`, `locale` es `'es'`   |
| `[...slug]` | Segmento _catch-all_ | Acepta uno o varios trozos: en `flex/flex-wrap`, `slug` es `['flex', 'flex-wrap']` |
| `(docs)`    | Grupo de rutas       | No aparece en la URL; solo agrupa páginas que comparten layout                     |

### Los nombres de fichero tienen un papel

Dentro de esas carpetas, Next.js busca ficheros con nombres concretos y los usa sin que nadie los importe:

| Fichero         | Qué es                                                                         |
| --------------- | ------------------------------------------------------------------------------ |
| `page.tsx`      | El contenido de una URL. Sin él, la carpeta no es una página                   |
| `layout.tsx`    | El marco que envuelve a todas las páginas de su carpeta y de las de dentro     |
| `not-found.tsx` | Lo que se muestra cuando una página llama a `notFound()`                       |
| `route.ts`      | Una URL que no devuelve una página, sino una respuesta: JSON, una imagen…      |
| `sitemap.ts`    | Genera `/sitemap.xml`                                                          |
| `robots.ts`     | Genera `/robots.txt`                                                           |
| `proxy.ts`      | Código que se ejecuta antes de resolver la ruta. Va en `src`, al lado de `app` |

El resto de carpetas de `src` (`components`, `content`, `lib`…) son código normal: solo se usan si alguien las importa.

### Componentes de servidor y de cliente

- **De servidor** (por defecto): se ejecutan al construir la web o en el servidor. Pueden ser `async` y leer ficheros. Al navegador llega su resultado, no su código.
- **De cliente**: empiezan con `'use client'`. También se pintan en el servidor la primera vez, pero además su código viaja al navegador. Son los únicos que pueden usar estado (`useState`), eventos (`onClick`) o `window`.

Cuando el navegador recibe el HTML, React le conecta los eventos de los componentes de cliente. Ese paso se llama **hidratación**.

En este proyecto casi todo es de servidor. Son de cliente el playground, el buscador, el menú lateral, los botones de idioma y tema y poco más.

## Mapa del proyecto

```
src/
├─ proxy.ts                        redirige las URL sin idioma
├─ app/                            rutas (Next.js)
│  ├─ globals.css                  estilos globales, colores y tema
│  ├─ sitemap.ts, robots.ts        ficheros para buscadores
│  ├─ mcp/route.ts                 /mcp: el servidor MCP
│  └─ [locale]/
│     ├─ layout.tsx                <html>, cabecera y pie
│     ├─ page.tsx                  /es: la home
│     ├─ not-found.tsx             el 404
│     ├─ og-image.png/route.tsx    imagen para redes sociales
│     └─ (docs)/
│        ├─ layout.tsx             menú lateral + contenido
│        ├─ [...slug]/page.tsx     todas las páginas de documentación
│        ├─ playground/page.tsx    /es/playground
│        └─ mcp/page.tsx           /es/mcp: cómo instalar el servidor MCP
├─ components/                     componentes de React
│  ├─ layout/                      cabecera, pie, menú, buscador
│  ├─ docs/                        contenido de las páginas de documentación
│  ├─ playground/                  editor y resultado
│  ├─ tools/                       playground compartido y botón de copiar
│  └─ home/                        secciones de la home
├─ content/                        qué páginas y ejemplos existen (datos)
├─ i18n/                           idiomas
├─ lib/                            funciones sin interfaz
└─ mcp/                            herramientas del servidor MCP
messages/                          textos en es.json y en.json
```

## Cómo se encajan layouts y páginas

Un layout recibe la página en la prop `children` y decide dónde ponerla. Los layouts se anidan siguiendo las carpetas. Para `/es/float`, Next.js monta esto:

```
app/[locale]/layout.tsx            <html>, <body>, cabecera, pie
└─ app/[locale]/(docs)/layout.tsx  menú lateral y <main>
   └─ app/[locale]/(docs)/[...slug]/page.tsx
```

Nadie escribe ese anidamiento: sale de la posición de los ficheros. La home (`/es`) está fuera de `(docs)`, así que solo lleva el primer layout y no tiene columna lateral.

`[locale]/layout.tsx` es el **layout raíz**, el único que escribe `<html>` y `<body>`. Está dentro de `[locale]` porque necesita el idioma para el atributo `lang`.

Al navegar entre páginas que comparten un layout, ese layout **no se vuelve a ejecutar**: solo cambia `children`. Por eso el menú lateral conserva su scroll.

## Cómo se comunican

Un layout no puede pasar props a su página, ni la página a su layout. Se comunican así:

| De → a                          | Mecanismo                         | Ejemplo en el proyecto                                                                                                                       |
| ------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| URL → layout y página           | `params`                          | Los dos leen `locale`. Es una promesa, por eso se escribe `await params`                                                                     |
| Página → layout                 | `children`                        | El layout la coloca, pero no sabe qué contiene                                                                                               |
| Datos comunes                   | Importar el mismo módulo          | El menú, la cabecera, el sitemap y las páginas leen la lista `pages` de `src/content/pages.ts`                                               |
| Servidor → cliente              | Props                             | `ExampleBlock` pasa al `Playground` los textos ya traducidos. Se pueden pasar datos y elementos ya pintados, pero no funciones               |
| URL → componente de cliente     | `usePathname()`                   | `SideNav` marca el enlace activo sin que el layout se vuelva a ejecutar                                                                      |
| Cliente → componente que lo usa | Función en una prop               | `Playground` avisa de cada cambio con `onCodeChange`                                                                                         |
| Tema → resultado del playground | Atributo `data-theme` en `<html>` | `ThemeToggle` lo cambia y `Preview` lo observa y lo copia al iframe                                                                          |
| Preferencias → siguiente visita | Cookie y `localStorage`           | El idioma va en la cookie `NEXT_LOCALE`, que lee el proxy. El tema va en `localStorage`, y `themeScript` lo aplica antes de pintar la página |
| Enlace compartido → playground  | Fragmento de la URL (`#code=…`)   | `SharedPlayground` lo lee en el navegador; nunca llega al servidor                                                                           |

## Recorrido completo: `/es/float`

Casi todas las páginas siguen este camino. Los pasos están en el orden en que conviene leer el código.

### 1. Al construir la web

Durante `next build`, Next.js pregunta qué valores pueden tomar los segmentos dinámicos y genera el HTML de cada combinación de idioma y página. Al visitar la web, ese HTML ya está hecho.

| Fichero                                                                 | Función                | Qué hace                                                                       |
| ----------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------ |
| [`[locale]/layout.tsx`](../src/app/[locale]/layout.tsx)                 | `generateStaticParams` | Devuelve los idiomas: `es` y `en`                                              |
| [`[...slug]/page.tsx`](<../src/app/[locale]/(docs)/[...slug]/page.tsx>) | `generateStaticParams` | Devuelve una entrada por cada página de `pages.ts`                             |
| [`[...slug]/page.tsx`](<../src/app/[locale]/(docs)/[...slug]/page.tsx>) | `generateMetadata`     | Calcula el `<title>`, la descripción y las etiquetas para redes                |
| [`request.ts`](../src/i18n/request.ts)                                  | `getRequestConfig`     | Elige el fichero de textos del idioma: `messages/es.json` o `messages/en.json` |
| [`seo.ts`](../src/lib/seo.ts)                                           | `buildMetadata`        | Da forma a esos metadatos: canonical, hreflang, Open Graph                     |

### 2. Llega la petición

| Fichero                                | Función            | Qué hace                                                                                              |
| -------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------- |
| [`proxy.ts`](../src/proxy.ts)          | `createMiddleware` | Si la URL no lleva idioma (`/`), redirige a `/es` o `/en`. `/es/float` ya lo lleva y pasa sin cambios |
| [`routing.ts`](../src/i18n/routing.ts) | `routing`          | Los idiomas que existen y el idioma por defecto                                                       |

### 3. Los layouts pintan el marco

| Fichero                                                        | Función        | Qué hace                                                                            | Dónde    |
| -------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------- | -------- |
| [`[locale]/layout.tsx`](../src/app/[locale]/layout.tsx)        | `LocaleLayout` | Comprueba el idioma y pinta `<html>`, las fuentes, la cabecera, `children` y el pie | Servidor |
| [`SiteHeader.tsx`](../src/components/layout/SiteHeader.tsx)    | `SiteHeader`   | Logo, secciones, buscador, idioma y tema                                            | Servidor |
| [`(docs)/layout.tsx`](<../src/app/[locale]/(docs)/layout.tsx>) | `DocsLayout`   | Pone el menú a un lado y `children` dentro de `<main>`                              | Servidor |
| [`SiteMenu.tsx`](../src/components/layout/SiteMenu.tsx)        | `SiteMenu`     | Prepara los grupos y enlaces del menú, ya traducidos                                | Servidor |
| [`SideNav.tsx`](../src/components/layout/SideNav.tsx)          | `SideNav`      | Recibe esos enlaces, marca el activo y abre o cierra el menú en el móvil            | Cliente  |
| [`SiteFooter.tsx`](../src/components/layout/SiteFooter.tsx)    | `SiteFooter`   | Pie de página                                                                       | Servidor |

### 4. La página busca qué tiene que pintar

| Fichero                                                                 | Función      | Qué hace                                                                                      |
| ----------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------- |
| [`[...slug]/page.tsx`](<../src/app/[locale]/(docs)/[...slug]/page.tsx>) | `Page`       | Une el `slug` (`['float']` → `'float'`) y busca la página. Si no existe, llama a `notFound()` |
| [`pages.ts`](../src/content/pages.ts)                                   | `getPage`    | Devuelve la ficha de la página dentro de la lista `pages`                                     |
| [`[...slug]/page.tsx`](<../src/app/[locale]/(docs)/[...slug]/page.tsx>) | `renderView` | Elige el componente según el campo `view` de la ficha                                         |

La ficha de `float` es esta:

```ts
{
  path: 'float',             // la URL, después del idioma
  group: 'fundamentals',     // la sección del menú
  ns: 'fundamentals.float',  // dónde están sus textos en messages/
  view: 'topic',             // qué componente la pinta
  items: 4,                  // cuántos puntos tiene su lista
  example: 'float',          // qué ejemplo de examples.ts usa
}
```

Cada valor de `view` tiene su componente:

| `view`         | Fichero                                                               | Función            | Para qué páginas                                   |
| -------------- | --------------------------------------------------------------------- | ------------------ | -------------------------------------------------- |
| `topic`        | [`TopicView.tsx`](../src/components/docs/TopicView.tsx)               | `TopicView`        | Casi todas: descripción, lista, ejemplo y consejo  |
| `overview`     | [`OverviewView.tsx`](../src/components/docs/OverviewView.tsx)         | `OverviewView`     | Portadas de flex y grid, con la lista de sus temas |
| `introduction` | [`IntroductionView.tsx`](../src/components/docs/IntroductionView.tsx) | `IntroductionView` | La introducción, con diagramas                     |
| `blockInline`  | [`BlockInlineView.tsx`](../src/components/docs/BlockInlineView.tsx)   | `BlockInlineView`  | block, inline e inline-block, con tres ejemplos    |
| `flexVsGrid`   | [`FlexVsGridView.tsx`](../src/components/docs/FlexVsGridView.tsx)     | `FlexVsGridView`   | La tabla que compara flex y grid                   |

### 5. El contenido

| Fichero                                                 | Función        | Qué hace                                                                                                   |
| ------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------- |
| [`DocFrame.tsx`](../src/components/docs/DocFrame.tsx)   | `DocFrame`     | Lo común a toda página: migas, número, `<h1>` y enlaces anterior y siguiente                               |
| [`TopicView.tsx`](../src/components/docs/TopicView.tsx) | `TopicView`    | Ordena los bloques. Si la ficha tiene `sections`, pinta varias columnas; `float` no tiene y pinta una sola |
| [`blocks.tsx`](../src/components/docs/blocks.tsx)       | `Prose`        | La descripción                                                                                             |
| [`blocks.tsx`](../src/components/docs/blocks.tsx)       | `ItemList`     | Los puntos de la lista, de `item1` a `item4`                                                               |
| [`blocks.tsx`](../src/components/docs/blocks.tsx)       | `ExampleBlock` | Busca el ejemplo y prepara el playground                                                                   |
| [`blocks.tsx`](../src/components/docs/blocks.tsx)       | `Tip`          | El consejo final. Si la página no tiene texto `tip`, no pinta nada                                         |
| [`rich.tsx`](../src/lib/rich.tsx)                       | `richTags`     | Convierte las etiquetas de los textos (`<b>`, `<code>`…) en HTML con estilo                                |

Ningún componente lleva textos escritos. Los piden por clave: `t.rich('fundamentals.float.description', richTags)` lee esa clave del idioma activo en [`es.json`](../messages/es.json) o [`en.json`](../messages/en.json).

### 6. El playground

Aquí termina el servidor y empieza el navegador.

| Fichero                                                         | Función            | Qué hace                                                                                    | Dónde    |
| --------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------- | -------- |
| [`examples.ts`](../src/content/examples.ts)                     | `examples`         | El HTML, el CSS y los selectores de cada ejemplo                                            | Datos    |
| [`preview-doc.ts`](../src/lib/preview-doc.ts)                   | `buildPreviewDoc`  | Monta el documento inicial del resultado, para que se vea antes de que cargue el JavaScript | Servidor |
| [`Playground.tsx`](../src/components/playground/Playground.tsx) | `Playground`       | Guarda el HTML y el CSS en su estado y pinta los selectores, el resultado y los editores    | Cliente  |
| [`css-edit.ts`](../src/lib/css-edit.ts)                         | `writeDeclaration` | Al elegir una opción, cambia solo esa propiedad dentro del CSS                              | Cliente  |
| [`CodeEditor.tsx`](../src/components/playground/CodeEditor.tsx) | `CodeEditor`       | Cada editor: un `textarea` transparente sobre el código coloreado                           | Cliente  |
| [`highlight.ts`](../src/lib/highlight.ts)                       | `highlight`        | Colorea el código                                                                           | Cliente  |
| [`Preview.tsx`](../src/components/playground/Preview.tsx)       | `Preview`          | El resultado: un `<iframe>` que se actualiza sin recargarse y ajusta su altura              | Cliente  |
| [`preview-safety.ts`](../src/lib/preview-safety.ts)             | `setSafeBody`      | Limpia el HTML antes de mostrarlo: sin scripts, sin eventos y sin cargar nada de fuera      | Cliente  |

Qué pasa al elegir `float: left`:

1. `Playground` llama a `writeDeclaration` y guarda el CSS nuevo en su estado.
2. React vuelve a pintar `CodeEditor` y `Preview` con ese CSS.
3. `Preview` escribe el CSS en el `<style>` del iframe y mide de nuevo la altura.

Escribir en un editor hace lo mismo desde el paso 2.

## Las demás rutas

### La home: `/es`

[`[locale]/page.tsx`](../src/app/[locale]/page.tsx) pinta `SiteMenu` en su versión plegable y [`HomePage`](../src/components/home/HomePage.tsx), que usa el mismo `ExampleBlock` que la documentación.

### El playground compartido: `/es/playground`

| Fichero                                                                   | Función            | Qué hace                                                                                    |
| ------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------- |
| [`playground/page.tsx`](<../src/app/[locale]/(docs)/playground/page.tsx>) | `PlaygroundPage`   | Prepara los textos y el código por defecto                                                  |
| [`SharedPlayground.tsx`](../src/components/tools/SharedPlayground.tsx)    | `SharedPlayground` | Lee el código del enlace, lo pasa a `Playground` y revisa el CSS en cada cambio             |
| [`share.ts`](../src/lib/share.ts)                                         | `codeFromFragment` | Descomprime el código que viaja en `#code=…`                                                |
| [`analyze.ts`](../src/mcp/analyze.ts)                                     | `analyzeCss`       | Busca problemas de maquetación. Usa el HTML para saber a qué elementos se aplica cada regla |

### El servidor MCP: `/mcp`

Es la URL que usan los asistentes de IA. No es una página, sino un `route.ts`: sus funciones se llaman como el método HTTP que atienden.

| Fichero                                   | Función           | Qué hace                                                                                                                     |
| ----------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| [`mcp/route.ts`](../src/app/mcp/route.ts) | `POST`            | Rechaza con un 413 las peticiones de más de 100 KB; si no, crea un servidor por petición y devuelve su respuesta en JSON     |
| [`mcp/route.ts`](../src/app/mcp/route.ts) | `GET`             | Lleva a `/es/mcp` o `/en/mcp`. Solo responde con un 405 a los clientes MCP que piden un flujo de eventos                     |
| [`server.ts`](../src/mcp/server.ts)       | `createMcpServer` | Registra las herramientas: `find_layout`, `get_docs`, `analyze_css` y `playground_link`                                      |
| [`find.ts`](../src/mcp/find.ts)           | `findLayouts`     | Busca en las recetas la que mejor encaja con lo que se pide                                                                  |
| [`find.ts`](../src/mcp/find.ts)           | `findDocs`        | Busca las páginas que tratan un tema, por sus textos en los dos idiomas y los sinónimos de [`terms.ts`](../src/mcp/terms.ts) |

`analyze_css` llama a la misma función `analyzeCss` que el playground compartido: un cambio en las reglas afecta a los dos.

La página que explica cómo instalarlo es [`(docs)/mcp/page.tsx`](<../src/app/[locale]/(docs)/mcp/page.tsx>), otra URL distinta: `/es/mcp`.

Cómo funciona por dentro, herramienta a herramienta, está en [Cómo funciona el servidor MCP](mcp.es.md).

### El 404

Cuando `Page` llama a `notFound()`, Next.js sube por las carpetas hasta el primer `not-found.tsx`, que es [`[locale]/not-found.tsx`](../src/app/[locale]/not-found.tsx). Se pinta dentro del layout raíz, con cabecera y pie, pero sin menú lateral.

## Paso a paso: añadir una página

Un cambio real que pasa por todo lo anterior: una página nueva en `/es/aspect-ratio` y `/en/aspect-ratio`.

**1. Los textos.** Dentro de `fundamentals`, en los dos idiomas y con las mismas claves.

En [`messages/es.json`](../messages/es.json):

```json
"aspectRatio": {
  "title": "aspect-ratio",
  "description": "<b>aspect-ratio</b> mantiene la proporción de una caja aunque cambie su ancho.",
  "item1": "<b>16 / 9</b>: la proporción habitual de un vídeo.",
  "item2": "<b>1</b>: un cuadrado.",
  "example": "<p>Cambia <b>aspect-ratio</b> y observa cómo el alto se ajusta al ancho.</p>",
  "select": "Selecciona <b>aspect-ratio</b>:"
}
```

En [`messages/en.json`](../messages/en.json):

```json
"aspectRatio": {
  "title": "aspect-ratio",
  "description": "<b>aspect-ratio</b> keeps the proportion of a box even when its width changes.",
  "item1": "<b>16 / 9</b>: the usual proportion of a video.",
  "item2": "<b>1</b>: a square.",
  "example": "<p>Change <b>aspect-ratio</b> and see how the height follows the width.</p>",
  "select": "Select <b>aspect-ratio</b>:"
}
```

**2. El ejemplo.** En [`examples.ts`](../src/content/examples.ts), dentro de `examples`. `container` es una función de ese fichero que envuelve el HTML en `<div class="container">`. Cada entrada de `controls` es un selector, y su `labelKey` apunta al texto `select` del paso 1.

```ts
'aspect-ratio': {
  height: 180,
  html: container(`  <div class="item">item</div>`),
  css: `.container {
  padding: 0.5rem;
}

.item {
  aspect-ratio: 16 / 9;
  width: 12rem;
}`,
  controls: [
    {
      kind: 'property',
      labelKey: 'fundamentals.aspectRatio.select',
      selector: '.item',
      property: 'aspect-ratio',
      options: ['16 / 9', '4 / 3', '1'],
    },
  ],
},
```

**3. La ficha.** En [`pages.ts`](../src/content/pages.ts), dentro de `pages`. La posición en la lista decide el orden en el menú y los enlaces anterior y siguiente. `items` es cuántos textos `itemN` has escrito.

```ts
{
  path: 'aspect-ratio',
  group: 'fundamentals',
  ns: 'fundamentals.aspectRatio',
  view: 'topic',
  items: 2,
  example: 'aspect-ratio',
},
```

**4. Comprobarlo.** Con `npm run dev`, abre `http://localhost:3000/es/aspect-ratio`. Después ejecuta `npm test`: falla si falta el ejemplo, si una opción no se puede aplicar a su CSS o si los dos idiomas no tienen las mismas claves.

No has creado ninguna ruta ni has tocado el menú. La URL la atiende `[...slug]/page.tsx`, que encuentra la ficha con `getPage`, y el menú, el buscador, el sitemap y los tests de extremo a extremo leen la misma lista `pages`.

Si la página necesita un diseño distinto, hace falta además una vista nueva: su componente en [`src/components/docs`](../src/components/docs), su nombre en `PageView` ([`types.ts`](../src/content/types.ts)) y su caso en `renderView`.

## Qué tocar para cada cambio

| Quiero…                            | Fichero                                                                                                                                  |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Cambiar un texto                   | [`messages/es.json`](../messages/es.json) y [`messages/en.json`](../messages/en.json)                                                    |
| Cambiar el código de un ejemplo    | [`examples.ts`](../src/content/examples.ts)                                                                                              |
| Añadir una página de documentación | Textos en `messages/`, ejemplo en `examples.ts` y ficha en [`pages.ts`](../src/content/pages.ts). No hace falta tocar `src/app`          |
| Cambiar la cabecera o el menú      | [`src/components/layout`](../src/components/layout)                                                                                      |
| Cambiar cómo se ve una página      | [`src/components/docs`](../src/components/docs)                                                                                          |
| Cambiar el editor o el resultado   | [`src/components/playground`](../src/components/playground)                                                                              |
| Añadir o ajustar una regla de CSS  | [`analyze.ts`](../src/mcp/analyze.ts)                                                                                                    |
| Añadir un idioma                   | [`routing.ts`](../src/i18n/routing.ts), su fichero en `messages/`, [`seo.ts`](../src/lib/seo.ts) y los textos de [`src/mcp`](../src/mcp) |
| Cambiar colores o el tema          | [`globals.css`](../src/app/globals.css)                                                                                                  |

Los estilos de cada componente están a su lado, en un fichero `.module.css`. Sus clases solo valen para el componente que las importa.

## Errores típicos

| Qué ves                                                           | Por qué                                                                                                                 | Cómo se arregla                                                                                                                     |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `This API is only available in Client Components`                 | Un componente de servidor usa `useState`, `useEffect` u otro hook del navegador                                         | Pon `'use client'` en la primera línea del fichero. Mejor en un componente pequeño que en toda la página                            |
| `Event handlers cannot be passed to Client Component props`       | Un componente de servidor lleva `onClick` u otro evento                                                                 | Lleva ese botón a un componente de cliente, como [`CopyButton.tsx`](../src/components/tools/CopyButton.tsx)                         |
| `Functions cannot be passed directly to Client Components`        | Un componente de servidor pasa una función en una prop a uno de cliente                                                 | Pasa el resultado, no la función. `ExampleBlock` pasa los textos ya traducidos, no `t`                                              |
| `window is not defined`                                           | El código se ejecuta en el servidor, donde no hay navegador. También pasa en los de cliente, que se pintan primero allí | Usa `window` dentro de `useEffect` o de un evento, como hace [`SharedPlayground.tsx`](../src/components/tools/SharedPlayground.tsx) |
| `Hydration failed`                                                | El servidor y el navegador han pintado cosas distintas: una fecha, un valor al azar, algo de `localStorage`             | Pinta lo mismo en los dos y cambia el valor después, en `useEffect`                                                                 |
| `locale` o `slug` llegan como `undefined`                         | `params` es una promesa                                                                                                 | `const { locale } = await params`                                                                                                   |
| Sale una clave como `fundamentals.float.title` en lugar del texto | La clave no existe en ese idioma                                                                                        | Añádela en `es.json` y en `en.json`. `npm test` avisa si falta en uno                                                               |
| La página nueva da 404                                            | Falta su ficha en `pages.ts` o `path` no coincide con la URL                                                            | Revisa `path`: va sin idioma y sin barra inicial                                                                                    |

## Librerías

Las versiones están en [`package.json`](../package.json).

### Del framework

Vienen dentro de Next.js o las instala `create-next-app` al crear el proyecto. No hay que añadir nada.

| Librería                                          | Qué hace                                                                                                                     | Dónde verla                                                            |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `next`                                            | El framework: rutas, servidor de desarrollo, build y servidor de producción. De él se importan tipos como `Metadata`         | [`next.config.ts`](../next.config.ts)                                  |
| `next/link`                                       | `Link`: enlaces que cambian de página sin recargar la web                                                                    | [`SideNav.tsx`](../src/components/layout/SideNav.tsx)                  |
| `next/navigation`                                 | `notFound` muestra el 404, `usePathname` dice en qué URL estás y `useRouter` navega desde el código                          | [`SearchCommand.tsx`](../src/components/layout/SearchCommand.tsx)      |
| `next/font/google`                                | Descarga las fuentes al construir la web y las sirve desde el propio dominio                                                 | [`[locale]/layout.tsx`](../src/app/[locale]/layout.tsx)                |
| `next/image`                                      | `Image`: sirve cada imagen en el tamaño y formato que necesita el navegador                                                  | [`AboutMe.tsx`](../src/components/home/AboutMe.tsx)                    |
| `next/og`                                         | `ImageResponse`: convierte JSX en una imagen, la que se ve al compartir la web                                               | [`og-image.png/route.tsx`](../src/app/[locale]/og-image.png/route.tsx) |
| `react`                                           | Los componentes y sus hooks: `useState` guarda estado, `useEffect` ejecuta código tras pintar, `useRef` apunta a un elemento | [`Playground.tsx`](../src/components/playground/Playground.tsx)        |
| `react-dom`                                       | Lleva los componentes de React al navegador. Lo usa Next.js; aquí nadie lo importa                                           | —                                                                      |
| `@types/node`, `@types/react`, `@types/react-dom` | Los tipos de Node y React para TypeScript                                                                                    | [`tsconfig.json`](../tsconfig.json)                                    |
| `eslint`                                          | Busca errores y malas prácticas en el código                                                                                 | [`eslint.config.mjs`](../eslint.config.mjs)                            |
| `eslint-config-next`                              | Las reglas de ESLint para Next.js, React y TypeScript                                                                        | [`eslint.config.mjs`](../eslint.config.mjs)                            |

### Externas, en la web

Se han instalado aparte y forman parte de lo que se publica.

| Librería                    | Qué hace                                                                                                      | Dónde verla                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `next-intl`                 | Los idiomas: redirige las URL sin idioma, carga los textos de `messages/` y los entrega con `getTranslations` | [`src/i18n`](../src/i18n) y [`proxy.ts`](../src/proxy.ts) |
| `@modelcontextprotocol/sdk` | El protocolo MCP: define las herramientas y responde a los asistentes de IA                                   | [`server.ts`](../src/mcp/server.ts)                       |
| `zod`                       | Describe y valida los datos que recibe cada herramienta del MCP                                               | [`server.ts`](../src/mcp/server.ts)                       |

### Externas, solo para desarrollar

También se han instalado aparte, pero no llegan a la web publicada.

| Librería                                         | Qué hace                                                                                            | Dónde verla                                                               |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `eslint-config-prettier`                         | Apaga las reglas de ESLint que chocan con Prettier                                                  | [`eslint.config.mjs`](../eslint.config.mjs)                               |
| `prettier`                                       | Da formato al código                                                                                | [`.prettierrc.json`](../.prettierrc.json)                                 |
| `vitest`                                         | Ejecuta los tests unitarios                                                                         | [`vitest.config.mts`](../vitest.config.mts)                               |
| `@vitest/coverage-v8`                            | Mide qué parte del código cubren los tests                                                          | [`vitest.config.mts`](../vitest.config.mts)                               |
| `@vitejs/plugin-react`                           | Permite que Vitest entienda los componentes de React                                                | [`vitest.config.mts`](../vitest.config.mts)                               |
| `jsdom`                                          | Simula un navegador dentro de Node para los tests unitarios                                         | [`vitest.config.mts`](../vitest.config.mts)                               |
| `@testing-library/react`, `@testing-library/dom` | Pintan un componente en un test y buscan elementos como lo haría una persona: por su texto o su rol | [`Playground.test.tsx`](../src/components/playground/Playground.test.tsx) |
| `@testing-library/user-event`                    | Simula clics y escritura                                                                            | [`Playground.test.tsx`](../src/components/playground/Playground.test.tsx) |
| `@testing-library/jest-dom`                      | Añade comprobaciones sobre el HTML, como `toBeVisible`                                              | [`vitest.setup.ts`](../vitest.setup.ts)                                   |
| `@playwright/test`                               | Ejecuta los tests de extremo a extremo en un navegador real                                         | [`playwright.config.ts`](../playwright.config.ts)                         |
| `@axe-core/playwright`                           | Busca problemas de accesibilidad durante esos tests                                                 | [`routes.spec.ts`](../e2e/routes.spec.ts)                                 |

El editor con colores, la revisión del CSS y la limpieza del HTML no usan ninguna librería: son código propio. La compresión de los enlaces usa `CompressionStream`, que ya trae el navegador.

## Glosario

- **App Router**: el sistema de rutas de Next.js basado en la carpeta `app`.
- **Segmento**: cada trozo de una URL entre barras.
- **`params`**: los valores de los segmentos dinámicos de la URL.
- **`children`**: la prop con la que un componente recibe lo que va dentro de él.
- **Hidratación**: conectar los eventos de React al HTML que ya se ve.
- **Metadatos**: título, descripción y etiquetas que leen los buscadores y las redes sociales.
- **MCP**: protocolo con el que los asistentes de IA usan herramientas externas.
