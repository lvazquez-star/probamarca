/* ProbaMarca - caso demo ficticio.
 * Marca, titular, RFC, direcciones y enlaces son inventados. No corresponde a ninguna persona ni cliente real.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.PMDATA = factory(root.PM);
})(typeof self !== 'undefined' ? self : this, function (PM) {
  'use strict';

  var RFC_TITULAR = 'CAL210315AB7';
  var n = 0;
  function uuid() {
    n++;
    var h = (n * 2654435761 >>> 0).toString(16).padStart(8, '0');
    return h + '-4a1b-4c2d-9e3f-' + (n * 40503 >>> 0).toString(16).padStart(12, '0');
  }
  function makeCFDI(o) {
    var st = (o.importe / 1.16).toFixed(2);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="A" Folio="' + o.folio + '" Fecha="' + o.fecha + 'T14:32:00" SubTotal="' + st + '" Total="' + o.importe.toFixed(2) + '" Moneda="MXN" TipoDeComprobante="I">\n' +
      '  <cfdi:Emisor Rfc="' + RFC_TITULAR + '" Nombre="CAFÉ ALBORADA SA DE CV" RegimenFiscal="601"/>\n' +
      '  <cfdi:Receptor Rfc="' + o.rfc + '" Nombre="' + o.nombre + '" UsoCFDI="G03"/>\n' +
      '  <cfdi:Conceptos><cfdi:Concepto ClaveProdServ="90101501" Cantidad="1" Descripcion="' + o.concepto + '" ValorUnitario="' + st + '" Importe="' + st + '"/></cfdi:Conceptos>\n' +
      '  <cfdi:Complemento><tfd:TimbreFiscalDigital Version="1.1" UUID="' + uuid() + '" FechaTimbrado="' + o.fecha + 'T14:33:10"/></cfdi:Complemento>\n' +
      '</cfdi:Comprobante>';
  }
  function fnvHash(s) {
    var h1 = 0x811c9dc5, h2 = 0x1b873593, out = '';
    for (var i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619); h2 = Math.imul(h2 ^ s.charCodeAt(i), 2246822519); }
    for (var k = 0; k < 8; k++) { h1 = Math.imul(h1 ^ (h1 >>> 15), 2246822519 + k); out += (h1 >>> 0).toString(16).padStart(8, '0'); }
    return out;
  }

  function seedDemo(today) {
    var hoy = PM.parseISO(today);
    function ago(k, dia) {
      var d = PM.addMonths(hoy, -k);
      d.setUTCDate(Math.min(dia || 12, 28));
      return PM.iso(d);
    }
    var brand = {
      id: 'b1', nombre: 'CAFÉ ALBORADA', tipo: 'nominativa', clase: '43',
      registro: '2 345 678 (ficticio)', titular: 'Café Alborada, S.A. de C.V.', rfcTitular: RFC_TITULAR,
      fechaRegistro: PM.iso(PM.addMonths(hoy, -36 + 1)), fechaConcesion: PM.iso(PM.addMonths(hoy, -36 + 1)), fechaPrimerUso: PM.iso(PM.addMonths(hoy, -42)), perfil: 'servicios_publico',
      items: ['Servicios de restaurante', 'Servicios de cafetería', 'Servicios de catering'],
      demo: true
    };
    var docs = [], id = 0;
    var A_OK = { marcaVisible: true, productoIdentificable: true, territorio: true, fechaVisible: true, urlVisible: true, puedeComprarse: true, contexto: true, asociaVenta: true };
    function add(tipo, k, items, o) {
      o = o || {};
      id++;
      var d = {
        id: 'd' + id, brandId: 'b1', tipo: tipo, fecha: o.fecha || ago(k, o.dia),
        nombre: o.nombre || (PM.TIPOS[tipo].label + ' ' + (o.fecha || ago(k, o.dia))),
        itemIds: items, attest: o.attest || A_OK, sellado: !!o.sellado,
        aprobacion: o.aprobacion || (id % 3 === 0 ? 'pendiente' : 'aprobado'),
        addedAt: today, demo: true
      };
      if (o.xml) { d.xml = o.xml; d.cfdi = PM.parseCFDI(o.xml); d.nombre = o.nombre; d.fecha = d.cfdi.fecha || d.fecha; }
      d.hash = fnvHash(d.nombre + d.fecha + d.tipo + id);
      docs.push(d);
      return d;
    }
    // Estados de cuenta de la terminal (tercero): cubren restaurante y cafetería
    [1, 4, 7, 10, 13, 28, 31, 34].forEach(function (k) { add('estado_cuenta', k, [0, 1], { nombre: 'Estado de cuenta terminal ' + ago(k, 28) }); });
    // Reportes del punto de venta
    [2, 5, 8, 11, 14].forEach(function (k) { add('pos_report', k, [0, 1], { nombre: 'Corte mensual POS ' + ago(k, 30) }); });
    // Tickets sueltos (débiles)
    [15, 17, 18, 20, 21, 23, 24, 25].forEach(function (k) { add('ticket', k, [0], { nombre: 'Ticket ' + ago(k, 9) }); });
    // Reportes de plataformas de reparto
    [2, 3, 6, 9, 12].forEach(function (k) { add('plataforma', k, [0], { nombre: 'Reporte plataforma de reparto ' + ago(k, 28) }); });
    // Un ticket con el signo escrito distinto a como se registró y una factura de insumos sin cadena
    add('ticket', 16, [0], { nombre: 'Ticket con nombre abreviado' }).nombreUsado = 'Alborada Express';
    add('factura_insumos', 19, [1], { nombre: 'Factura de vasos y etiquetas con la marca', attest: { marcaVisible: true, productoIdentificable: true, territorio: true, fechaVisible: true } });
    // Fotos y capturas
    add('foto', 3, [0, 1], { nombre: 'Fachada y letrero' });
    add('foto', 9, [1], { nombre: 'Barra de café y menú' });
    add('foto', 26, [0], { nombre: 'Foto sin marca visible', attest: { productoIdentificable: true, territorio: true, fechaVisible: true } });
    add('captura_web', 6, [0, 1], { nombre: 'Instagram de la marca (carta y horarios)' });
    add('captura_web', 14, [1], { nombre: 'Google Maps con reseñas' });
    add('licencia', 22, [0, 1], { nombre: 'Licencia municipal de funcionamiento' });
    add('ticket', 23, [], { nombre: 'Ticket sin ligar a un servicio' });
    // Facturas CFDI
    var f1 = ago(1, 10), f2 = ago(2, 14), f3 = ago(5, 8), f4 = ago(8, 20);
    add('cfdi_xml', 1, [0], { nombre: 'Factura A-101 Eventos del Valle', xml: makeCFDI({ folio: '101', fecha: f1, rfc: 'EVA050612QX3', nombre: 'EVENTOS DEL VALLE SA DE CV', concepto: 'Servicios de restaurante CAFÉ ALBORADA, comida ejecutiva para 40 personas', importe: 18560 }) });
    add('cfdi_xml', 2, [0], { nombre: 'Factura A-099 Eventos del Valle', xml: makeCFDI({ folio: '99', fecha: f2, rfc: 'EVA050612QX3', nombre: 'EVENTOS DEL VALLE SA DE CV', concepto: 'Servicios de restaurante CAFÉ ALBORADA, desayuno de trabajo', importe: 9280 }) });
    add('cfdi_xml', 5, [0], { nombre: 'Factura global al público en general (concepto detallado)', xml: makeCFDI({ folio: '88', fecha: f3, rfc: 'XAXX010101000', nombre: 'PUBLICO EN GENERAL', concepto: 'Servicios de restaurante CAFÉ ALBORADA, ventas del mes', importe: 142300 }) });
    add('cfdi_xml', 8, [0], { nombre: 'Factura global con concepto genérico', xml: makeCFDI({ folio: '71', fecha: f4, rfc: 'XAXX010101000', nombre: 'PUBLICO EN GENERAL', concepto: 'Consumo de alimentos', importe: 97800 }) });
    add('cfdi_xml', 3, [1], { nombre: 'Factura cafetería (nombre ausente)', xml: makeCFDI({ folio: '95', fecha: ago(3, 18), rfc: 'OFI180904KT2', nombre: 'OFICINAS DEL CENTRO SA DE CV', concepto: 'Servicio de cafetería, suministro de café y bebidas calientes', importe: 6032 }) });
    // Época anterior: sirve para nulidad por uso anterior
    var corte = PM.addMonths(hoy, -52);
    add('estado_cuenta', 0, [0], { fecha: PM.iso(PM.addMonths(hoy, -62)).slice(0, 8) + '15', nombre: 'Estado de cuenta terminal (primer uso)', aprobacion: 'aprobado' });
    add('premio', 0, [0, 1], { fecha: PM.iso(PM.addMonths(hoy, -60)).slice(0, 8) + '05', nombre: 'Nota de guía gastronómica (inauguración)', aprobacion: 'aprobado' });
    add('foto', 0, [0], { fecha: PM.iso(PM.addMonths(hoy, -58)).slice(0, 8) + '20', nombre: 'Foto de la inauguración con letrero', aprobacion: 'pendiente' });
    add('contrato', 0, [0, 2], { fecha: PM.iso(PM.addMonths(hoy, -56)).slice(0, 8) + '10', nombre: 'Contrato de evento corporativo', aprobacion: 'pendiente' });
    add('pos_report', 0, [0], { fecha: PM.iso(PM.addMonths(hoy, -55)).slice(0, 8) + '28', nombre: 'Corte de caja del trimestre', aprobacion: 'aprobado' });

    var hallazgos = [
      { id: 'h1', tipo: 'premio', titulo: 'Mejor cafetería 2026, guía Sabores de Jalisco', url: 'https://ejemplo.mx/guia-sabores-2026', fecha: ago(2, 10), fuente: 'demo', pasos: [0], nota: 'Menciona CAFÉ ALBORADA en el listado final.' },
      { id: 'h2', tipo: 'publicacion_propia', titulo: 'Publicación de Instagram con la carta de temporada', url: 'https://ejemplo.mx/instagram/cafealborada/p/123', fecha: ago(1, 20), fuente: 'demo', pasos: [0, 1], nota: '' },
      { id: 'h3', tipo: 'tercero', titulo: 'Cafe Alborada Gourmet — perfil de cafetería', url: 'https://ejemplo.mx/instagram/cafealborada.gourmet', fecha: ago(0, 3), fuente: 'demo', signo: 'Cafe Alborada Gourmet', relacion: 'misma', pasos: [0], nota: 'Cafetería en otra ciudad que usa un nombre casi idéntico.' },
      { id: 'h4', tipo: 'tercero', titulo: 'Albordada Café Express — pedidos en línea', url: 'https://ejemplo.mx/tienda/albordada-cafe', fecha: ago(0, 1), fuente: 'demo', signo: 'Albordada Café Express', relacion: 'relacionada', pasos: [], nota: '' }
    ];
    brand.contraparteDemo = PM.iso(corte);
    return { brands: [brand], docs: docs, hallazgos: hallazgos, bitacora: [] };
  }

  // Resultados que devolvería un buscador (modo demo). Sirve para el video sin depender de internet.
  function resultadosDemo(brand) {
    return [
      { titulo: brand.nombre + ' gana reconocimiento regional de cafeterías', url: 'https://ejemplo.mx/noticias/' + encodeURIComponent(brand.nombre.toLowerCase()), snippet: 'La cafetería ' + brand.nombre + ' fue distinguida por…', tipo: 'nota_prensa' },
      { titulo: 'Cafe Alborada Gourmet | Instagram', url: 'https://ejemplo.mx/instagram/cafealborada.gourmet', snippet: 'Café de especialidad y desayunos. Cafe Alborada Gourmet, abierto todos los días.', tipo: 'tercero', signo: 'Cafe Alborada Gourmet' },
      { titulo: 'Albordada Café Express — pide en línea', url: 'https://ejemplo.mx/tienda/albordada-cafe', snippet: 'Albordada Café Express: café molido y cápsulas con envío a todo México.', tipo: 'tercero', signo: 'Albordada Café Express' },
      { titulo: 'Reseñas de ' + brand.nombre + ' en Guadalajara', url: 'https://ejemplo.mx/mapas/' + encodeURIComponent(brand.nombre.toLowerCase()) + '/resenas', snippet: '4.6 de 5 con 312 reseñas de clientes.', tipo: 'resena' }
    ];
  }

  return { seedDemo: seedDemo, resultadosDemo: resultadosDemo, makeCFDI: makeCFDI, fnvHash: fnvHash };
});
