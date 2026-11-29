// Rúbrica del docente (Especificación Maestra, sección 5): cada criterio de 0 a 3, puntaje de 0 a 12.
// El puntaje ÷ 3 son los "puntos de inmersión" que mueven el tipo de cambio de cada país (ver hook.js, referencia B = 2).
// Desde 5 puntos se recomienda una recompensa en billetes, que el docente entrega con sus propios billetes.
import { WgeError, ROLES, exigirRol, exigirEquipo, exigirEconomiaActiva, parametrosDe } from './lib.js';
import { FX_POR_DEFECTO } from './hook.js';

/** Los 4 criterios de la rúbrica (en el orden en que se muestran). */
export const CRITERIOS = ['uso_lengua', 'iniciativa', 'nivel_reto', 'colaboracion'];
export const IDIOMAS = ['ingles', 'frances'];
/** Minutos en los que el docente puede deshacer una calificación que puso por error. */
const MINUTOS_DESHACER = 10;

/** Nivel máximo de cada criterio y puntaje máximo de una calificación. */
export const NIVEL_MAXIMO = 3;
export const PUNTAJE_MAXIMO = NIVEL_MAXIMO * 4;

/** Recompensa recomendada por la Especificación Maestra: 5–6 = 2 billetes; 7–8 = 5; 9–10 = 10; 11–12 = 20. */
export function recompensaSugerida(puntaje) {
	const p = Number(puntaje);
	if (p >= 11) return 20;
	if (p >= 9) return 10;
	if (p >= 7) return 5;
	if (p >= 5) return 2;
	return 0;
}

/**
 * Recompensa configurada en la edición (parametros_fx.rubrica): `maximo` es lo que se paga por una rúbrica perfecta
 * (12/12), el mismo número en la moneda de cada país, y `pesos` el % que vale cada criterio (suman 100).
 * Sin configurar (o con máximo 0) se usa la tabla de la Especificación Maestra.
 */
export function configRecompensa(edicion) {
	const r = parametrosDe(edicion).rubrica;
	const maximo = Number(r?.maximo);
	if (!r || !Number.isFinite(maximo) || maximo <= 0) return null;
	const pesos = Object.fromEntries(CRITERIOS.map((c) => [c, Number(r.pesos?.[c] ?? 25)]));
	return { maximo, pesos };
}

/** Lo que vale un criterio en un nivel: máximo × peso × nivel ÷ 3 (sin redondear). */
export const valorCriterio = (config, criterio, nivel) => (config.maximo * (config.pesos[criterio] ?? 0) / 100) * (Number(nivel) || 0) / NIVEL_MAXIMO;

/** Recompensa recomendada de una calificación: con la configuración de la edición, la suma de cada criterio, redondeada. */
export function recompensaDe(fila, config) {
	if (!config) return recompensaSugerida(fila.puntaje);
	return Math.round(CRITERIOS.reduce((t, c) => t + valorCriterio(config, c, fila[c]), 0));
}

/** Minutos que sirve una calificación para que el docente le pague al estudiante (una calificación = un pago). */
export const MINUTOS_CALIFICACION_PAGO = 10;

/**
 * Calificaciones del docente que todavía dan derecho a un pago, por estudiante: hechas en los últimos 10 minutos
 * y sin una entrega del docente a ese estudiante después de ellas (las entregas reversadas no cuentan).
 * Devuelve Map(participanteId → la calificación más reciente).
 */
export async function calificacionesParaPago(db, docenteId, participanteIds = null) {
	const desde = new Date(Date.now() - MINUTOS_CALIFICACION_PAGO * 60000);
	const evs = await db('wge_evaluaciones').where('user_created', docenteId).where('date_created', '>=', desde)
		.modify((q) => { if (participanteIds) q.whereIn('participante_id', participanteIds); })
		.orderBy('date_created', 'desc').select('id', 'participante_id', 'date_created', ...CRITERIOS, 'puntaje');
	const ultima = new Map();
	for (const e of evs) if (!ultima.has(e.participante_id)) ultima.set(e.participante_id, e);
	if (!ultima.size) return ultima;
	const pagos = await db('wge_transferencias as t').join('wge_billeteras as bd', 'bd.id', 't.billetera_destino_id')
		.join('wge_billeteras as bo', 'bo.id', 't.billetera_origen_id')
		.where({ 't.user_created': docenteId, 't.estado': 'aplicada', 'bo.docente_id': docenteId }).where('t.date_created', '>=', desde)
		.whereIn('bd.participante_id', [...ultima.keys()]).select('bd.participante_id', 't.date_created');
	for (const pg of pagos) {
		const e = ultima.get(pg.participante_id);
		if (e && new Date(pg.date_created) >= new Date(e.date_created)) ultima.delete(pg.participante_id);
	}
	return ultima;
}

/** Puntos de inmersión para el tipo de cambio: puntaje ÷ 3 (de 0 a 4; un estudiante en nivel 2 aporta 2,67). */
export const puntosDeInmersion = (puntaje) => Number(puntaje) / NIVEL_MAXIMO;

/** Valida los 4 niveles (0 a 3, todos obligatorios) y devuelve la fila con su puntaje. */
export function armarCalificacion(datos) {
	const fila = {};
	for (const c of CRITERIOS) {
		const v = datos?.[c];
		if (!Number.isInteger(v) || v < 0 || v > NIVEL_MAXIMO) throw new WgeError(400, 'VALOR_INVALIDO', 'Elige el nivel (0 a 3) de los 4 criterios');
		fila[c] = v;
	}
	fila.puntaje = CRITERIOS.reduce((t, c) => t + fila[c], 0);
	if (datos?.idioma !== undefined && datos.idioma !== null && !IDIOMAS.includes(datos.idioma)) throw new WgeError(400, 'VALOR_INVALIDO', 'El idioma debe ser inglés o francés');
	fila.idioma = datos?.idioma ?? null;
	const evidencia = typeof datos?.evidencia === 'string' ? datos.evidencia.trim().slice(0, 255) : '';
	fila.evidencia = evidencia || null;
	return fila;
}

/** Resumen de las calificaciones de un estudiante: cuántas y el nivel promedio (0 a 3) de cada criterio. */
export function resumenCalificaciones(filas) {
	const total = filas.length;
	const criterios = Object.fromEntries(CRITERIOS.map((c) => [c, total ? Math.round((filas.reduce((t, f) => t + Number(f[c] ?? 0), 0) / total) * 10) / 10 : 0]));
	const ultima = filas.reduce((u, f) => (!u || new Date(f.date_created) > new Date(u) ? f.date_created : u), null);
	return { total, criterios, ultima, maximo: NIVEL_MAXIMO };
}

/** Meta del BR75: el % de la rúbrica (y de cada criterio) que se espera al final de la experiencia. */
export const META_BR75 = 75;

/**
 * BR75 de un estudiante a partir de los promedios de sus calificaciones (0 a 3 por criterio):
 * el % de cada criterio y el total (promedio de los cuatro), redondeados. Sin calificaciones, null.
 */
export function br75De(fila, sinCalificar = 0) {
	const n = Number(fila?.n ?? 0);
	const f = Math.max(0, Number(sinCalificar) || 0);
	if (!n && !f) return { evaluaciones: 0, sin_calificar: 0, total: null, criterios: Object.fromEntries(CRITERIOS.map((c) => [c, null])), meta: META_BR75 };
	// Penalización: cada bloque sin calificar (con el estudiante presente) cuenta como una calificación en 0
	const factor = n / (n + f);
	const nivel = (c) => (n ? Number(fila[c] ?? 0) * factor : 0);
	const pct = (v) => Math.round((v / NIVEL_MAXIMO) * 100);
	const criterios = Object.fromEntries(CRITERIOS.map((c) => [c, pct(nivel(c))]));
	const total = pct(CRITERIOS.reduce((t, c) => t + nivel(c), 0) / CRITERIOS.length);
	return { evaluaciones: n, sin_calificar: f, total, criterios, meta: META_BR75 };
}

/**
 * Bloques del tipo de cambio (los cálculos que ya ocurrieron, con su fin) en los que el estudiante no recibió
 * ninguna calificación. Un bloque termina en `fin` y dura `minutos`; cuenta si hubo calificación en [fin − minutos, fin).
 */
export function bloquesSinCalificar(fines, fechasCalificacion, minutos) {
	const ms = minutos * 60000;
	const fechas = fechasCalificacion.map((d) => new Date(d).getTime());
	return fines.filter((fin) => {
		const t = new Date(fin).getTime();
		return !fechas.some((x) => x >= t - ms && x < t);
	});
}

/**
 * Por estudiante presente de la edición: los bloques (del intervalo del tipo de cambio de la edición) de su país en
 * los que no lo calificaron. Solo para el administrativo: el acudiente ve el promedio real, sin penalización.
 */
export async function sinCalificarPorEstudiante(db, edicionId) {
	const edicion = await db('wge_ediciones').where('id', edicionId).first('parametros_fx');
	const parametros = { ...FX_POR_DEFECTO, ...((typeof edicion?.parametros_fx === 'string' ? JSON.parse(edicion.parametros_fx) : edicion?.parametros_fx) ?? {}) };
	const minutos = Math.max(5, Number(parametros.intervalo_minutos) || 30);
	const ventanas = await db('wge_fx as f').join('wge_paises as p', 'p.id', 'f.pais_id').where('p.edicion_id', edicionId).select('f.pais_id', 'f.ventana');
	const finesDe = new Map();
	for (const v of ventanas) { if (!finesDe.has(v.pais_id)) finesDe.set(v.pais_id, []); finesDe.get(v.pais_id).push(v.ventana); }
	const presentes = await db('wge_participantes').where({ edicion_id: edicionId, presente: true }).whereNotNull('pais_id')
		.whereRaw('coalesce(retirado, false) = false').select('id', 'pais_id');
	const califs = await db('wge_evaluaciones as ev').join('wge_participantes as pa', 'pa.id', 'ev.participante_id')
		.where('pa.edicion_id', edicionId).select('ev.participante_id', 'ev.date_created');
	const fechasDe = new Map();
	for (const c of califs) { if (!fechasDe.has(c.participante_id)) fechasDe.set(c.participante_id, []); fechasDe.get(c.participante_id).push(c.date_created); }
	const resultado = new Map();
	for (const p of presentes) resultado.set(p.id, bloquesSinCalificar(finesDe.get(p.pais_id) ?? [], fechasDe.get(p.id) ?? [], minutos));
	return { minutos, porEstudiante: resultado };
}

/**
 * Consolidado del BR75 de un grupo de estudiantes: cada estudiante pesa lo mismo (se promedia su BR75, no cada
 * calificación). filas = [{ n, uso_lengua, ... }] (promedios por estudiante calificado); estudiantes = cuántos hay.
 */
export function br75Consolidado(filas, estudiantes) {
	const calificados = filas.filter((f) => Number(f.n) > 0 || Number(f.sin_calificar) > 0).map((f) => br75De(f, f.sin_calificar));
	const reales = filas.filter((f) => Number(f.n) > 0).map((f) => br75De(f));
	const prom = (vals) => (vals.length ? Math.round(vals.reduce((t, v) => t + v, 0) / vals.length) : null);
	return {
		total: prom(calificados.map((b) => b.total)),
		// Sin penalización (lo que verían los acudientes) y cuánto pesó la penalización
		total_real: prom(reales.map((b) => b.total)),
		bloques_sin_calificar: filas.reduce((t, f) => t + (Number(f.sin_calificar) || 0), 0),
		penalizados: filas.filter((f) => Number(f.sin_calificar) > 0).length,
		criterios: Object.fromEntries(CRITERIOS.map((c) => [c, prom(calificados.map((b) => b.criterios[c]))])),
		calificados: calificados.length,
		estudiantes: Number(estudiantes ?? 0),
		en_meta: calificados.filter((b) => b.total >= META_BR75).length,
		meta: META_BR75,
	};
}

export function rutasRubrica(router, { ruta, db }) {
	const inicioDelDia = () => { const d = new Date(Date.now() - 5 * 3600000); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + 5 * 3600000); };

	/** El docente solo maneja su país (si tiene uno asignado en el equipo). */
	const paisPermitido = async (req, rol, edicionId, paisId) => {
		const miembro = await exigirEquipo(db, { edicionId, usuarioId: req.accountability.user, rol, paisId });
		return miembro;
	};

	/**
	 * GET /wge/ediciones/:id/rubrica: por cada país que maneja el docente, sus estudiantes con asistencia,
	 * cuántas veces los calificó hoy y la última calificación; la tasa actual; y sus calificaciones recientes.
	 */
	router.get('/ediciones/:id/rubrica', ruta(async (req, rol) => {
		exigirRol(rol, ROLES.DOCENTE, ROLES.ADMIN_WG);
		const edicion = await db('wge_ediciones').where('id', req.params.id).first('id', 'nombre', 'estado', 'tasa_inicial', 'parametros_fx');
		const config = configRecompensa(edicion);
		delete edicion.parametros_fx;
		if (!edicion) throw new WgeError(404, 'NO_EXISTE', 'La edición no existe');
		const miembro = await exigirEquipo(db, { edicionId: edicion.id, usuarioId: req.accountability.user, rol });
		const consulta = db('wge_paises').where('edicion_id', edicion.id).orderBy('orden').select('id', 'nombre', 'codigo_moneda', 'color', 'tasa_actual');
		if (miembro?.pais_id) consulta.where('id', miembro.pais_id);
		const paises = await consulta;
		const hoy = inicioDelDia();
		for (const p of paises) {
			p.tasa_actual = Number(p.tasa_actual ?? edicion.tasa_inicial);
			// Grupos del país (nombre y color); cada estudiante dice su grupo
			p.grupos = await db('wge_grupos').where({ edicion_id: edicion.id, pais_id: p.id }).orderBy([{ column: 'orden' }, { column: 'nombre' }]).select('id', 'nombre', 'color');
			p.estudiantes = await db('wge_participantes as pa').join('estudiantes as e', 'e.id', 'pa.estudiante_id')
				.where({ 'pa.edicion_id': edicion.id, 'pa.pais_id': p.id }).whereRaw('coalesce(pa.retirado, false) = false')
				.select('pa.id', 'pa.presente', 'pa.grupo_id', 'e.nombre', 'e.apellido',
					db.raw('(select count(*) from wge_evaluaciones ev where ev.participante_id = pa.id and ev.date_created >= ?)::int as hoy', [hoy]),
					db.raw('(select max(ev.date_created) from wge_evaluaciones ev where ev.participante_id = pa.id) as ultima'))
				.orderBy([{ column: 'e.nombre' }, { column: 'e.apellido' }]);
		}
		const recientes = await db('wge_evaluaciones as ev').join('wge_participantes as pa', 'pa.id', 'ev.participante_id')
			.join('estudiantes as e', 'e.id', 'pa.estudiante_id')
			.where({ 'pa.edicion_id': edicion.id, 'ev.user_created': req.accountability.user })
			.orderBy('ev.date_created', 'desc').limit(30)
			.select('ev.id', 'ev.participante_id', ...CRITERIOS.map((c) => `ev.${c}`), 'ev.puntaje', 'ev.idioma', 'ev.evidencia', 'ev.date_created', 'e.nombre', 'e.apellido');
		for (const r of recientes) {
			r.se_puede_deshacer = Date.now() - new Date(r.date_created).getTime() < MINUTOS_DESHACER * 60000;
			r.recompensa = recompensaDe(r, config);
		}
		return { edicion, paises, recientes, criterios: CRITERIOS, nivel_maximo: NIVEL_MAXIMO, puntaje_maximo: PUNTAJE_MAXIMO, recompensa: config };
	}));

	/**
	 * GET /wge/admin/participantes/:id/rubrica: la rúbrica de un estudiante para el administrativo:
	 * su BR75 (% de cada criterio y total, frente a la meta) y todas sus calificaciones, con quién las hizo.
	 */
	router.get('/admin/participantes/:id/rubrica', ruta(async (req, rol) => {
		exigirRol(rol, ROLES.ADMIN_WG);
		const p = await db('wge_participantes as pa').join('estudiantes as e', 'e.id', 'pa.estudiante_id')
			.where('pa.id', req.params.id).first('pa.id', 'pa.edicion_id', 'e.nombre', 'e.apellido', 'e.grado');
		if (!p) throw new WgeError(404, 'NO_EXISTE', 'El estudiante no existe');
		const calificaciones = await db('wge_evaluaciones as ev').leftJoin('directus_users as u', 'u.id', 'ev.user_created')
			.where('ev.participante_id', p.id).orderBy('ev.date_created', 'desc')
			.select('ev.id', ...CRITERIOS.map((c) => `ev.${c}`), 'ev.puntaje', 'ev.idioma', 'ev.evidencia', 'ev.date_created',
				'u.first_name as docente_nombre', 'u.last_name as docente_apellido');
		const promedio = { n: calificaciones.length };
		for (const c of CRITERIOS) promedio[c] = calificaciones.length ? calificaciones.reduce((t, f) => t + Number(f[c] ?? 0), 0) / calificaciones.length : 0;
		const { minutos, porEstudiante } = await sinCalificarPorEstudiante(db, p.edicion_id);
		const faltan = porEstudiante.get(p.id) ?? [];
		return {
			estudiante: { id: p.id, nombre: p.nombre, apellido: p.apellido, grado: p.grado },
			br75: br75De(promedio, faltan.length), // con penalización (lo que ve el administrativo)
			br75_real: br75De(promedio), // sin penalización (lo que ve el acudiente)
			bloque_minutos: minutos,
			sin_calificar: faltan.map((fin) => ({ inicio: new Date(new Date(fin).getTime() - minutos * 60000), fin })),
			calificaciones,
		};
	}));

	/**
	 * POST /wge/evaluaciones { participante_id, uso_lengua, iniciativa, nivel_reto, colaboracion (0 a 3), idioma, evidencia }
	 * Califica, lo marca presente y devuelve la recompensa recomendada en billetes.
	 */
	router.post('/evaluaciones', ruta(async (req, rol) => {
		exigirRol(rol, ROLES.DOCENTE, ROLES.ADMIN_WG);
		const fila = armarCalificacion(req.body);
		const actor = req.accountability.user;
		return db.transaction(async (trx) => {
			const p = await trx('wge_participantes').where('id', String(req.body?.participante_id ?? '')).forUpdate().first();
			if (!p) throw new WgeError(404, 'NO_EXISTE', 'El estudiante no existe');
			if (p.retirado) throw new WgeError(409, 'RETIRADO', 'El estudiante fue retirado de la edición');
			if (!p.pais_id) throw new WgeError(409, 'SIN_PAIS', 'El estudiante no tiene país asignado');
			const edicion = await trx('wge_ediciones').where('id', p.edicion_id).first('estado', 'parametros_fx');
			if (edicion?.estado !== 'abierta') throw new WgeError(409, 'EDICION_CERRADA', 'La edición no está abierta');
			exigirEconomiaActiva(edicion);
			await exigirEquipo(trx, { edicionId: p.edicion_id, usuarioId: actor, rol, paisId: p.pais_id });
			// Doble toque: si este docente ya calificó al estudiante hace menos de 5 segundos, no se repite
			const reciente = await trx('wge_evaluaciones').where({ participante_id: p.id, user_created: actor })
				.where('date_created', '>', new Date(Date.now() - 5000)).first();
			if (reciente) return { ...reciente, repetida: true, recompensa: recompensaDe(reciente, configRecompensa(edicion)) };
			const nueva = { id: crypto.randomUUID(), participante_id: p.id, ...fila, date_created: new Date(), user_created: actor };
			await trx('wge_evaluaciones').insert(nueva);
			if (!p.presente) await trx('wge_participantes').where('id', p.id).update({ presente: true });
			return { ...nueva, recompensa: recompensaDe(nueva, configRecompensa(edicion)) };
		});
	}));

	/**
	 * POST /wge/evaluaciones/grupo { grupo_id, participante_ids?, uso_lengua, iniciativa, nivel_reto, colaboracion, idioma, evidencia }
	 * Califica a todo el grupo (o a los estudiantes elegidos de él) con los mismos criterios, en una sola operación.
	 */
	router.post('/evaluaciones/grupo', ruta(async (req, rol) => {
		exigirRol(rol, ROLES.DOCENTE, ROLES.ADMIN_WG);
		const fila = armarCalificacion(req.body);
		const actor = req.accountability.user;
		return db.transaction(async (trx) => {
			const g = await trx('wge_grupos').where('id', String(req.body?.grupo_id ?? '')).first('id', 'edicion_id', 'pais_id', 'nombre');
			if (!g) throw new WgeError(404, 'NO_EXISTE', 'El grupo no existe');
			const edicion = await trx('wge_ediciones').where('id', g.edicion_id).first('estado', 'parametros_fx');
			if (edicion?.estado !== 'abierta') throw new WgeError(409, 'EDICION_CERRADA', 'La edición no está abierta');
			exigirEconomiaActiva(edicion);
			await exigirEquipo(trx, { edicionId: g.edicion_id, usuarioId: actor, rol, paisId: g.pais_id });
			const elegidos = Array.isArray(req.body?.participante_ids) ? req.body.participante_ids.filter((x) => typeof x === 'string') : null;
			const miembros = await trx('wge_participantes').where({ grupo_id: g.id, pais_id: g.pais_id }).whereRaw('coalesce(retirado, false) = false')
				.modify((q) => { if (elegidos) q.whereIn('id', elegidos); }).forUpdate().select('id', 'presente');
			if (!miembros.length) throw new WgeError(409, 'GRUPO_VACIO', 'El grupo no tiene estudiantes para calificar');
			// Doble toque: si este docente calificó a este grupo hace menos de 5 segundos, no se repite
			const reciente = await trx('wge_evaluaciones').whereIn('participante_id', miembros.map((m) => m.id)).where('user_created', actor)
				.where('date_created', '>', new Date(Date.now() - 5000)).first('id');
			if (reciente) return { calificados: 0, repetida: true, recompensa: recompensaDe(fila, configRecompensa(edicion)) };
			const ahora = new Date();
			await trx('wge_evaluaciones').insert(miembros.map((m) => ({ id: crypto.randomUUID(), participante_id: m.id, ...fila, date_created: ahora, user_created: actor })));
			await trx('wge_participantes').whereIn('id', miembros.filter((m) => !m.presente).map((m) => m.id)).update({ presente: true });
			return { calificados: miembros.length, grupo: g.nombre, puntaje: fila.puntaje, recompensa: recompensaDe(fila, configRecompensa(edicion)) };
		});
	}));

	/** DELETE /wge/evaluaciones/:id: el docente deshace su calificación (solo los primeros minutos). */
	router.delete('/evaluaciones/:id', ruta(async (req, rol) => {
		exigirRol(rol, ROLES.DOCENTE, ROLES.ADMIN_WG);
		const ev = await db('wge_evaluaciones').where('id', req.params.id).first();
		if (!ev) throw new WgeError(404, 'NO_EXISTE', 'La calificación no existe');
		const esAdmin = rol === ROLES.ADMIN || rol === ROLES.ADMIN_WG;
		if (!esAdmin && ev.user_created !== req.accountability.user) throw new WgeError(403, 'SIN_PERMISO', 'Solo puedes deshacer tus calificaciones');
		if (!esAdmin && Date.now() - new Date(ev.date_created).getTime() > MINUTOS_DESHACER * 60000) {
			throw new WgeError(409, 'MUY_TARDE', `Solo se puede deshacer en los primeros ${MINUTOS_DESHACER} minutos`);
		}
		await db('wge_evaluaciones').where('id', ev.id).delete();
		return { borrada: true };
	}));

	/** PATCH /wge/asistencia { participante_id, presente }: el docente marca presente o ausente. */
	router.patch('/asistencia', ruta(async (req, rol) => {
		exigirRol(rol, ROLES.DOCENTE, ROLES.ADMIN_WG);
		const p = await db('wge_participantes').where('id', String(req.body?.participante_id ?? '')).first('id', 'edicion_id', 'pais_id', 'retirado');
		if (!p) throw new WgeError(404, 'NO_EXISTE', 'El estudiante no existe');
		if (p.retirado) throw new WgeError(409, 'RETIRADO', 'El estudiante fue retirado de la edición');
		await paisPermitido(req, rol, p.edicion_id, p.pais_id);
		const presente = req.body?.presente === true;
		await db('wge_participantes').where('id', p.id).update({ presente });
		return { participante_id: p.id, presente };
	}));
}
