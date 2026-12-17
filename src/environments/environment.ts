const apiUrl = 'https://api.appthinkingmind.com/';

export const environment = {
  production: false,
  clients: apiUrl + 'items/clientes',
  students: apiUrl + 'items/estudiantes',
  schools: apiUrl + 'items/colegios',
  rectores: apiUrl + 'items/rectores',
  courses: apiUrl + 'items/Cursos',
  accountsReceivable: apiUrl + 'items/cuentas_cobrar',
  payment: apiUrl + 'items/pagos',
  roles: apiUrl + 'roles',
  budget: apiUrl + 'items/presupuesto',
  // Language test collections
  langTest: {
    questions: apiUrl + 'items/test',
    answers: apiUrl + 'items/respuestas',
  },
  files: apiUrl + 'files',
  users: apiUrl + 'users',
  assets: apiUrl + 'assets',
  colegio_cursos: apiUrl + 'items/colegios_cursos',
  historial_programas: apiUrl + 'items/historial_programas',
  reuniones_meet: apiUrl + 'items/reuniones_meet',
  reunion_general: apiUrl + 'items/reunion_general',
  criterio_evaluacion: apiUrl + 'items/criterio_evaluacion',
  criterio_evaluacion_estudiante: apiUrl + 'items/criterio_evaluacion_estudiante',
  calificacion_docente: apiUrl + 'items/calificacion_docente',
  attendance: apiUrl + 'items/asistencia',
  nomina_docente: apiUrl + 'items/nomina_docente',
  programa_ayo: apiUrl + 'items/programas_ayo',
  precio_programa_ayo: apiUrl + 'items/precio_programa_ayo',
  plan_estudio: apiUrl + 'items/plan_estudio',
  tarifa_wompi: apiUrl + 'items/tarifa_wompi',
  nivel: apiUrl + 'items/nivel',
  grado: apiUrl + 'items/grado',
  certificados: apiUrl + 'items/certificados',
  advertising: apiUrl + 'items/publicidad',
  willGo: apiUrl + 'wge',
  security: {
    login: apiUrl + 'auth/login',
    logout: apiUrl + 'auth/logout',
    refresh: apiUrl + 'auth/refresh',
    me: apiUrl + 'users/me',
    menu: {
      list: apiUrl + 'items/menu?sort=orden'
    },
  },

  //Flujos
  manual_payment: apiUrl + 'flows/trigger/2b02aa2e-58ca-48a0-a360-84861acd0692',
  // Cuentas de segundo/tercer hermano: decide si una cuenta pagada queda POR VALIDAR
  hermanos_decidir: apiUrl + 'flows/trigger/16351d12-60ea-4a40-8f69-51017e3a15a6',
  // Correo de bienvenida/confirmación de inscripción (el mismo que dispara Pagos Wompi)
  bienvenida: apiUrl + 'flows/trigger/35a5485e-e983-4459-8daf-49e3f324aab4',
  validaciones_hermanos: apiUrl + 'items/validaciones_hermanos',
  total_accounts: apiUrl + 'flows/trigger/6dd2a98f-b283-46b5-9a36-5dd1d4f9adc9',
  payment_record: apiUrl + 'flows/trigger/7e95991a-52b2-4208-a423-ae5cdb52b163',
  payment_record_ayo: apiUrl + 'flows/trigger/73a149d3-8a5f-418f-bc03-361bc03f2dab',
  autorizacion_datos: apiUrl + 'flows/trigger/3b94cd1e-9865-482e-ab36-f8aa08d68975',
  search_cliente: apiUrl + 'flows/trigger/f88c7b92-e1b2-4a50-851d-9afb8c971c19',
  search_student: apiUrl + 'flows/trigger/08fe708c-06b9-4da1-95f2-448cf5015b10',
  // Consultas del formulario público de inscripción y pago: devuelven los datos personales ocultos con ***
  // Datos bancarios del docente de AYO que inició sesión (consultar / guardar)
  datos_bancarios_docente: apiUrl + 'flows/trigger/688434bd-84ed-47a3-80a7-6db28a18772f',
  search_cliente_protegido: apiUrl + 'flows/trigger/8f0c9c11-99fc-4842-a52d-5b8e67a14017',
  search_student_protegido: apiUrl + 'flows/trigger/8b163857-6e4b-42f6-8c02-7815439ed415',
  list_student_school: apiUrl + 'flows/trigger/b843f482-7a50-4a5a-8d93-f78a04fc2b80',
  getBudget: apiUrl + 'flows/trigger/7a82a287-639b-42e3-a382-8f5e01d754ad',
  payment_wompi: apiUrl + 'flows/trigger/0ba476c9-3c23-486f-8b79-f3f7fceab4e4',
  return: apiUrl + 'flows/trigger/bcb42dd5-5119-4c09-96c6-cbed0e6e106f',
  listaGrupo: apiUrl + 'flows/trigger/cc098cc1-5ab6-46c4-8d83-59e76dfdd7a0',
  listaGrado: apiUrl + 'flows/trigger/cc098cc1-5ab6-46c4-8d83-59e76dfdd7a0',
  dashboardRector: apiUrl + 'flows/trigger/7e0cc8b7-7d75-47db-804a-03f0d9a4205c',
  dashboardSale: apiUrl + 'flows/trigger/e2287aa0-115a-4dac-b484-49363945b9b3',
  dashboardTeacher: apiUrl + 'flows/trigger/8932bbd0-f749-4666-baac-845537f6c469',
  dashboard: apiUrl + 'flows/trigger/8b5137ca-cfe2-4e7a-acb2-73e97663e529',
  dashboardCEO: apiUrl + 'flows/trigger/f1c8e7fa-e0f5-4aab-a2dd-4dea336ef947',
  dashboardStudent: apiUrl + 'flows/trigger/49bce56c-1953-4ff0-ad70-3ff8a81252bd',
  total_payment: apiUrl + 'flows/trigger/dcceb5b9-c6ae-4cda-afb0-55922c337d4e',
  resultado_test: apiUrl + 'flows/trigger/d6d785d3-aed1-4b2e-8d43-ec5c91d2f0b1',
  submit_lang_test: apiUrl + 'flows/trigger/d6d785d3-aed1-4b2e-8d43-ec5c91d2f0b1',
  register_student: apiUrl + 'flows/trigger/c27fe837-9095-43f2-bd18-c89dc4fbfdca',
  send_novedad: apiUrl + 'flows/trigger/71db3b96-7928-401d-8250-a0d7fdae9b79',
  new_account_ayo: apiUrl + 'flows/trigger/2a58b0b7-7a61-4648-82ea-570ec5c87e77',
  change_level: apiUrl + 'flows/trigger/254634da-e19e-47dd-b7a6-0eab4935775d',
  notify_acudiente_flow: apiUrl + 'flows/trigger/ddbcef22-64cb-4858-a00d-d5fd1837faca',
  consultar_acudiente_ayo: apiUrl + 'flows/trigger/8abc9d58-c405-44b4-b405-f4a265a7d505',
  verificacion_codigo: apiUrl + 'flows/trigger/3c8d3680-7f96-4311-9d8c-50d557bdb44e',
  cambio_contrasena: apiUrl + 'flows/trigger/590574de-78a8-4a3e-98f3-962a40f5f416',
  enviar_codigo_contrasena: apiUrl + 'flows/trigger/5039f99a-1c60-453a-a607-04ce6b85e866',
  getClientByStudent: apiUrl + 'flows/trigger/67370d35-191d-4b93-9268-61b72dc85adb',
  recordatorio_pagi: apiUrl + 'flows/trigger/c9c144b8-5c65-449d-afb7-8d1f3cb3219b',
  pago_agrupado: apiUrl + 'flows/trigger/6f7acf22-a9b8-4d56-a954-9fc28c04dad5',
  exchangeRates: {
    provider: 'erapi',
    alphavantageApiKey: '',
    currencylayerApiKey: ''
  },

  // Configuración de Wompi
  wompi: {
    publicKey: 'pub_test_HDn6WhxEGVzryUl66FkUiPbXI2GsuDUB',
    integrityKey: 'test_integrity_7pRzKXXTFoawku4E8lAMTQmMg3iEhCOY',
    redirectUrl: 'https://appthinkingmind.com/payment-status'
  }
};

