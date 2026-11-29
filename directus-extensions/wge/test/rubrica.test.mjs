import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armarCalificacion, resumenCalificaciones, recompensaSugerida, puntosDeInmersion } from '../src/rubrica.js';

test('rúbrica: cada criterio de 0 a 3 (los 4 obligatorios) y puntaje de 0 a 12', () => {
	assert.deepEqual(armarCalificacion({ uso_lengua: 3, iniciativa: 2, nivel_reto: 0, colaboracion: 1, idioma: 'frances', evidencia: '  Presentó su producto  ' }),
		{ uso_lengua: 3, iniciativa: 2, nivel_reto: 0, colaboracion: 1, puntaje: 6, idioma: 'frances', evidencia: 'Presentó su producto' });
	assert.equal(armarCalificacion({ uso_lengua: 3, iniciativa: 3, nivel_reto: 3, colaboracion: 3 }).puntaje, 12);
	assert.equal(armarCalificacion({ uso_lengua: 0, iniciativa: 0, nivel_reto: 0, colaboracion: 0, evidencia: '   ' }).evidencia, null);
	assert.throws(() => armarCalificacion({ uso_lengua: 4, iniciativa: 0, nivel_reto: 0, colaboracion: 0 }), /0 a 3/);
	assert.throws(() => armarCalificacion({ uso_lengua: 1, iniciativa: 0, nivel_reto: 0 }), /0 a 3/);
	assert.throws(() => armarCalificacion({ uso_lengua: true, iniciativa: 0, nivel_reto: 0, colaboracion: 0 }), /0 a 3/);
	assert.throws(() => armarCalificacion({ uso_lengua: 1, iniciativa: 0, nivel_reto: 0, colaboracion: 0, idioma: 'aleman' }), /idioma/);
});

test('rúbrica: recompensa recomendada y puntos para el tipo de cambio (Especificación Maestra)', () => {
	assert.deepEqual([0, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(recompensaSugerida), [0, 0, 2, 2, 5, 5, 10, 10, 20, 20]);
	assert.equal(puntosDeInmersion(6), 2); // nivel promedio 1,5 = la meta (B = 2): la tasa no se mueve
	assert.equal(puntosDeInmersion(12), 4);
});

test('rúbrica: resumen para el acudiente con el nivel promedio de cada criterio', () => {
	const r = resumenCalificaciones([
		{ uso_lengua: 3, iniciativa: 2, nivel_reto: 1, colaboracion: 2, date_created: '2026-11-28T14:00:00Z' },
		{ uso_lengua: 2, iniciativa: 1, nivel_reto: 1, colaboracion: 3, date_created: '2026-11-28T15:00:00Z' },
	]);
	assert.deepEqual(r, { total: 2, criterios: { uso_lengua: 2.5, iniciativa: 1.5, nivel_reto: 1, colaboracion: 2.5 }, ultima: '2026-11-28T15:00:00Z', maximo: 3 });
	assert.equal(resumenCalificaciones([]).total, 0);
});

import { esGrupoKids, GRUPO_KIDS } from '../src/lib.js';

test('grupos: Will-Go Kids se reconoce por su nombre', () => {
	assert.equal(GRUPO_KIDS, 'Will-Go Kids');
	for (const n of ['Will-Go Kids', 'will go kids', 'WILL-GO KIDS', ' Willgo  Kids ']) assert.equal(esGrupoKids(n), true, n);
	for (const n of ['Kids', 'Will-Go', 'Grupo 1', null]) assert.equal(esGrupoKids(n), false, String(n));
});

import { seriesDeFondos, primeros } from '../src/tipocambio.js';

test('pantalla: rendimiento acumulado de cada empresa y los 10 primeros', () => {
	const [a, b] = seriesDeFondos([{ id: 'a' }, { id: 'b' }], [
		{ nombre: 'R1', resultados: [{ fondo_id: 'a', rendimiento: 0.1 }, { fondo_id: 'b', rendimiento: -0.2 }] },
		{ nombre: 'R2', resultados: [{ fondo_id: 'a', rendimiento: 0.1 }] },
	]);
	assert.deepEqual(a.puntos.map((p) => p.valor), [100, 110, 121]);
	assert.deepEqual(b.puntos.map((p) => p.valor), [100, 80, 80]);
	assert.equal(a.ultimo_rendimiento, 0.1);
	const lista = Array.from({ length: 12 }, (_, i) => ({ nombre: `E${i}`, apellido: '', total: i }));
	const top = primeros(lista, 'total');
	assert.equal(top.length, 10);
	assert.equal(top[0].total, 11);
	assert.ok(top.every((x) => x.total > 0));
});

import { br75De } from '../src/rubrica.js';

test('BR75: % de cada criterio y total frente a la meta del 75 %', () => {
	const b = br75De({ n: 4, uso_lengua: 2.25, iniciativa: 1.5, nivel_reto: 3, colaboracion: 2.25 });
	assert.deepEqual(b.criterios, { uso_lengua: 75, iniciativa: 50, nivel_reto: 100, colaboracion: 75 });
	assert.equal(b.total, 75);
	assert.equal(b.meta, 75);
	assert.equal(b.evaluaciones, 4);
	assert.equal(br75De({ n: 0 }).total, null);
	assert.equal(br75De(null).evaluaciones, 0);
});

import { br75Consolidado } from '../src/rubrica.js';

test('BR75 consolidado: cada estudiante pesa lo mismo, cuántos están en la meta y cobertura', () => {
	const c = br75Consolidado([
		{ n: 10, uso_lengua: 3, iniciativa: 3, nivel_reto: 3, colaboracion: 3 }, // 100 %
		{ n: 1, uso_lengua: 1.5, iniciativa: 1.5, nivel_reto: 1.5, colaboracion: 1.5 }, // 50 %
	], 5);
	assert.equal(c.total, 75);
	assert.equal(c.criterios.uso_lengua, 75);
	assert.equal(c.calificados, 2);
	assert.equal(c.estudiantes, 5);
	assert.equal(c.en_meta, 1);
	assert.equal(br75Consolidado([], 3).total, null);
});

import { bloquesSinCalificar } from '../src/rubrica.js';

test('BR75 con penalización: cada bloque sin calificar cuenta como 0', () => {
	const real = br75De({ n: 3, uso_lengua: 2.4, iniciativa: 2.4, nivel_reto: 2.4, colaboracion: 2.4 }); // 80 %
	const pen = br75De({ n: 3, uso_lengua: 2.4, iniciativa: 2.4, nivel_reto: 2.4, colaboracion: 2.4 }, 2);
	assert.equal(real.total, 80);
	assert.equal(pen.total, 48); // 80 × 3 ÷ 5
	assert.equal(pen.sin_calificar, 2);
	assert.equal(br75De({ n: 0 }, 4).total, 0); // presente y nunca calificado
	const fines = ['2026-11-28T14:30:00Z', '2026-11-28T15:00:00Z', '2026-11-28T15:30:00Z'];
	const faltan = bloquesSinCalificar(fines, ['2026-11-28T14:10:00Z', '2026-11-28T15:29:59Z'], 30);
	assert.deepEqual(faltan, ['2026-11-28T15:00:00Z']);
});

test('BR75 consolidado: muestra el real, los bloques sin calificar y los penalizados', () => {
	const c = br75Consolidado([
		{ n: 3, uso_lengua: 2.4, iniciativa: 2.4, nivel_reto: 2.4, colaboracion: 2.4, sin_calificar: 2 }, // 48 % (real 80 %)
		{ n: 0, sin_calificar: 3 }, // presente y nunca calificado: 0 %
		{ n: 2, uso_lengua: 3, iniciativa: 3, nivel_reto: 3, colaboracion: 3, sin_calificar: 0 }, // 100 %
	], 4);
	assert.equal(c.total, 49); // (48 + 0 + 100) / 3
	assert.equal(c.total_real, 90); // (80 + 100) / 2
	assert.equal(c.bloques_sin_calificar, 5);
	assert.equal(c.penalizados, 2);
});

import { configRecompensa, recompensaDe } from '../src/rubrica.js';
test('recompensa configurada: suma de cada criterio según su peso, redondeada; un 0 no paga', () => {
	const config = configRecompensa({ parametros_fx: { rubrica: { maximo: 40, pesos: { uso_lengua: 40, iniciativa: 20, nivel_reto: 20, colaboracion: 20 } } } });
	assert.equal(recompensaDe({ uso_lengua: 3, iniciativa: 3, nivel_reto: 3, colaboracion: 3, puntaje: 12 }, config), 40);
	assert.equal(recompensaDe({ uso_lengua: 0, iniciativa: 3, nivel_reto: 3, colaboracion: 3, puntaje: 9 }, config), 24);
	assert.equal(recompensaDe({ uso_lengua: 2, iniciativa: 1, nivel_reto: 0, colaboracion: 0, puntaje: 3 }, config), 13); // 10,67 + 2,67 = 13,33
	assert.equal(recompensaDe({ uso_lengua: 0, iniciativa: 0, nivel_reto: 0, colaboracion: 0, puntaje: 0 }, config), 0);
	// Sin configurar: la tabla de siempre
	assert.equal(recompensaDe({ puntaje: 12 }, configRecompensa({ parametros_fx: {} })), 20);
});
