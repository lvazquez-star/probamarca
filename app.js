/* ProbaMarca - interfaz. Todo corre en el navegador; los datos se guardan en el equipo de quien usa la app. */
(function () {
  'use strict';
  var PM = window.PM, D = window.PMDATA;
  var KEY = 'probamarca.v1';
  var TODAY = new Date().toISOString().slice(0, 10);
  var $ = function (s, el) { return (el || document).querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return 'x' + Math.random().toString(36).slice(2, 9); }

  /* ---------- estado ---------- */
  var S = load() || fresh();
  var queue = [];       // archivos por revisar (no se guardan hasta confirmar)
  var draft = null;
  function fresh() {
    return { brands: [], docs: [], hallazgos: [], bitacora: [], cfg: { provider: 'demo', gKey: '', gCx: '' }, rol: 'cliente', tab: 'panel', brandId: null,
      ui: { finalidad: 'caducidad', contraparte: '', terceroId: null, filtro: 'todos', docId: null, celda: null, carta: null } };
  }
  function load() { try { var j = localStorage.getItem(KEY); return j ? JSON.parse(j) : null; } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* sin almacenamiento: la sesión sigue en memoria */ } }
  function brand() { return S.brands.filter(function (b) { return b.id === S.brandId; })[0] || S.brands[0] || null; }
  function docsB() { var b = brand(); return b ? S.docs.filter(function (d) { return d.brandId === b.id; }) : []; }
  function hallB() { var b = brand(); return b ? S.hallazgos.filter(function (h) { return !h.brandId || h.brandId === b.id; }) : []; }
  function log(msg) { S.bitacora.unshift({ t: new Date().toISOString().slice(0, 16).replace('T', ' '), rol: S.rol, msg: msg }); S.bitacora = S.bitacora.slice(0, 80); }
  function esAbogado() { return S.rol === 'abogado'; }

  /* ---------- blobs en IndexedDB (opcional) ---------- */
  function idb() {
    return new Promise(function (res, rej) {
      try {
        var r = indexedDB.open('probamarca', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('blobs'); };
        r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
      } catch (e) { rej(e); }
    });
  }
  function putBlob(id, blob) { return idb().then(function (db) { return new Promise(function (res) { var t = db.transaction('blobs', 'readwrite'); t.objectStore('blobs').put(blob, id); t.oncomplete = res; t.onerror = res; }); }).catch(function () { }); }
  function getBlob(id) { return idb().then(function (db) { return new Promise(function (res) { var q = db.transaction('blobs').objectStore('blobs').get(id); q.onsuccess = function () { res(q.result); }; q.onerror = function () { res(null); }; }); }).catch(function () { return null; }); }
  function sha256(buf) {
    if (window.crypto && crypto.subtle) return crypto.subtle.digest('SHA-256', buf).then(function (h) { return Array.prototype.map.call(new Uint8Array(h), function (b) { return b.toString(16).padStart(2, '0'); }).join(''); });
    return Promise.resolve(D.fnvHash(String(buf.byteLength) + Date.now()));
  }

  /* ---------- helpers de presentación ---------- */
  var FUERZA = ['Sin valor', 'Bajo', 'Medio', 'Alto'];
  function pillFuerza(f) { return '<span class="pill ' + (f >= 3 ? 'ok' : f === 2 ? 'gold' : f === 1 ? 'warn' : 'bad') + '">' + FUERZA[f] + '</span>'; }
  function pillAprob(a) { return a === 'aprobado' ? '<span class="pill ok">Aprobado</span>' : a === 'observado' ? '<span class="pill bad">Observado</span>' : '<span class="pill mute">Pendiente de abogado</span>'; }
  function pillEstado(e) { return { suficiente: '<span class="pill ok">Suficiente</span>', debil: '<span class="pill warn">Débil</span>', sin_evidencia: '<span class="pill bad">Sin evidencia</span>' }[e]; }
  function icon(st) { return st === 'ok' ? '✓' : st === 'warn' ? '▲' : '✕'; }
  function checksHTML(v) {
    return '<ul class="checks">' + v.checks.map(function (c) {
      return '<li class="' + c.status + '"><span class="ic">' + icon(c.status) + '</span><div><b>' + esc(c.label) + '</b>' + (c.msg ? '<small>' + esc(c.msg) + '</small>' : '') + '</div></li>';
    }).join('') + '</ul>';
  }
  function refuerzoHTML(v) {
    if (!v.refuerzo.length) return '';
    return '<div class="note"><b>Para reforzarla, adminicúlala con:</b> ' + v.refuerzo.map(function (t) { return esc(PM.TIPOS[t].label); }).join('; ') + '.</div>';
  }
  function guessTipo(name, mime) {
    var n = PM.norm(name);
    if (/\.xml$/i.test(name)) return 'cfdi_xml';
    if (/estado|terminal|banco/.test(n)) return 'estado_cuenta';
    if (/ticket|nota de venta/.test(n)) return 'ticket';
    if (/corte|pos|punto de venta/.test(n)) return 'pos_report';
    if (/plataforma|uber|rappi|didi|mercado/.test(n)) return 'plataforma';
    if (/factura|cfdi/.test(n)) return 'factura_pdf';
    if (/licencia|permiso/.test(n)) return 'licencia';
    if (/captura|screenshot|instagram|facebook|sitio|web/.test(n)) return 'captura_web';
    if (/contrato|pedido/.test(n)) return 'contrato';
    if (/premio|reconocimiento|nota|prensa/.test(n)) return 'premio';
    return /^image\//.test(mime || '') ? 'foto' : 'factura_pdf';
  }

  /* ---------- acciones ---------- */
  var A = {};
  A.tab = function (t) { S.tab = t.dataset.v; save(); render(); };
  A.rol = function (t) { S.rol = t.dataset.v; log('Cambió a vista de ' + S.rol); save(); render(); };
  A.demo = function () {
    var s = D.seedDemo(TODAY);
    S.brands = S.brands.filter(function (b) { return !b.demo; }); S.docs = S.docs.filter(function (d) { return !d.demo; }); S.hallazgos = S.hallazgos.filter(function (h) { return h.fuente !== 'demo'; });
    s.hallazgos.forEach(function (h) { h.brandId = 'b1'; });
    S.brands = S.brands.concat(s.brands); S.docs = S.docs.concat(s.docs); S.hallazgos = S.hallazgos.concat(s.hallazgos);
    S.brandId = 'b1'; S.ui.contraparte = s.brands[0].contraparteDemo; S.tab = 'panel';
    log('Se cargó el caso demo ficticio'); save(); render();
  };
  A.reset = function () { if (confirm('¿Borrar todos los datos guardados en este navegador?')) { S = fresh(); queue = []; draft = null; save(); render(); } };
  A.brandSel = function (t) { S.brandId = t.value; save(); render(); };
  A.filtro = function (t) { S.ui.filtro = t.dataset.v; render(); };
  A.openDoc = function (t) { S.ui.docId = t.dataset.id; draft = null; render(); };
  A.closeDoc = function () { S.ui.docId = null; render(); };
  A.delDoc = function (t) {
    if (!confirm('¿Eliminar este documento del expediente?')) return;
    S.docs = S.docs.filter(function (d) { return d.id !== t.dataset.id; }); S.ui.docId = null; log('Eliminó un documento'); save(); render();
  };
  A.aprobar = function (t) {
    var d = findDoc(t.dataset.id), v = PM.validateDoc(d, brand(), TODAY);
    if (v.semaforo === 'rojo') { alert('Este documento tiene fallas críticas. Corrígelo o márcalo como observado.'); return; }
    d.aprobacion = 'aprobado'; d.aprobadoFecha = TODAY; log('Aprobó: ' + d.nombre); save(); render();
  };
  A.observar = function (t) { var d = findDoc(t.dataset.id); d.aprobacion = 'observado'; log('Observó: ' + d.nombre); save(); render(); };
  A.queueNext = function () { queue.shift(); draft = queue[0] || null; render(); };
  A.queueSave = function () {
    var d = draft; if (!d) return;
    var v = PM.validateDoc(d, brand(), TODAY);
    var file = d._file; delete d._file;
    if (file) putBlob(d.id, file);
    d.aprobacion = 'pendiente'; S.docs.push(d); log('Cargó: ' + d.nombre + ' (' + v.semaforo + ')');
    queue.shift(); draft = queue[0] || null; S.ui.docId = null; save(); render();
  };
  A.download = function (t) {
    var d = findDoc(t.dataset.id);
    getBlob(d.id).then(function (b) {
      if (!b && d.xml) b = new Blob([d.xml], { type: 'text/xml' });
      if (!b) { alert('Este documento de ejemplo no tiene archivo asociado.'); return; }
      var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = d.nombre; a.click();
    });
  };
  A.mensual = function (t) {
    S.tab = 'expediente'; draft = newDraft(t.dataset.tipo); draft.nombre = 'Evidencia nueva'; queue = [draft]; render();
  };
  A.celda = function (t) { S.ui.celda = { i: +t.dataset.i, q: +t.dataset.q }; render(); };
  A.finalidad = function (t) { S.ui.finalidad = t.dataset.v; render(); };
  A.aprobarDictamen = function () {
    var b = brand(), d = PM.dictamen(b, docsB(), S.ui.finalidad, { fechaContraparte: S.ui.contraparte }, TODAY);
    if (d.pendientes) { alert('Primero aprueba u observa los ' + d.pendientes + ' documento(s) pendientes.'); return; }
    b.aprob = b.aprob || {}; b.aprob[S.ui.finalidad] = { fecha: TODAY, resumen: d.resumen };
    log('Aprobó el dictamen: ' + PM.FINALIDADES[S.ui.finalidad]); save(); render();
  };
  A.imprimir = function () { imprimirExpediente(); };
  A.escrito = function () {
    var b = brand(), fin = S.ui.finalidad;
    var r = PM.indicePruebas(b, docsB(), fin, TODAY, fin === 'nulidad' ? S.ui.contraparte : '');
    var h = '<h1 style="color:#0b1f3a;border-bottom:3px solid #c9a227;padding-bottom:6px">Pruebas que se ofrecen · ' + esc(b.nombre) + '</h1>' +
      '<p>Marca ' + esc(b.nombre) + ', clase ' + esc(b.clase) + (b.registro ? ', registro ' + esc(b.registro) : '') + '. Titular: ' + esc(b.titular || '') + '. Procedimiento: ' + esc(PM.FINALIDADES[fin]) + '. Se ofrecen para acreditar ' + esc(r.hecho) + '.</p>' +
      '<p style="font-size:11px;color:#8a1c1c"><b>Borrador sujeto a revisión del abogado.</b> Incluye solo documentos aprobados (' + r.total + ').' + (r.excluidos ? ' Quedaron fuera ' + r.excluidos + ' pendientes de aprobación.' : '') + ' Verifica los fundamentos antes de presentar.</p>' +
      '<table style="width:100%;border-collapse:collapse;font-size:11px"><tr style="background:#0b1f3a;color:#fff"><th>No.</th><th>Prueba</th><th>Naturaleza y fundamento</th><th>Acredita</th><th>Alcance</th><th>Se adminicula con</th></tr>' +
      r.filas.map(function (f) { return '<tr style="border-bottom:1px solid #ccc;vertical-align:top"><td><b>' + f.n + '</b></td><td><b>' + esc(f.nombre) + '</b><br>' + esc(f.fecha) + ' · ' + esc(f.tipo) + (f.emisor ? '<br>Emite: ' + esc(f.emisor) : '') + (f.items.length ? '<br>' + esc(f.items.join('; ')) : '') + '</td><td>' + esc(f.naturaleza) + '<br>' + esc(f.base) + (f.fechaCierta ? '<br>Con fecha cierta' : '') + '</td><td>' + esc(f.acredita) + '</td><td>' + esc(f.alcance) + '</td><td>' + (f.adminicula.length ? f.adminicula.join(', ') : '—') + '</td></tr>'; }).join('') + '</table>';
    var w = window.open('', '_blank'); if (!w) { alert('Permite las ventanas emergentes para generar el PDF.'); return; }
    w.document.write('<html><head><title>Pruebas ' + esc(b.nombre) + '</title></head><body style="font-family:Century Gothic,Arial,sans-serif;margin:30px">' + h + '</body></html>'); w.document.close(); w.print();
    log('Generó el escrito de pruebas (' + r.total + ' pruebas)'); save();
  };
  A.pasoH = function (t) {
    var h = findHall(t.dataset.id), i = +t.dataset.i;
    h.pasos = h.pasos || []; var k = h.pasos.indexOf(i);
    if (k >= 0) h.pasos.splice(k, 1); else h.pasos.push(i);
    save(); render();
  };
  A.delHall = function (t) { S.hallazgos = S.hallazgos.filter(function (h) { return h.id !== t.dataset.id; }); save(); render(); };
  A.hallAEvidencia = function (t) {
    var h = findHall(t.dataset.id), tipo = { premio: 'premio', nota_prensa: 'premio', publicacion_propia: 'captura_web', resena: 'captura_web' }[h.tipo] || 'captura_web';
    var d = { id: uid(), brandId: brand().id, tipo: tipo, fecha: h.fecha || TODAY, nombre: h.titulo, itemIds: [], attest: {}, sellado: (h.pasos || []).length >= (PM.RUTAS[h.tipo] || []).length, aprobacion: 'pendiente', hash: D.fnvHash(h.url + h.titulo), addedAt: TODAY, origenUrl: h.url };
    S.docs.push(d); h.enExpediente = d.id; S.ui.docId = d.id; S.tab = 'expediente';
    log('Pasó el hallazgo al expediente: ' + h.titulo); save(); render();
  };
  A.preparar = function (t) { S.ui.terceroId = t.dataset.id; S.ui.carta = null; S.tab = 'requerimiento'; save(); render(); };
  A.escanear = function () {
    var b = brand(), q = ($('#q') || {}).value || b.nombre, st = $('#scanMsg');
    st.textContent = 'Buscando…';
    buscar(q, b).then(function (rs) {
      var nuevos = 0;
      rs.forEach(function (r) {
        if (S.hallazgos.some(function (h) { return h.url === r.url && h.brandId === b.id; })) return;
        S.hallazgos.push({ id: uid(), brandId: b.id, tipo: r.tipo || 'tercero', titulo: r.titulo, url: r.url, fecha: TODAY, fuente: S.cfg.provider === 'demo' ? 'demo' : 'google', signo: r.signo || '', relacion: 'relacionada', pasos: [], nota: r.snippet || '' });
        nuevos++;
      });
      log('Escaneo de internet: ' + nuevos + ' hallazgos nuevos'); save(); render();
    }).catch(function (e) { st.textContent = 'No se pudo buscar: ' + e.message; });
  };
  A.addHall = function () {
    var g = function (id) { return ($('#' + id) || {}).value || ''; };
    if (!g('hTitulo')) { alert('Escribe un título.'); return; }
    S.hallazgos.push({ id: uid(), brandId: brand().id, tipo: g('hTipo'), titulo: g('hTitulo'), url: g('hUrl'), fecha: g('hFecha') || TODAY, fuente: 'manual', signo: g('hSigno'), relacion: 'relacionada', pasos: [], nota: g('hNota') });
    log('Agregó un hallazgo manual'); save(); render();
  };
  A.regenCarta = function () { S.ui.carta = null; render(); };
  A.aprobarEnvio = function () {
    var b = brand(); b.envioAprobado = b.envioAprobado || {}; b.envioAprobado[S.ui.terceroId] = { fecha: TODAY };
    log('Aprobó el envío del requerimiento'); save(); render();
  };
  A.copiar = function (t) { var el = $('#' + t.dataset.src); el.select(); document.execCommand('copy'); log('Copió el texto del requerimiento'); save(); };
  A.correo = function () {
    var para = ($('#dest') || {}).value || '', txt = ($('#carta') || {}).value || '';
    location.href = 'mailto:' + encodeURIComponent(para) + '?subject=' + encodeURIComponent('Requerimiento: uso de la marca ' + brand().nombre) + '&body=' + encodeURIComponent(txt);
    log('Abrió el correo con el requerimiento'); save();
  };
  A.imprimirCarta = function () { var w = window.open('', '_blank'); w.document.write('<pre style="font-family:Century Gothic,Arial;white-space:pre-wrap;font-size:13px;max-width:700px;margin:40px auto">' + esc(($('#carta') || {}).value) + '</pre>'); w.document.close(); w.print(); };
  A.guardarCfg = function () { S.cfg.provider = $('#prov').value; S.cfg.gKey = ($('#gk') || {}).value || ''; S.cfg.gCx = ($('#gc') || {}).value || ''; save(); render(); };
  A.guardarMarca = function () {
    var g = function (id) { return ($('#' + id) || {}).value || ''; };
    var items = g('mItems').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!g('mNombre') || !items.length) { alert('Indica el nombre de la marca y al menos un producto o servicio.'); return; }
    var b = S.ui.nuevaMarca ? { id: uid() } : brand();
    b.nombre = g('mNombre'); b.tipo = g('mTipo'); b.clase = g('mClase'); b.registro = g('mReg'); b.titular = g('mTitular'); b.rfcTitular = g('mRfc'); b.fechaRegistro = g('mFecha'); b.fechaConcesion = g('mConc'); b.fechaPrimerUso = g('mPrimer'); b.perfil = g('mPerfil'); b.items = items;
    b.licencias = g('mLic').split('\n').map(function (l) { var x = l.split('|'); return { nombre: (x[0] || '').trim(), rfc: (x[1] || '').trim().toUpperCase(), inscrita: /^s/i.test((x[2] || '').trim()) }; }).filter(function (t) { return t.nombre || t.rfc; });
    b.causas = g('mCausas').split('\n').map(function (l) { var x = l.split('|'); return { desde: (x[0] || '').trim(), hasta: (x[1] || '').trim(), motivo: (x[2] || '').trim() }; }).filter(function (c) { return c.desde && c.hasta; }); b.titulares = g('mTits').split('\n').map(function (l) { var x = l.split('|'); return { nombre: (x[0] || '').trim(), rfc: (x[1] || '').trim().toUpperCase() }; }).filter(function (t) { return t.nombre || t.rfc; });
    if (S.ui.nuevaMarca) { S.brands.push(b); S.brandId = b.id; S.ui.nuevaMarca = false; }
    log('Guardó la marca ' + b.nombre); save(); S.tab = 'panel'; render();
  };
  A.nuevaMarca = function () { S.ui.nuevaMarca = true; S.tab = 'marca'; render(); };
  A.cancelarMarca = function () { S.ui.nuevaMarca = false; render(); };

  function findDoc(id) { return S.docs.filter(function (d) { return d.id === id; })[0]; }
  function findHall(id) { return S.hallazgos.filter(function (h) { return h.id === id; })[0]; }
  function newDraft(tipo) {
    return { id: uid(), brandId: brand().id, tipo: tipo, fecha: TODAY, nombre: '', itemIds: [], attest: {}, sellado: false, aprobacion: 'pendiente', addedAt: TODAY, hash: '' };
  }

  /* ---------- búsqueda ---------- */
  function buscar(q, b) {
    if (S.cfg.provider === 'google' && S.cfg.gKey && S.cfg.gCx) {
      var u = 'https://www.googleapis.com/customsearch/v1?key=' + encodeURIComponent(S.cfg.gKey) + '&cx=' + encodeURIComponent(S.cfg.gCx) + '&q=' + encodeURIComponent(q) + '&num=10';
      return fetch(u).then(function (r) { if (!r.ok) throw new Error('Google respondió ' + r.status); return r.json(); }).then(function (j) {
        return (j.items || []).map(function (it) {
          var txt = it.title + ' ' + (it.snippet || ''), sim = PM.similitud(it.title, b.nombre);
          var propio = PM.norm(txt).indexOf(PM.norm(b.nombre)) >= 0 && sim >= 0.99;
          return { titulo: it.title, url: it.link, snippet: it.snippet, tipo: sim >= 0.6 && !propio ? 'tercero' : 'nota_prensa', signo: it.title.split(/[|\-–·]/)[0].trim() };
        });
      });
    }
    return new Promise(function (res) { setTimeout(function () { res(D.resultadosDemo(b)); }, 700); });
  }

  /* ---------- formulario de evidencia (borrador o documento existente) ---------- */
  function formDoc(d, esBorrador) {
    var b = brand(), v = PM.validateDoc(d, b, TODAY), tipos = Object.keys(PM.TIPOS).sort(function (x, y) { return PM.TIPOS[x].label.localeCompare(PM.TIPOS[y].label); });
    var h = '<div class="card" id="formDoc"><div class="row" style="justify-content:space-between"><h3>' + (esBorrador ? 'Nueva evidencia' : 'Documento') + ': ' + esc(d.nombre || 'sin nombre') + '</h3>' + (esBorrador ? '' : '<button class="btn ghost sm" data-act="closeDoc">Cerrar</button>') + '</div>';
    if (!esBorrador) h += '<div class="row">' + pillAprob(d.aprobacion) + pillFuerza(v.fuerza) + '<span class="dot ' + v.semaforo + '"></span><span class="tiny">' + { verde: 'Sin observaciones', amarillo: 'Con advertencias', rojo: 'Con fallas críticas' }[v.semaforo] + '</span></div>';
    h += '<label class="f">Tipo de documento</label><select data-f="tipo">' + tipos.map(function (t) { return '<option value="' + t + '"' + (t === d.tipo ? ' selected' : '') + '>' + esc(PM.TIPOS[t].label) + '</option>'; }).join('') + '</select>';
    h += '<label class="f">Fecha de la evidencia' + (d._file ? ' (la del archivo es solo una sugerencia)' : '') + '</label><input type="date" data-f="fecha" value="' + esc(d.fecha) + '">';
    h += '<label class="f">¿A qué producto o servicio del registro corresponde?</label>' + b.items.map(function (it, i) {
      return '<label class="chk"><input type="checkbox" data-f="item" data-i="' + i + '"' + ((d.itemIds || []).indexOf(i) >= 0 ? ' checked' : '') + '> ' + esc(it) + '</label>';
    }).join('');
    if (d.cfdi) {
      var c = d.cfdi;
      h += '<div class="note"><b>CFDI leído automáticamente</b><br>Emisor: ' + esc(c.emisor.Nombre || c.emisor.Rfc) + ' · Receptor: ' + esc(c.receptor.Nombre || c.receptor.Rfc) + '<br>Total: $' + c.total.toLocaleString('es-MX') + ' · Concepto: ' + esc((c.conceptos[0] || {}).Descripcion || '—') + '</div>';
    } else {
      h += '<label class="f">Confirma lo que se ve en el documento</label>' + PM.attestFor(d.tipo).map(function (a) {
        return '<label class="chk"><input type="checkbox" data-f="attest" data-k="' + a.id + '"' + (d.attest && d.attest[a.id] ? ' checked' : '') + '> ' + esc(a.label) + '</label>';
      }).join('');
    }
    h += '<div class="row"><div><label class="f">Quién emite el documento (si no es CFDI)</label><input type="text" data-f="emisor" value="' + esc(d.emisor || '') + '">' + '<label class="f">Signo tal como aparece en el documento (opcional)</label><input type="text" data-f="nombreUsado" value="' + esc(d.nombreUsado || '') + '"></div><div><label class="f">¿Qué muestra de la marca?</label><select data-f="muestra"><option value="">No indicado</option><option value="nombre"' + (d.muestra === 'nombre' ? ' selected' : '') + '>Solo el nombre</option><option value="logo"' + (d.muestra === 'logo' ? ' selected' : '') + '>Solo el logo</option><option value="ambos"' + (d.muestra === 'ambos' ? ' selected' : '') + '>Nombre y logo</option></select></div></div>';
    h += '<label class="chk" style="margin-top:8px"><input type="checkbox" data-f="sellado"' + (d.sellado ? ' checked' : '') + '> Tengo constancia NOM-151 (sello de tiempo) de este archivo</label>';
    h += '<h3 style="margin-top:12px">Qué valor suele darle el IMPI</h3><div class="note"><b>' + ({ pleno: 'Puede ser prueba plena en lo que acredita', mixto: 'Depende de cómo se presente', indicio: 'Suele valorarse como indicio' }[v.valor] || '') + '</b><br><b>Acredita:</b> ' + esc(v.acredita) + '<br><b>No acredita:</b> ' + esc(v.noAcredita) + '<br><b>Cómo mejorarla:</b> ' + esc(v.como) + '</div>';
    h += '<h3 style="margin-top:12px">Revisión automática</h3>' + checksHTML(v) + refuerzoHTML(v);
    if (d.hash) h += '<div class="mono">SHA-256: ' + esc(d.hash) + '</div>';
    h += '<div class="row" style="margin-top:10px">';
    if (esBorrador) h += '<button class="btn gold" data-act="queueSave">Guardar en el expediente</button><button class="btn ghost" data-act="queueNext">Omitir archivo</button>' + (queue.length > 1 ? '<span class="tiny">' + (queue.length - 1) + ' más en la cola</span>' : '');
    else {
      h += '<button class="btn ghost sm" data-act="download" data-id="' + d.id + '">Descargar</button>';
      if (esAbogado()) h += '<button class="btn sm" data-act="aprobar" data-id="' + d.id + '"' + (v.semaforo === 'rojo' ? ' disabled' : '') + '>Aprobar</button><button class="btn danger sm" data-act="observar" data-id="' + d.id + '">Observar</button>';
      h += '<button class="btn danger sm" data-act="delDoc" data-id="' + d.id + '">Eliminar</button>';
      if (!esAbogado()) h += '<span class="tiny">La aprobación la da el abogado.</span>';
    }
    return h + '</div></div>';
  }

  function onField(t) {
    var d = draft && (!S.ui.docId) ? draft : findDoc(S.ui.docId); if (!d) return;
    var f = t.dataset.f, wasApproved = d.aprobacion === 'aprobado';
    if (f === 'tipo') { d.tipo = t.value; d.attest = {}; }
    if (f === 'fecha') d.fecha = t.value;
    if (f === 'item') { var i = +t.dataset.i; d.itemIds = d.itemIds || []; var k = d.itemIds.indexOf(i); if (t.checked && k < 0) d.itemIds.push(i); if (!t.checked && k >= 0) d.itemIds.splice(k, 1); }
    if (f === 'attest') { d.attest = d.attest || {}; d.attest[t.dataset.k] = t.checked; }
    if (f === 'sellado') d.sellado = t.checked;
    if (f === 'emisor') d.emisor = t.value.trim();
    if (f === 'nombreUsado') d.nombreUsado = t.value.trim();
    if (f === 'muestra') d.muestra = t.value;
    if (!draft || S.ui.docId) { if (wasApproved) { d.aprobacion = 'pendiente'; log('Editó un documento aprobado: vuelve a revisión del abogado'); } save(); }
    render();
  }

  /* ---------- carga de archivos ---------- */
  function onFiles(files) {
    var b = brand(); if (!b) return;
    var list = Array.prototype.slice.call(files), pend = list.length, auto = 0;
    list.forEach(function (f) {
      f.arrayBuffer().then(function (buf) {
        return sha256(buf).then(function (hash) {
          var tipo = guessTipo(f.name, f.type);
          var d = newDraft(tipo); d.nombre = f.name; d.hash = hash; d.size = f.size; d.mime = f.type; d._file = f;
          d.fecha = new Date(f.lastModified).toISOString().slice(0, 10);
          if (tipo === 'cfdi_xml') {
            return f.text().then(function (xml) {
              var c = PM.parseCFDI(xml);
              if (c) {
                d.xml = xml; d.cfdi = c; d.fecha = c.fecha || d.fecha;
                d.itemIds = PM.validateDoc(d, b, TODAY).sugeridos.filter(function (x, i, a) { return a.indexOf(x) === i; });
                var v = PM.validateDoc(d, b, TODAY); delete d._file; putBlob(d.id, f); S.docs.push(d); auto++;
                log('Cargó CFDI: ' + d.nombre + ' (' + v.semaforo + ')');
              } else { d.tipo = 'factura_pdf'; queue.push(d); }
            });
          }
          queue.push(d);
        });
      }).catch(function () { }).then(function () {
        if (--pend === 0) { draft = queue[0] || null; S.ui.docId = null; save(); render(); }
      });
    });
  }

  /* ---------- vistas ---------- */
  function vistaVacia() {
    return '<div class="empty"><h2>Prueba el uso de tu marca antes de que te lo pidan</h2><p class="sub">ProbaMarca revisa cada documento, avisa qué le falta y arma el expediente que sirve ante una caducidad o una nulidad por uso anterior.</p>' +
      '<button class="btn gold" data-act="demo">Cargar caso demo (marca ficticia)</button> <button class="btn ghost" data-act="nuevaMarca">Registrar mi marca</button></div>';
  }



  function primerUsoHTML(b, docs) {
    var r = PM.primerUsoDefendible(b, docs, TODAY);
    var h = '<h3>Fecha de primer uso que puedes sostener</h3><p class="tiny">Declarar el uso no exige evidencia. La evidencia se necesita después, en la nulidad por uso anterior o la caducidad. Esta fecha es la más antigua que hoy podrías respaldar con tus documentos.</p>';
    if (r.fecha) h += '<div class="note"><b>' + esc(r.fecha) + '</b> es la fecha más antigua con respaldo suficiente.<br><span class="tiny">La sostienen: ' + r.sosten.map(function (d) { return esc(d.nombre) + ' (' + esc(d.fecha) + ')'; }).join('; ') + '.</span></div>';
    else h += '<div class="note bad"><b>Todavía no hay una fecha que puedas sostener.</b></div>';
    if (r.descartadas.length) h += '<p class="tiny"><b>Documentos más antiguos que no la sostienen:</b></p><table>' + r.descartadas.slice(0, 6).map(function (x) { return '<tr><td class="tiny">' + esc(x.fecha) + '</td><td>' + esc(x.nombre) + '</td><td class="tiny">' + esc(x.motivo) + '</td></tr>'; }).join('') + '</table>';
    if (r.faltan.length) h += '<p class="tiny"><b>Para ir más atrás necesitas:</b> ' + r.faltan.map(esc).join('; ') + '.</p>';
    if (r.fecha) {
      var ct = PM.continuidad(b, docs, r.fecha, TODAY, TODAY);
      if (ct) h += '<p class="tiny"><b>Continuidad desde esa fecha:</b> ' + ct.conUso + ' de ' + ct.trimestres + ' trimestres con evidencia' + (ct.huecos.length ? '. Sin evidencia: ' + ct.huecos.slice(0, 8).join(', ') : ', sin huecos') + '.</p>';
    }
    var pe = PM.porEmisor(b, docs);
    if (pe.grupos.length > 1) h += '<p class="tiny"><b>Quién emite los documentos:</b> ' + pe.grupos.map(function (g) { return esc(g.nombre) + ' (' + g.docs.length + ')'; }).join('; ') + '.</p>';
    return h + '<p class="tiny">La decisión de qué fecha declarar es del abogado.</p>';
  }

  function alertasHTML(b, docs, max) {
    var al = PM.alertasProteccion(b, docs, TODAY, S.ui.contraparte || '');
    if (!al.length) return '<p class="tiny">Sin alertas: lo registrado coincide con la evidencia cargada.</p>';
    var col = { alta: 'bad', media: '', baja: '' };
    return al.slice(0, max || 20).map(function (a) {
      return '<div class="note ' + (col[a.nivel] || '') + '"><b>' + esc(a.titulo) + '</b><br>' + esc(a.detalle) + (a.accion ? '<br><span class="tiny"><b>Qué hacer:</b> ' + esc(a.accion) + '</span>' : '') + '</div>';
    }).join('');
  }

  function vistaPanel() {
    var b = brand(), docs = docsB(), cob = PM.cobertura(b, docs, TODAY, 12), ds = docs.map(function (d) { return PM.validateDoc(d, b, TODAY); });
    var rojos = ds.filter(function (v) { return v.semaforo === 'rojo'; }).length, pend = docs.filter(function (d) { return d.aprobacion === 'pendiente'; }).length, apr = docs.filter(function (d) { return d.aprobacion === 'aprobado'; }).length;
    var trimUso = cob.trimestres.filter(function (_, q) { return cob.celdas.some(function (f) { return f[q].estado !== 'hueco'; }); }).length;
    var dec = PM.dictamen(b, docs, 'declaracion', {}, TODAY), sug = PM.sugerencias(b, docs, cob);
    var perfil = PM.PERFILES[b.perfil] || PM.PERFILES.servicios_publico, mes = TODAY.slice(0, 7);
    var faltanMes = perfil.mensual.filter(function (t) { return !docs.some(function (d) { return d.tipo === t && (d.fecha || '').slice(0, 7) === mes; }); });
    var h = '<h2>' + esc(b.nombre) + '</h2><p class="sub">Clase ' + esc(b.clase) + ' · ' + esc(PM.PERFILES[b.perfil].label) + ' · ' + b.items.length + ' productos o servicios registrados</p>';
    if (dec.ventana) h += '<div class="note ' + (dec.ventana.diasRestantes < 0 ? 'bad' : '') + '"><b>Declaración de uso (trámite declarativo, sin evidencia):</b> plazo estimado del ' + esc(dec.ventana.inicio) + ' al ' + esc(dec.ventana.fin) + ' (' + (dec.ventana.diasRestantes >= 0 ? 'faltan ' + dec.ventana.diasRestantes + ' días para que cierre' : 'ya cerró') + '). Hoy, ' + dec.items.filter(function (i) { return i.estado !== 'suficiente'; }).length + ' producto(s) o servicio(s) no tienen evidencia para declararse.</div>';
    h += '<div class="grid g4"><div class="card kpi"><b>' + docs.length + '</b><span>documentos en el expediente</span></div>' +
      '<div class="card kpi"><b>' + apr + '</b><span>aprobados por el abogado</span></div>' +
      '<div class="card kpi"><b>' + pend + '</b><span>pendientes de aprobación</span></div>' +
      '<div class="card kpi"><b>' + rojos + '</b><span>con fallas críticas por corregir</span></div>' +
      '<div class="card kpi"><b>' + trimUso + ' / 12</b><span>trimestres con actos de uso</span><div class="bar" style="margin-top:6px"><i style="width:' + (trimUso / 12 * 100) + '%"></i></div></div>' +
      '<div class="card kpi"><b>≈ ' + Math.round(docs.length * 4 / 60 * 10) / 10 + ' h</b><span>de revisión manual evitadas (supuesto: 4 min por documento)</span></div></div>';
    h += '<div class="grid g2" style="margin-top:14px"><div class="card"><h3>Pendientes de este mes</h3>';
    h += faltanMes.length ? '<p class="tiny">Para que el expediente no se pierda ni se desordene, sube cada mes:</p>' + faltanMes.map(function (t) { return '<div class="row" style="margin:6px 0"><span>' + esc(PM.TIPOS[t].label) + '</span><button class="btn gold sm" data-act="mensual" data-tipo="' + t + '">Subir</button></div>'; }).join('') : '<p>Todo al día este mes.</p>';
    h += '</div><div class="card"><h3>Qué reforzar primero</h3>';
    h += sug.length ? sug.slice(0, 3).map(function (s) { return '<p><b>' + esc(s.item) + '</b><br><span class="tiny">' + s.huecos.length + ' trimestres sin evidencia, ' + s.debiles.length + ' débiles.' + (s.agregar.length ? ' Agrega: ' + s.agregar.map(function (t) { return esc(PM.TIPOS[t].label); }).join('; ') + '.' : '') + '</span></p>'; }).join('') : '<p>Sin huecos en los últimos tres años.</p>';
    h += '</div></div>';
    h += '<div class="card" style="margin-top:14px">' + primerUsoHTML(b, docs) + '</div>' + '<div class="card" style="margin-top:14px"><h3>¿Está bien protegida la marca?</h3><p class="tiny">Compara lo que dice el registro con lo que muestra la evidencia. Todo lo decide el abogado.</p>' + alertasHTML(b, docs, 6) + '</div>';
    h += '<div class="card" style="margin-top:14px"><h3>Bitácora</h3>' + (S.bitacora.length ? '<table>' + S.bitacora.slice(0, 8).map(function (x) { return '<tr><td class="tiny">' + esc(x.t) + '</td><td class="tiny">' + esc(x.rol) + '</td><td>' + esc(x.msg) + '</td></tr>'; }).join('') + '</table>' : '<p class="tiny">Sin movimientos.</p>') + '</div>';
    return h;
  }

  function vistaMarca() {
    var nueva = S.ui.nuevaMarca, b = nueva ? { nombre: '', tipo: 'nominativa', clase: '', registro: '', titular: '', rfcTitular: '', fechaRegistro: '', perfil: 'servicios_publico', items: [] } : brand();
    var perf = Object.keys(PM.PERFILES).map(function (k) { return '<option value="' + k + '"' + (k === b.perfil ? ' selected' : '') + '>' + esc(PM.PERFILES[k].label) + '</option>'; }).join('');
    return '<h2>' + (nueva ? 'Registrar marca' : 'Marca y registro') + '</h2><p class="sub">Captura el registro tal como aparece en el título: la app valida cada documento contra estos datos.</p><div class="card" style="max-width:720px">' +
      '<label class="f">Marca</label><input type="text" id="mNombre" value="' + esc(b.nombre) + '">' +
      '<div class="row"><div><label class="f">Tipo</label><select id="mTipo"><option value="nominativa"' + (b.tipo === 'nominativa' ? ' selected' : '') + '>Nominativa</option><option value="mixta"' + (b.tipo === 'mixta' ? ' selected' : '') + '>Mixta o innominada</option></select></div>' +
      '<div><label class="f">Clase</label><input type="text" id="mClase" size="4" value="' + esc(b.clase) + '"></div><div><label class="f">No. de registro</label><input type="text" id="mReg" value="' + esc(b.registro) + '"></div><div><label class="f">Fecha de presentación</label><input type="date" id="mFecha" value="' + esc(b.fechaRegistro) + '"></div></div>' +
      '<div class="row"><div><label class="f">Fecha de concesión (corre el plazo de uso)</label><input type="date" id="mConc" value="' + esc(b.fechaConcesion || '') + '"></div><div><label class="f">Fecha de primer uso declarada</label><input type="date" id="mPrimer" value="' + esc(b.fechaPrimerUso || '') + '"></div></div>' +
      '<div class="row"><div><label class="f">Titular</label><input type="text" id="mTitular" value="' + esc(b.titular) + '"></div><div><label class="f">RFC del titular</label><input type="text" id="mRfc" value="' + esc(b.rfcTitular) + '"></div></div>' +
      '<label class="f">Otros titulares o copropietarios (uno por línea: Nombre | RFC). Su uso cuenta como del registro.</label><textarea id="mTits" rows="2">' + esc((b.titulares || []).map(function (t) { return t.nombre + ' | ' + t.rfc; }).join('\n')) + '</textarea>' +
      '<label class="f">Licencias de uso (uno por línea: Licenciatario | RFC | inscrita en el IMPI: sí o no). El uso de un licenciatario con licencia inscrita cuenta como del titular.</label><textarea id="mLic" rows="2">' + esc((b.licencias || []).map(function (t) { return t.nombre + ' | ' + t.rfc + ' | ' + (t.inscrita ? 'sí' : 'no'); }).join('\n')) + '</textarea>' +
      '<label class="f">Periodos sin uso con causa justificada (uno por línea: AAAA-MM-DD | AAAA-MM-DD | motivo). Debes poder acreditar la causa.</label><textarea id="mCausas" rows="2">' + esc((b.causas || []).map(function (c) { return c.desde + ' | ' + c.hasta + ' | ' + c.motivo; }).join('\n')) + '</textarea>' +
      '<label class="f">¿Cómo opera el negocio?</label><select id="mPerfil">' + perf + '</select>' +
      '<label class="f">Productos o servicios que ampara el registro (uno por línea, tal como aparecen)</label><textarea id="mItems" rows="5">' + esc((b.items || []).join('\n')) + '</textarea>' +
      '<label class="f">Título de registro (PDF o imagen, queda en el expediente)</label><input type="file" id="tituloFile" accept=".pdf,image/*">' + (b.tituloNombre ? '<p class="tiny">Archivo guardado: ' + esc(b.tituloNombre) + '</p>' : '') +
      '<div class="row" style="margin-top:12px"><button class="btn gold" data-act="guardarMarca">Guardar</button>' + (nueva ? '<button class="btn ghost" data-act="cancelarMarca">Cancelar</button>' : '<button class="btn ghost" data-act="nuevaMarca">Registrar otra marca</button>') + '</div></div>' +
      (nueva ? '' : '<div class="card" style="max-width:720px;margin-top:14px">' + primerUsoHTML(b, docsB()) + '</div><div class="card" style="max-width:720px;margin-top:14px"><h3>¿Está bien protegida la marca?</h3>' + alertasHTML(b, docsB(), 20) + '</div>' +
        '<div class="card" style="max-width:720px;margin-top:14px"><h3>Qué pruebas conviene reunir para este giro</h3><p>' + esc((PM.PERFILES[b.perfil] || {}).guia || '') + '</p>' +
        '<table>' + ((PM.PERFILES[b.perfil] || { recomendados: [] }).recomendados.map(function (t) { var x = PM.TIPOS[t]; return '<tr><td><b>' + esc(x.label) + '</b></td><td class="tiny">' + esc(x.acredita) + '</td></tr>'; }).join('')) + '</table></div>');
  }

  function vistaExpediente() {
    var b = brand(), docs = docsB(), f = S.ui.filtro;
    var filas = docs.map(function (d) { return { d: d, v: PM.validateDoc(d, b, TODAY) }; }).filter(function (x) {
      return f === 'todos' || (f === 'pendiente' ? x.d.aprobacion === 'pendiente' : x.v.semaforo === f);
    }).sort(function (a, c) { return (c.d.fecha || '').localeCompare(a.d.fecha || ''); });
    var chips = [['todos', 'Todos'], ['rojo', 'Con fallas'], ['amarillo', 'Con advertencias'], ['verde', 'Sin observaciones'], ['pendiente', 'Pendientes de abogado']].map(function (c) { return '<button class="chip' + (f === c[0] ? ' on' : '') + '" data-act="filtro" data-v="' + c[0] + '">' + c[1] + '</button>'; }).join('');
    var izq = '<div class="card"><h3>Agregar evidencia</h3><label class="drop" id="drop"><input type="file" id="file" multiple><b>Arrastra archivos o haz clic</b><br><span class="tiny">Las facturas XML se leen y validan solas. Todo lo demás se revisa contigo antes de guardarse.</span></label></div>';
    if (draft && !S.ui.docId) izq += formDoc(draft, true);
    else if (S.ui.docId && findDoc(S.ui.docId)) izq += formDoc(findDoc(S.ui.docId), false);
    var der = '<div class="card"><div class="chips">' + chips + '</div><table><tr><th></th><th>Documento</th><th>Fecha</th><th>Fuerza</th><th>Abogado</th></tr>' + filas.map(function (x) {
      return '<tr class="click' + (S.ui.docId === x.d.id ? ' sel' : '') + '" data-act="openDoc" data-id="' + x.d.id + '"><td><span class="dot ' + x.v.semaforo + '"></span></td><td><b>' + esc(x.d.nombre) + '</b><br><span class="tiny">' + esc(PM.TIPOS[x.d.tipo].label) + '</span></td><td>' + esc(x.d.fecha) + '</td><td>' + pillFuerza(x.v.fuerza) + '</td><td>' + pillAprob(x.d.aprobacion) + '</td></tr>';
    }).join('') + '</table>' + (filas.length ? '' : '<p class="tiny">Sin documentos en este filtro.</p>') + '</div>';
    return '<h2>Expediente de uso</h2><p class="sub">Cada documento se revisa al cargarlo. El semáforo es preliminar hasta que lo apruebe el abogado.</p><div class="split"><div>' + izq + '</div>' + der + '</div>';
  }

  function vistaCobertura() {
    var b = brand(), docs = docsB(), cob = PM.cobertura(b, docs, TODAY, 12), sug = PM.sugerencias(b, docs, cob);
    var h = '<h2>Mapa de cobertura</h2><p class="sub">Tres años, trimestre por trimestre y por cada producto o servicio registrado. El uso debe probarse por producto o servicio, no por la clase completa.</p><div class="card" style="overflow:auto"><table class="cov"><tr><th></th>' + cob.trimestres.map(function (t) { return '<th>' + t.replace('-', '<br>') + '</th>'; }).join('') + '</tr>';
    b.items.forEach(function (it, i) {
      h += '<tr><td class="it">' + esc(it) + '</td>' + cob.celdas[i].map(function (c, q) {
        var sel = S.ui.celda && S.ui.celda.i === i && S.ui.celda.q === q;
        return '<td><div class="cell ' + c.estado + (sel ? ' sel' : '') + '" data-act="celda" data-i="' + i + '" data-q="' + q + '">' + (c.docs.length || '') + (c.cruzada ? '<span class="x">⛓</span>' : '') + '</div></td>';
      }).join('') + '</tr>';
    });
    h += '</table><div class="legend"><span><i style="background:var(--ok)"></i>Fuerte</span><span><i style="background:#e8bd4b"></i>Débil</span><span><i style="background:#ddd6c4"></i>Hueco</span><span>⛓ documentos que se corroboran entre sí</span></div></div>';
    if (S.ui.celda) {
      var c = cob.celdas[S.ui.celda.i][S.ui.celda.q];
      h += '<div class="card" style="margin-top:12px"><h3>' + esc(b.items[S.ui.celda.i]) + ' · ' + cob.trimestres[S.ui.celda.q] + '</h3>' + (c.docs.length ? '<table>' + c.docs.map(function (id) { var d = findDoc(id); return '<tr class="click" data-act="openDoc" data-id="' + id + '"><td>' + esc(d.nombre) + '</td><td>' + esc(PM.TIPOS[d.tipo].label) + '</td><td>' + pillAprob(d.aprobacion) + '</td></tr>'; }).join('') + '</table>' : '<p>Sin evidencia en este trimestre.</p>') + '</div>';
    }
    h += '<div class="card" style="margin-top:12px"><h3>Cómo adminicular lo que falta</h3>' + (sug.length ? sug.map(function (s) {
      return '<p><b>' + esc(s.item) + '</b><br><span class="tiny">Huecos: ' + (s.huecos.join(', ') || 'ninguno') + '. Débiles: ' + (s.debiles.join(', ') || 'ninguno') + '.</span><br>' + (s.agregar.length ? 'Agrega: ' + s.agregar.map(function (t) { return esc(PM.TIPOS[t].label); }).join('; ') + '.' : '') + '</p>';
    }).join('') : '<p>Cobertura fuerte en todo el periodo.</p>') + '</div>';
    return h;
  }

  function vistaDictamen() {
    var b = brand(), docs = docsB(), fin = S.ui.finalidad;
    var r = PM.dictamen(b, docs, fin, { fechaContraparte: S.ui.contraparte }, TODAY), ap = b.aprob && b.aprob[fin];
    var tabs = Object.keys(PM.FINALIDADES).map(function (k) { return '<button class="chip' + (fin === k ? ' on' : '') + '" data-act="finalidad" data-v="' + k + '">' + esc(PM.FINALIDADES[k]) + '</button>'; }).join('');
    var h = '<h2>Dictamen de suficiencia</h2><p class="sub">Mide la cobertura del expediente según la finalidad. No predice lo que resolverá el IMPI; esa valoración es del abogado.</p><div class="chips">' + tabs + '</div>';
    if (fin === 'nulidad') h += '<div class="card"><label class="f">Fecha de presentación o de primer uso de la contraparte</label><input type="date" id="contra" value="' + esc(S.ui.contraparte) + '"></div>';
    h += r.pendientes ? '<div class="note"><b>Dictamen preliminar:</b> hay ' + r.pendientes + ' documento(s) sin aprobar por el abogado.</div>' : '';
    h += '<div class="grid g2" style="margin-top:10px">' + r.items.map(function (i) { return '<div class="card"><div class="row" style="justify-content:space-between"><b>' + esc(i.item) + '</b>' + pillEstado(i.estado) + '</div><ul>' + i.razones.map(function (x) { return '<li class="tiny">' + esc(x) + '</li>'; }).join('') + '</ul></div>'; }).join('') + '</div>';
    h += r.notas.map(function (n) { return '<div class="note">' + esc(n) + '</div>'; }).join('');
    h += '<div class="card" style="margin-top:12px"><h3>Aprobación del abogado</h3>' + (ap ? '<p><span class="pill ok">Aprobado el ' + esc(ap.fecha) + '</span> <span class="tiny">' + esc(ap.resumen) + '</span></p>' : '<p class="tiny">Sin aprobar. ' + (esAbogado() ? '' : 'Cambia a la vista de Abogado para aprobar.') + '</p>') +
      '<div class="row"><button class="btn gold" data-act="aprobarDictamen"' + (esAbogado() ? '' : ' disabled') + '>Aprobar dictamen</button><button class="btn ghost" data-act="imprimir">Imprimir expediente (PDF)</button><button class="btn ghost" data-act="escrito">Escrito de pruebas (PDF)</button></div></div>';
    return h;
  }

  function vistaRadar() {
    var b = brand(), hs = hallB(), cfg = S.cfg;
    var h = '<h2>Radar de internet</h2><p class="sub">Busca menciones, premios y usos de terceros. Cada hallazgo entra como indicio y la app dice qué falta para reforzarlo.</p>';
    h += '<div class="card"><div class="row"><input type="text" id="q" size="30" value="' + esc(b.nombre) + '"><button class="btn gold" data-act="escanear">Escanear internet</button><span id="scanMsg" class="tiny"></span></div>' +
      '<div class="row" style="margin-top:8px"><label class="tiny">Proveedor</label><select id="prov"><option value="demo"' + (cfg.provider === 'demo' ? ' selected' : '') + '>Demo (resultados de ejemplo)</option><option value="google"' + (cfg.provider === 'google' ? ' selected' : '') + '>Google Programmable Search</option></select>' +
      (cfg.provider === 'google' ? '<input type="text" id="gk" placeholder="API key" value="' + esc(cfg.gKey) + '"><input type="text" id="gc" placeholder="ID del buscador (cx)" value="' + esc(cfg.gCx) + '">' : '') + '<button class="btn ghost sm" data-act="guardarCfg">Guardar</button></div></div>';
    h += hs.map(function (x) {
      var est = PM.estadoHallazgo(x), pasos = PM.RUTAS[x.tipo] || [];
      var estPill = est === 'reforzada' ? '<span class="pill ok">Prueba reforzada</span>' : est === 'construccion' ? '<span class="pill warn">Prueba en construcción</span>' : '<span class="pill mute">Indicio</span>';
      var c = '<div class="card hall ' + (x.tipo === 'tercero' ? 'tercero' : '') + '" style="margin-top:12px"><div class="row" style="justify-content:space-between"><div><span class="pill gold">' + esc(PM.HALLAZGO_LABEL[x.tipo] || x.tipo) + '</span> ' + estPill + '</div><button class="btn ghost sm" data-act="delHall" data-id="' + x.id + '">Descartar</button></div><p style="margin:8px 0 2px"><b>' + esc(x.titulo) + '</b></p><div class="tiny">' + esc(x.fecha) + ' · ' + esc(x.url) + (x.nota ? '<br>' + esc(x.nota) : '') + '</div>';
      if (x.tipo === 'tercero') {
        var sim = PM.similitud(x.signo || x.titulo, b.nombre), rg = PM.riesgoConfusion(sim, x.relacion || 'relacionada');
        c += '<div class="row" style="margin-top:8px"><span>Similitud con ' + esc(b.nombre) + ': <b>' + Math.round(sim * 100) + '%</b></span><span class="pill ' + (rg === 'alto' ? 'bad' : rg === 'medio' ? 'warn' : 'ok') + '">Riesgo de confusión ' + rg + '</span><span class="tiny">Estimación preliminar, la valora el abogado.</span></div>';
      }
      c += '<ul class="steps">' + pasos.map(function (p, i) { return '<li data-act="pasoH" data-id="' + x.id + '" data-i="' + i + '"><input type="checkbox"' + ((x.pasos || []).indexOf(i) >= 0 ? ' checked' : '') + ' style="pointer-events:none"> <span>' + esc(p) + '</span></li>'; }).join('') + '</ul>';
      c += '<div class="row">' + (x.tipo === 'tercero' ? '<button class="btn gold sm" data-act="preparar" data-id="' + x.id + '">Preparar requerimiento</button>' : (x.enExpediente ? '<span class="pill ok">Ya está en el expediente</span>' : '<button class="btn gold sm" data-act="hallAEvidencia" data-id="' + x.id + '">Pasar al expediente</button>')) + '</div></div>';
      return c;
    }).join('');
    h += '<div class="card" style="margin-top:12px"><h3>Agregar un hallazgo a mano</h3><div class="row"><select id="hTipo">' + Object.keys(PM.HALLAZGO_LABEL).map(function (k) { return '<option value="' + k + '">' + esc(PM.HALLAZGO_LABEL[k]) + '</option>'; }).join('') + '</select><input type="text" id="hTitulo" placeholder="Título" size="26"><input type="text" id="hUrl" placeholder="URL" size="26"><input type="date" id="hFecha" value="' + TODAY + '"><input type="text" id="hSigno" placeholder="Signo del tercero (si aplica)"><button class="btn sm" data-act="addHall">Agregar</button></div></div>';
    return h;
  }

  function vistaRequerimiento() {
    var b = brand(), terceros = hallB().filter(function (h) { return h.tipo === 'tercero'; });
    var h = '<h2>Requerimiento a terceros</h2><p class="sub">La app deja listo el escrito y el reporte para la red social. Nada se envía sin la aprobación del abogado.</p>';
    if (!terceros.length) return h + '<div class="card">Aún no hay terceros detectados. Usa el radar para buscarlos.</div>';
    var t = terceros.filter(function (x) { return x.id === S.ui.terceroId; })[0] || terceros[0]; S.ui.terceroId = t.id;
    var sim = PM.similitud(t.signo || t.titulo, b.nombre), rg = PM.riesgoConfusion(sim, t.relacion || 'relacionada');
    var cad = PM.dictamen(b, docsB(), 'caducidad', {}, TODAY), enRiesgo = cad.items.filter(function (i) { return i.estado !== 'suficiente'; });
    var aprob = b.envioAprobado && b.envioAprobado[t.id];
    h += '<div class="card"><label class="f">Tercero</label><select id="tercSel">' + terceros.map(function (x) { return '<option value="' + x.id + '"' + (x.id === t.id ? ' selected' : '') + '>' + esc(x.signo || x.titulo) + '</option>'; }).join('') + '</select>' +
      '<p>Similitud <b>' + Math.round(sim * 100) + '%</b> · riesgo de confusión <b>' + rg + '</b> · <span class="tiny">' + esc(t.url) + '</span></p></div>';
    h += enRiesgo.length ? '<div class="note bad"><b>Antes de enviar:</b> si el tercero responde pidiendo la caducidad por falta de uso, estos servicios están en riesgo: ' + enRiesgo.map(function (i) { return esc(i.item); }).join('; ') + '. Refuerza el expediente o reduce el alcance del requerimiento.</div>' : '<div class="note ok"><b>Expediente listo:</b> todos los productos o servicios tienen cobertura suficiente según el criterio interno.</div>';
    if (!S.ui.carta) S.ui.carta = PM.generaRequerimiento({ brand: b, tercero: { nombre: t.signo || t.titulo, signo: t.signo, url: t.url }, fecha: TODAY, plazo: 10, firma: 'Lic. [nombre del abogado]' });
    var rep = PM.generaReporteRed({ brand: b, tercero: { nombre: t.signo || t.titulo, signo: t.signo, url: t.url }, firma: '[nombre del representante]', contacto: '[correo]' });
    h += '<div class="grid g2" style="margin-top:12px"><div class="card"><h3>Requerimiento (correo o carta)</h3><textarea id="carta" rows="18">' + esc(S.ui.carta) + '</textarea><div class="row" style="margin-top:8px"><input type="email" id="dest" placeholder="Correo del tercero"><button class="btn ghost sm" data-act="regenCarta">Regenerar</button></div></div>' +
      '<div class="card"><h3>Reporte en la red social</h3><textarea id="reporte" rows="9">' + esc(rep) + '</textarea><p class="tiny">Abre el Centro de ayuda de la red, entra a Propiedad intelectual y pega este texto. El reporte lo presenta una persona autorizada.</p><div class="row"><a class="btn ghost sm" target="_blank" rel="noopener" href="https://help.instagram.com/">Centro de ayuda de Instagram</a><button class="btn ghost sm" data-act="copiar" data-src="reporte">Copiar</button></div></div></div>';
    h += '<div class="card" style="margin-top:12px"><h3>Aprobación del abogado</h3>' + (aprob ? '<p><span class="pill ok">Envío aprobado el ' + esc(aprob.fecha) + '</span></p>' : '<p class="tiny">Pendiente. ' + (esAbogado() ? 'Revisa el texto y aprueba.' : 'Cambia a la vista de Abogado para aprobar.') + '</p>') +
      '<div class="row"><button class="btn gold" data-act="aprobarEnvio"' + (esAbogado() && !aprob ? '' : ' disabled') + '>Aprobar envío</button><button class="btn" data-act="correo"' + (aprob ? '' : ' disabled') + '>Abrir en correo</button><button class="btn ghost" data-act="copiar" data-src="carta"' + (aprob ? '' : ' disabled') + '>Copiar texto</button><button class="btn ghost" data-act="imprimirCarta"' + (aprob ? '' : ' disabled') + '>Imprimir o PDF</button></div></div>';
    return h;
  }

  function imprimirExpediente() {
    var b = brand(), docs = docsB(), dic = PM.dictamen(b, docs, 'caducidad', {}, TODAY);
    var h = '<h1>Expediente de uso · ' + esc(b.nombre) + '</h1><p>Clase ' + esc(b.clase) + ' · Titular: ' + esc(b.titular) + ' · Registro ' + esc(b.registro) + ' · Generado el ' + TODAY + '</p><h3>Cobertura (caducidad)</h3><p>' + esc(dic.resumen) + '</p><table>' + dic.items.map(function (i) { return '<tr><td>' + esc(i.item) + '</td><td>' + esc(i.estado) + '</td><td>' + esc(i.razones.join('; ')) + '</td></tr>'; }).join('') + '</table><h3>Índice de documentos</h3><table><tr><th>Fecha</th><th>Documento</th><th>Tipo</th><th>Fuerza</th><th>Abogado</th><th>SHA-256</th></tr>' +
      docs.slice().sort(function (a, c) { return a.fecha.localeCompare(c.fecha); }).map(function (d) { var v = PM.validateDoc(d, b, TODAY); return '<tr><td>' + esc(d.fecha) + '</td><td>' + esc(d.nombre) + '</td><td>' + esc(PM.TIPOS[d.tipo].label) + '</td><td>' + FUERZA[v.fuerza] + '</td><td>' + esc(d.aprobacion) + '</td><td style="font-size:8px">' + esc(d.hash) + '</td></tr>'; }).join('') + '</table><p style="font-size:9px">Documento preliminar de trabajo. La valoración de suficiencia corresponde al abogado.</p>';
    $('#printArea').innerHTML = h; window.print();
  }

  /* ---------- render ---------- */
  function render() {
    var b = brand(), app = $('#app');
    var head = '<header><div class="logo">ProbaMarca<small>Expediente de uso de marca, listo para defenderse</small></div><div class="hdr-r">' +
      (S.brands.length ? '<select data-chg="brandSel">' + S.brands.map(function (x) { return '<option value="' + x.id + '"' + (b && x.id === b.id ? ' selected' : '') + '>' + esc(x.nombre) + '</option>'; }).join('') + '</select>' : '') +
      '<div class="seg"><button class="' + (S.rol === 'cliente' ? 'on' : '') + '" data-act="rol" data-v="cliente">Cliente</button><button class="' + (S.rol === 'abogado' ? 'on' : '') + '" data-act="rol" data-v="abogado">Abogado</button></div>' +
      '<button class="btn gold sm" data-act="demo">Caso demo</button><button class="btn ghost sm" style="color:#cdd6e6;border-color:#5b7096" data-act="reset">Borrar datos</button></div></header>';
    if (!b) { app.innerHTML = head + '<main>' + vistaVacia() + '</main>'; return; }
    var tabs = [['panel', 'Panel'], ['expediente', 'Expediente'], ['cobertura', 'Cobertura'], ['dictamen', 'Dictamen'], ['radar', 'Radar'], ['requerimiento', 'Requerimiento'], ['marca', 'Marca']];
    var nav = '<nav>' + tabs.map(function (t) { return '<button class="' + (S.tab === t[0] ? 'on' : '') + '" data-act="tab" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</nav>';
    var vista = { panel: vistaPanel, expediente: vistaExpediente, cobertura: vistaCobertura, dictamen: vistaDictamen, radar: vistaRadar, requerimiento: vistaRequerimiento, marca: vistaMarca }[S.tab] || vistaPanel;
    app.innerHTML = head + nav + '<main>' + vista() + '</main>';
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]'); if (!t || t.tagName === 'SELECT') return;
    if (t.disabled) return; var fn = A[t.dataset.act]; if (fn) fn(t, e);
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'file') { onFiles(t.files); return; }
    if (t.id === 'tituloFile') { var fl = t.files[0], bb = brand(); if (fl && bb) { putBlob('titulo-' + bb.id, fl); bb.tituloNombre = fl.name; log('Cargó el título de registro de ' + bb.nombre); save(); render(); } return; }
    if (t.dataset.f) { onField(t); return; }
    if (t.dataset.chg === 'brandSel') { A.brandSel(t); return; }
    if (t.id === 'contra') { S.ui.contraparte = t.value; save(); render(); return; }
    if (t.id === 'tercSel') { S.ui.terceroId = t.value; S.ui.carta = null; render(); return; }
    if (t.id === 'prov') { S.cfg.provider = t.value; save(); render(); return; }
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'carta') S.ui.carta = e.target.value; });
  document.addEventListener('dragover', function (e) { var d = e.target.closest('#drop'); if (d) { e.preventDefault(); d.classList.add('over'); } });
  document.addEventListener('dragleave', function (e) { var d = e.target.closest('#drop'); if (d) d.classList.remove('over'); });
  document.addEventListener('drop', function (e) { var d = e.target.closest('#drop'); if (d) { e.preventDefault(); d.classList.remove('over'); onFiles(e.dataTransfer.files); } });

  if (/[?&]demo=1/.test(location.search) && !S.brands.length) A.demo(); else render();
  window.__PM_STATE = function () { return S; };
})();
