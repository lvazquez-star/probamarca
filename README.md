# ProbaMarca

Expediente de uso de marca que se revisa solo. Hecho en el hackatón de Lawgic el 11 de diciembre de 2026.

## El problema

Una marca registrada en México se pierde si no se usa. A los tres años el titular tiene que declarar el uso, y cualquiera puede pedir la caducidad si no lo hay. Cuando llega ese momento, el cliente casi nunca tiene la evidencia. Y la que tiene suele fallar:

- Las facturas dicen "venta" o "consumo", no mencionan la marca ni el producto o servicio registrado.
- Los negocios que atienden al público facturan en global, o ni siquiera facturan. Sus tickets, además, tienen poco peso porque se pueden manipular.
- Nadie liga cada documento a un producto o servicio del registro, que es lo que hay que probar (art. 120 del Reglamento de la LFPPI).
- El abogado revisa documento por documento, y los clientes los tiran o los pierden.

## Qué hace

1. **Valida cada documento al cargarlo.** Lee el CFDI (XML) y revisa timbre, emisor, receptor, concepto genérico, presencia de la marca y coincidencia con lo registrado. Para fotos, capturas, tickets y demás, pide confirmar lo que se ve y marca lo que falta. Responde con semáforo y explica cómo corregirlo.
2. **Se adapta al negocio.** Cinco perfiles (producto a distribuidores, servicios a empresas, servicios al público, comercio electrónico, franquicia) activan la evidencia que corresponde. Un restaurante no se mide con facturas.
3. **Adminicula.** Clasifica cada pieza por su origen (tercero o fedatario, cliente con respaldo, cliente solo) y cruza documentos entre sí. Un ticket gana peso cuando cuadra con el estado de cuenta de la terminal.
4. **Mapa de cobertura.** Tres años, trimestre por trimestre y por producto o servicio registrado. Se ve dónde hay huecos y qué documento agregar.
5. **Dictamen por finalidad.** Caducidad, nulidad por uso anterior y declaración de uso. Para la declaración calcula la ventana y dice qué productos o servicios conviene limitar en vez de declarar.
6. **Radar de internet.** Guarda premios, notas y publicaciones como indicios, con la ruta para convertirlos en prueba reforzada (copia íntegra, NOM-151, fe de hechos, documento de tercero). También detecta terceros con signos parecidos usando similitud fonética en español.
7. **Requerimiento.** Prepara el cease & desist y el reporte para la red social. Antes de enviarlo revisa si el propio expediente aguanta un contraataque de caducidad.
8. **Todo pasa por el abogado.** La vista de Abogado es la única que aprueba documentos, dictámenes y envíos. Si el cliente edita algo ya aprobado, vuelve a revisión. Todo queda en una bitácora.

## Cómo probarla

No necesita instalación ni servidor.

```
git clone <este repositorio>
cd probamarca
# abre index.html en el navegador, o:
python3 -m http.server 8000   # y entra a http://localhost:8000
```

Pulsa **Caso demo** para cargar una marca ficticia (CAFÉ ALBORADA, clase 43) con 43 documentos. En la carpeta `ejemplos/` hay dos facturas XML (una con concepto genérico y una buena) y un ticket para arrastrar a la pestaña Expediente.

Pruebas del motor de reglas:

```
node tests/engine.test.js
```

## Cómo está construida

- HTML, CSS y JavaScript sin dependencias ni compilación. Nada que instalar y ningún código de terceros.
- `engine.js`: motor de reglas con funciones puras (validación, cobertura, dictamen, similitud, plantillas). Corre igual en el navegador y en Node, y por eso se puede probar.
- `data.js`: caso demo ficticio.
- `app.js` y `styles.css`: interfaz.
- Los datos se guardan en el navegador de quien usa la app (localStorage e IndexedDB). Cada archivo recibe una huella SHA-256 al cargarse.

## Cómo se usó la IA

Todo el proyecto se construyó hoy con Claude, el asistente de Anthropic, trabajando con una abogada de propiedad intelectual que fijó los criterios jurídicos. Claude se usó para:

- Leer la ley y el reglamento y traducir sus criterios a reglas (por ejemplo, el art. 121 del Reglamento define el uso como transacciones en número relevante, no esporádicas ni aparentes).
- Diseñar el motor de reglas, escribir la interfaz y las pruebas, y revisar la app en un navegador automatizado.
- Redactar las plantillas del requerimiento.

La app misma funciona con reglas deterministas. Es una decisión de diseño: un despacho necesita poder explicar por qué un documento salió en rojo.

## Límites, dichos con claridad

- **No garantiza el resultado ante el IMPI.** Mide la cobertura del expediente. La valoración de suficiencia es del abogado.
- **Los umbrales son criterios internos** (`CRITERIOS` en `engine.js`), ajustables por cada despacho. No son un estándar legal.
- **La app no emite sellos NOM-151.** Registra la huella del archivo y recomienda sellarlo con un prestador autorizado o certificarlo ante notario. La fecha de carga en la app no es fecha cierta.
- **No consulta el estatus del CFDI en el SAT.** Lo avisa en la revisión.
- **El radar** trae un modo demo con resultados de ejemplo y un conector opcional a Google Programmable Search (API key y buscador propios). El envío de reportes a redes lo hace una persona autorizada; la app deja el texto listo y abre el Centro de ayuda.
- Los datos del caso demo son ficticios. No hay información de clientes en este repositorio.

## Siguientes pasos

Lectura de PDFs e imágenes con visión para extraer fecha, marca y concepto; integración con un prestador de NOM-151; consulta de estatus de CFDI; recordatorios por correo o WhatsApp para que el cliente suba su evidencia cada mes.

## Cómo valora la prueba (criterios generales)

Las reglas reflejan criterios generales que el IMPI aplica en procedimientos de nulidad y caducidad. No hay texto ni datos de ningún caso real en este repositorio.

- Documentos privados unilaterales (tickets, capturas, catálogos, publicidad, notas de prensa, declaraciones juradas) se tratan como indicio y piden adminicularse con otros medios.
- La fe de hechos notarial da fe de lo que el notario vio en su fecha. No prueba por sí misma titularidad ni uso real.
- Las facturas de compra o importación prueban la compra, no la comercialización.
- La prueba se valora en conjunto, no documento por documento.
- Todo documento debe ligarse a los productos o servicios amparados y mostrar la marca tal como se registró.

## Alertas de protección

La pestaña Marca compara lo registrado (tipo de marca, productos o servicios, fecha de concesión y fecha de primer uso) con la evidencia: uso de algo no amparado, signo usado distinto al registrado, amparado sin uso, primer uso sin evidencia fuerte, plazo de declaración y cadenas de adminiculación (insumos + muestra + contrato con el proveedor). Todo lo revisa y decide el abogado.

## Fecha de primer uso que se puede sostener

La declaración de uso es un trámite declarativo y no lleva evidencia. La evidencia se necesita en los procedimientos ante el IMPI (nulidad por uso anterior, caducidad, o para demostrar la fecha de primer uso declarada). La app calcula la fecha más antigua que hoy podrías respaldar: una fecha cuenta si en los seis meses siguientes hay un documento que se sostiene solo (de tercero o con fecha cierta) o dos tipos de documento que se adminiculan. Muestra qué documentos más antiguos no la sostienen y qué falta para ir más atrás. Es una guía; el abogado decide qué fecha declarar.

## Varios emisores y continuidad

Cuando dos personas emiten las facturas y documentos, el uso de quien no es titular solo cuenta si es copropietario o licenciatario. En la pestaña Marca se capturan los otros titulares (Nombre | RFC); si hay evidencia de alguien que no figura, la app avisa y sugiere solicitar el registro en copropiedad o formalizar una licencia. También revisa que, desde la fecha de primer uso sostenible, haya evidencia en cada trimestre (uso ininterrumpido), sumando lo que emiten todos los titulares.

## Escrito de pruebas, causa justificada y licencias

- **Escrito de pruebas (PDF):** desde Dictamen genera una lista numerada con solo los documentos aprobados por el abogado. Cada prueba indica su naturaleza, fundamento, qué acredita, su alcance y con qué otras pruebas se adminicula. Es un borrador que el abogado revisa antes de presentar.
- **Nulidad:** el dictamen calcula el primer uso sostenible y revisa la continuidad hasta la fecha de la contraparte.
- **Causa justificada:** los periodos sin uso con causa justificada declarada se tratan como cubiertos, y se avisa que la causa debe acreditarse.
- **Licencias:** el uso de un licenciatario con licencia inscrita cuenta como del titular. Si no está inscrita, la app avisa.

## Demo en línea y pruebas

- Demo publicada: https://lvazquez-star.github.io/probamarca/?demo=1 (carga el caso ficticio CAFÉ ALBORADA).
- Pruebas del motor de reglas: `npm test` o `node tests/engine.test.js`.
- El orden real del desarrollo de hoy está en `BITACORA.md`.
