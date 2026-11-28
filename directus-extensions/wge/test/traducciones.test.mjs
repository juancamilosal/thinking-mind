import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traducirMensaje, traducirFondo } from '../src/mensajes.js';

test('títulos de movimientos en inglés y francés', () => {
	assert.equal(traducirMensaje('Recibió de Pedro Pérez', 'en'), 'Received from Pedro Pérez');
	assert.equal(traducirMensaje('Invirtió en NOVA AI', 'fr'), 'A investi dans NOVA AI');
	assert.equal(traducirMensaje('Inversión de Ana en LEGO FUTURE', 'en'), 'Investment by Ana in LEGO FUTURE');
	assert.equal(traducirMensaje('Dinero de bienvenida', 'es'), 'Dinero de bienvenida');
});

test('textos de las empresas: los del sistema se traducen y los propios quedan igual', () => {
	const f = traducirFondo({ a_que_se_dedica: 'Diseñamos juguetes y robots para aprender construyendo.', por_que_invertir: 'Es la inversión más tranquila\nTexto propio' }, 'en');
	assert.equal(f.a_que_se_dedica, 'We design toys and robots to learn by building.');
	assert.equal(f.por_que_invertir, 'It is the calmest investment\nTexto propio');
});
