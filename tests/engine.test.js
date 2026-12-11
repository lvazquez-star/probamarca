// Pruebas del motor de reglas. Ejecutar: node tests/engine.test.js
const assert = require('node:assert');
const PM = require('../engine.js');
const D = require('../data.js');
const HOY = '2026-12-11';
let ok = 0;
function t(nombre, fn) { fn(); ok++; console.log('ok -', nombre); }

const s = D.seedDemo(HOY), b = s.brands[0];
const val = (d) => PM.validateDoc(d, b, HOY);
const porNombre = (n) => s.docs.find((d) => d.nombre === n);

t('factura con concepto genérico falla', () => {
  const v = val(porNombre('Factura global con concepto genérico'));
  assert.strictEqual(v.semaforo, 'rojo'); assert.strictEqual(v.fuerza, 0);
});
t('factura al público en general con concepto detallado es débil', () => {
  const v = val(porNombre('Factura global al público en general (concepto detallado)'));
  assert.strictEqual(v.semaforo, 'amarillo'); assert.strictEqual(v.fuerza, 1);
});
t('factura a un tercero con la marca en el concepto es verde', () => {
  const v = val(porNombre('Factura A-101 Eventos del Valle'));
  assert.strictEqual(v.semaforo, 'verde'); assert.strictEqual(v.fuerza, 2);
});
t('documento sin producto ligado falla (art. 120 RLFPPI)', () => {
  assert.strictEqual(val(porNombre('Ticket sin ligar a un servicio')).semaforo, 'rojo');
});
t('el ticket nunca pasa de fuerza baja sin sello', () => {
  const tk = s.docs.find((d) => d.tipo === 'ticket' && d.itemIds.length);
  assert.strictEqual(val(tk).fuerza, 1);
  assert.strictEqual(val(Object.assign({}, tk, { sellado: true })).fuerza, 2);
});
t('el estado de cuenta (tercero) es de fuerza alta', () => {
  assert.strictEqual(val(s.docs.find((d) => d.tipo === 'estado_cuenta')).fuerza, 3);
});
t('la cobertura marca huecos y refuerzos', () => {
  const cob = PM.cobertura(b, s.docs, HOY, 12);
  assert.ok(cob.celdas[2].every((c) => c.estado !== 'fuerte'));
  assert.ok(cob.celdas[0].some((c) => c.estado === 'fuerte'));
  assert.ok(PM.sugerencias(b, s.docs, cob).length > 0);
});
t('dictamen de caducidad detecta el servicio sin evidencia', () => {
  const d = PM.dictamen(b, s.docs, 'caducidad', {}, HOY);
  assert.strictEqual(d.items[0].estado, 'suficiente');
  assert.notStrictEqual(d.items[2].estado, 'suficiente');
});
t('dictamen de nulidad usa solo evidencia anterior a la contraparte', () => {
  const d = PM.dictamen(b, s.docs, 'nulidad', { fechaContraparte: b.contraparteDemo }, HOY);
  assert.strictEqual(d.items[0].estado, 'suficiente');
});
t('ventana de declaración de uso', () => {
  const d = PM.dictamen(b, s.docs, 'declaracion', {}, HOY);
  assert.ok(d.ventana && d.ventana.inicio < d.ventana.fin);
});
t('similitud fonética en español', () => {
  assert.ok(PM.similitud('Cafe Alborada Gourmet', 'CAFÉ ALBORADA') >= 0.95);
  assert.ok(PM.similitud('Albordada Café Express', 'CAFÉ ALBORADA') >= 0.85);
  assert.ok(PM.similitud('Taquería El Sol', 'CAFÉ ALBORADA') < 0.5);
});
t('hallazgo: de indicio a prueba reforzada', () => {
  const n = PM.RUTAS.premio.length;
  assert.strictEqual(PM.estadoHallazgo({ tipo: 'premio', pasos: [0] }), 'indicio');
  assert.strictEqual(PM.estadoHallazgo({ tipo: 'premio', pasos: [0, 1] }), 'construccion');
  assert.strictEqual(PM.estadoHallazgo({ tipo: 'premio', pasos: Array.from({ length: n }, (_, i) => i) }), 'reforzada');
});
console.log('\n' + ok + ' pruebas pasaron');
t('alertas: signo distinto y cadena de insumos', () => {
  const al = PM.alertasProteccion(b, s.docs, HOY);
  assert.ok(al.some(a => a.id === 'signoDistinto'));
  assert.ok(al.some(a => a.id === 'cadena'));
});
t('alerta de primer uso sin evidencia fuerte de esa época', () => {
  const b2 = Object.assign({}, b, { fechaPrimerUso: '2018-01-01' });
  assert.ok(PM.alertasProteccion(b2, s.docs.filter(d => d.fecha > '2024-01-01'), HOY).some(a => a.id === 'primerUso'));
});
t('plazo de declaración: del día siguiente al tercer aniversario de la concesión, tres meses', () => {
  const b3 = Object.assign({}, b, { fechaConcesion: '2022-11-24', fechaRegistro: '2022-11-24' });
  const d = PM.dictamen(b3, [], 'declaracion', {}, '2026-01-10');
  assert.strictEqual(d.ventana.inicio, '2025-11-25');
  assert.strictEqual(d.ventana.fin, '2026-02-25');
});
t('primer uso defendible: solo una fecha con respaldo suficiente', () => {
  const r = PM.primerUsoDefendible(b, s.docs, HOY);
  assert.ok(r.fecha);
  const sinNada = PM.primerUsoDefendible(b, [], HOY);
  assert.strictEqual(sinNada.fecha, null);
  const soloTicket = s.docs.filter(d => d.tipo === 'ticket').slice(0, 1);
  assert.strictEqual(PM.primerUsoDefendible(b, soloTicket, HOY).fecha, null);
});
t('dos emisores: sin copropiedad hay alerta, con copropiedad no', () => {
  const otro = s.docs.filter(d => d.tipo === 'estado_cuenta').slice(0, 2).map(d => Object.assign({}, d, { id: 'x' + d.id, emisor: 'Socio B', emisorRfc: 'SOCB800101AA1' }));
  const docs = s.docs.concat(otro);
  assert.ok(PM.alertasProteccion(b, docs, HOY).some(a => a.id === 'usoDeTercero'));
  const bc = Object.assign({}, b, { titulares: [{ nombre: 'Socio B', rfc: 'SOCB800101AA1' }] });
  assert.ok(!PM.alertasProteccion(bc, docs, HOY).some(a => a.id === 'usoDeTercero'));
});
t('continuidad: detecta trimestres sin uso', () => {
  const c = PM.continuidad(b, s.docs, '2026-01-01', HOY, HOY);
  assert.ok(c.trimestres >= 4);
  const v = PM.continuidad(b, [], '2025-01-01', HOY, HOY);
  assert.strictEqual(v.conUso, 0);
});
t('índice de pruebas: numera, solo aprobados y adminicula', () => {
  const r = PM.indicePruebas(b, s.docs, 'caducidad', HOY, '');
  assert.ok(r.total > 0 && r.filas[0].n === 1);
  assert.ok(r.filas.every(f => f.base && f.acredita));
  assert.ok(r.filas.some(f => f.adminicula.length));
  assert.strictEqual(r.total + r.excluidos, s.docs.filter(d => d.aprobacion !== 'observado').length);
});
t('nulidad: primer uso sostenible y continuidad hasta la contraparte', () => {
  const d = PM.dictamen(b, s.docs, 'nulidad', { fechaContraparte: s.brands[0].contraparteDemo }, HOY);
  assert.ok(d.primerUso);
  assert.ok(d.continuidad && d.continuidad.trimestres > 0);
});
t('causa justificada cubre trimestres sin uso en continuidad', () => {
  const bj = Object.assign({}, b, { causas: [{ desde: '2020-01-01', hasta: '2020-12-31', motivo: 'restricción' }] });
  const sin = PM.continuidad(b, [], '2020-01-01', '2020-12-31', HOY);
  const con = PM.continuidad(bj, [], '2020-01-01', '2020-12-31', HOY);
  assert.ok(sin.huecos.length > 0 && con.huecos.length === 0 && con.justificados.length === sin.huecos.length);
});
t('licencia inscrita cuenta como titular; no inscrita no', () => {
  const l1 = Object.assign({}, b, { licencias: [{ nombre: 'L', rfc: 'LIC800101AA1', inscrita: true }] });
  const l2 = Object.assign({}, b, { licencias: [{ nombre: 'L', rfc: 'LIC800101AA1', inscrita: false }] });
  assert.ok(PM.rfcsTitulares(l1).indexOf('LIC800101AA1') >= 0);
  assert.ok(PM.rfcsTitulares(l2).indexOf('LIC800101AA1') < 0);
});
