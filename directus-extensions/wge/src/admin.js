import { enviarAvisos } from './avisos.js';
import { idiomaDe } from './mensajes.js';
// Administración de ediciones de WILL-GO ECONOMY (pantalla "Edición y participantes").
// Todo pasa por aquí con una lista de campos permitidos: los roles de Will Go no tocan /items de Directus,
// y ningún campo de dinero (saldos, tasas vigentes, movimientos) se puede escribir desde esta pantalla.
import { Readable } from 'node:stream';
import { totalDelConteo, montoOConteo, virtualDelBanco } from './arqueo.js';
import { retirarInversion } from './wfunds.js';
import { br75De, CRITERIOS, sinCalificarPorEstudiante } from './rubrica.js';
import { WgeError, ROLES, exigirRol, exigirTexto, traerInscritos, darBienvenida, billeteraBloqueada, moverSaldo, sqlCorresponde, sqlCursosDelPrograma, tieneRol, rolesDe, llavesDe, asegurarGrupoKids, esGrupoKids, parametrosDe } from './lib.js';

const CAMPOS_JSON = ['horario', 'parametros_fx'];
/** Cada cuántos minutos puede recalcularse el tipo de cambio (dividen la hora exacta, así los cálculos caen en horas redondas). */
export const INTERVALOS_FX = [10, 15, 20, 30, 60];

/** Qué se puede leer y escribir de cada parte de una edición. */
export const SECCIONES = {
	paises: { tabla: 'wge_paises', campos: ['nombre', 'codigo_moneda', 'color', 'orden', 'responsable_banco'], orden: 'orden' },
	productos: { tabla: 'wge_productos', campos: ['nombre', 'foto', 'precio_cop', 'descuento', 'stock', 'maximo_por_estudiante', 'activo'], orden: 'nombre' },
	// Grupos de estudiantes dentro de cada país (nombre y color)
	grupos: { tabla: 'wge_grupos', campos: ['nombre', 'color', 'pais_id', 'orden'], orden: 'orden' },
	fondos: { tabla: 'wge_fondos', campos: ['nombre', 'historia', 'logo', 'a_que_se_dedica', 'por_que_invertir', 'riesgo', 'rendimiento_base', 'rendimiento_alterno', 'variacion', 'activo', 'orden'], orden: 'orden' },
};
const CAMPOS_EDICION = ['nombre', 'colegio_id', 'curso_id', 'edicion_programa', 'fecha_inicio', 'fecha_fin', 'horario', 'tasa_inicial', 'tope_minimo', 'tope_maximo', 'parametros_fx', 'investment_bill', 'responsable_caja'];

/** Lo que trae toda edición nueva (se puede cambiar después). */
export const PAISES_POR_DEFECTO = [
	{ nombre: 'Wonderland', codigo_moneda: 'WON', color: '#3B82F6', orden: 1 },
	{ nombre: 'Neverland', codigo_moneda: 'NEV', color: '#22C55E', orden: 2 },
	{ nombre: 'Dreamland', codigo_moneda: 'DRE', color: '#A855F7', orden: 3 },
];
/** Países para una edición nueva: los de la última edición creada, o PAISES_POR_DEFECTO si no hay ninguna. */
export async function paisesDeReferencia(db) {
	const ultima = await db('wge_ediciones').orderBy('date_created', 'desc').first('id');
	const previos = ultima ? await db('wge_paises').where('edicion_id', ultima.id).orderBy('orden').select('nombre', 'codigo_moneda', 'color', 'orden') : [];
	return previos.length ? previos.map((p, i) => ({ nombre: p.nombre, codigo_moneda: p.codigo_moneda, color: p.color, orden: p.orden ?? i + 1 })) : PAISES_POR_DEFECTO;
}

export const FONDOS_POR_DEFECTO = [
	{ nombre: 'CAPI GREEN', riesgo: 'bajo', rendimiento_base: 0.03, rendimiento_alterno: null, variacion: 0.02,
		a_que_se_dedica: 'Sembramos bosques y producimos energía con el sol y el viento.',
		por_que_invertir: 'Todo el mundo necesita energía limpia\nCrece despacio, pero seguro\nCuidas el planeta mientras ganas' },
	{ nombre: 'OCEAN GUARDIANS', riesgo: 'bajo', rendimiento_base: 0.02, rendimiento_alterno: null, variacion: 0.02,
		a_que_se_dedica: 'Limpiamos los océanos y reciclamos el plástico que sacamos del mar.',
		por_que_invertir: 'Cada vez más empresas pagan por reciclar\nEs la inversión más tranquila\nAyudas a salvar a los animales del mar' },
	{ nombre: 'LEGO FUTURE', riesgo: 'medio', rendimiento_base: 0.06, rendimiento_alterno: null, variacion: 0.05,
		a_que_se_dedica: 'Diseñamos juguetes y robots para aprender construyendo.',
		por_que_invertir: 'Niños de todo el mundo quieren nuestros productos\nInventamos algo nuevo cada temporada\nPuede ganar más que un fondo tranquilo' },
	{ nombre: 'LES ARTISTES', riesgo: 'medio', rendimiento_base: 0.05, rendimiento_alterno: null, variacion: 0.05,
		a_que_se_dedica: 'Producimos música, películas y arte de nuevos talentos.',
		por_que_invertir: 'Un solo éxito puede hacernos ganar mucho\nTrabajamos con artistas de todos los países\nEl público siempre busca algo nuevo' },
	{ nombre: 'NOVA AI', riesgo: 'alto', rendimiento_base: 0.1, rendimiento_alterno: -0.08, variacion: 0.12,
		a_que_se_dedica: 'Creamos inteligencia artificial que ayuda a las personas a resolver problemas e inventar el futuro.',
		por_que_invertir: 'La inteligencia artificial está en todas partes\nSi nuestro invento funciona, es el fondo que más gana\nOjo: si el invento falla, puedes perder dinero' },
];

/**
 * Lo último que se cargó de cada empresa en cualquier edición (por nombre): logo y textos.
 * Sirve para que las ediciones nuevas y los fondos vacíos los reutilicen.
 */
export async function fondosCargados(db) {
	const filas = await db('wge_fondos').where((w) => w.whereNotNull('logo').orWhereNotNull('a_que_se_dedica'))
		.orderBy('date_created', 'desc').select('nombre', 'logo', 'a_que_se_dedica', 'por_que_invertir', 'date_created');
	const porNombre = new Map();
	for (const f of filas) {
		const n = String(f.nombre ?? '').trim().toUpperCase();
		const previo = porNombre.get(n) ?? {};
		porNombre.set(n, {
			logo: previo.logo ?? f.logo ?? null,
			a_que_se_dedica: previo.a_que_se_dedica ?? f.a_que_se_dedica ?? null,
			por_que_invertir: previo.por_que_invertir ?? f.por_que_invertir ?? null,
		});
	}
	// Si ninguna edición conserva el logo (p. ej. se borraron todas), se busca en los archivos subidos:
	// los logos se guardan con el título «Will-Go · logo-<NOMBRE>.<ext>»
	for (const archivo of await logosGuardados(db)) {
		const previo = porNombre.get(archivo.nombre) ?? {};
		if (!previo.logo) porNombre.set(archivo.nombre, { ...previo, logo: archivo.id });
	}
	return porNombre;
}

/** Logos de fondos subidos alguna vez (directus_files con título «Will-Go · logo-…»), el más reciente por nombre. */
export async function logosGuardados(db) {
	let filas = [];
	try {
		filas = await db('directus_files').where('title', 'like', 'Will-Go · logo-%').orderBy('uploaded_on', 'desc').select('id', 'title');
	} catch { return []; }
	const vistos = new Map();
	for (const f of filas) {
		const nombre = String(f.title).replace(/^Will-Go · logo-/, '').replace(/\.[a-z0-9]+$/i, '').trim().toUpperCase();
		if (nombre && !vistos.has(nombre)) vistos.set(nombre, { id: f.id, nombre });
	}
	return [...vistos.values()];
}

/** Texto de ejemplo para un fondo (por su nombre o, si no, por su posición). */
export function ejemploDeFondo(fondo) {
	const n = String(fondo?.nombre ?? '').trim().toUpperCase();
	const f = FONDOS_POR_DEFECTO.find((x) => x.nombre === n) ?? FONDOS_POR_DEFECTO[(Number(fondo?.orden) || 0) - 1];
	return f ? { a_que_se_dedica: f.a_que_se_dedica, por_que_invertir: f.por_que_invertir } : null;
}

const ENTEROS = ['provision_inicial', 'orden', 'precio_cop', 'descuento', 'stock', 'maximo_por_estudiante', 'tasa_inicial', 'investment_bill'];
const DECIMALES = ['rendimiento_base', 'rendimiento_alterno', 'variacion', 'tope_minimo', 'tope_maximo'];

/** Deja solo los campos permitidos y revisa que los números tengan sentido. */
export function limpiar(datos, permitidos) {
	const fila = {};
	for (const campo of permitidos) {
		if (!(campo in (datos ?? {}))) continue;
		let v = datos[campo];
		if (v === '' || v === undefined) v = null;
		if (v !== null && ENTEROS.includes(campo)) {
			v = Number(v);
			if (!Number.isInteger(v) || v < 0) throw new WgeError(400, 'VALOR_INVALIDO', `${campo} debe ser un número entero de 0 en adelante`);
		}
		if (campo === 'descuento' && v !== null && v > 100) throw new WgeError(400, 'VALOR_INVALIDO', 'El descuento debe ser de 0 a 100 %');
		if (v !== null && DECIMALES.includes(campo)) {
			v = Number(v);
			if (!Number.isFinite(v)) throw new WgeError(400, 'VALOR_INVALIDO', `${campo} debe ser un número`);
		}
		if (v !== null && campo === 'a_que_se_dedica' && String(v).length > 160) throw new WgeError(400, 'VALOR_INVALIDO', 'A qué se dedica: máximo 160 letras');
		if (v !== null && campo === 'por_que_invertir' && String(v).length > 600) throw new WgeError(400, 'VALOR_INVALIDO', 'Por qué invertir: máximo 600 letras');
		if (campo === 'riesgo' && v !== null && !['bajo', 'medio', 'alto'].includes(v)) throw new WgeError(400, 'VALOR_INVALIDO', 'riesgo debe ser bajo, medio o alto');
		if (campo === 'horario' && v !== null) v = validarHorario(v);
		if (campo === 'parametros_fx' && v !== null) {
			if (typeof v !== 'object' || Array.isArray(v)) throw new WgeError(400, 'VALOR_INVALIDO', 'Parámetros del tipo de cambio inválidos');
			if ('intervalo_minutos' in v && !INTERVALOS_FX.includes(Number(v.intervalo_minutos))) {
				throw new WgeError(400, 'VALOR_INVALIDO', `El tipo de cambio se calcula cada ${INTERVALOS_FX.join(', ')} minutos`);
			}
			if ('intervalo_minutos' in v) v = { ...v, intervalo_minutos: Number(v.intervalo_minutos) };
			if (v.rubrica != null) {
				// Recompensa de la rúbrica: máximo por rúbrica perfecta (0 = la tabla de siempre) y % de cada criterio (suman 100)
				const maximo = Number(v.rubrica.maximo ?? 0);
				if (!Number.isInteger(maximo) || maximo < 0) throw new WgeError(400, 'VALOR_INVALIDO', 'El máximo de la rúbrica debe ser un número entero de 0 en adelante');
				const pesos = {};
				for (const c of ['uso_lengua', 'iniciativa', 'nivel_reto', 'colaboracion']) {
					const n = Number(v.rubrica.pesos?.[c] ?? 25);
					if (!Number.isFinite(n) || n < 0 || n > 100) throw new WgeError(400, 'VALOR_INVALIDO', 'El peso de cada criterio debe ser de 0 a 100 %');
					pesos[c] = n;
				}
				if (Math.abs(Object.values(pesos).reduce((t, n) => t + n, 0) - 100) > 0.01) throw new WgeError(400, 'VALOR_INVALIDO', 'Los pesos de los criterios deben sumar 100 %');
				v = { ...v, rubrica: { maximo, pesos } };
			}
		}
		if (CAMPOS_JSON.includes(campo) && v !== null) v = JSON.stringify(v);
		if (typeof v === 'string' && !CAMPOS_JSON.includes(campo)) v = v.trim();
		fila[campo] = v;
	}
	if ('nombre' in fila && !fila.nombre) throw new WgeError(400, 'VALOR_INVALIDO', 'Falta el nombre');
	if (fila.tope_minimo != null && fila.tope_maximo != null && fila.tope_minimo >= fila.tope_maximo) {
		throw new WgeError(400, 'VALOR_INVALIDO', 'El tope mínimo debe ser menor que el máximo');
	}
	return fila;
}

const HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIAS_HORARIO = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
export function validarHorario(horario) {
	if (!Array.isArray(horario)) throw new WgeError(400, 'VALOR_INVALIDO', 'El horario debe ser una lista');
	return horario.map((h) => {
		if (!HORA_VALIDA.test(h?.inicio ?? '') || !HORA_VALIDA.test(h?.fin ?? '') || h.inicio >= h.fin) {
			throw new WgeError(400, 'VALOR_INVALIDO', 'Cada franja del horario necesita hora de inicio y de fin (inicio antes que fin)');
		}
		if (h.fecha) {
			if (!/^\d{4}-\d{2}-\d{2}$/.test(h.fecha)) throw new WgeError(400, 'VALOR_INVALIDO', 'Fecha del horario inválida');
			return { fecha: h.fecha, inicio: h.inicio, fin: h.fin };
		}
		if (!DIAS_HORARIO.includes(h?.dia)) throw new WgeError(400, 'VALOR_INVALIDO', 'Cada franja necesita un día de la semana o una fecha');
		return { dia: h.dia, inicio: h.inicio, fin: h.fin };
	});
}

export function rutasAdmin(router, { ruta, db, services, getSchema, env, logger }) {
	/** Avisa por correo a los colaboradores asignados (sin esperar: el correo nunca frena ni hace fallar la operación). */
	const avisar = (req, edicionId, avisos) => { enviarAvisos({ db, services, getSchema, env, logger }, edicionId, avisos, idiomaDe(req)).catch(() => {}); };

	const soloAdmin = (rol) => exigirRol(rol, ROLES.ADMIN_WG);
	const nueva = (actor, fila) => ({ id: crypto.randomUUID(), ...fila, date_created: new Date(), user_created: actor });

	const edicionExistente = async (id) => {
		const e = await db('wge_ediciones').where('id', id).first();
		if (!e) throw new WgeError(404, 'NO_EXISTE', 'La edición no existe');
		return e;
	};

	/** Una sola edición de Will-Go por oferta (colegio + programa + número de edición). */
	const validarOferta = async (fila, idActual = null) => {
		if (!fila.curso_id || !fila.edicion_programa) throw new WgeError(400, 'VALOR_INVALIDO', 'Elige el programa habilitado en el colegio (con su número de edición)');
		const repetida = await db('wge_ediciones').where({ curso_id: fila.curso_id, edicion_programa: String(fila.edicion_programa) })
			.where((q) => (fila.colegio_id ? q.where('colegio_id', fila.colegio_id) : q.whereNull('colegio_id')))
			.modify((q) => { if (idActual) q.whereNot('id', idActual); }).first('nombre');
		if (repetida) throw new WgeError(409, 'OFERTA_REPETIDA', `Ya existe la edición «${repetida.nombre}» para ese colegio, programa y número de edición`);
	};

	const resumenEdicion = async (e) => {
		const activos = () => db('wge_participantes').where('edicion_id', e.id).whereRaw('coalesce(retirado, false) = false');
		const [{ total }] = await activos().count({ total: '*' });
		// Sin país y pendientes de asignar (los de Will-Go Kids no juegan la economía: no cuentan)
		const kids = db('wge_grupos').where('edicion_id', e.id).whereNull('pais_id').whereRaw("regexp_replace(lower(nombre), '[^a-z]', '', 'g') = 'willgokids'").select('id');
		const [{ sinPais }] = await activos().whereNull('pais_id').where((q) => q.whereNull('grupo_id').orWhereNotIn('grupo_id', kids)).count({ sinPais: '*' });
		const [{ retirados }] = await db('wge_participantes').where({ edicion_id: e.id, retirado: true }).count({ retirados: '*' });
		const [{ equipo }] = await db('wge_equipo').where('edicion_id', e.id).count({ equipo: '*' });
		const colegio = e.colegio_id ? await db('colegios').where('id', e.colegio_id).first('nombre') : null;
		const programa = e.curso_id ? await db('Cursos').where('id', e.curso_id).first('nombre') : null;
		return {
			...e, colegio_nombre: colegio?.nombre ?? null, programa_nombre: programa?.nombre ?? null,
			participantes: Number(total), sin_pais: Number(sinPais), retirados: Number(retirados), equipo: Number(equipo),
		};
	};

	/** Listas para los selectores del formulario. */
	router.get('/admin/catalogos', ruta(async (req, rol) => {
		soloAdmin(rol);
		const [colegios, programas, ofertas] = await Promise.all([
			db('colegios').select('id', 'nombre').orderBy('nombre'),
			db('Cursos').select('id', 'nombre').orderBy('nombre'),
			// Cada programa habilitado en un colegio con su número de edición (lo que se elige al crear la edición)
			db('colegios_cursos as cc').join('Cursos as k', 'k.id', 'cc.curso_id').leftJoin('colegios as c', 'c.id', 'cc.colegio_id')
				.whereNotNull('cc.edicion')
				// Las variantes de hermanos («(Segundo hermano)»…) no se eligen: entran solas con su programa principal
				.whereRaw("k.nombre not ilike '%(%hermano%)'")
				.select('cc.id', 'cc.colegio_id', 'c.nombre as colegio', 'cc.curso_id', 'k.nombre as programa', 'cc.edicion', 'cc.fecha_finalizacion',
					db.raw(`(select we.nombre from wge_ediciones we where we.colegio_id is not distinct from cc.colegio_id
						and we.curso_id = cc.curso_id and we.edicion_programa = cc.edicion::text limit 1) as edicion_will_go`))
				.orderBy([{ column: 'k.nombre' }, { column: 'c.nombre' }]),
		]);
		return { colegios, programas, ofertas };
	}));

	router.get('/admin/ediciones', ruta(async (req, rol) => {
		soloAdmin(rol);
		const ediciones = await db('wge_ediciones').orderBy('date_created', 'desc');
		for (const e of ediciones) await traerInscritos(db, e, req.accountability.user);
		return Promise.all(ediciones.map(resumenEdicion));
	}));

	/** Crea la edición con sus 3 países y los 5 fondos de siempre. */
	router.post('/admin/ediciones', ruta(async (req, rol) => {
		soloAdmin(rol);
		const actor = req.accountability.user;
		const fila = limpiar(req.body, CAMPOS_EDICION);
		exigirTexto(fila.nombre, 'nombre');
		await validarOferta(fila);
		const id = await db.transaction(async (trx) => {
			const edicion = nueva(actor, {
				tasa_inicial: 1000, tope_minimo: 0.7, tope_maximo: 1.8, investment_bill: 0,
				horario: JSON.stringify([{ dia: 'sabado', inicio: '08:00', fin: '18:00' }, { dia: 'domingo', inicio: '08:00', fin: '18:00' }]),
				parametros_fx: JSON.stringify({}), zona_horaria: 'America/Bogota', ...fila, estado: 'borrador',
			});
			await trx('wge_ediciones').insert(edicion);
			// Los países salen como en la última edición creada (nombre, moneda y color); si no hay, los de siempre
			await trx('wge_paises').insert((await paisesDeReferencia(trx)).map((p) => nueva(actor, { ...p, edicion_id: edicion.id, provision_inicial: 0 })));
			// Cada fondo trae el logo y los textos que ya se cargaron en otras ediciones (si no, los de ejemplo)
			const cargados = await fondosCargados(trx);
			await trx('wge_fondos').insert(FONDOS_POR_DEFECTO.map((f, i) => {
				const c = cargados.get(f.nombre);
				return nueva(actor, {
					...f, edicion_id: edicion.id, activo: true, orden: i + 1, logo: c?.logo ?? null,
					a_que_se_dedica: c?.a_que_se_dedica || f.a_que_se_dedica, por_que_invertir: c?.por_que_invertir || f.por_que_invertir,
				});
			}));
			return edicion.id;
		});
		return resumenEdicion(await edicionExistente(id));
	}));

	router.get('/admin/ediciones/:id', ruta(async (req, rol) => {
		soloAdmin(rol);
		const e = await edicionExistente(req.params.id);
		const { nuevos, quitados } = await traerInscritos(db, e, req.accountability.user);
		return { ...(await resumenEdicion(e)), nuevos, quitados };
	}));

	router.patch('/admin/ediciones/:id', ruta(async (req, rol) => {
		soloAdmin(rol);
		const e = await edicionExistente(req.params.id);
		if (e.estado === 'cerrada') throw new WgeError(409, 'EDICION_CERRADA', 'La edición ya fue cerrada');
		const fila = limpiar(req.body, CAMPOS_EDICION);
		if (e.estado === 'abierta' && 'tasa_inicial' in fila && fila.tasa_inicial !== e.tasa_inicial) {
			throw new WgeError(409, 'EDICION_ABIERTA', 'La tasa inicial no se puede cambiar con la edición abierta');
		}
		if ('curso_id' in fila && fila.curso_id !== e.curso_id) {
			const [{ n }] = await db('wge_participantes').where('edicion_id', e.id).count({ n: '*' });
			if (Number(n) > 0) throw new WgeError(409, 'TIENE_PARTICIPANTES', 'No se puede cambiar el programa: la edición ya tiene participantes');
		}
		if (['colegio_id', 'curso_id', 'edicion_programa'].some((k) => k in fila)) {
			await validarOferta({ colegio_id: e.colegio_id, curso_id: e.curso_id, edicion_programa: e.edicion_programa, ...fila }, e.id);
		}
		if (fila.parametros_fx) {
			// La pausa no se edita desde aquí: se conserva tal como está
			const { pausada, pausada_desde, ...resto } = JSON.parse(fila.parametros_fx);
			const actual = parametrosDe(e);
			fila.parametros_fx = JSON.stringify({ ...resto, ...(actual.pausada ? { pausada: true, pausada_desde: actual.pausada_desde ?? null } : {}) });
		}
		if (fila.responsable_caja) {
			const esCajero = await tieneRol(db, fila.responsable_caja, ROLES.CAJERO);
			if (!esCajero) throw new WgeError(400, 'VALOR_INVALIDO', 'El encargado de la caja debe ser un colaborador con rol Cajero');
			// Queda en el equipo de la edición
			await db('wge_equipo').insert(nueva(req.accountability.user, {
				edicion_id: e.id, usuario_id: fila.responsable_caja, clave_unica: `${e.id}:${fila.responsable_caja}`,
			})).onConflict('clave_unica').ignore();
		}
		if (Object.keys(fila).length) await db('wge_ediciones').where('id', e.id).update(fila);
		if (fila.responsable_caja && fila.responsable_caja !== e.responsable_caja) avisar(req, e.id, [{ usuarioId: fila.responsable_caja, encargo: 'caja' }]);
		const actualizada = await edicionExistente(e.id);
		const { nuevos, quitados } = await traerInscritos(db, actualizada, req.accountability.user);
		return { ...(await resumenEdicion(actualizada)), nuevos, quitados };
	}));

	/**
	 * DELETE /wge/admin/ediciones/:id
	 * Solo si nunca se movió un billete (ni provisión, ni ventas, ni inversiones): así no se pierde dinero ni historial.
	 * Borra todo lo que cuelga de la edición; los estudiantes y los pagos de la plataforma no se tocan.
	 */
	router.delete('/admin/ediciones/:id', ruta(async (req, rol) => {
		soloAdmin(rol);
		const e = await edicionExistente(req.params.id);
		return db.transaction(async (trx) => {
			const conMovimientos = await trx('wge_movimientos as m').join('wge_billeteras as b', 'b.id', 'm.billetera_id')
				.where('b.edicion_id', e.id).first('m.id');
			const conVentas = await trx('wge_ventas').where('edicion_id', e.id).first('id');
			if (conMovimientos || conVentas) {
				throw new WgeError(409, 'TIENE_MOVIMIENTOS', 'Esta edición ya tiene movimientos de dinero y no se puede eliminar, para no perder el historial');
			}
			const rondas = trx('wge_rondas').where('edicion_id', e.id).select('id');
			const participantes = trx('wge_participantes').where('edicion_id', e.id).select('id');
			const paises = trx('wge_paises').where('edicion_id', e.id).select('id');
			await trx('wge_votos').whereIn('ronda_id', rondas).delete();
			await trx('wge_inversiones').whereIn('ronda_id', rondas).delete();
			await trx('wge_rondas').where('edicion_id', e.id).delete();
			await trx('wge_evaluaciones').whereIn('participante_id', participantes).delete();
			await trx('wge_transferencias').where('edicion_id', e.id).delete();
			await trx('wge_billeteras').where('edicion_id', e.id).delete();
			await trx('wge_fx').whereIn('pais_id', paises).delete();
			await trx('wge_participantes').where('edicion_id', e.id).delete();
			await trx('wge_grupos').where('edicion_id', e.id).delete();
			await trx('wge_productos').where('edicion_id', e.id).delete();
			await trx('wge_fondos').where('edicion_id', e.id).delete();
			await trx('wge_equipo').where('edicion_id', e.id).delete();
			await trx('wge_paises').where('edicion_id', e.id).delete();
			await trx('wge_ediciones').where('id', e.id).delete();
			return { eliminada: true, nombre: e.nombre };
		});
	}));

	// Países, productos y fondos de una edición
	for (const [nombre, s] of Object.entries(SECCIONES)) {
		router.get(`/admin/ediciones/:id/${nombre}`, ruta(async (req, rol) => {
			soloAdmin(rol);
			await edicionExistente(req.params.id);
			// La edición tiene siempre su grupo Will-Go Kids (sin país)
			if (nombre === 'grupos') await asegurarGrupoKids(db, req.params.id);
			const filas = await db(s.tabla).where('edicion_id', req.params.id).orderBy(s.orden);
			if (nombre === 'paises') {
				// Cuánto hay en el banco y cuánto circula (provisión que ya salió del banco)
				for (const p of filas) {
					const banco = await db('wge_billeteras').where({ edicion_id: req.params.id, pais_id: p.id, tipo_dueno: 'banco' }).first('saldo');
					const provisto = await db('wge_movimientos as m').join('wge_billeteras as b', 'b.id', 'm.billetera_id')
						.where({ 'b.edicion_id': req.params.id, 'b.pais_id': p.id, 'b.tipo_dueno': 'banco', 'm.tipo': 'provision' }).sum({ t: 'm.monto' }).first();
					p.saldo_banco = Number(banco?.saldo ?? 0);
					p.saldo_virtual = (await virtualDelBanco(db, req.params.id, p.id)).saldo;
					p.en_circulacion = Number(provisto?.t ?? 0) - p.saldo_banco;
				}
			}
			if (nombre === 'fondos') for (const f of filas) f.ejemplo = ejemploDeFondo(f);
			return filas;
		}));

		router.post(`/admin/ediciones/:id/${nombre}`, ruta(async (req, rol) => {
			soloAdmin(rol);
			const e = await edicionExistente(req.params.id);
			if (nombre === 'paises' && e.estado !== 'borrador') throw new WgeError(409, 'EDICION_ABIERTA', 'Los países se agregan antes de abrir la edición');
			const fila = nueva(req.accountability.user, { ...limpiar(req.body, s.campos), edicion_id: e.id });
			exigirTexto(fila.nombre, 'nombre');
			if (nombre === 'productos' && fila.precio_cop == null) throw new WgeError(400, 'VALOR_INVALIDO', 'Falta el precio');
			if (nombre === 'grupos') {
				if (esGrupoKids(fila.nombre)) throw new WgeError(409, 'GRUPO_KIDS', 'La edición ya tiene su grupo Will-Go Kids');
				await exigirPaisDeLaEdicion(fila.pais_id, e.id);
			}
			await db(s.tabla).insert(fila);
			return db(s.tabla).where('id', fila.id).first();
		}));

		router.patch(`/admin/${nombre}/:itemId`, ruta(async (req, rol) => {
			soloAdmin(rol);
			const actual = await db(s.tabla).where('id', req.params.itemId).first();
			if (!actual) throw new WgeError(404, 'NO_EXISTE', 'No existe');
			const e = await edicionExistente(actual.edicion_id);
			const fila = limpiar(req.body, s.campos);
			if (nombre === 'grupos' && esGrupoKids(actual.nombre)) {
				// El grupo por defecto no tiene país y conserva su nombre
				if (('nombre' in fila && !esGrupoKids(fila.nombre)) || ('pais_id' in fila && fila.pais_id)) {
					throw new WgeError(409, 'GRUPO_KIDS', 'El grupo Will-Go Kids no se puede renombrar ni asignar a un país');
				}
				delete fila.pais_id;
			} else if (nombre === 'grupos' && 'nombre' in fila && esGrupoKids(fila.nombre)) {
				throw new WgeError(409, 'GRUPO_KIDS', 'La edición ya tiene su grupo Will-Go Kids');
			}
			if (nombre === 'grupos' && 'pais_id' in fila && fila.pais_id !== actual.pais_id) {
				// El grupo cambia de país: sus estudiantes (del país anterior) quedan sin grupo
				await exigirPaisDeLaEdicion(fila.pais_id, e.id);
				await db('wge_participantes').where('grupo_id', actual.id).update({ grupo_id: null });
			}
			if (nombre === 'paises' && req.body && 'provision_billetes' in req.body) {
				// La provisión se define por billetes impresos: el total sale del conteo
				const { limpio, total } = totalDelConteo(req.body.provision_billetes ?? {});
				fila.provision_billetes = JSON.stringify(limpio);
				fila.provision_inicial = total;
			} else if (nombre === 'paises' && req.body && 'provision_total' in req.body) {
				// El dinero del banco escrito como un total (sin detalle de billetes)
				const total = Number(req.body.provision_total);
				if (!Number.isInteger(total) || total < 0) throw new WgeError(400, 'VALOR_INVALIDO', 'Escribe el dinero que tiene el banco');
				fila.provision_billetes = null;
				fila.provision_inicial = total;
			}
			if (nombre === 'paises' && e.estado !== 'borrador' && 'provision_inicial' in fila && fila.provision_inicial !== actual.provision_inicial) {
				throw new WgeError(409, 'EDICION_ABIERTA', 'La provisión del banco se define antes de abrir la edición');
			}
			if (nombre === 'paises' && fila.responsable_banco) {
				const esBanco = await tieneRol(db, fila.responsable_banco, ROLES.BANCO);
				if (!esBanco) throw new WgeError(400, 'VALOR_INVALIDO', 'El responsable del banco debe ser un colaborador con rol Banco');
				// Queda en el equipo de la edición
				await db('wge_equipo').insert(nueva(req.accountability.user, {
					edicion_id: actual.edicion_id, usuario_id: fila.responsable_banco, clave_unica: `${actual.edicion_id}:${fila.responsable_banco}`,
				})).onConflict('clave_unica').ignore();
			}
			// Aviso por correo al nuevo responsable del banco (cuando el cambio quede guardado)
			const avisarBanco = nombre === 'paises' && fila.responsable_banco && fila.responsable_banco !== actual.responsable_banco
				? () => avisar(req, actual.edicion_id, [{ usuarioId: fila.responsable_banco, encargo: 'banco', paisId: actual.id }]) : () => {};
			if (nombre === 'paises' && 'provision_inicial' in fila && e.estado === 'borrador') {
				// El banco recibe los billetes apenas se registran (y se ajusta si se corrigen), para poder contarlos antes de abrir
				await db.transaction(async (trx) => {
					await trx(s.tabla).where('id', actual.id).update(fila);
					const banco = await billeteraBloqueada(trx, { edicionId: e.id, paisId: actual.id, tipo: 'banco' });
					const diferencia = Number(fila.provision_inicial) - Number(banco.saldo);
					if (diferencia !== 0) {
						await moverSaldo(trx, banco, {
							tipo: diferencia > 0 ? 'provision' : 'reverso', monto: diferencia, actor: req.accountability.user,
							referenciaTipo: 'provision', referenciaId: actual.id,
						});
					}
				});
				avisarBanco();
				return db(s.tabla).where('id', actual.id).first();
			}
			if (Object.keys(fila).length) await db(s.tabla).where('id', actual.id).update(fila);
			avisarBanco();
			return db(s.tabla).where('id', actual.id).first();
		}));
	}

	/** El país debe existir y ser de la edición. */
	const exigirPaisDeLaEdicion = async (paisId, edicionId) => {
		if (!paisId || !(await db('wge_paises').where({ id: paisId, edicion_id: edicionId }).first('id'))) {
			throw new WgeError(400, 'VALOR_INVALIDO', 'Elige el país del grupo');
		}
	};

	/** DELETE /wge/admin/grupos/:id: borra el grupo; sus estudiantes quedan en el país, sin grupo. */
	router.delete('/admin/grupos/:itemId', ruta(async (req, rol) => {
		soloAdmin(rol);
		const g = await db('wge_grupos').where('id', req.params.itemId).first('id', 'nombre');
		if (!g) throw new WgeError(404, 'NO_EXISTE', 'No existe');
		if (esGrupoKids(g.nombre)) throw new WgeError(409, 'GRUPO_KIDS', 'El grupo Will-Go Kids no se puede borrar');
		await db.transaction(async (trx) => {
			await trx('wge_participantes').where('grupo_id', g.id).update({ grupo_id: null });
			await trx('wge_grupos').where('id', g.id).delete();
		});
		return { borrado: true };
	}));

	/**
	 * POST /wge/admin/ediciones/:id/pausa { pausada }: pausa o reanuda la economía. En pausa no se recalcula la tasa
	 * (ni hay bloques para la penalización del BR75), la ronda de W-Funds se congela y no se mueve dinero ni se califica.
	 * Al reanudar, la ronda abierta recupera el tiempo que estuvo en pausa.
	 */
	router.post('/admin/ediciones/:id/pausa', ruta(async (req, rol) => {
		soloAdmin(rol);
		const pausar = req.body?.pausada === true;
		return db.transaction(async (trx) => {
			const e = await trx('wge_ediciones').where('id', req.params.id).forUpdate().first();
			if (!e) throw new WgeError(404, 'NO_EXISTE', 'La edición no existe');
			if (e.estado !== 'abierta') throw new WgeError(409, 'EDICION_CERRADA', 'La edición no está abierta');
			const p = parametrosDe(e);
			if (pausar === (p.pausada === true)) return { pausada: pausar, pausada_desde: p.pausada_desde ?? null };
			const ahora = new Date();
			if (!pausar && p.pausada_desde) {
				const ms = ahora.getTime() - new Date(p.pausada_desde).getTime();
				const abiertas = await trx('wge_rondas').where({ edicion_id: e.id, estado: 'abierta' }).whereNotNull('cierre_programado').select('id', 'cierre_programado');
				for (const r of abiertas) await trx('wge_rondas').where('id', r.id).update({ cierre_programado: new Date(new Date(r.cierre_programado).getTime() + ms) });
			}
			const nuevos = { ...p, pausada: pausar, pausada_desde: pausar ? ahora.toISOString() : null };
			await trx('wge_ediciones').where('id', e.id).update({ parametros_fx: JSON.stringify(nuevos) });
			return { pausada: pausar, pausada_desde: nuevos.pausada_desde };
		});
	}));

	/** Bloquea las billeteras en orden fijo (evita bloqueos cruzados) y las devuelve por id. */
	const bloquear = async (trx, ids) => {
		const filas = await trx('wge_billeteras').whereIn('id', [...new Set(ids)].sort()).orderBy('id').forUpdate().select('*');
		return new Map(filas.map((b) => [b.id, b]));
	};
	const nombreDueno = async (trx, b) => {
		if (b.participante_id) { const e = await trx('wge_participantes as p').join('estudiantes as e', 'e.id', 'p.estudiante_id').where('p.id', b.participante_id).first('e.nombre', 'e.apellido'); return `${e?.nombre ?? ''} ${e?.apellido ?? ''}`.trim(); }
		if (b.docente_id) { const u = await trx('directus_users').where('id', b.docente_id).first('first_name', 'last_name'); return `${u?.first_name ?? ''} ${u?.last_name ?? ''}`.trim(); }
		return 'El banco';
	};

	/**
	 * POST /wge/admin/reversar { referencia_tipo, referencia_id }  (solo el administrativo)
	 * - transferencia: banco → docente o docente → estudiante (en billetes o entre cuentas). El dinero vuelve al origen
	 *   y la transferencia queda «reversada» (sus billetes vuelven al inventario de quien los entregó).
	 * - provision_adicional / carga_virtual (referencia_id = el movimiento): el dinero que el administrativo agregó al banco.
	 * Quien recibió el dinero debe tenerlo todavía: si ya lo gastó, no se puede reversar.
	 */
	router.post('/admin/reversar', ruta(async (req, rol) => {
		soloAdmin(rol);
		const actor = req.accountability.user;
		const tipo = String(req.body?.referencia_tipo ?? '');
		const id = exigirTexto(req.body?.referencia_id, 'referencia_id');
		return db.transaction(async (trx) => {
			if (tipo === 'transferencia') {
				const t = await trx('wge_transferencias').where('id', id).forUpdate().first();
				if (!t) throw new WgeError(404, 'NO_EXISTE', 'El movimiento no existe');
				if (t.estado !== 'aplicada') throw new WgeError(409, 'YA_REVERSADO', 'Este movimiento ya fue reversado');
				const w = await bloquear(trx, [t.billetera_origen_id, t.billetera_destino_id]);
				const origen = w.get(t.billetera_origen_id), destino = w.get(t.billetera_destino_id);
				const deBanco = ['banco', 'banco_virtual'].includes(origen.tipo_dueno);
				const deDocente = (origen.tipo_dueno === 'docente' || origen.tipo_dueno === 'cuenta') && !!origen.docente_id;
				const aDocente = !!destino.docente_id && ['docente', 'cuenta'].includes(destino.tipo_dueno);
				const aEstudiante = !!destino.participante_id && ['estudiante', 'cuenta'].includes(destino.tipo_dueno);
				if (!((deBanco && aDocente) || (deDocente && aEstudiante))) throw new WgeError(409, 'NO_REVERSIBLE', 'Este movimiento no se puede reversar desde aquí');
				const monto = Number(t.monto);
				if (Number(destino.saldo) < monto) {
					throw new WgeError(409, 'YA_LO_USO', `${await nombreDueno(trx, destino)} ya usó parte de ese dinero: solo tiene ${Number(destino.saldo)}`);
				}
				await moverSaldo(trx, destino, { tipo: 'reverso', monto: -monto, actor, referenciaTipo: 'reverso', referenciaId: t.id });
				await moverSaldo(trx, origen, { tipo: 'reverso', monto, actor, referenciaTipo: 'reverso', referenciaId: t.id });
				await trx('wge_transferencias').where('id', t.id).update({ estado: 'reversada' });
				return { reversado: true, monto };
			}
			if (tipo === 'provision_adicional' || tipo === 'carga_virtual') {
				const m = await trx('wge_movimientos').where('id', id).first();
				if (!m || m.referencia_tipo !== tipo || Number(m.monto) <= 0) throw new WgeError(404, 'NO_EXISTE', 'El movimiento no existe');
				if (await trx('wge_movimientos').where({ referencia_tipo: 'reverso_movimiento', referencia_id: m.id }).first('id')) {
					throw new WgeError(409, 'YA_REVERSADO', 'Este movimiento ya fue reversado');
				}
				const b = (await bloquear(trx, [m.billetera_id])).get(m.billetera_id);
				const monto = Number(m.monto);
				if (Number(b.saldo) < monto) throw new WgeError(409, 'YA_LO_USO', `El banco ya entregó parte de ese dinero: solo tiene ${Number(b.saldo)}`);
				if (tipo === 'provision_adicional') {
					const pais = await trx('wge_paises').where('id', b.pais_id).forUpdate().first();
					const detalle = typeof pais.provision_billetes === 'string' ? JSON.parse(pais.provision_billetes) : pais.provision_billetes;
					if (detalle && Object.keys(detalle).length) throw new WgeError(409, 'NO_REVERSIBLE', 'El banco de este país lleva el detalle de billetes: corrige la provisión en Economía');
					await moverSaldo(trx, b, { tipo: 'reverso', monto: -monto, actor, referenciaTipo: 'reverso_movimiento', referenciaId: m.id });
					await trx('wge_paises').where('id', pais.id).update({ provision_inicial: Number(pais.provision_inicial ?? 0) - monto });
				} else {
					// Carga negativa: lo cargado al banco virtual baja también
					await moverSaldo(trx, b, { tipo: 'carga_virtual', monto: -monto, actor, referenciaTipo: 'reverso_movimiento', referenciaId: m.id });
				}
				return { reversado: true, monto };
			}
			throw new WgeError(400, 'VALOR_INVALIDO', 'Este movimiento no se puede reversar');
		});
	}));

	/** Los productos con ventas no se borran: se desactivan, para no perder el historial. */
	router.delete('/admin/productos/:itemId', ruta(async (req, rol) => {
		soloAdmin(rol);
		const p = await db('wge_productos').where('id', req.params.itemId).first();
		if (!p) throw new WgeError(404, 'NO_EXISTE', 'No existe');
		if (await db('wge_venta_items').where('producto_id', p.id).first('id')) {
			await db('wge_productos').where('id', p.id).update({ activo: false });
			return { borrado: false, desactivado: true };
		}
		await db('wge_productos').where('id', p.id).delete();
		return { borrado: true };
	}));

	/** Participantes con su nombre, colegio, país y saldo. */
	router.get('/admin/ediciones/:id/participantes', ruta(async (req, rol) => {
		soloAdmin(rol);
		const e = await edicionExistente(req.params.id);
		await traerInscritos(db, e, req.accountability.user);
		// BR75: promedio de cada criterio de la rúbrica por estudiante
		const promedios = db('wge_evaluaciones').select('participante_id', db.raw('count(*)::int as n'),
			...CRITERIOS.map((k) => db.raw(`avg(${k})::float as ${k}`))).groupBy('participante_id').as('br');
		const filas = await db('wge_participantes as p')
			.join('estudiantes as e', 'e.id', 'p.estudiante_id')
			.leftJoin(promedios, 'br.participante_id', 'p.id')
			.leftJoin('colegios as c', 'c.id', 'e.colegio_id')
			.leftJoin('wge_billeteras as b', function () { this.on('b.participante_id', 'p.id').andOn('b.pais_id', 'p.pais_id').andOnVal('b.tipo_dueno', 'estudiante'); })
			.where('p.edicion_id', req.params.id)
			.select('p.id', 'p.codigo', 'p.pais_id', 'p.grupo_id', 'p.presente', 'p.retirado', 'p.motivo_retiro', 'p.fecha_retiro',
				'e.nombre', 'e.apellido', 'e.grado', 'e.colegio_id', 'c.nombre as colegio', db.raw('coalesce(b.saldo, 0)::int as saldo'),
				db.raw(`${sqlCorresponde(e).sql} as corresponde`, sqlCorresponde(e).valores),
				// Pidió reembolso: tiene alguna cuenta del programa (o de sus variantes de hermanos) y todas están devueltas o trasladadas
				db.raw(`(exists (select 1 from cuentas_cobrar cc where cc.estudiante_id = e.id and ${sqlCursosDelPrograma('cc.curso_id', e.curso_id).sql})
					and not exists (select 1 from cuentas_cobrar cc where cc.estudiante_id = e.id and ${sqlCursosDelPrograma('cc.curso_id', e.curso_id).sql}
					and cc.estado not in ('DEVOLUCION', 'FONDOS TRASLADADOS'))) as pidio_reembolso`,
					[...sqlCursosDelPrograma('cc.curso_id', e.curso_id).valores, ...sqlCursosDelPrograma('cc.curso_id', e.curso_id).valores]))
			.select('br.n as br_n', ...CRITERIOS.map((k) => `br.${k} as br_${k}`))
			.orderBy([{ column: 'e.apellido' }, { column: 'e.nombre' }]);
		const { porEstudiante } = await sinCalificarPorEstudiante(db, e.id);
		return filas.map(({ br_n: n, ...f }) => {
			const fila = { n };
			for (const k of CRITERIOS) { fila[k] = f[`br_${k}`]; delete f[`br_${k}`]; }
			// BR75 con penalización (bloques sin calificar = 0) y el real, sin penalización
			return { ...f, br75: br75De(fila, porEstudiante.get(f.id)?.length ?? 0), br75_real: br75De(fila) };
		});
	}));

	/**
	 * PATCH /wge/admin/participantes { ids, pais_id?, grupo_id?, presente? }
	 * No se cambia de país a quien ya tiene billetes en otra moneda: los billetes no se convierten solos.
	 */
	router.patch('/admin/participantes', ruta(async (req, rol) => {
		soloAdmin(rol);
		const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x) => typeof x === 'string') : [];
		if (!ids.length) throw new WgeError(400, 'VALOR_INVALIDO', 'No hay participantes seleccionados');
		const cambios = {};
		const lista = await db('wge_participantes').whereIn('id', ids);
		if (lista.length !== ids.length) throw new WgeError(404, 'NO_EXISTE', 'Algún participante no existe');
		if (lista.some((p) => p.retirado)) throw new WgeError(409, 'RETIRADO', 'Hay estudiantes retirados en la selección; reintégralos primero');
		const ediciones = new Set(lista.map((p) => p.edicion_id));
		if (ediciones.size !== 1) throw new WgeError(400, 'VALOR_INVALIDO', 'Los participantes deben ser de la misma edición');
		// Will-Go Kids: sus estudiantes no juegan la economía, así que quedan sin país
		const grupoPedido = req.body?.grupo_id ? await db('wge_grupos').where({ id: req.body.grupo_id, edicion_id: [...ediciones][0] }).first('id', 'pais_id', 'nombre') : null;
		const aKids = !!grupoPedido && esGrupoKids(grupoPedido.nombre) && !grupoPedido.pais_id;
		if (aKids && req.body?.pais_id) throw new WgeError(409, 'GRUPO_KIDS', 'Los estudiantes de Will-Go Kids no tienen país');
		if ('pais_id' in (req.body ?? {}) || aKids) {
			const paisId = aKids ? null : (req.body.pais_id || null);
			if (paisId && !(await db('wge_paises').where({ id: paisId, edicion_id: [...ediciones][0] }).first('id'))) {
				throw new WgeError(400, 'VALOR_INVALIDO', 'El país no es de esta edición');
			}
			const conBilletes = await db('wge_billeteras as b').join('wge_participantes as p', 'p.id', 'b.participante_id')
				.join('estudiantes as e', 'e.id', 'p.estudiante_id')
				.whereIn('b.participante_id', ids).where('b.saldo', '<>', 0)
				.modify((q) => { if (paisId) q.whereNot('b.pais_id', paisId); })
				.first('e.nombre', 'e.apellido');
			if (conBilletes && aKids) throw new WgeError(409, 'TIENE_BILLETES', `${conBilletes.nombre} ${conBilletes.apellido} ya tiene dinero en Will-Go Economy; no se puede pasar a Will-Go Kids`);
			if (conBilletes) throw new WgeError(409, 'TIENE_BILLETES', `${conBilletes.nombre} ${conBilletes.apellido} ya tiene dinero en su moneda actual; no se puede cambiar de país`);
			cambios.pais_id = paisId;
		}
		// Cambiar de país saca del grupo (los grupos son de un país)
		if ('pais_id' in cambios) cambios.grupo_id = null;
		if ('grupo_id' in (req.body ?? {})) {
			const grupoId = req.body.grupo_id || null;
			if (grupoId && !aKids) {
				const g = grupoPedido;
				if (!g) throw new WgeError(400, 'VALOR_INVALIDO', 'El grupo no es de esta edición');
				const paisFinal = 'pais_id' in cambios ? cambios.pais_id : null;
				const deOtroPais = lista.find((p) => (paisFinal ?? p.pais_id) !== g.pais_id);
				if (deOtroPais) throw new WgeError(409, 'OTRO_PAIS', 'Solo se agregan al grupo estudiantes de su mismo país');
			}
			cambios.grupo_id = grupoId;
		}
		if ('presente' in (req.body ?? {})) cambios.presente = !!req.body.presente;
		if (!Object.keys(cambios).length) throw new WgeError(400, 'VALOR_INVALIDO', 'No hay cambios');
		const edicion = await edicionExistente([...ediciones][0]);
		// Con la edición abierta, quien recibe país recibe también su bienvenida, en la misma operación
		return db.transaction(async (trx) => {
			await trx('wge_participantes').whereIn('id', ids).update(cambios);
			let bienvenidas = 0;
			if (cambios.pais_id && edicion.estado === 'abierta') {
				bienvenidas = await darBienvenida(trx, edicion, await trx('wge_participantes').whereIn('id', ids), req.accountability.user);
			}
			return { actualizados: ids.length, bienvenidas };
		});
	}));

	/**
	 * POST /wge/admin/paises/:id/cargar-virtual { monto }
	 * Carga saldo a la cuenta virtual del banco de un país (dinero sin billetes). Con él el banco transfiere a las
	 * cuentas de los docentes. Solo suma; se puede cargar en preparación o con la edición abierta.
	 */
	router.post('/admin/paises/:id/cargar-virtual', ruta(async (req, rol) => {
		soloAdmin(rol);
		const monto = Number(req.body?.monto);
		if (!Number.isInteger(monto) || monto <= 0) throw new WgeError(400, 'VALOR_INVALIDO', 'Escribe el monto a cargar');
		if (monto > 1_000_000_000) throw new WgeError(400, 'VALOR_INVALIDO', 'El monto es demasiado grande');
		return db.transaction(async (trx) => {
			const pais = await trx('wge_paises').where('id', req.params.id).forUpdate().first();
			if (!pais) throw new WgeError(404, 'NO_EXISTE', 'El país no existe');
			const e = await trx('wge_ediciones').where('id', pais.edicion_id).first();
			if (e.estado === 'cerrada') throw new WgeError(409, 'EDICION_CERRADA', 'La edición ya fue cerrada');
			const virtual = await billeteraBloqueada(trx, { edicionId: e.id, paisId: pais.id, tipo: 'banco_virtual' });
			await moverSaldo(trx, virtual, { tipo: 'carga_virtual', monto, actor: req.accountability.user, referenciaTipo: 'carga_virtual', referenciaId: pais.id });
			return { cargado: monto, saldo_virtual: Number(virtual.saldo) };
		});
	}));

	/**
	 * POST /wge/admin/paises/:id/provisionar { billetes: { "1": 100, ... }, nota }
	 * Con la edición abierta, agrega billetes impresos al banco de un país (solo suma: lo que ya salió puede estar
	 * circulando). Queda un movimiento de provisión y se actualiza el detalle de billetes del país.
	 */
	router.post('/admin/paises/:id/provisionar', ruta(async (req, rol) => {
		soloAdmin(rol);
		const actor = req.accountability.user;
		const { limpio, total } = montoOConteo(req.body, 'billetes') ?? (() => { throw new WgeError(400, 'VALOR_INVALIDO', 'Escribe el monto que entra al banco'); })();
		return db.transaction(async (trx) => {
			const pais = await trx('wge_paises').where('id', req.params.id).forUpdate().first();
			if (!pais) throw new WgeError(404, 'NO_EXISTE', 'El país no existe');
			const e = await trx('wge_ediciones').where('id', pais.edicion_id).first();
			if (e.estado === 'cerrada') throw new WgeError(409, 'EDICION_CERRADA', 'La edición ya fue cerrada');
			if (e.estado === 'borrador') throw new WgeError(409, 'EDICION_EN_PREPARACION', 'Con la edición en preparación, edita el dinero del banco directamente');
			const banco = await billeteraBloqueada(trx, { edicionId: e.id, paisId: pais.id, tipo: 'banco' });
			await moverSaldo(trx, banco, { tipo: 'provision', monto: total, actor, referenciaTipo: 'provision_adicional', referenciaId: pais.id });
			const previos = (typeof pais.provision_billetes === 'string' ? JSON.parse(pais.provision_billetes) : pais.provision_billetes) ?? {};
			const suma = { ...previos };
			for (const [d, n] of Object.entries(limpio ?? {})) suma[d] = Number(suma[d] ?? 0) + n;
			await trx('wge_paises').where('id', pais.id).update({
				provision_billetes: JSON.stringify(suma), provision_inicial: Number(pais.provision_inicial ?? 0) + total,
			});
			return { agregado: total, saldo_banco: banco.saldo, provision_total: Number(pais.provision_inicial ?? 0) + total };
		});
	}));

	/**
	 * POST /wge/admin/participantes/retirar { ids, motivo }
	 * El estudiante queda fuera de la edición (no vuelve con la carga automática de inscritos).
	 * Si tiene billetes, vuelven al banco de su país; si tiene una inversión abierta, no se puede retirar todavía.
	 */
	router.post('/admin/participantes/retirar', ruta(async (req, rol) => {
		soloAdmin(rol);
		const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x) => typeof x === 'string') : [];
		if (!ids.length) throw new WgeError(400, 'VALOR_INVALIDO', 'No hay estudiantes seleccionados');
		const motivo = exigirTexto(req.body?.motivo, 'motivo').slice(0, 200);
		const actor = req.accountability.user;
		return db.transaction(async (trx) => {
			const lista = await trx('wge_participantes as p').join('estudiantes as e', 'e.id', 'p.estudiante_id')
				.whereIn('p.id', ids).orderBy('p.id').select('p.*', 'e.nombre', 'e.apellido');
			if (lista.length !== ids.length) throw new WgeError(404, 'NO_EXISTE', 'Algún estudiante no existe');
			if (new Set(lista.map((p) => p.edicion_id)).size !== 1) throw new WgeError(400, 'VALOR_INVALIDO', 'Los estudiantes deben ser de la misma edición');
			// Sus inversiones en W-Funds se retiran primero (vuelven a su saldo) y luego todo su saldo vuelve al banco
			const vigentes = await trx('wge_inversiones').whereIn('participante_id', ids).whereIn('estado', ['abierta', 'por_cobrar']).orderBy('id').forUpdate();
			for (const inv of vigentes) await retirarInversion(trx, inv, actor);
			let devueltos = 0;
			for (const p of lista) {
				if (p.retirado) continue;
				const billeteras = await trx('wge_billeteras').where('participante_id', p.id).where('saldo', '>', 0).orderBy('id');
				for (const b of billeteras) {
					const est = await billeteraBloqueada(trx, { edicionId: b.edicion_id, paisId: b.pais_id, tipo: b.tipo_dueno, participanteId: p.id });
					const banco = await billeteraBloqueada(trx, { edicionId: b.edicion_id, paisId: b.pais_id, tipo: 'banco' });
					const saldo = Number(est.saldo);
					if (saldo <= 0) continue;
					await moverSaldo(trx, est, { tipo: 'reverso', monto: -saldo, actor, referenciaTipo: 'retiro', referenciaId: p.id });
					await moverSaldo(trx, banco, { tipo: 'reverso', monto: saldo, actor, referenciaTipo: 'retiro', referenciaId: p.id });
					devueltos += saldo;
				}
			}
			await trx('wge_participantes').whereIn('id', ids).update({ retirado: true, motivo_retiro: motivo, fecha_retiro: new Date(), presente: false });
			return { retirados: ids.length, billetes_devueltos: devueltos };
		});
	}));

	/** POST /wge/admin/participantes/reintegrar { ids }: vuelve a la edición (sin billetes; la bienvenida no se repite). */
	router.post('/admin/participantes/reintegrar', ruta(async (req, rol) => {
		soloAdmin(rol);
		const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x) => typeof x === 'string') : [];
		if (!ids.length) throw new WgeError(400, 'VALOR_INVALIDO', 'No hay estudiantes seleccionados');
		const n = await db('wge_participantes').whereIn('id', ids).update({ retirado: false, motivo_retiro: null, fecha_retiro: null });
		return { reintegrados: n };
	}));

	// ---------- Equipo de la edición ----------
	const ROLES_EQUIPO = { [ROLES.DOCENTE]: 'docente', [ROLES.BANCO]: 'banco', [ROLES.CAJERO]: 'cajero', [ROLES.ADMIN_WG]: 'administrativo' };

	/** GET /wge/admin/ediciones/:id/equipo: colaboradores de la edición con su rol, país y billetes en mano. */
	router.get('/admin/ediciones/:id/equipo', ruta(async (req, rol) => {
		soloAdmin(rol);
		const e = await edicionExistente(req.params.id);
		const filas = await db('wge_equipo as q').join('directus_users as u', 'u.id', 'q.usuario_id')
			.leftJoin('directus_roles as r', 'r.id', 'u.role').leftJoin('wge_paises as pa', 'pa.id', 'q.pais_id')
			.where('q.edicion_id', e.id)
			.select('q.id', 'q.usuario_id', 'q.pais_id', 'pa.nombre as pais', 'u.first_name as nombre', 'u.last_name as apellido', 'u.email',
				'u.status as estado', 'r.name as rol_nombre', 'u.wge_roles_extra',
				db.raw(`coalesce((select sum(b.saldo) from wge_billeteras b where b.edicion_id = q.edicion_id
					and b.tipo_dueno = 'docente' and b.docente_id = q.usuario_id), 0)::int as billetes`))
			.orderBy([{ column: 'u.first_name' }, { column: 'u.last_name' }]);
		// rol: el principal; roles: todos los que tiene (p. ej. docente y cajero)
		return filas.map(({ wge_roles_extra, ...f }) => {
			const roles = llavesDe(rolesDe(f.rol_nombre, wge_roles_extra));
			return { ...f, rol: ROLES_EQUIPO[f.rol_nombre] ?? roles[0] ?? null, roles };
		});
	}));

	/**
	 * GET /wge/admin/ediciones/:id/transacciones?usuario=: todo lo que hicieron los colaboradores con el dinero de la edición
	 * (efectivo y virtual), para que el administrador lleve el control. Con `usuario` trae solo las de ese colaborador.
	 */
	router.get('/admin/ediciones/:id/transacciones', ruta(async (req, rol) => {
		soloAdmin(rol);
		const e = await edicionExistente(req.params.id);
		const usuario = typeof req.query?.usuario === 'string' && req.query.usuario ? req.query.usuario : null;
		const filas = await db('wge_movimientos as m').join('wge_billeteras as b', 'b.id', 'm.billetera_id')
			.leftJoin('wge_paises as pa', 'pa.id', 'b.pais_id')
			.leftJoin('directus_users as du', 'du.id', 'b.docente_id')
			.leftJoin('wge_participantes as wp', 'wp.id', 'b.participante_id').leftJoin('estudiantes as es', 'es.id', 'wp.estudiante_id')
			.leftJoin('directus_users as u', 'u.id', 'm.user_created')
			.where('b.edicion_id', e.id).whereNotNull('m.user_created')
			.modify((q) => { if (usuario) q.where('m.user_created', usuario); })
			.orderBy('m.date_created', 'desc').limit(4000)
			.select('m.id', 'm.tipo', 'm.monto', 'm.referencia_tipo', 'm.referencia_id', 'm.date_created', 'm.user_created',
				'b.tipo_dueno', 'pa.id as pais_id', 'pa.nombre as pais', 'pa.codigo_moneda as moneda',
				db.raw("trim(coalesce(du.first_name, '') || ' ' || coalesce(du.last_name, '')) as docente"),
				db.raw("trim(coalesce(es.nombre, '') || ' ' || coalesce(es.apellido, '')) as estudiante"),
				db.raw("trim(coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')) as actor"));
		const operaciones = agruparOperaciones(filas);
		// Qué se puede reversar (solo el administrativo) y qué ya se reversó
		const idsT = operaciones.filter((o) => o.referencia_tipo === 'transferencia').map((o) => o.referencia_id);
		const estadoT = new Map(idsT.length ? (await db('wge_transferencias').whereIn('id', idsT).select('id', 'estado')).map((t) => [t.id, t.estado]) : []);
		const idsM = operaciones.filter((o) => ['provision_adicional', 'carga_virtual'].includes(o.referencia_tipo)).map((o) => o.id);
		const reversadosM = new Set(idsM.length ? await db('wge_movimientos').where('referencia_tipo', 'reverso_movimiento').whereIn('referencia_id', idsM).pluck('referencia_id') : []);
		for (const o of operaciones) {
			if (o.referencia_tipo === 'transferencia') {
				const banco = ['banco', 'banco_virtual'].includes(o.origen?.tipo);
				const docente = ['docente', 'cuenta'].includes(o.origen?.tipo) && o.origen?.es_docente;
				o.reversada = estadoT.get(o.referencia_id) === 'reversada';
				o.reversible = !o.reversada && !!o.destino && (banco || docente);
			} else if (['provision_adicional', 'carga_virtual'].includes(o.referencia_tipo)) {
				o.reversada = reversadosM.has(o.id);
				o.reversible = !o.reversada;
				o.referencia_id = o.id;
			}
		}
		const totales = {};
		for (const o of operaciones) {
			const k = `${o.pais_id}:${o.medio}`;
			totales[k] ??= { pais_id: o.pais_id, pais: o.pais, moneda: o.moneda, medio: o.medio, n: 0, monto: 0 };
			totales[k].n += 1; totales[k].monto += o.monto;
		}
		return { operaciones: operaciones.slice(0, 1000), total: operaciones.length, totales: Object.values(totales) };
	}));

	/** POST /wge/admin/ediciones/:id/equipo { usuario_ids }: agrega colaboradores (solo usuarios con rol de Will Go). */
	router.post('/admin/ediciones/:id/equipo', ruta(async (req, rol) => {
		soloAdmin(rol);
		const e = await edicionExistente(req.params.id);
		const ids = Array.isArray(req.body?.usuario_ids) ? req.body.usuario_ids.filter((x) => typeof x === 'string') : [];
		if (!ids.length) throw new WgeError(400, 'VALOR_INVALIDO', 'No hay colaboradores seleccionados');
		// Colaboradores de Will-Go: con rol de Will-Go o cuentas vinculadas con roles de Will-Go
		const validos = (await db('directus_users as u').join('directus_roles as r', 'r.id', 'u.role').whereIn('u.id', ids)
			.select('u.id', 'r.name as rol_nombre', 'u.wge_roles_extra'))
			.filter((u) => ROLES_EQUIPO[u.rol_nombre] || rolesDe(u.rol_nombre, u.wge_roles_extra).length).map((u) => u.id);
		if (validos.length !== ids.length) throw new WgeError(400, 'VALOR_INVALIDO', 'Algún usuario no es colaborador de Will Go');
		const r = await db('wge_equipo').insert(validos.map((usuario_id) => nueva(req.accountability.user, {
			edicion_id: e.id, usuario_id, clave_unica: `${e.id}:${usuario_id}`,
		}))).onConflict('clave_unica').ignore().returning('usuario_id');
		// Aviso por correo a quienes quedaron en el equipo (los que ya estaban no reciben otro)
		avisar(req, e.id, r.map((x) => ({ usuarioId: x.usuario_id ?? x, encargo: 'equipo' })));
		return { agregados: r.length };
	}));

	/** POST /wge/admin/ediciones/:id/equipo/avisar: reenvía el aviso a todo el equipo (p. ej. si cambiaron fechas u horario). */
	router.post('/admin/ediciones/:id/equipo/avisar', ruta(async (req, rol) => {
		soloAdmin(rol);
		const e = await edicionExistente(req.params.id);
		const equipo = await db('wge_equipo').where('edicion_id', e.id).pluck('usuario_id');
		const bancos = new Map((await db('wge_paises').where('edicion_id', e.id).whereNotNull('responsable_banco').select('id', 'responsable_banco')).map((p) => [p.responsable_banco, p.id]));
		const avisos = equipo.map((usuarioId) => (usuarioId === e.responsable_caja ? { usuarioId, encargo: 'caja' }
			: bancos.has(usuarioId) ? { usuarioId, encargo: 'banco', paisId: bancos.get(usuarioId) } : { usuarioId, encargo: 'equipo' }));
		const enviados = await enviarAvisos({ db, services, getSchema, env, logger }, e.id, avisos, idiomaDe(req));
		return { equipo: equipo.length, enviados };
	}));

	/** PATCH /wge/admin/equipo/:id { pais_id }: país del docente (o null para que maneje todos). */
	router.patch('/admin/equipo/:id', ruta(async (req, rol) => {
		soloAdmin(rol);
		const fila = await db('wge_equipo').where('id', req.params.id).first();
		if (!fila) throw new WgeError(404, 'NO_EXISTE', 'No hace parte del equipo');
		const paisId = req.body?.pais_id || null;
		if (paisId && !(await db('wge_paises').where({ id: paisId, edicion_id: fila.edicion_id }).first('id'))) {
			throw new WgeError(400, 'VALOR_INVALIDO', 'El país no es de esta edición');
		}
		const conBilletes = await db('wge_billeteras').where({ edicion_id: fila.edicion_id, docente_id: fila.usuario_id }).whereIn('tipo_dueno', ['docente', 'cuenta'])
			.where('saldo', '>', 0).modify((q) => { if (paisId) q.whereNot('pais_id', paisId); }).first('id');
		if (conBilletes) throw new WgeError(409, 'TIENE_BILLETES', 'El docente tiene dinero de otro país; primero debe entregarlo o devolverlo');
		await db('wge_equipo').where('id', fila.id).update({ pais_id: paisId });
		return { ok: true };
	}));

	/** DELETE /wge/admin/equipo/:id: lo saca del equipo (si no tiene billetes en mano en esta edición). */
	router.delete('/admin/equipo/:id', ruta(async (req, rol) => {
		soloAdmin(rol);
		const fila = await db('wge_equipo').where('id', req.params.id).first();
		if (!fila) throw new WgeError(404, 'NO_EXISTE', 'No hace parte del equipo');
		const [{ suma }] = await db('wge_billeteras').where({ edicion_id: fila.edicion_id, docente_id: fila.usuario_id }).whereIn('tipo_dueno', ['docente', 'cuenta']).sum({ suma: 'saldo' });
		if (Number(suma) > 0) throw new WgeError(409, 'TIENE_BILLETES', `Tiene ${Number(suma)} sin entregar en esta edición; primero debe entregarlo`);
		await db('wge_equipo').where('id', fila.id).delete();
		return { quitado: true };
	}));

	/** GET /wge/admin/logos-fondos: logos ya cargados en cualquier edición (para elegir uno sin volver a subirlo). */
	router.get('/admin/logos-fondos', ruta(async (req, rol) => {
		soloAdmin(rol);
		const filas = await db('wge_fondos').whereNotNull('logo').orderBy('date_created', 'desc').select('logo', 'nombre');
		const vistos = new Map();
		for (const f of filas) if (!vistos.has(f.logo)) vistos.set(f.logo, { id: f.logo, nombre: f.nombre });
		// También los logos subidos que ya no están en ninguna edición
		for (const a of await logosGuardados(db)) if (!vistos.has(a.id)) vistos.set(a.id, { id: a.id, nombre: a.nombre });
		return [...vistos.values()];
	}));

	/** POST /wge/admin/ediciones/:id/fondos/completar: llena los fondos sin logo o sin textos con lo ya cargado (por nombre). */
	router.post('/admin/ediciones/:id/fondos/completar', ruta(async (req, rol) => {
		soloAdmin(rol);
		const e = await edicionExistente(req.params.id);
		const cargados = await fondosCargados(db);
		let completados = 0;
		for (const f of await db('wge_fondos').where('edicion_id', e.id)) {
			const c = cargados.get(String(f.nombre ?? '').trim().toUpperCase());
			const ej = ejemploDeFondo(f);
			const cambios = {};
			if (!f.logo && c?.logo) cambios.logo = c.logo;
			if (!f.a_que_se_dedica && (c?.a_que_se_dedica || ej?.a_que_se_dedica)) cambios.a_que_se_dedica = c?.a_que_se_dedica || ej.a_que_se_dedica;
			if (!f.por_que_invertir && (c?.por_que_invertir || ej?.por_que_invertir)) cambios.por_que_invertir = c?.por_que_invertir || ej.por_que_invertir;
			if (Object.keys(cambios).length) { await db('wge_fondos').where('id', f.id).update(cambios); completados++; }
		}
		return { completados };
	}));

	/** POST /wge/admin/fotos { nombre, tipo, base64 }: foto de un producto o logo de un fondo (la pantalla la reduce antes de enviarla). */
	router.post('/admin/fotos', ruta(async (req, rol) => {
		soloAdmin(rol);
		const tipo = String(req.body?.tipo ?? '');
		if (!['image/jpeg', 'image/png', 'image/webp'].includes(tipo)) throw new WgeError(400, 'VALOR_INVALIDO', 'La foto debe ser JPG, PNG o WEBP');
		const datos = Buffer.from(String(req.body?.base64 ?? ''), 'base64');
		if (!datos.length || datos.length > 2_000_000) throw new WgeError(400, 'VALOR_INVALIDO', 'La foto debe pesar menos de 2 MB');
		const archivos = new services.FilesService({ schema: await getSchema(), accountability: null });
		const nombre = String(req.body?.nombre || 'producto').replace(/[^\w.\- ]/g, '').slice(0, 80) || 'producto';
		const id = await archivos.uploadOne(Readable.from(datos), {
			filename_download: nombre, type: tipo, storage: 'local', title: `Will-Go · ${nombre}`,
		});
		return { id };
	}));

	/** GET /wge/foto/:id: muestra la foto de un producto o el logo de un fondo a cualquier colaborador (sin abrir directus_files). */
	router.get('/foto/:id', async (req, res) => {
		try {
			if (!req.accountability?.user) return res.status(401).end();
			const esFoto = (await db('wge_productos').where('foto', req.params.id).first('id')) || (await db('wge_fondos').where('logo', req.params.id).first('id'));
			if (!esFoto) return res.status(404).end();
			const activos = new services.AssetsService({ schema: await getSchema(), accountability: null });
			const { stream, file } = await activos.getAsset(req.params.id, { transformationParams: { width: 480, height: 480, fit: 'cover', quality: 80 } });
			res.setHeader('Content-Type', file.type ?? 'image/jpeg');
			res.setHeader('Cache-Control', 'private, max-age=86400');
			stream.pipe(res);
		} catch {
			res.status(404).end();
		}
	});
}

const BILLETERAS_VIRTUALES = new Set(['banco_virtual', 'cuenta']);

/**
 * Une las dos patas de cada operación (lo que sale de una billetera y lo que entra a otra) en una sola fila.
 * Se emparejan por referencia y monto; lo que no tiene pareja (p. ej. la carga del banco) queda solo.
 * El medio (efectivo o virtual) es el de la billetera de donde sale el dinero.
 */
export function agruparOperaciones(filas) {
	const grupos = new Map();
	for (const f of filas) {
		const k = f.referencia_tipo && f.referencia_id ? `${f.referencia_tipo}:${f.referencia_id}:${f.user_created}` : f.id;
		if (!grupos.has(k)) grupos.set(k, []);
		grupos.get(k).push(f);
	}
	const lado = (f) => f && { tipo: f.tipo_dueno, es_docente: !!f.docente, nombre: f.tipo_dueno === 'docente' ? f.docente : ['estudiante', 'cuenta'].includes(f.tipo_dueno) ? (f.estudiante || f.docente) : '' };
	const operaciones = [];
	for (const g of grupos.values()) {
		const salen = g.filter((f) => Number(f.monto) < 0);
		const entran = g.filter((f) => Number(f.monto) > 0);
		for (const s of salen) {
			const i = entran.findIndex((x) => Number(x.monto) === -Number(s.monto));
			const d = i >= 0 ? entran.splice(i, 1)[0] : null;
			operaciones.push({ s, d });
		}
		for (const d of entran) operaciones.push({ s: null, d });
	}
	return operaciones.map(({ s, d }) => {
		const f = s ?? d;
		return {
			id: f.id, tipo: f.tipo, fecha: f.date_created, monto: Math.abs(Number(f.monto)),
			medio: BILLETERAS_VIRTUALES.has(f.tipo_dueno) ? 'virtual' : 'efectivo',
			pais_id: f.pais_id, pais: f.pais, moneda: f.moneda,
			origen: lado(s), destino: lado(d),
			colaborador_id: f.user_created, colaborador: f.actor || '',
			referencia_tipo: f.referencia_tipo ?? null, referencia_id: f.referencia_id ?? null,
		};
	}).sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}
