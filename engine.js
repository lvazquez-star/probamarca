/* ProbaMarca - motor de reglas.
 * Funciones puras, sin dependencias, para que corran igual en el navegador y en Node.
 * Los criterios de suficiencia son internos y ajustables (ver CRITERIOS); no son un estándar legal.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PM = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- utilidades ---------- */
  function norm(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }
  var STOP = ['de', 'la', 'el', 'y', 'en', 'para', 'del', 'los', 'las', 'con', 'a', 'por', 'un', 'una', 'al', 'se', 'o', 'e'];
  function tokens(s) {
    return norm(s).split(' ').filter(function (t) { return t && STOP.indexOf(t) < 0; })
      .map(function (t) { return t.length > 3 && /s$/.test(t) ? t.slice(0, -1) : t; });
  }
  function overlap(a, b) {
    var A = tokens(a), B = tokens(b);
    if (!A.length || !B.length) return 0;
    var common = A.filter(function (t, i) { return B.indexOf(t) >= 0 && A.indexOf(t) === i; }).length;
    return common / Math.min(A.length, B.length);
  }
  function parseISO(s) {
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (!m) return null;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function addMonths(d, n) {
    var r = new Date(d.getTime());
    r.setUTCMonth(r.getUTCMonth() + n);
    return r;
  }
  function quarterIndex(d) { return d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3); }
  function quarterLabel(idx) { return Math.floor(idx / 4) + '-T' + ((idx % 4) + 1); }
  function lastQuarters(today, n) {
    var end = quarterIndex(parseISO(today)), out = [];
    for (var i = n - 1; i >= 0; i--) out.push(end - i);
    return out;
  }
  function decodeEnt(s) {
    return String(s).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); })
      .replace(/&amp;/g, '&');
  }

  /* ---------- catálogos ---------- */
  // base: 3 alto (tercero / fedatario / autoridad), 2 medio, 1 bajo
  // valor: cómo suele valorarlo el IMPI (criterios observados en resoluciones de nulidad y caducidad)
  var TIPOS = {
    cfdi_xml: { label: 'Factura CFDI (XML)', origen: 'cliente con timbre SAT', base: 2, fechaCierta: true, accept: '.xml', valor: 'mixto',
      acredita: 'Una operación comercial con fecha cierta (timbre del SAT), con emisor, receptor y concepto.',
      noAcredita: 'No prueba por sí sola el uso de la marca: depende de que el concepto la mencione y describa lo registrado.',
      como: 'Pide a quien factura que incluya la marca y el producto o servicio registrado en el concepto.' },
    factura_pdf: { label: 'Factura (PDF o imagen)', origen: 'cliente', base: 1, fechaCierta: false, accept: '.pdf,image/*', valor: 'indicio',
      acredita: 'Una operación comercial, si trae la marca y el producto o servicio.',
      noAcredita: 'Sin el XML timbrado no hay fecha cierta verificable.',
      como: 'Conserva siempre el XML y el PDF juntos.' },
    ticket: { label: 'Ticket o nota de venta', origen: 'cliente', base: 1, fechaCierta: false, accept: '.pdf,image/*', valor: 'indicio',
      acredita: 'Que alguien expidió el comprobante y la fecha; si trae la marca impresa, que se usó en esa operación.',
      noAcredita: 'Sin la marca impresa no la relaciona con nada. Aun con ella, el IMPI lo trata como indicio porque lo elabora el propio titular.',
      como: 'Imprime la marca en el ticket y conserva el corte de caja y el estado de cuenta del mismo periodo.' },
    pos_report: { label: 'Reporte del punto de venta o corte de caja', origen: 'cliente', base: 2, fechaCierta: false, accept: '.pdf,.csv,.xlsx,image/*', valor: 'indicio',
      acredita: 'Continuidad y volumen de ventas por periodo.',
      noAcredita: 'Es un documento del propio negocio; vale más cuando cuadra con depósitos y facturas.',
      como: 'Exporta el corte mensual con el nombre comercial en el encabezado.' },
    estado_cuenta: { label: 'Estado de cuenta de terminal bancaria', origen: 'tercero', base: 3, fechaCierta: true, accept: '.pdf,.csv,image/*', valor: 'mixto',
      acredita: 'Cobros reales procesados por un tercero (el banco), con fechas y montos.',
      noAcredita: 'No dice qué marca se usó; hay que ligarlo con el negocio o el nombre comercial.',
      como: 'Descarga cada mes el estado de cuenta de la terminal en PDF.' },
    plataforma: { label: 'Reporte de plataforma (reparto, marketplace)', origen: 'tercero', base: 3, fechaCierta: true, accept: '.pdf,.csv,.xlsx,image/*', valor: 'mixto',
      acredita: 'Pedidos y pagos registrados por un tercero con el nombre comercial.',
      noAcredita: 'Hay que mostrar que el nombre de la tienda es la marca registrada.',
      como: 'Descarga el reporte mensual de ventas de cada plataforma.' },
    foto: { label: 'Fotografía de producto, local o letrero', origen: 'cliente', base: 1, fechaCierta: false, accept: 'image/*', valor: 'indicio',
      acredita: 'Cómo se ve la marca en el producto, el local o el letrero.',
      noAcredita: 'No acredita fecha ni venta. Sin circunstancias de modo, tiempo y lugar, el IMPI la trata como indicio.',
      como: 'Toma la foto con contexto (fachada, empaque con lote) y certifícala con NOM-151 o fe de hechos.' },
    captura_web: { label: 'Captura de sitio web o red social', origen: 'cliente', base: 1, fechaCierta: false, accept: 'image/*,.pdf', valor: 'indicio',
      acredita: 'Que una página existía y qué decía en un momento.',
      noAcredita: 'Es una impresión unilateral: no prueba uso real en México ni la fecha de primer uso. Las impresiones de Wayback Machine tampoco bastan solas.',
      como: 'Con URL y hora visibles, sellada con NOM-151 y, si es clave, con fe de hechos.' },
    publicidad: { label: 'Publicidad o material impreso', origen: 'cliente', base: 1, fechaCierta: false, accept: '.pdf,image/*', valor: 'indicio',
      acredita: 'Difusión de la marca en fechas determinadas.',
      noAcredita: 'No prueba que se vendió el producto o servicio. Los catálogos se valoran como indicio.',
      como: 'Conserva el original con fecha y la factura de impresión o de la pauta.' },
    contrato: { label: 'Contrato o pedido con un tercero', origen: 'cliente con tercero', base: 2, fechaCierta: false, accept: '.pdf,image/*', valor: 'mixto',
      acredita: 'Una relación comercial con un tercero que menciona la marca y lo contratado.',
      noAcredita: 'Un contrato privado no tiene fecha cierta por sí mismo.',
      como: 'Que el contrato nombre la marca y el producto o servicio, y ratifícalo o sella el archivo.' },
    licencia: { label: 'Licencia o permiso de autoridad', origen: 'tercero', base: 3, fechaCierta: true, accept: '.pdf,image/*', valor: 'pleno',
      acredita: 'Que una autoridad identifica el negocio con ese nombre y su fecha.',
      noAcredita: 'No dice qué se vendió.',
      como: 'Conserva la licencia y sus renovaciones.' },
    premio: { label: 'Premio, reconocimiento o nota de prensa', origen: 'tercero', base: 2, fechaCierta: false, accept: '.pdf,image/*', valor: 'indicio',
      acredita: 'Que un tercero publicó o reconoció la marca en una fecha.',
      noAcredita: 'Una nota periodística acredita su existencia y fecha, no la titularidad, el uso real en México ni la fecha cierta de primer uso.',
      como: 'Guarda el original y pide constancia al organizador o al medio.' },
    exportacion: { label: 'Documento de exportación', origen: 'tercero', base: 3, fechaCierta: true, accept: '.pdf,.xml,image/*', valor: 'pleno',
      acredita: 'Salida de producto con la marca, documentada ante la aduana.',
      noAcredita: 'Debe identificar la marca o el producto registrado.',
      como: 'Conserva pedimentos y facturas de exportación.' },
    nom151: { label: 'Constancia NOM-151 (sello de tiempo)', origen: 'tercero', base: 3, fechaCierta: true, accept: '.pdf,.txt,.xml', valor: 'mixto',
      acredita: 'Que un archivo existía en una fecha y no se alteró (integridad).',
      noAcredita: 'No dice qué contiene el archivo: solo da fecha cierta e integridad.',
      como: 'Solicítala a un prestador autorizado para cada archivo clave.' },
    fe_hechos: { label: 'Fe de hechos notarial', origen: 'fedatario', base: 3, fechaCierta: true, accept: '.pdf,image/*', valor: 'pleno',
      acredita: 'Lo que el notario vio: existencia, accesibilidad y contenido visible en la fecha del acta.',
      noAcredita: 'No acredita titularidad ni uso real, ni que el contenido existiera antes de la fecha del acta.',
      como: 'Hazla en el lugar o la página donde se usa la marca y complétala con facturas y documentos de terceros.' },
    declaracion_jurada: { label: 'Declaración jurada o ratificación notarial', origen: 'cliente', base: 1, fechaCierta: true, accept: '.pdf,image/*', valor: 'indicio',
      acredita: 'Que la persona declaró esos hechos.',
      noAcredita: 'Es un documento privado unilateral: aun ratificado ante notario no prueba el uso por sí mismo.',
      como: 'Úsala solo como apoyo de facturas, estados de cuenta y documentos de terceros.' },
    factura_insumos: { label: 'Factura de insumos con la marca (etiquetas, empaques, stickers)', origen: 'cliente con tercero', base: 1, fechaCierta: true, accept: '.xml,.pdf,image/*', valor: 'indicio',
      acredita: 'Que se compró material con la marca impresa, a un tercero y en una fecha.',
      noAcredita: 'Prueba la compra, no la venta: hay que ligarla con el producto o servicio.',
      como: 'Anexa la muestra del material, el contrato o brief con el proveedor y las ventas del periodo.' },
    contrato_proveedor: { label: 'Contrato con proveedor (diseño, imprenta, maquila)', origen: 'cliente con tercero', base: 2, fechaCierta: false, accept: '.pdf,image/*', valor: 'mixto',
      acredita: 'Que un proveedor trabajó con la marca y qué entregó.',
      noAcredita: 'No prueba la venta al público.',
      como: 'Que el contrato describa el entregable con la marca; ligalo a la factura de insumos y a la muestra.' }
  };
  var ELECTRONICOS = { captura_web: 1, foto: 1, pos_report: 1, plataforma: 1, publicidad: 1, factura_pdf: 1 };

  var PERFILES = {
    producto_distribuidores: {
      label: 'Venta de producto a distribuidores o tiendas',
      guia: 'Manda la factura con la marca y el producto en el concepto. La respaldan contratos de distribución, fotos del empaque con lote y cobros de terceros.',
      recomendados: ['cfdi_xml', 'contrato', 'foto', 'estado_cuenta', 'factura_insumos', 'contrato_proveedor'],
      mensual: ['cfdi_xml', 'foto']
    },
    servicios_empresas: {
      label: 'Servicios a empresas',
      guia: 'Mandan los contratos y las facturas con la marca en el concepto. Se refuerzan con entregables, correspondencia y estados de cuenta.',
      recomendados: ['cfdi_xml', 'contrato', 'captura_web', 'estado_cuenta'],
      mensual: ['cfdi_xml', 'contrato']
    },
    servicios_publico: {
      label: 'Servicios al público (restaurante, tienda, consultorio)',
      guia: 'La factura global no dice la marca y los tickets valen como indicio. Arma la prueba con cobros de terceros (terminal, plataformas), cortes de caja, licencia y fotos certificadas.',
      recomendados: ['estado_cuenta', 'plataforma', 'pos_report', 'licencia', 'foto', 'ticket', 'factura_insumos'],
      mensual: ['estado_cuenta', 'pos_report', 'foto']
    },
    comercio_electronico: {
      label: 'Comercio electrónico',
      guia: 'Los reportes de la plataforma y los cobros son de terceros y pesan más. Complétalos con capturas selladas y pedidos facturados.',
      recomendados: ['plataforma', 'estado_cuenta', 'captura_web', 'cfdi_xml'],
      mensual: ['plataforma', 'captura_web']
    },
    software_digital: {
      label: 'Software, apps o servicios digitales',
      guia: 'Usa los reportes de las tiendas de apps y de la pasarela de pago, capturas selladas de la app y del sitio, y contratos de suscripción.',
      recomendados: ['plataforma', 'captura_web', 'cfdi_xml', 'estado_cuenta', 'contrato'],
      mensual: ['plataforma', 'captura_web']
    },
    franquicia: {
      label: 'Franquicia o licencia a terceros',
      guia: 'El uso lo hacen otros: necesitas el contrato de licencia o franquicia y la evidencia de uso de cada licenciatario.',
      recomendados: ['contrato', 'cfdi_xml', 'foto', 'estado_cuenta'],
      mensual: ['cfdi_xml', 'foto']
    }
  };

  var FINALIDADES = {
    caducidad: 'Defensa ante caducidad por falta de uso',
    nulidad: 'Fundar nulidad por uso anterior',
    declaracion: 'Declaración de uso real y efectivo'
  };

  // Criterios internos, ajustables por el despacho. No son un estándar legal.
  var CRITERIOS = {
    caducidad: { minTrimestresConUso: 8, minTrimestresFuertes: 3, ventanaTrimestres: 12 },
    nulidad: { minDocsPrevios: 2, minTrimestresPrevios: 2 }
  };

  var ATTEST = [
    { id: 'marcaVisible', label: 'La marca se ve tal como fue registrada (nombre o diseño)', critical: true },
    { id: 'productoIdentificable', label: 'Se identifica el producto o servicio registrado', critical: true },
    { id: 'territorio', label: 'El uso ocurrió en territorio nacional (lugar)', critical: true },
    { id: 'fechaVisible', label: 'La fecha es visible o se puede comprobar (tiempo)', critical: true }
  ];
  var ATTEST_EXTRA = {
    captura_web: [
      { id: 'urlVisible', label: 'Se ve la URL completa y la hora de la captura', critical: true },
      { id: 'puedeComprarse', label: 'El sitio permite comprar o contratar en México', critical: false }
    ],
    foto: [{ id: 'contexto', label: 'Se ve el contexto (local, empaque, lote o letrero), no solo el logo', critical: false }],
    publicidad: [{ id: 'asociaVenta', label: 'La publicidad ofrece el producto o servicio registrado, no solo la marca', critical: false }]
  };
  function attestFor(tipo) { return ATTEST.concat(ATTEST_EXTRA[tipo] || []); }

  // Cómo reforzar según el tipo de evidencia que ya existe
  var REFUERZO = {
    ticket: ['estado_cuenta', 'pos_report', 'cfdi_xml'],
    pos_report: ['estado_cuenta', 'cfdi_xml'],
    foto: ['nom151', 'fe_hechos', 'estado_cuenta'],
    captura_web: ['nom151', 'fe_hechos', 'plataforma'],
    publicidad: ['estado_cuenta', 'cfdi_xml', 'nom151'],
    factura_pdf: ['cfdi_xml', 'estado_cuenta'],
    cfdi_xml: ['estado_cuenta', 'foto'],
    contrato: ['cfdi_xml', 'estado_cuenta'],
    premio: ['nom151', 'fe_hechos'],
    declaracion_jurada: ['cfdi_xml', 'estado_cuenta', 'nom151'],
    factura_insumos: ['contrato_proveedor', 'foto', 'pos_report'],
    contrato_proveedor: ['factura_insumos', 'foto', 'cfdi_xml']
  };

  /* ---------- CFDI ---------- */
  function attrs(str) {
    var out = {}, re = /([\w:.-]+)\s*=\s*"([^"]*)"/g, m;
    while ((m = re.exec(str))) out[m[1].replace(/^.*:/, '')] = decodeEnt(m[2]);
    return out;
  }
  function parseCFDI(xml) {
    if (!/Comprobante\b/.test(xml)) return null;
    var c = /<(?:[\w]+:)?Comprobante\b([^>]*)>/i.exec(xml);
    if (!c) return null;
    var comp = attrs(c[1]);
    var em = /<(?:[\w]+:)?Emisor\b([^>]*?)\/?>/i.exec(xml);
    var re = /<(?:[\w]+:)?Receptor\b([^>]*?)\/?>/i.exec(xml);
    var tf = /<(?:[\w]+:)?TimbreFiscalDigital\b([^>]*?)\/?>/i.exec(xml);
    var conceptos = [], rc = /<(?:[\w]+:)?Concepto\b([^>]*?)\/?>/gi, m;
    while ((m = rc.exec(xml))) conceptos.push(attrs(m[1]));
    return {
      version: comp.Version || comp.version || '',
      fecha: (comp.Fecha || '').slice(0, 10),
      tipo: comp.TipoDeComprobante || '',
      total: parseFloat(comp.Total || '0') || 0,
      moneda: comp.Moneda || '',
      serie: comp.Serie || '', folio: comp.Folio || '',
      emisor: em ? attrs(em[1]) : {},
      receptor: re ? attrs(re[1]) : {},
      timbre: tf ? attrs(tf[1]) : null,
      conceptos: conceptos
    };
  }
  var GENERICOS = ['venta', 'ventas', 'mercancia', 'mercancias', 'servicio', 'servicios', 'producto', 'productos', 'consumo', 'varios', 'honorarios', 'venta de mercancia', 'venta de productos', 'servicios profesionales', 'mercancia diversa', 'consumo de alimentos'];
  var RFC_GENERICOS = ['XAXX010101000', 'XEXX010101000'];

  function check(id, label, status, msg) { return { id: id, label: label, status: status, msg: msg || '' }; }

  function rfcsTitulares(brand) {
    var l = (brand.titulares || []).map(function (t) { return (t.rfc || '').toUpperCase(); }).filter(Boolean);
    (brand.licencias || []).forEach(function (x) { if (x.inscrita && x.rfc) l.push(x.rfc.toUpperCase()); });
    if (brand.rfcTitular && l.indexOf(brand.rfcTitular.toUpperCase()) < 0) l.push(brand.rfcTitular.toUpperCase());
    return l;
  }
  function cfdiChecks(cfdi, brand) {
    var out = [], sugeridos = [];
    if (!cfdi.timbre || !cfdi.timbre.UUID) {
      out.push(check('timbre', 'Timbre fiscal', 'fail', 'El archivo no trae timbre del SAT. Sin timbre no tiene fecha cierta ni UUID.'));
    } else {
      out.push(check('timbre', 'Timbre fiscal', 'ok', 'UUID ' + cfdi.timbre.UUID.slice(0, 8) + '… Estatus ante el SAT sin verificar (conviene confirmar que no esté cancelada).'));
    }
    if (cfdi.tipo && cfdi.tipo !== 'I') out.push(check('tipoComp', 'Tipo de comprobante', 'warn', 'No es de ingreso (' + cfdi.tipo + '). Una nota de crédito o un pago no prueban una venta.'));
    var rfcsTit = rfcsTitulares(brand);
    if (rfcsTit.length) {
      var igual = rfcsTit.indexOf((cfdi.emisor.Rfc || '').toUpperCase()) >= 0;
      out.push(check('emisor', 'Emisor', igual ? 'ok' : 'warn', igual ? 'Emite un titular del registro.' : 'Emite ' + (cfdi.emisor.Nombre || cfdi.emisor.Rfc) + ', que no es titular. Su uso solo cuenta si es copropietario o licenciatario (anexa la licencia).'));
    } else {
      out.push(check('emisor', 'Emisor', 'warn', 'Emite ' + (cfdi.emisor.Nombre || cfdi.emisor.Rfc || '—') + '. Captura el RFC del titular para validarlo automáticamente.'));
    }
    var rfcR = (cfdi.receptor.Rfc || '').toUpperCase();
    if (RFC_GENERICOS.indexOf(rfcR) >= 0) {
      out.push(check('receptor', 'Receptor', 'warn', 'Público en general: es débil por sí sola. Cótejala con el reporte de ventas y los depósitos de la terminal.'));
    } else {
      out.push(check('receptor', 'Receptor', 'ok', 'Receptor identificado (' + (cfdi.receptor.Nombre || rfcR) + ').'));
    }
    var desc = cfdi.conceptos.map(function (c) { return c.Descripcion || ''; });
    var todoGenerico = desc.length > 0 && desc.every(function (d) { return GENERICOS.indexOf(norm(d)) >= 0 || norm(d).length < 4; });
    if (!desc.length) {
      out.push(check('concepto', 'Concepto', 'fail', 'La factura no trae conceptos.'));
    } else if (todoGenerico) {
      out.push(check('concepto', 'Concepto', 'fail', 'El concepto es genérico ("' + desc[0] + '"): no dice qué producto o servicio se vendió.'));
    } else {
      out.push(check('concepto', 'Concepto', 'ok', 'Describe: ' + desc.join('; ').slice(0, 120)));
    }
    var joined = norm(desc.join(' '));
    var nombre = norm(brand.nombre);
    var tieneNombre = nombre && joined.indexOf(nombre) >= 0;
    if (tieneNombre) out.push(check('marcaEnConcepto', 'Marca en el concepto', 'ok', 'El concepto menciona ' + brand.nombre + '.'));
    else out.push(check('marcaEnConcepto', 'Marca en el concepto', 'warn', brand.tipo === 'mixta'
      ? 'El nombre no aparece en el concepto. El logo solo vive en el PDF, no en el XML: agrega el nombre al concepto.'
      : 'El nombre de la marca no aparece en el concepto. Pide que lo incluyan junto al producto o servicio.'));
    var mejor = { item: -1, score: 0 };
    (brand.items || []).forEach(function (it, i) {
      var sc = Math.max.apply(null, desc.map(function (d) { return overlap(d, it); }).concat([0]));
      if (sc > mejor.score) mejor = { item: i, score: sc };
    });
    if (mejor.score >= 0.34) {
      out.push(check('conceptoRegistro', 'Coincidencia con lo registrado', 'ok', 'Corresponde a: ' + brand.items[mejor.item]));
      sugeridos.push(mejor.item);
    } else if (mejor.score > 0) {
      out.push(check('conceptoRegistro', 'Coincidencia con lo registrado', 'warn', 'Coincide poco con lo registrado. Se prueba el uso de los productos o servicios específicamente amparados.'));
      sugeridos.push(mejor.item);
    } else {
      out.push(check('conceptoRegistro', 'Coincidencia con lo registrado', 'fail', 'El concepto no corresponde a ningún producto o servicio del registro.'));
    }
    return { checks: out, sugeridos: sugeridos };
  }

  /* ---------- validación de documentos ---------- */
  function validateDoc(doc, brand, today) {
    var tipo = TIPOS[doc.tipo] || TIPOS.foto;
    var checks = [], base = tipo.base;
    var f = parseISO(doc.fecha), hoy = parseISO(today);
    if (!f) checks.push(check('fecha', 'Fecha de la evidencia', 'fail', 'No se indicó la fecha.'));
    else if (f > hoy) checks.push(check('fecha', 'Fecha de la evidencia', 'fail', 'La fecha es posterior a hoy.'));
    else if (f < addMonths(hoy, -36)) checks.push(check('fecha', 'Fecha de la evidencia', 'warn', 'Tiene más de 3 años. No sirve para caducidad, pero sí para probar uso anterior.'));
    else checks.push(check('fecha', 'Fecha de la evidencia', 'ok', doc.fecha));

    if (!doc.itemIds || !doc.itemIds.length) checks.push(check('items', 'Producto o servicio del registro', 'fail', 'No está ligada a ningún producto o servicio del registro. El Instituto puede pedir que se precise a cuál corresponde (art. 120 RLFPPI).'));
    else checks.push(check('items', 'Producto o servicio del registro', 'ok', doc.itemIds.map(function (i) { return brand.items[i]; }).filter(Boolean).join('; ')));

    if (doc.nombreUsado && brand.nombre && similitud(doc.nombreUsado, brand.nombre) < 0.9) {
      checks.push(check('nombreUsado', 'Signo usado frente al registrado', 'warn', 'El documento muestra "' + doc.nombreUsado + '" y el registro es "' + brand.nombre + '". El uso debe ser de la marca tal como se registró; una variación puede no contar como uso.'));
    }
    if (doc.cfdi) {
      var r = cfdiChecks(doc.cfdi, brand);
      checks = checks.concat(r.checks);
      var gen = RFC_GENERICOS.indexOf((doc.cfdi.receptor.Rfc || '').toUpperCase()) >= 0;
      if (gen) base = 1;
    } else {
      attestFor(doc.tipo).forEach(function (a) {
        var ok = doc.attest && doc.attest[a.id];
        checks.push(check(a.id, a.label, ok ? 'ok' : (a.critical ? 'fail' : 'warn'), ok ? '' : 'Sin confirmar.'));
      });
    }
    if (tipo.aviso) checks.push(check('aviso', 'Valor probatorio', 'warn', tipo.aviso));
    if (tipo.fechaCierta || doc.sellado) {
      checks.push(check('fechaCierta', 'Fecha cierta', 'ok', doc.sellado ? 'Con constancia NOM-151 anexa.' : 'La da el propio tipo de documento.'));
    } else {
      checks.push(check('fechaCierta', 'Fecha cierta', 'warn', 'Sin fecha cierta. La fecha del archivo la puede cambiar cualquiera: conviene sellarla (NOM-151) o certificarla ante notario.'));
    }
    checks.push(check('integridad', 'Integridad', 'ok', 'Huella SHA-256 ' + (doc.hash ? doc.hash.slice(0, 12) + '…' : 'pendiente') + ' registrada al cargar.'));

    var rojo = checks.some(function (c) { return c.status === 'fail'; });
    var amar = checks.some(function (c) { return c.status === 'warn'; });
    var nivel = base + (doc.sellado && base < 3 ? 1 : 0);
    var fuerza = rojo ? 0 : Math.min(3, nivel);
    return {
      checks: checks,
      semaforo: rojo ? 'rojo' : (amar ? 'amarillo' : 'verde'),
      fuerza: fuerza,
      valor: tipo.valor, acredita: tipo.acredita, noAcredita: tipo.noAcredita, como: tipo.como,
      refuerzo: (REFUERZO[doc.tipo] || []).filter(function (t) { return t !== doc.tipo; }),
      sugeridos: doc.cfdi ? cfdiChecks(doc.cfdi, brand).sugeridos : []
    };
  }


  /* ---------- alertas: ¿lo registrado coincide con lo que la evidencia muestra? ---------- */
  function alertasProteccion(brand, docs, today, hasta) {
    var out = [];
    var propios = docs.filter(function (d) { return d.brandId === brand.id && d.aprobacion !== 'observado'; });
    var vals = propios.map(function (d) { return { d: d, v: validateDoc(d, brand, today) }; });
    var hoy = parseISO(today);
    function add(nivel, id, titulo, detalle, accion) { out.push({ nivel: nivel, id: id, titulo: titulo, detalle: detalle, accion: accion || '' }); }

    // a) evidencia de algo que el registro no ampara
    var sinLiga = vals.filter(function (x) { return x.d.cfdi && !(x.d.itemIds || []).length && !x.v.sugeridos.length; });
    if (sinLiga.length) add('alta', 'noAmparado', 'Hay evidencia de uso de algo que el registro no ampara',
      sinLiga.length + ' documento(s) muestran ventas o servicios que no corresponden a ningún producto o servicio registrado. Si el negocio vende eso con la marca, esa parte no está protegida.',
      'Revisa si conviene solicitar un registro nuevo (o una ampliación de clase) para lo que realmente se vende.');

    // b) signo usado distinto al registrado
    var distintos = vals.filter(function (x) { return x.d.nombreUsado && brand.nombre && similitud(x.d.nombreUsado, brand.nombre) < 0.9; });
    if (distintos.length) add('alta', 'signoDistinto', 'La marca se usa distinta a como se registró',
      distintos.length + ' documento(s) muestran el signo "' + distintos[0].d.nombreUsado + '" y el registro es "' + brand.nombre + '".',
      'El uso de una variación puede no contar como uso del registro. Valora registrar el signo tal como se usa o volver a usar el registrado.');

    // c) marca mixta: el uso solo con el nombre, o nominativa usada solo con diseño distintivo
    var conMuestra = vals.filter(function (x) { return x.d.muestra; });
    if (brand.tipo === 'mixta' && conMuestra.length && conMuestra.every(function (x) { return x.d.muestra === 'nombre'; })) {
      add('media', 'mixtaSoloNombre', 'Marca mixta usada solo con el nombre',
        'Toda la evidencia muestra el nombre sin el diseño con el que se registró.',
        'Pide que facturas, empaques y publicidad lleven el logo tal como está registrado.');
    }

    // d) amparado sin uso reciente
    var cob = cobertura(brand, propios, today, CRITERIOS.caducidad.ventanaTrimestres);
    var sinUso = brand.items.filter(function (it, i) { return cob.celdas[i].every(function (c) { return c.estado === 'hueco'; }); });
    if (sinUso.length) add('alta', 'amparadoSinUso', 'Hay productos o servicios amparados sin evidencia de uso en 3 años',
      sinUso.join('; ') + '.',
      'Estás expuesto a caducidad parcial. Reúne evidencia, o limita lo que no usas al declarar el uso.');

    // e) fecha de primer uso declarada
    var fpu = parseISO(brand.fechaPrimerUso);
    if (fpu) {
      var antes = vals.filter(function (x) { var f = parseISO(x.d.fecha); return f && f <= addMonths(fpu, 3) && x.v.fuerza >= 2; });
      if (!antes.length) add('media', 'primerUso', 'La fecha de primer uso declarada no tiene evidencia fuerte',
        'El registro declara primer uso el ' + brand.fechaPrimerUso + ' y no hay documentos de esa época con fecha cierta. Para una nulidad por uso anterior, la fecha de primer uso es la que debe poder acreditarse.',
        'Busca facturas, contratos o documentos de terceros de ese periodo y séllalos (NOM-151) o certifícalos ante notario.');
      var primeros = vals.map(function (x) { return parseISO(x.d.fecha); }).filter(Boolean).sort(function (a, b) { return a - b; });
      if (primeros.length && primeros[0] - fpu > 365 * 86400000 * 2) add('baja', 'primerUsoLejano', 'La evidencia más antigua es mucho posterior al primer uso declarado',
        'Primer uso declarado: ' + brand.fechaPrimerUso + '. Evidencia más antigua: ' + iso(primeros[0]) + '.',
        'Si el primer uso es anterior, localiza los documentos de entonces antes de que se pierdan.');
    }

    // f) plazo de declaración
    var base = parseISO(brand.fechaConcesion || brand.fechaRegistro);
    if (base) {
      var aniv = addMonths(base, 36), ini = new Date(aniv.getTime() + 86400000), fin = addMonths(ini, 3);
      if (hoy > fin) add('baja', 'plazoCerrado', 'El plazo para declarar el uso ya cerró', 'Del ' + iso(ini) + ' al ' + iso(fin) + '. Verifica en el IMPI si se presentó la declaración.', 'Si no se presentó, el registro pudo caducar de pleno derecho.');
      else if (hoy >= ini) add('alta', 'plazoAbierto', 'El plazo para declarar el uso está corriendo', 'Cierra el ' + iso(fin) + '.', 'Declara solo lo que usas y puedes probar.');
    }
    // f2) uso de quien no es titular, y continuidad desde el primer uso defendible
    var pe = porEmisor(brand, docs.filter(function (d) { return d.brandId === brand.id; }));
    if (pe.ajenos.length) {
      var quien = {}; pe.ajenos.forEach(function (d) { var e = emisorDe(d); quien[e.nombre || e.rfc] = 1; });
      add('alta', 'usoDeTercero', 'Hay evidencia emitida por quien no es titular',
        pe.ajenos.length + ' documento(s) los emite ' + Object.keys(quien).join(', ') + '. El uso de otra persona solo se atribuye al titular si es copropietario o licenciatario.',
        'Si dos personas usan la marca, solicita el registro en copropiedad, o formaliza una licencia e inscríbela ante el IMPI, para que el uso de ambas cuente.');
    }
    var pd = primerUsoDefendible(brand, docs, today);
    if (pd.fecha) {
      var cont = continuidad(brand, docs.filter(function (d) { return !hasta || d.fecha < hasta; }), pd.fecha, hasta || today, today);
      if (cont && cont.huecos.length) add('alta', 'continuidad', 'El uso no es continuo desde la fecha de primer uso sostenible',
        'Desde ' + pd.fecha + (hasta ? ' hasta ' + hasta : '') + ' hay ' + cont.huecos.length + ' de ' + cont.trimestres + ' trimestres sin evidencia (' + cont.huecos.slice(0, 6).join(', ') + (cont.huecos.length > 6 ? '…' : '') + ').',
        'La nulidad por uso anterior exige uso ininterrumpido. Reúne evidencia de esos trimestres o elige una fecha de primer uso posterior que sí tenga continuidad.');
    }
    // g) cadenas de adminiculación
    cadenas(brand, propios).forEach(function (c) { add('media', 'cadena', c.titulo, c.detalle, c.accion); });
    return out;
  }

  // Cadenas de adminiculación: documentos que solos valen poco pero juntos arman la prueba
  function cadenas(brand, docs) {
    var tipos = {};
    docs.forEach(function (d) { tipos[d.tipo] = (tipos[d.tipo] || 0) + 1; });
    var out = [];
    if (tipos.factura_insumos && !(tipos.contrato_proveedor && tipos.foto)) {
      out.push({ titulo: 'Factura de insumos con la marca: falta cerrar la cadena',
        detalle: 'La compra de etiquetas, empaques o materiales con la marca prueba la compra, no la venta.',
        accion: 'Anexa la muestra física (foto), el contrato o brief con el proveedor que describe el entregable, y las ventas del mismo periodo.' });
    }
    if (tipos.ticket && !(tipos.estado_cuenta || tipos.pos_report || tipos.cfdi_xml)) {
      out.push({ titulo: 'Tickets sin respaldo',
        detalle: 'El IMPI trata los tickets y notas de venta como indicio porque los elabora el propio negocio.',
        accion: 'Respáldalos con estado de cuenta de la terminal, cortes de caja y facturas a clientes concretos.' });
    }
    if (tipos.captura_web && !(tipos.nom151 || tipos.fe_hechos)) {
      out.push({ titulo: 'Capturas web sin fecha cierta',
        detalle: 'Una captura de pantalla es una impresión unilateral; las de Wayback Machine tampoco bastan solas.',
        accion: 'Certifica las clave con fe de hechos o constancia NOM-151, y completa con ventas reales.' });
    }
    if (tipos.premio && !tipos.cfdi_xml && !tipos.estado_cuenta) {
      out.push({ titulo: 'Reconocimientos sin ventas que los acompañen',
        detalle: 'Una nota o premio acredita su existencia y fecha, no el uso de la marca en México.',
        accion: 'Acompáñalos con facturas o cobros del mismo periodo.' });
    }
    return out;
  }



  /* ---------- causa justificada de falta de uso ---------- */
  function trimJustificados(brand) {
    var set = {};
    (brand.causas || []).forEach(function (c) {
      var a = parseISO(c.desde), z = parseISO(c.hasta);
      if (!a || !z) return;
      for (var q = quarterIndex(a); q <= quarterIndex(z); q++) set[q] = c.motivo || 'causa justificada';
    });
    return set;
  }

  /* ---------- quién emite y continuidad del uso ---------- */
  function emisorDe(d) {
    if (d.cfdi) return { rfc: (d.cfdi.emisor.Rfc || '').toUpperCase(), nombre: d.cfdi.emisor.Nombre || d.cfdi.emisor.Rfc || '' };
    return { rfc: (d.emisorRfc || '').toUpperCase(), nombre: d.emisor || '' };
  }
  // Documentos agrupados por quien los emite, y cuáles emite alguien que no es titular
  function porEmisor(brand, docs) {
    var tit = rfcsTitulares(brand), grupos = {}, ajenos = [];
    docs.filter(function (d) { return d.brandId === brand.id && d.aprobacion !== 'observado'; }).forEach(function (d) {
      var e = emisorDe(d), k = e.rfc || norm(e.nombre) || 'sin indicar';
      (grupos[k] = grupos[k] || { nombre: e.nombre || e.rfc || 'Sin indicar', rfc: e.rfc, docs: [] }).docs.push(d);
      var esTit = e.rfc && tit.indexOf(e.rfc) >= 0;
      if (tit.length && !esTit && (e.rfc || e.nombre)) ajenos.push(d);
    });
    return { grupos: Object.keys(grupos).map(function (k) { return grupos[k]; }), ajenos: ajenos };
  }
  // ¿Hay uso en cada trimestre entre dos fechas? Suma lo que emiten todos los titulares.
  function continuidad(brand, docs, desde, hasta, today) {
    var d0 = parseISO(desde), d1 = parseISO(hasta || today);
    if (!d0 || !d1 || d1 < d0) return null;
    var usables = docs.filter(function (d) { return d.brandId === brand.id && d.aprobacion !== 'observado' && validateDoc(d, brand, today).fuerza > 0; });
    var tit = rfcsTitulares(brand);
    var porT = {}, huecos = [], total = 0, just = trimJustificados(brand), justificados = [];
    for (var q = quarterIndex(d0); q <= quarterIndex(d1); q++) {
      total++;
      var en = usables.filter(function (d) { var f = parseISO(d.fecha); return f && quarterIndex(f) === q; });
      porT[q] = en;
      if (!en.length) { if (just[q]) justificados.push(Math.floor(q / 4) + '-T' + (q % 4 + 1)); else huecos.push(Math.floor(q / 4) + '-T' + (q % 4 + 1)); }
    }
    return { trimestres: total, huecos: huecos, justificados: justificados, conUso: total - huecos.length - justificados.length };
  }


  /* ---------- escrito de pruebas: índice numerado ---------- */
  var PUBLICOS = { fe_hechos: 1, licencia: 1, exportacion: 1 };
  var HECHO_A_ACREDITAR = {
    caducidad: 'el uso real y efectivo de la marca en territorio nacional durante los tres años anteriores',
    nulidad: 'el uso anterior e ininterrumpido de la marca antes de la fecha de la contraparte',
    declaracion: 'el uso real y efectivo de la marca'
  };
  function indicePruebas(brand, docs, finalidad, today, hasta) {
    var propios = docs.filter(function (d) { return d.brandId === brand.id && d.aprobacion !== 'observado'; });
    var aprob = propios.filter(function (d) { return d.aprobacion === 'aprobado'; });
    var corte = parseISO(hasta);
    var lista = aprob.filter(function (d) { return !corte || (parseISO(d.fecha) && parseISO(d.fecha) < corte); })
      .sort(function (a, b) { return a.fecha.localeCompare(b.fecha); });
    var filas = lista.map(function (d, i) {
      var v = validateDoc(d, brand, today), t = TIPOS[d.tipo], e = emisorDe(d);
      return {
        n: i + 1, id: d.id, nombre: d.nombre, fecha: d.fecha, tipo: t.label, emisor: e.nombre || e.rfc || '',
        items: (d.itemIds || []).map(function (k) { return brand.items[k]; }).filter(Boolean),
        naturaleza: PUBLICOS[d.tipo] ? 'Documental pública' : (ELECTRONICOS[d.tipo] ? 'Documental privada electrónica' : 'Documental privada'),
        base: PUBLICOS[d.tipo] ? 'arts. 129, 130, 197 y 202 del Código Federal de Procedimientos Civiles' : (ELECTRONICOS[d.tipo] ? 'arts. 133, 197, 203, 210-A y 217 del Código Federal de Procedimientos Civiles' : 'arts. 133, 197, 203 y 217 del Código Federal de Procedimientos Civiles'),
        acredita: t.acredita, alcance: t.noAcredita, valor: v.valor, fechaCierta: !!(t.fechaCierta || d.sellado), hash: d.hash || ''
      };
    });
    // adminiculación: documentos del mismo producto o servicio y trimestre, de distinto tipo
    filas.forEach(function (f) {
      f.adminicula = filas.filter(function (g) {
        if (g.n === f.n || g.tipo === f.tipo) return false;
        var mismoItem = g.items.some(function (it) { return f.items.indexOf(it) >= 0; });
        var a = parseISO(f.fecha), b = parseISO(g.fecha);
        return mismoItem && a && b && quarterIndex(a) === quarterIndex(b);
      }).map(function (g) { return g.n; }).slice(0, 6);
    });
    return { filas: filas, hecho: HECHO_A_ACREDITAR[finalidad] || HECHO_A_ACREDITAR.caducidad, excluidos: propios.length - aprob.length, total: lista.length };
  }

  /* ---------- fecha de primer uso que se puede sostener ---------- */
  // Una fecha es defendible si en los 6 meses desde esa fecha hay evidencia que se sostiene sola
  // (tercero o fecha cierta, fuerza 2 o más) o varias de distinto tipo que se adminiculan (suma 3 o más, 2 tipos).
  function primerUsoDefendible(brand, docs, today) {
    var items = docs.filter(function (d) { return d.brandId === brand.id && d.aprobacion !== 'observado'; })
      .map(function (d) { return { d: d, f: parseISO(d.fecha), v: validateDoc(d, brand, today) }; })
      .filter(function (x) { return x.f; }).sort(function (a, b) { return a.f - b.f; });
    var usables = items.filter(function (x) { return x.v.fuerza > 0; });
    var res = { fecha: null, sosten: [], descartadas: [], masAntigua: items[0] ? items[0].d.fecha : null, faltan: [] };
    for (var i = 0; i < usables.length; i++) {
      var ini = usables[i].f, fin = addMonths(ini, 6);
      var ventana = usables.filter(function (x) { return x.f >= ini && x.f <= fin; });
      var tipos = {}; ventana.forEach(function (x) { tipos[x.d.tipo] = 1; });
      var solo = ventana.some(function (x) { return x.v.fuerza >= 2; });
      var suma = ventana.reduce(function (a, x) { return a + x.v.fuerza; }, 0);
      if (solo || (Object.keys(tipos).length >= 2 && suma >= 3)) {
        res.fecha = iso(ini); res.sosten = ventana.map(function (x) { return x.d; }); break;
      }
    }
    items.forEach(function (x) {
      if (res.fecha && x.f >= parseISO(res.fecha)) return;
      var why = x.v.fuerza === 0 ? 'tiene fallas críticas' : 'es débil y no hay otro documento de la época que la respalde';
      res.descartadas.push({ nombre: x.d.nombre, fecha: x.d.fecha, motivo: why, refuerzo: x.v.refuerzo });
    });
    if (!res.fecha) res.faltan = ['Un documento de un tercero con fecha cierta (estado de cuenta, factura timbrada, contrato ratificado o fe de hechos) de la época del primer uso', 'o dos documentos de distinto tipo del mismo semestre que se adminiculen'];
    else if (res.masAntigua && res.masAntigua < res.fecha) res.faltan = ['Para sostener una fecha anterior a ' + res.fecha + ': documentos de un tercero o con fecha cierta de ese periodo, o un segundo tipo de documento que respalde los que ya tienes'];
    return res;
  }

  /* ---------- cobertura ---------- */
  function cobertura(brand, docs, today, nTrim) {
    nTrim = nTrim || 12;
    var qs = lastQuarters(today, nTrim);
    var celdas = brand.items.map(function () { return qs.map(function () { return { docs: [], score: 0, tipos: {}, pend: 0 }; }); });
    docs.forEach(function (d) {
      if (d.brandId !== brand.id || d.aprobacion === 'observado') return;
      var v = validateDoc(d, brand, today);
      if (v.fuerza === 0) return;
      var f = parseISO(d.fecha); if (!f) return;
      var qi = qs.indexOf(quarterIndex(f)); if (qi < 0) return;
      (d.itemIds || []).forEach(function (it) {
        var c = celdas[it] && celdas[it][qi]; if (!c) return;
        c.docs.push(d.id); c.score += v.fuerza; c.tipos[d.tipo] = true;
        if (d.aprobacion !== 'aprobado') c.pend++;
      });
    });
    celdas.forEach(function (fila) {
      fila.forEach(function (c) {
        var variedad = Object.keys(c.tipos).length;
        c.cruzada = variedad >= 2;
        if (c.cruzada) c.score += 1;
        c.estado = c.score >= 4 ? 'fuerte' : (c.score >= 1 ? 'debil' : 'hueco');
      });
    });
    return { trimestres: qs.map(quarterLabel), celdas: celdas };
  }

  function sugerencias(brand, docs, cob) {
    var perfil = PERFILES[brand.perfil] || PERFILES.servicios_publico;
    var out = [];
    brand.items.forEach(function (item, i) {
      var huecos = [], debiles = [];
      cob.celdas[i].forEach(function (c, q) {
        if (c.estado === 'hueco') huecos.push(cob.trimestres[q]);
        if (c.estado === 'debil') debiles.push(cob.trimestres[q]);
      });
      var tiposEnItem = {};
      docs.forEach(function (d) { if (d.brandId === brand.id && (d.itemIds || []).indexOf(i) >= 0) tiposEnItem[d.tipo] = true; });
      var faltan = perfil.recomendados.filter(function (t) { return !tiposEnItem[t]; });
      var refuerzos = {};
      Object.keys(tiposEnItem).forEach(function (t) { (REFUERZO[t] || []).forEach(function (r) { if (!tiposEnItem[r]) refuerzos[r] = true; }); });
      var propuestos = Object.keys(refuerzos).concat(faltan).filter(function (t, k, arr) { return arr.indexOf(t) === k; }).slice(0, 3);
      if (huecos.length || debiles.length) out.push({ item: item, itemIdx: i, huecos: huecos, debiles: debiles, agregar: propuestos });
    });
    return out;
  }

  /* ---------- dictamen por finalidad ---------- */
  function dictamen(brand, docs, finalidad, params, today) {
    params = params || {};
    var res = { finalidad: finalidad, titulo: FINALIDADES[finalidad], items: [], notas: [] };
    var propios = docs.filter(function (d) { return d.brandId === brand.id && d.aprobacion !== 'observado'; });
    res.pendientes = propios.filter(function (d) { return d.aprobacion !== 'aprobado'; }).length;
    res.aprobados = propios.length - res.pendientes;
    var hoy = parseISO(today);

    if (finalidad === 'caducidad') {
      var cob = cobertura(brand, propios, today, CRITERIOS.caducidad.ventanaTrimestres);
      brand.items.forEach(function (item, i) {
        var fila = cob.celdas[i];
        var conUso = fila.filter(function (c) { return c.estado !== 'hueco'; }).length;
        var fuertes = fila.filter(function (c) { return c.estado === 'fuerte'; }).length;
        var razones = [conUso + ' de ' + fila.length + ' trimestres con actos de uso', fuertes + ' trimestres con evidencia fuerte'];
        var jq = trimJustificados(brand), qsIdx = lastQuarters(today, fila.length);
        var nJust = fila.filter(function (c, k) { return c.estado === 'hueco' && jq[qsIdx[k]]; }).length;
        if (nJust) { conUso += nJust; razones.push(nJust + ' trimestre(s) sin uso con causa justificada declarada: se tratan como cubiertos. Debe acreditarse la causa.'); }
        var estado = conUso === 0 ? 'sin_evidencia'
          : (conUso >= CRITERIOS.caducidad.minTrimestresConUso && fuertes >= CRITERIOS.caducidad.minTrimestresFuertes ? 'suficiente' : 'debil');
        if (estado !== 'suficiente') razones.push('Criterio interno: al menos ' + CRITERIOS.caducidad.minTrimestresConUso + ' trimestres con uso y ' + CRITERIOS.caducidad.minTrimestresFuertes + ' con evidencia fuerte.');
        res.items.push({ item: item, estado: estado, razones: razones });
      });
      res.notas.push('El uso debe acreditarse por cada producto o servicio específicamente amparado, no por la clase completa.');
    }

    if (finalidad === 'nulidad') {
      var corte = parseISO(params.fechaContraparte);
      if (!corte) { res.notas.push('Indica la fecha de presentación o de primer uso de la contraparte.'); return res; }
      brand.items.forEach(function (item, i) {
        var previos = propios.filter(function (d) {
          var f = parseISO(d.fecha), v = validateDoc(d, brand, today);
          return f && f < corte && (d.itemIds || []).indexOf(i) >= 0 && v.fuerza > 0;
        });
        var trims = {}; previos.forEach(function (d) { trims[quarterIndex(parseISO(d.fecha))] = true; });
        var tieneAlto = previos.some(function (d) { return validateDoc(d, brand, today).fuerza >= 3; });
        var primero = previos.map(function (d) { return d.fecha; }).sort()[0];
        var razones = [previos.length + ' documento(s) anteriores al ' + params.fechaContraparte, primero ? 'Primer uso comprobable: ' + primero : 'Sin evidencia previa'];
        var estado = !previos.length ? 'sin_evidencia'
          : ((tieneAlto || (previos.length >= CRITERIOS.nulidad.minDocsPrevios && Object.keys(trims).length >= CRITERIOS.nulidad.minTrimestresPrevios)) ? 'suficiente' : 'debil');
        if (estado === 'debil') razones.push('Refuerza con un documento de tercero o fe de hechos de esa época.');
        res.items.push({ item: item, estado: estado, razones: razones });
      });
      var previosTodos = propios.filter(function (d) { var f = parseISO(d.fecha); return f && f < corte; });
      var pd = primerUsoDefendible(brand, previosTodos, today);
      res.primerUso = pd.fecha;
      if (pd.fecha) {
        res.continuidad = continuidad(brand, previosTodos, pd.fecha, iso(corte), today);
        res.notas.push('Primer uso que puedes sostener: ' + pd.fecha + '. Entre esa fecha y el ' + iso(corte) + ' hay ' + res.continuidad.conUso + ' de ' + res.continuidad.trimestres + ' trimestres con evidencia' + (res.continuidad.huecos.length ? '; sin evidencia: ' + res.continuidad.huecos.slice(0, 8).join(', ') + '. El uso debe ser ininterrumpido.' : ' y sin huecos.'));
      } else res.notas.push('Con la evidencia anterior a esa fecha todavía no hay una fecha de primer uso que puedas sostener.');
      res.notas.push('Lo decisivo es la fecha cierta: la evidencia debe ser anterior a la de la contraparte y poder acreditarse.');
    }

    if (finalidad === 'declaracion') {
      var reg = parseISO(brand.fechaConcesion || brand.fechaRegistro);
      if (reg) {
        var aniv = addMonths(reg, 36);
        var inicio = new Date(aniv.getTime() + 86400000);
        var fin = addMonths(inicio, 3);
        res.ventana = { inicio: iso(inicio), fin: iso(fin), diasRestantes: Math.round((fin - hoy) / 86400000) };
        res.notas.push('Plazo estimado: del ' + res.ventana.inicio + ' al ' + res.ventana.fin + ' (tres meses a partir del día siguiente al tercer aniversario de la fecha de concesión, art. 233 LFPPI). La declaración es declarativa: no se presenta evidencia. Si no se hace, el registro caduca de pleno derecho (art. 260 fr. III) y la protección solo continúa para lo declarado. La evidencia se necesita después, si te piden probar el uso en una caducidad o nulidad. Verifica la fecha exacta.');
      }
      var cob2 = cobertura(brand, propios, today, 12);
      brand.items.forEach(function (item, i) {
        var conUso = cob2.celdas[i].filter(function (c) { return c.estado !== 'hueco'; }).length;
        res.items.push({
          item: item,
          estado: conUso ? 'suficiente' : 'sin_evidencia',
          razones: [conUso ? 'Hay actos de uso en ' + conUso + ' trimestres: si te piden probarlo, tienes con qué.' : 'Sin evidencia de uso en 3 años: declararlo no exige evidencia, pero no podrías defenderlo ante una caducidad. Valora no declararlo.']
        });
      });
      res.notas.push('Los actos de uso deben ser en número relevante, no esporádicos ni aparentes (art. 121 RLFPPI).');
    }
    var malos = res.items.filter(function (x) { return x.estado !== 'suficiente'; }).length;
    res.resumen = res.items.length ? (res.items.length - malos) + ' de ' + res.items.length + ' productos o servicios con cobertura suficiente según el criterio interno.' : '';
    return res;
  }

  /* ---------- similitud de signos ---------- */
  function phoneticKey(s) {
    var t = norm(s).replace(/ /g, '');
    t = t.replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/qu/g, 'k').replace(/sh/g, 's')
      .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/z/g, 's').replace(/v/g, 'b')
      .replace(/ll/g, 'i').replace(/y/g, 'i').replace(/h/g, '').replace(/w/g, 'u')
      .replace(/x/g, 'ks').replace(/g(?=[ei])/g, 'j').replace(/(.)\1+/g, '$1');
    return t;
  }
  function lev(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 0; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  function ratio(a, b) {
    if (!a || !b) return 0;
    return 1 - lev(a, b) / Math.max(a.length, b.length);
  }
  function similitud(textoTercero, marca) {
    var kb = phoneticKey(marca), kt = phoneticKey(textoTercero);
    var best = ratio(kb, kt);
    if (kb && kt.indexOf(kb) >= 0) best = Math.max(best, 0.95);
    var wb = norm(marca).split(' ').length, wt = norm(textoTercero).split(' ');
    for (var i = 0; i + wb <= wt.length; i++) best = Math.max(best, ratio(kb, phoneticKey(wt.slice(i, i + wb).join(' '))));
    // alineación palabra por palabra: detecta "Albordada Café" frente a "CAFÉ ALBORADA"
    var palabrasM = norm(marca).split(' ').filter(Boolean), suma = 0;
    palabrasM.forEach(function (pm) {
      var mejor = 0;
      wt.forEach(function (pt) { mejor = Math.max(mejor, ratio(phoneticKey(pm), phoneticKey(pt))); });
      suma += mejor;
    });
    if (palabrasM.length) best = Math.max(best, suma / palabrasM.length);
    return Math.round(best * 100) / 100;
  }
  function riesgoConfusion(sim, relacionClase) {
    // relacionClase: 'misma' | 'relacionada' | 'distinta'
    var peso = { misma: 1, relacionada: 0.85, distinta: 0.55 }[relacionClase] || 0.85;
    var v = sim * peso;
    return v >= 0.8 ? 'alto' : (v >= 0.6 ? 'medio' : 'bajo');
  }

  /* ---------- hallazgos: de indicio a prueba reforzada ---------- */
  var RUTAS = {
    premio: ['Guardar copia íntegra de la página con URL y fecha', 'Obtener constancia del organizador (documento de tercero)', 'Certificar el contenido: constancia NOM-151 o fe de hechos', 'Ligar a un producto o servicio del registro y a una fecha'],
    nota_prensa: ['Guardar copia íntegra con URL y fecha', 'Pedir ejemplar o constancia al medio', 'Certificar el contenido: constancia NOM-151 o fe de hechos', 'Ligar a un producto o servicio del registro'],
    publicacion_propia: ['Captura con URL y hora visibles', 'Sello de tiempo NOM-151 del archivo', 'Fe de hechos si la publicación es clave', 'Adjuntar estadísticas de alcance y ventas de la misma fecha'],
    resena: ['Captura con fecha y perfil visibles', 'Sellar con NOM-151', 'Corroborar con una venta de la misma fecha (estado de cuenta o plataforma)', 'Ligar a un producto o servicio del registro'],
    tercero: ['Captura con URL y hora visibles', 'Fe de hechos notarial del perfil o sitio', 'Identificar al responsable (razón social, RFC, contacto)', 'Comparar signos, productos y clases']
  };
  var HALLAZGO_LABEL = { premio: 'Premio o reconocimiento', nota_prensa: 'Nota de prensa', publicacion_propia: 'Publicación propia', resena: 'Reseña de clientes', tercero: 'Uso por un tercero' };
  function estadoHallazgo(h) {
    var n = (h.pasos || []).length, t = (RUTAS[h.tipo] || []).length;
    if (n >= t && t) return 'reforzada';
    return n >= 2 ? 'construccion' : 'indicio';
  }

  /* ---------- requerimiento ---------- */
  function fechaLarga(isoStr) {
    var m = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    var d = parseISO(isoStr);
    return d.getUTCDate() + ' de ' + m[d.getUTCMonth()] + ' de ' + d.getUTCFullYear();
  }
  function generaRequerimiento(o) {
    var b = o.brand, t = o.tercero, plazo = o.plazo || 10;
    var lugar = o.lugar || 'Guadalajara, Jalisco';
    var lineas = [];
    lineas.push(lugar + ', a ' + fechaLarga(o.fecha));
    lineas.push('');
    lineas.push('A quien corresponda en ' + (t.nombre || '[nombre del tercero]'));
    lineas.push('Asunto: requerimiento para dejar de usar la marca ' + b.nombre);
    lineas.push('');
    lineas.push('Por instrucciones de ' + (b.titular || '[titular]') + ', titular de la marca ' + b.nombre + (b.registro ? ' (registro ' + b.registro + ')' : '') + ', clase ' + b.clase + ', le informamos lo siguiente.');
    lineas.push('');
    lineas.push('1. Nuestra representada tiene registrada la marca ' + b.nombre + ' ante el Instituto Mexicano de la Propiedad Industrial para ' + b.items.slice(0, 3).join('; ') + (b.items.length > 3 ? ' y otros productos o servicios' : '') + '. Ese registro le da el derecho de uso exclusivo en territorio nacional.');
    lineas.push('2. Detectamos que ' + (t.nombre || 'usted') + ' utiliza el signo "' + (t.signo || t.nombre || '[signo]') + '"' + (t.url ? ' en ' + t.url : '') + (t.descripcion ? ' (' + t.descripcion + ')' : '') + ', que es idéntico o parecido en grado de confusión a nuestra marca y se emplea para productos o servicios iguales o relacionados.');
    lineas.push('3. Ese uso puede llevar al público a creer que existe una relación entre ambas empresas o que sus productos o servicios tienen el mismo origen.');
    lineas.push('');
    lineas.push('Por lo anterior, le pedimos que, en un plazo de ' + plazo + ' días hábiles contados a partir de la recepción de este escrito:');
    lineas.push('a) deje de usar el signo y retire las publicaciones, perfiles y materiales donde aparece;');
    lineas.push('b) se abstenga de usar en el futuro signos iguales o parecidos;');
    lineas.push('c) nos confirme por escrito el cumplimiento.');
    lineas.push('');
    lineas.push('Si no recibimos respuesta en ese plazo, nuestra representada podrá ejercer las acciones que le correspondan, entre ellas la solicitud de declaración administrativa de infracción ante el IMPI. Este escrito no renuncia a ningún derecho ni acción.');
    lineas.push('');
    lineas.push('Quedamos atentos.');
    lineas.push('');
    lineas.push(o.firma || '[Nombre del abogado]');
    return lineas.join('\n');
  }
  function generaReporteRed(o) {
    var b = o.brand, t = o.tercero;
    return 'Soy ' + (o.firma || '[nombre del representante]') + ', en representación de ' + (b.titular || '[titular]') + ', titular de la marca ' + b.nombre + (b.registro ? ' (registro ' + b.registro + ' ante el IMPI, México)' : '') + ', clase ' + b.clase + '.\n' +
      'El perfil o publicación ' + (t.url || '[URL]') + ' usa "' + (t.signo || t.nombre || '[signo]') + '", idéntico o parecido en grado de confusión a nuestra marca, para productos o servicios iguales o relacionados. No contamos con autorización del titular.\n' +
      'Solicitamos que se retire el contenido. Datos de contacto: ' + (o.contacto || '[correo]') + '.';
  }

  return {
    norm: norm, tokens: tokens, overlap: overlap, parseISO: parseISO, iso: iso, addMonths: addMonths, quarterLabel: quarterLabel,
    TIPOS: TIPOS, PERFILES: PERFILES, FINALIDADES: FINALIDADES, CRITERIOS: CRITERIOS, RUTAS: RUTAS, HALLAZGO_LABEL: HALLAZGO_LABEL,
    attestFor: attestFor, parseCFDI: parseCFDI, validateDoc: validateDoc, cobertura: cobertura, sugerencias: sugerencias,
    dictamen: dictamen, phoneticKey: phoneticKey, similitud: similitud, riesgoConfusion: riesgoConfusion,
    estadoHallazgo: estadoHallazgo, alertasProteccion: alertasProteccion, indicePruebas: indicePruebas, trimJustificados: trimJustificados, porEmisor: porEmisor, continuidad: continuidad, rfcsTitulares: rfcsTitulares, primerUsoDefendible: primerUsoDefendible, cadenas: cadenas, generaRequerimiento: generaRequerimiento, generaReporteRed: generaReporteRed, fechaLarga: fechaLarga
  };
});
