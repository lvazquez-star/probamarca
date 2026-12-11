# Bitácora de desarrollo de ProbaMarca (11 de diciembre de 2026)

Este proyecto se construyó el día del hackatón, en una sola sesión de trabajo conversando con Claude, sin usar Git durante el desarrollo. Por eso el repositorio se subió de una vez y tiene un solo commit. Esta bitácora reconstruye el orden real del trabajo. Las horas son de Guadalajara y salen de los mensajes de la sesión; no tengo hora exacta de la primera parte.

## Primera parte de la sesión (antes de las 13:12)
- Lluvia de ideas de una app legal de propiedad intelectual. Elegí el expediente de prueba de uso de marca.
- Definí los requisitos desde mi práctica: facturas que no sirven (sin la marca, al público en general), tickets que el IMPI trata como indicio, adminiculación de pruebas, clientes que tiran los documentos, vigilancia de marcas parecidas y requerimiento, y aprobación del abogado en todo.
- Se leyeron las reglas del hackatón y la Ley Federal de Protección a la Propiedad Industrial y su Reglamento (en especial el uso en el art. 121 del Reglamento y la declaración de uso en el art. 233).
- Primera versión funcional: motor de reglas (`engine.js`), interfaz, caso demo ficticio (CAFÉ ALBORADA), pruebas automáticas (12) y pruebas de navegación.
- Se corrigió un error de la similitud fonética entre nombres de marca.

## Después de las 13:12
- **13:12 a 13:26.** Leí tres resoluciones del IMPI para extraer criterios generales (no se copió texto ni datos de casos al repositorio). De ahí salieron las reglas de cómo valora el IMPI cada tipo de prueba: indicio contra prueba plena, qué acredita y qué no cada documento, y que la prueba se valora en conjunto.
- **13:11 a 13:26.** Nuevas funciones pedidas por mí: captura del título de registro, alerta de marca mal protegida (la evidencia no coincide con lo registrado), guía de pruebas por giro, cadenas de adminiculación (factura de insumos, muestra y contrato con el proveedor) y fechas de concesión y de primer uso.
- **13:26.** Aclaré que la declaración de uso es declarativa y no lleva evidencia; la evidencia se necesita en nulidad y caducidad. Se corrigieron los textos y se agregó la fecha de primer uso que sí se puede sostener.
- **13:59.** Caso de un cliente que perdió el registro por no declarar el uso y cuyas facturas las emiten dos personas. Se agregaron varios titulares o copropietarios y la revisión de continuidad del uso.
- **14:03 a 14:15.** Continuidad medida hasta la fecha de la contraparte, escrito de pruebas con anexos numerados, causa justificada de falta de uso y licencias inscritas. Las pruebas automáticas llegaron a 22.
- **14:20 a 14:52.** Guion del video, diapositiva de cómo está hecha, y video demo con subtítulos generado con Playwright y ffmpeg.
- **14:55.** Publicación en GitHub Pages.

## Cómo se usó la IA
Claude escribió el código y las pruebas a partir de mis criterios y de la ley. Yo definí el problema, decidí qué funciones agregar y revisé cada resultado. La app en sí no usa IA para decidir: las reglas son funciones explicables y todo pasa por la aprobación del abogado.
