# Cómo funciona el servidor MCP

Guía para seguir el código del servidor MCP de CSS Layout Lab sin conocer el protocolo MCP: qué responde su URL, qué pasa con una petición desde que llega hasta que sale, y cómo trabaja cada herramienta por dentro.

Para el resto de la aplicación (rutas, layouts, playground), lee [Cómo funciona la aplicación](app-flow.es.md).

English version: [mcp.en.md](mcp.en.md).

## Índice

1. [Lo mínimo de MCP](#lo-mínimo-de-mcp)
2. [Mapa](#mapa)
3. [El endpoint](#el-endpoint)
4. [Recorrido de una petición](#recorrido-de-una-petición)
5. [Herramientas](#herramientas)
6. [Prompts e instrucciones](#prompts-e-instrucciones)
7. [Lo que comparte con la web](#lo-que-comparte-con-la-web)
8. [Errores y límites](#errores-y-límites)
9. [Probarlo](#probarlo)
10. [Paso a paso: añadir una receta](#paso-a-paso-añadir-una-receta)
11. [Qué tocar para cada cambio](#qué-tocar-para-cada-cambio)
12. [Librerías](#librerías)
13. [Glosario](#glosario)

## Lo mínimo de MCP

**MCP** (Model Context Protocol) es un protocolo para que los asistentes de IA (Claude, Cursor, VS Code…) usen servicios externos. El asistente es el **cliente**; esta web es un **servidor**. El usuario añade la URL del servidor a su asistente una vez, y a partir de ahí el asistente decide solo cuándo llamarlo.

Un servidor MCP ofrece tres cosas, y este usa dos:

- **Herramientas** (_tools_): funciones con nombre, descripción y parámetros. El asistente lee la descripción para decidir cuándo usarlas, las llama con los parámetros y recibe texto. Aquí son `find_layout`, `get_docs`, `analyze_css` y `playground_link`.
- **Prompts**: plantillas de mensaje que el usuario puede lanzar desde su asistente. Aquí, `review` y `layout`.
- **Instrucciones**: un texto que el servidor envía al conectarse y que el asistente lee como guía de uso.

Los recursos (_resources_), el tercer tipo, no se usan.

Los mensajes son **JSON-RPC**: un JSON con `method` (por ejemplo, `tools/call`), `params` e `id`, y una respuesta con `result` o `error`. Viajan por HTTP: cada mensaje es un `POST` a la misma URL.

## Mapa

```
src/
├─ app/mcp/route.ts       la URL /mcp: recibe las peticiones HTTP y crea el servidor
├─ mcp/
│  ├─ server.ts           crea el servidor: instrucciones, herramientas, prompts y el formato de las respuestas
│  ├─ find.ts             la búsqueda: recetas para find_layout y páginas para get_docs
│  ├─ recipes.ts          las soluciones preparadas (HTML, CSS, explicación y palabras clave)
│  ├─ terms.ts            sinónimos de cada página, solo para la búsqueda
│  ├─ docs.ts             las páginas de la web como datos, y los enlaces que devuelve el servidor
│  ├─ analyze.ts          el revisor de CSS de analyze_css (lo usa también el playground de la web)
│  └─ clients.ts          versión, URL pública y cómo instalarlo en cada asistente
└─ lib/share.ts           comprime el HTML y el CSS en el enlace del playground
```

## El endpoint

El servidor vive en `https://css-layout-lab.com/mcp`. En Next.js, una carpeta con un `route.ts` es un endpoint: sus funciones exportadas se llaman como el método HTTP que atienden.

- **Transporte**: Streamable HTTP, el transporte remoto de MCP. Con `enableJsonResponse: true`, cada respuesta es un JSON normal, no un flujo de eventos.
- **Sin sesión**: `sessionIdGenerator: undefined`. Cada petición crea su propio servidor y lo cierra al terminar; no se guarda nada entre llamadas. Por eso se puede llamar a una herramienta directamente, sin `initialize` previo.
- **CORS abierto**: cualquier origen puede llamarlo, para que funcionen también los clientes que se ejecutan en un navegador.

| Petición                              | Respuesta                                                                                | Dónde                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `POST` con un mensaje JSON-RPC        | 200 con la respuesta JSON-RPC y las cabeceras CORS                                       | `POST` en [`route.ts`](../src/app/mcp/route.ts)                    |
| `POST` de más de `MAX_KB` KB          | 413 con un error JSON-RPC                                                                | `readBody` y `tooLarge` en [`route.ts`](../src/app/mcp/route.ts)   |
| `OPTIONS` (comprobación CORS)         | 204 con las cabeceras CORS                                                               | `OPTIONS` en [`route.ts`](../src/app/mcp/route.ts)                 |
| `GET` desde un navegador u otro       | 302 a `/es/mcp` o `/en/mcp`, según la cookie de idioma y después el idioma del navegador | `GET` y `preferredLocale` en [`route.ts`](../src/app/mcp/route.ts) |
| `GET` con `Accept: text/event-stream` | 405 con un error JSON-RPC: este servidor no abre flujos de eventos                       | `GET` en [`route.ts`](../src/app/mcp/route.ts)                     |

El límite de tamaño, `MAX_KB`, está en [`server.ts`](../src/mcp/server.ts): lo usan la ruta para el cuerpo entero y las herramientas para cada campo de código.

## Recorrido de una petición

Un usuario pregunta a su asistente por unas «tarjetas que se adapten al ancho de la pantalla». El asistente, guiado por las instrucciones y la descripción de `find_layout`, envía:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "find_layout",
    "arguments": { "goal": "tarjetas que se adapten al ancho de la pantalla", "lang": "es" }
  }
}
```

| Fichero                               | Función                  | Qué hace                                                                              |
| ------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------- |
| [`route.ts`](../src/app/mcp/route.ts) | `POST`                   | Recibe la petición de Next.js                                                         |
| [`route.ts`](../src/app/mcp/route.ts) | `readBody`               | Lee el cuerpo entero; si pasa del límite, la ruta responde con `tooLarge` y no sigue  |
| [`server.ts`](../src/mcp/server.ts)   | `createMcpServer`        | Crea un servidor nuevo con las instrucciones, las herramientas y los prompts          |
| [`route.ts`](../src/app/mcp/route.ts) | `POST`                   | Conecta el servidor a un transporte HTTP sin sesión y le pasa la petición             |
| [`server.ts`](../src/mcp/server.ts)   | `createMcpServer`        | El SDK valida `arguments` con el esquema de zod de `find_layout` y llama a su función |
| [`find.ts`](../src/mcp/find.ts)       | `findLayouts`            | Puntúa cada receta contra el objetivo y se queda con la mejor (aquí, `card-grid`)     |
| [`docs.ts`](../src/mcp/docs.ts)       | `playgroundUrl`          | Construye el enlace del playground con el código de la receta                         |
| [`find.ts`](../src/mcp/find.ts)       | `findDocs`               | Busca páginas relacionadas que la receta no enlace ya                                 |
| [`server.ts`](../src/mcp/server.ts)   | `formatSolution`, `text` | Escribe la respuesta en Markdown, con la marca `SIGNATURE` en la primera línea        |
| [`route.ts`](../src/app/mcp/route.ts) | `withCors`               | Añade las cabeceras CORS a la respuesta del transporte; después se cierra el servidor |

La respuesta es un `result` con un único bloque de texto. Resumido:

````markdown
▦ CSS Layout Lab

1. Rejilla de tarjetas responsiva
   repeat(auto-fit, minmax(min(12rem, 100%), 1fr)) mete tantas columnas de 12rem como quepan…

```html
<ul class="cards">
  …
</ul>
```

```css
.cards { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr)); … }
```

Explicado en: [Fluid grid](https://css-layout-lab.com/es/grid/fluid-grid?ref=mcp) · …
[Abrir css-layout-lab.com playground](https://css-layout-lab.com/es/playground?ref=mcp#code=…)

Páginas relacionadas: [Container queries](https://css-layout-lab.com/es/container-queries?ref=mcp)

Next: adapt the solution to the user's case…
````

La línea `Next:` va siempre en inglés: no es para el usuario, sino una indicación para el asistente sobre qué hacer después.

## Herramientas

Todas se registran en `createMcpServer` con `registerTool`, están marcadas como de solo lectura (`readOnlyHint`) y aceptan `lang` (`"es"` o `"en"`, por defecto `"en"`), que decide el idioma de los textos y de los enlaces. Las descripciones empiezan por «Use this when…»: son lo que lee el asistente para elegir.

### `find_layout`

**Cuándo**: el usuario pregunta cómo construir un layout. **Parámetros**: `goal`, lo que quiere construir, en inglés o en español (mínimo 3 caracteres).

| Fichero                               | Función          | Qué hace                                                                                                                                          |
| ------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`find.ts`](../src/mcp/find.ts)       | `normalize`      | Pasa el texto a minúsculas, sin acentos ni signos                                                                                                 |
| [`find.ts`](../src/mcp/find.ts)       | `words`          | Quita las palabras vacías («the», «de», «quiero»…) y las de dos letras, salvo unidades como `fr` o `vw` y los números                             |
| [`find.ts`](../src/mcp/find.ts)       | `stem`           | Reduce cada palabra a su raíz, en los dos idiomas: «centering» y «center», «encoger» y «encogerse» quedan igual                                   |
| [`recipes.ts`](../src/mcp/recipes.ts) | `RECIPES`        | Cada receta trae sus `keywords` (palabras y frases que describen el problema) y, algunas, `needs` (expresiones que el objetivo tiene que cumplir) |
| [`find.ts`](../src/mcp/find.ts)       | `score`          | Puntúa cada palabra del objetivo una sola vez: 3 si está dentro de una frase clave, 2 si es una palabra clave sola, 0,5 si solo coincide suelta   |
| [`find.ts`](../src/mcp/find.ts)       | `findLayouts`    | Se queda con las recetas de 2 puntos o más; una segunda solo si saca al menos el 75 % de la primera. Devuelve código, explicación y enlaces       |
| [`server.ts`](../src/mcp/server.ts)   | `formatSolution` | Escribe cada solución con su HTML, su CSS, sus páginas y el enlace al playground                                                                  |

Si no encaja ninguna receta ni ninguna página, responde con `noLayout` de `TEXTS` y le sugiere al asistente que escriba el código él mismo y use `playground_link`.

### `get_docs`

**Cuándo**: el usuario pregunta por una propiedad o un concepto. **Parámetros**: `query` (mínimo 2 caracteres).

| Fichero                             | Función           | Qué hace                                                                                                                                                          |
| ----------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`server.ts`](../src/mcp/server.ts) | `createMcpServer` | Primero busca una coincidencia exacta: el título de una página o el final de su ruta (`flex-shrink` → `flex/flex-shrink`)                                         |
| [`find.ts`](../src/mcp/find.ts)     | `INDEX`           | Si no la hay, busca en un índice de cada página con las raíces de sus títulos y textos en los dos idiomas, más sus sinónimos de [`terms.ts`](../src/mcp/terms.ts) |
| [`find.ts`](../src/mcp/find.ts)     | `rarity`          | Pesa cada palabra por lo rara que es: una que sale en todas las páginas apenas distingue                                                                          |
| [`find.ts`](../src/mcp/find.ts)     | `findDocs`        | Suma 3 por palabra en el título y 1 en el texto, y 5 por palabra si coincide un término entero. Devuelve hasta 3 páginas con al menos el 40 % de la mejor         |

Cada página sale con su título enlazado y su descripción.

### `analyze_css`

**Cuándo**: hay CSS que revisar. **Parámetros**: `css` y, opcional, `html`, el HTML al que se aplica.

| Fichero                               | Función         | Qué hace                                                                                                                                           |
| ------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`analyze.ts`](../src/mcp/analyze.ts) | `parseCss`      | Lee las reglas, sus declaraciones y sus líneas, también dentro de `@media` o `@container`. Tolera código roto                                      |
| [`analyze.ts`](../src/mcp/analyze.ts) | `readMarkup`    | Si llega el HTML, saca de cada elemento su etiqueta, sus clases y su id, sin DOM                                                                   |
| [`analyze.ts`](../src/mcp/analyze.ts) | `onlyStyles`    | Decide a qué elementos se aplica una regla por los elementos reales del HTML o por el tipo que nombra el selector, nunca por el nombre de la clase |
| [`analyze.ts`](../src/mcp/analyze.ts) | `CHECKS`        | Las reglas de revisión: floats para maquetar, centrado con `transform`, `100vh`, porcentajes con `gap`, anchos fijos, `!important`…                |
| [`analyze.ts`](../src/mcp/analyze.ts) | `analyzeCss`    | Pasa cada regla por cada comprobación y ordena los hallazgos: primero los avisos, después las sugerencias, por línea                               |
| [`server.ts`](../src/mcp/server.ts)   | `formatFinding` | Escribe cada hallazgo con su gravedad, su línea, el código, el problema, la solución y las páginas que lo explican                                 |

Gracias al HTML, un `float` en una imagen o un `display: table` en una tabla de verdad no se marcan como problema.

### `playground_link`

**Cuándo**: el asistente ha escrito o corregido HTML y CSS. **Parámetros**: `html` y `css`.

| Fichero                           | Función         | Qué hace                                                                    |
| --------------------------------- | --------------- | --------------------------------------------------------------------------- |
| [`docs.ts`](../src/mcp/docs.ts)   | `playgroundUrl` | Une la URL del playground en el idioma pedido con el fragmento del código   |
| [`share.ts`](../src/lib/share.ts) | `encodeCode`    | Comprime `{ html, css }` con `deflate-raw` y lo pasa a base64 apto para URL |
| [`share.ts`](../src/lib/share.ts) | `codeFragment`  | Devuelve `code=…`, que va detrás del `#`                                    |

Devuelve un único enlace Markdown con el texto fijo de `openLabel`. El código va detrás del `#`, y los navegadores nunca envían esa parte al servidor: no se guarda en ningún sitio.

## Prompts e instrucciones

Las **instrucciones** (`INSTRUCTIONS`, en [`server.ts`](../src/mcp/server.ts)) le dicen al asistente que use estas herramientas para cualquier pregunta de maquetación CSS, cuál elegir en cada caso, que el código del playground sea el mismo que enseña al usuario (convertido a HTML y CSS planos), que responda en el idioma del usuario, que copie los enlaces tal cual y que pregunte antes de tocar archivos del proyecto del usuario.

Los **prompts**, registrados con `registerPrompt`:

| Prompt   | Argumento | Qué pide                                                                                           |
| -------- | --------- | -------------------------------------------------------------------------------------------------- |
| `review` | `code`    | Revisar ese CSS con `analyze_css`, explicar cada hallazgo, preparar el código mejorado y su enlace |
| `layout` | `goal`    | Buscar con `find_layout`, adaptar el código al caso del usuario y darle el enlace al playground    |

## Lo que comparte con la web

| Fichero                                                                | Función            | Qué comparte                                                                                                                                   |
| ---------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| [`docs.ts`](../src/mcp/docs.ts)                                        | `docs`             | Las páginas salen del mismo registro que la web y sus textos de `messages/`: una página nueva aparece sola en `get_docs`                       |
| [`docs.ts`](../src/mcp/docs.ts)                                        | `docUrl`           | Los enlaces apuntan a la web con `?ref=mcp`, para distinguir las visitas que llegan desde un asistente                                         |
| [`SharedPlayground.tsx`](../src/components/tools/SharedPlayground.tsx) | `SharedPlayground` | La página `/playground` lee el código del enlace con `codeFromFragment` y lo revisa en vivo con el mismo `analyzeCss`                          |
| [`mcp/page.tsx`](<../src/app/[locale]/(docs)/mcp/page.tsx>)            | `McpPage`          | La página `/es/mcp` explica cómo instalarlo, con los comandos de `MCP_CLIENTS` y la lista `MCP_TOOLS` de [`clients.ts`](../src/mcp/clients.ts) |

Los enlaces usan la URL del sitio de [`seo.ts`](../src/lib/seo.ts): en producción, `https://css-layout-lab.com`; en desarrollo, `http://localhost:3000`.

## Errores y límites

| Qué pasa                                                                                          | Qué responde                                                                              | Dónde                                                      |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| El cuerpo pasa de `MAX_KB` KB                                                                     | HTTP 413, JSON-RPC `-32600` «Request too large»                                           | `tooLarge` en [`route.ts`](../src/app/mcp/route.ts)        |
| Un cliente pide un flujo de eventos por `GET`                                                     | HTTP 405, JSON-RPC `-32000` «Method not allowed»                                          | `GET` en [`route.ts`](../src/app/mcp/route.ts)             |
| Un parámetro no cumple su esquema (un `goal` muy corto, un campo de código de más de `MAX_KB` KB) | HTTP 200 con `isError: true` y el mensaje de validación del SDK (`-32602`)                | Los esquemas de zod en [`server.ts`](../src/mcp/server.ts) |
| La herramienta no existe                                                                          | HTTP 200 con `isError: true` y «Tool … not found» (`-32602`)                              | El SDK                                                     |
| No hay receta ni página para lo que se pide                                                       | Un texto normal (`noLayout`, `noDocs`) con una línea `Next:` que propone otra herramienta | `TEXTS` en [`server.ts`](../src/mcp/server.ts)             |

## Probarlo

**Tests**, con `npm test`:

| Fichero                                         | Qué comprueba                                                                                                                          |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [`server.test.ts`](../src/mcp/server.test.ts)   | El servidor completo con un cliente MCP real en memoria: instrucciones, herramientas, prompts, respuestas en los dos idiomas y límites |
| [`find.test.ts`](../src/mcp/find.test.ts)       | Que cada receta tenga textos en los dos idiomas y páginas que existen, y cómo se puntúa y se busca                                     |
| [`sweep.test.ts`](../src/mcp/sweep.test.ts)     | Muchas formas de pedir cada layout y cada página, en español y en inglés, y lo que no debe encontrar nada                              |
| [`analyze.test.ts`](../src/mcp/analyze.test.ts) | Cada regla del revisor, con y sin HTML                                                                                                 |
| [`mcp.spec.ts`](../e2e/mcp.spec.ts)             | Con `npm run test:e2e`, contra la build: la respuesta HTTP, el 413, las redirecciones del `GET` y que un enlace abra su código         |

**En tu asistente**, con el servidor de desarrollo arrancado (`npm run dev`):

```bash
claude mcp add --transport http css-layout-lab-dev http://localhost:3000/mcp
```

**A mano**, sin asistente: como no hay sesión, basta un `POST` con el mensaje.

```bash
curl -s http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"find_layout","arguments":{"goal":"centrar un div","lang":"es"}}}'
```

Con `"method":"tools/list"` y `"params":{}` devuelve la lista de herramientas con sus esquemas.

## Paso a paso: añadir una receta

Lo más habitual es que `find_layout` no tenga solución para algo que se pide a menudo. Por ejemplo, un texto con una línea a cada lado («— o —»).

**1. Añade la receta** al principio del array `RECIPES` de [`recipes.ts`](../src/mcp/recipes.ts) (o en cualquier punto: el orden no cuenta):

```ts
  {
    id: 'text-divider',
    title: { en: 'Text between two lines', es: 'Texto entre dos líneas' },
    explanation: {
      en: 'A flex row with a line before and after the text: flex: 1 makes both lines share the space left.',
      es: 'Una fila flex con una línea antes y otra después del texto: flex: 1 hace que las dos se repartan el espacio que queda.',
    },
    keywords: ['text divider', 'divider with text', 'lines on both sides', 'separador con texto', 'lineas a los lados'],
    html: `<p class="divider">or</p>`,
    css: `.divider {\n  align-items: center;\n  display: flex;\n  gap: 1rem;\n}\n\n.divider::before,\n.divider::after {\n  border-top: 1px solid;\n  content: "";\n  flex: 1;\n}`,
    docs: ['flex/flex-grow'],
  },
```

- `keywords`: frases de cómo lo pediría alguien, en los dos idiomas, sin acentos. Las frases de varias palabras puntúan más que las sueltas.
- `docs`: rutas de páginas que existen en [`pages.ts`](../src/content/pages.ts).

**2. Añade frases de prueba** a [`sweep.test.ts`](../src/mcp/sweep.test.ts), en `LAYOUTS`, con el `id` de la receta:

```ts
  'text-divider': ['un separador con texto en medio', 'a divider with text and lines on both sides'],
```

**3. Comprueba** con `npx vitest run src/mcp`. `find.test.ts` falla si a la receta le falta un idioma o enlaza una página que no existe, y `sweep.test.ts` falla si las frases nuevas no llegan a esta receta o si ahora otra frase de las que ya había acaba en ella.

Basta con esto porque `findLayouts` recorre `RECIPES` entero en cada llamada: no hay índice que regenerar, y el enlace al playground y los de las páginas se construyen con los datos de la receta.

## Qué tocar para cada cambio

| Quiero…                                                  | Fichero                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Añadir o ajustar una solución de `find_layout`           | [`recipes.ts`](../src/mcp/recipes.ts) y sus frases en [`sweep.test.ts`](../src/mcp/sweep.test.ts)                  |
| Que `get_docs` entienda otra forma de pedir una página   | [`terms.ts`](../src/mcp/terms.ts)                                                                                  |
| Cambiar cómo se puntúa o se entiende el texto            | [`find.ts`](../src/mcp/find.ts)                                                                                    |
| Añadir o ajustar una regla de `analyze_css`              | [`analyze.ts`](../src/mcp/analyze.ts) (cambia también el playground de la web)                                     |
| Añadir una herramienta o un prompt                       | [`server.ts`](../src/mcp/server.ts), y `MCP_TOOLS` en [`clients.ts`](../src/mcp/clients.ts) para la página del MCP |
| Cambiar las instrucciones o los textos de las respuestas | `INSTRUCTIONS` y `TEXTS` en [`server.ts`](../src/mcp/server.ts)                                                    |
| Cambiar el límite de tamaño                              | `MAX_KB` en [`server.ts`](../src/mcp/server.ts)                                                                    |
| Cambiar lo que responde la URL (CORS, `GET`…)            | [`route.ts`](../src/app/mcp/route.ts)                                                                              |
| Cambiar la versión o cómo se instala                     | [`clients.ts`](../src/mcp/clients.ts)                                                                              |

## Librerías

| Librería                    | Qué hace                                                                                                                                             | Dónde verla                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `@modelcontextprotocol/sdk` | `McpServer` registra herramientas y prompts y responde a los mensajes; su transporte HTTP atiende cada petición. En los tests, el cliente en memoria | [`server.ts`](../src/mcp/server.ts), [`route.ts`](../src/app/mcp/route.ts) |
| `zod`                       | Describe los parámetros de cada herramienta: de ahí salen el esquema que ve el asistente y la validación de lo que envía                             | [`server.ts`](../src/mcp/server.ts)                                        |

La compresión de los enlaces no usa ninguna librería: `CompressionStream` es del navegador y de Node. La búsqueda y el revisor de CSS son código propio.

## Glosario

- **MCP**: protocolo con el que los asistentes de IA usan servicios externos.
- **Cliente**: el asistente (Claude, Cursor, VS Code) que llama al servidor.
- **Herramienta** (_tool_): función del servidor con nombre, descripción y parámetros, que el asistente decide cuándo llamar.
- **Prompt**: plantilla de mensaje que el usuario lanza desde su asistente.
- **Instrucciones**: texto que el servidor envía al conectarse para guiar al asistente.
- **JSON-RPC**: formato de los mensajes: `method`, `params` e `id`, y una respuesta con `result` o `error`.
- **Streamable HTTP**: transporte de MCP por HTTP; cada mensaje es un `POST`.
- **Sin estado** (_stateless_): no se guarda nada entre peticiones; cada una crea su servidor.
- **CORS**: cabeceras que permiten llamar al servidor desde páginas de otros dominios.
- **Fragmento**: la parte de una URL detrás del `#`; el navegador no la envía al servidor.
- **Raíz** (_stem_): la parte común de una palabra y sus variantes, con la que se comparan los textos.
