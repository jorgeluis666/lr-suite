// Roles y permisos por módulo de LR Suite.
//
// Lo que esto cuida: que superadmin sea una sola cuenta —y que no se pueda conseguir el rol
// escribiendo en el localStorage ni dándose de alta con un correo parecido—, que la barra lateral
// muestre exactamente lo que tenga marcado cada quien, y que el archivo del módulo y la migración
// sigan diciendo lo mismo.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const raiz = path.resolve(__dirname, '../..');
// La identidad de quien mira salió del index.html a src/core/; se lee la carpeta entera, por
// carpeta y no por archivo, para que la próxima pieza que salga no obligue a volver aquí.
// Ver MODULARIDAD.md.
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8')
  + fs.readdirSync(path.join(raiz, 'src/core'))
    .map((f) => fs.readFileSync(path.join(raiz, 'src/core', f), 'utf8')).join('\n')
  // Y el acceso, que salió a src/modules/acceso/sesion.js en la vigesimoséptima tanda: los roles, los
  // permisos por módulo y el orden de la barra viven ahí. Re-sangrado de dos a seis, porque
  // constante() y los extractores de abajo buscan la sangría del index.
  + fs.readFileSync(path.join(raiz, 'src/modules/acceso/sesion.js'), 'utf8')
    .replace(/^ {2}/gm, ' '.repeat(6));
const control = fs.readFileSync(path.join(raiz, 'src/modules/lista-pendientes/control.js'), 'utf8');
const sqlModulo = path.join(raiz, 'src/modules/usuarios-claves/BBDD/perfiles.sql');
const sqlMigracion = path.join(raiz, 'supabase/migrations/20261210090000_perfiles_permisos.sql');

// Las funciones salen del index.html tal cual: así la prueba no puede quedarse probando una copia
// vieja de la lógica.
const nombres = [
  'normalizeSuiteUser', 'normalizeSuiteModuleIds', 'defaultSuiteUserModules', 'suiteUserModuleIds',
  'mergeSuiteUsers', 'defaultSuiteUserOrder', 'aplicarPerfilesSuite', 'cargarPerfilesSuite',
  'suiteUserForEmail',
  'suiteUserCanAccessModule', 'currentSuiteUserCanAccessModule', 'currentSuiteUserModules',
  'currentSuiteUser', 'currentSuiteUserKey', 'currentSuiteUserIsSuperadmin', 'getSuiteAccessSession',
  'orderedSuiteModules', 'isCompletedTaskForActiveSuiteUser', 'suitePersonKey', 'suiteUserByAnyName',
  'normalizeText'
];

// `const` dentro de vm.runInContext no se cuelga del global del contexto: se queda en el ámbito del
// script y la prueba no lo vería. Se pasa a `var`, que sí.
function constante(nombre) {
  const match = html.match(new RegExp(`^      const ${nombre} = [^;]*;`, 'm'));
  assert.ok(match, nombre);
  return match[0].replace(/^      const /, '      var ');
}

const fuente = [
  constante('SUITE_SUPERADMIN_ROLE'),
  constante('SUITE_MEMBER_ROLE'),
  constante('SUITE_SUPERADMIN_KEYS'),
  constante('SUITE_ADMIN_ONLY_MODULES'),
  constante('MODULOS_DEL_ALTA'),
  ...nombres.map((nombre) => {
    // La sangría se captura y se exige igual en el cierre, en vez de darla por seis espacios:
    // dentro del index son seis, y dentro de un archivo de src/core/ son dos, por el IIFE que lo
    // envuelve. Es el mismo arreglo que lleva tests/financial/monthly.cjs. Ver MODULARIDAD.md.
    const match = html.match(new RegExp(`^( *)(?:async )?function ${nombre}\\([^]*?^\\1}`, 'm'));
    assert.ok(match, nombre);
    return match[0];
  })
].join('\n');

// Los módulos reales de la barra, leídos del propio index.html: si mañana se añade uno, la prueba
// cuenta con él sin tocarla.
const MODULOS = [...html.matchAll(/^ {8}\{\r?\n {10}id: "([a-z]+)",/gm)].map((m) => m[1]);

// Las listas que cruzan el vm llevan el Array de ese otro realm y deepEqual las rechaza por eso.
const lista = (valor) => [...valor];
const ids = (valor) => [...valor].map((module) => module.id);

// Lo que contesta Supabase, puesto a mano: `supabase` son las dos respuestas tal cual las devuelve
// el cliente ({ data } o { error }), y `ctx.guardado` cuenta las veces que se escribió la copia del
// navegador, para distinguir «no cambió nada» de «se reemplazó por lo mismo».
function entorno({ sesion = '', usuarios = [], supabase = null } = {}) {
  const ctx = vm.createContext({
    console: { warn: () => {}, log: console.log, error: console.error },
    guardado: 0,
    ensureSharedPendingClient: () => (supabase ? {
      from: () => ({ select: async () => supabase.perfiles }),
      rpc: async () => supabase.directorio
    } : null),
    saveSuiteUsers() { ctx.guardado += 1; },
    modules: MODULOS.map((id) => ({ id, title: id, desc: '', icon: '' })),
    // La lista y la sesión son campos de panelSuite desde la vigesimosexta tanda.
    panelSuite: {users: [], accessSession: sesion},
    // Y «suiteUsers», que ya no existe en el index pero sí DENTRO de src/core/identidad.js: ahí es un
    // puente con find/some que llama a la lista inyectada. Esta prueba saca las funciones por su
    // nombre del index y de src/core juntos, así que las que vienen del módulo traen ese nombre
    // consigo y hay que dárselo, igual que se lo da el módulo. Antes casaba por casualidad: el
    // puente del módulo se llamaba igual que el «let» del index.
    suiteUsers: {
      find: (fn) => ctx.panelSuite.users.find(fn),
      some: (fn) => ctx.panelSuite.users.some(fn),
    },
    // El orden de la barra es una preferencia de pantalla y vive en el navegador: aquí, el de
    // fábrica.
    getStoredModuleOrder: () => [],
    window: { localStorage: { getItem: () => null, setItem: () => {} } }
  });
  // La identidad con la que se firman los cierres. control.js se cuelga del global del navegador,
  // no de module.exports: se ejecuta dentro del contexto y se deja donde el index.html la busca.
  vm.runInContext(control, ctx);
  ctx.window.LRControl = ctx.LRControl;
  vm.runInContext(fuente, ctx);
  ctx.panelSuite.users = ctx.mergeSuiteUsers(usuarios);
  return ctx;
}

test('los módulos de la barra se leen del index.html y están los de siempre', () => {
  assert.ok(MODULOS.length >= 12, `solo se encontraron ${MODULOS.length} módulos`);
  for (const id of ['tasks', 'prospeccion', 'agenda', 'clientes', 'gasto', 'financial', 'agentes', 'access']) {
    assert.ok(MODULOS.includes(id), id);
  }
});

test('superadmin es solo jorgeluis; Diego es usuario aunque lo guardado diga otra cosa', () => {
  const ctx = entorno();
  assert.deepEqual(lista(ctx.SUITE_SUPERADMIN_KEYS), ['jorgeluis@limaretail.com']);
  // Lo guardado en el navegador se puede escribir a mano: el rol se deduce del correo.
  const diego = ctx.normalizeSuiteUser({ key: 'diegomachuca@limaretail.com', role: 'superadmin' });
  assert.equal(diego.role, 'usuario');
  const jorge = ctx.normalizeSuiteUser({ key: 'jorgeluis@limaretail.com', role: 'usuario' });
  assert.equal(jorge.role, 'superadmin');
  // Y fusionar listas tampoco promueve: antes el rol «superadmin» de cualquiera de las dos ganaba.
  const fusion = ctx.mergeSuiteUsers(
    [{ key: 'diegomachuca@limaretail.com', name: 'Diego', role: 'superadmin' }],
    [{ key: 'diegomachuca@limaretail.com', name: 'Diego' }]
  );
  assert.equal(fusion[0].role, 'usuario');
});

test('un correo que lleva «jorge» dentro no hereda el rol', () => {
  // suitePersonKey() reduce cualquier cosa con «jorge» a «jorge» para firmar los cierres: el rol no
  // puede salir de ahí.
  const ctx = entorno({
    sesion: 'jorgemendoza@limaretail.com',
    usuarios: [{ key: 'jorgemendoza@limaretail.com', name: 'Jorge Mendoza', modules: ['tasks'] }]
  });
  assert.equal(ctx.suitePersonKey('jorgemendoza@limaretail.com'), 'jorge');
  assert.equal(ctx.currentSuiteUserIsSuperadmin(), false);
  assert.equal(ctx.currentSuiteUserCanAccessModule('access'), false);
  assert.deepEqual(ids(ctx.currentSuiteUserModules()), ['tasks']);
});

test('el superadmin ve todos los módulos, el módulo de accesos incluido', () => {
  const ctx = entorno({
    sesion: 'jorgeluis@limaretail.com',
    usuarios: [{ key: 'jorgeluis@limaretail.com', name: 'Jorge Luis', modules: [] }]
  });
  assert.equal(ctx.currentSuiteUserIsSuperadmin(), true);
  // Ni una lista vacía guardada le quita la barra: los tiene por el rol.
  assert.deepEqual(ids(ctx.currentSuiteUserModules()).sort(), [...MODULOS].sort());
  assert.equal(ctx.currentSuiteUserCanAccessModule('access'), true);
});

test('un usuario ve exactamente lo que tiene marcado, y nunca «Usuarios y Claves» sin que se lo marquen', () => {
  const ctx = entorno({
    sesion: 'diegomachuca@limaretail.com',
    usuarios: [{ key: 'diegomachuca@limaretail.com', name: 'Diego', modules: ['tasks', 'prospeccion', 'access'] }]
  });
  assert.equal(ctx.currentSuiteUserIsSuperadmin(), false);
  assert.deepEqual(ids(ctx.currentSuiteUserModules()), ['tasks', 'prospeccion', 'access']);
  assert.equal(ctx.currentSuiteUserCanAccessModule('financial'), false);

  // Por defecto —sin lista marcada todavía— ve todo menos el módulo de accesos.
  const porDefecto = entorno({
    sesion: 'diegomachuca@limaretail.com',
    usuarios: [{ key: 'diegomachuca@limaretail.com', name: 'Diego' }]
  });
  assert.equal(porDefecto.currentSuiteUserCanAccessModule('access'), false);
  assert.equal(porDefecto.currentSuiteUserCanAccessModule('financial'), true);
  assert.deepEqual(
    ids(porDefecto.currentSuiteUserModules()).sort(),
    MODULOS.filter((id) => id !== 'access').sort()
  );
});

test('sin ningún módulo marcado no queda ninguna pantalla abierta', () => {
  const ctx = entorno({
    sesion: 'diegomachuca@limaretail.com',
    usuarios: [{ key: 'diegomachuca@limaretail.com', name: 'Diego', modules: [] }]
  });
  assert.deepEqual(lista(ctx.currentSuiteUserModules()), []);
  for (const id of MODULOS) assert.equal(ctx.currentSuiteUserCanAccessModule(id), false);
  // Y un id inventado tampoco entra por la puerta de atrás.
  assert.equal(ctx.suiteUserCanAccessModule({ role: 'usuario', modules: ['inventado'] }, 'inventado'), false);
});

test('lo que contesta Supabase reemplaza la lista del navegador, bajas incluidas', () => {
  const ctx = entorno({
    sesion: 'diegomachuca@limaretail.com',
    usuarios: [
      { key: 'diegomachuca@limaretail.com', name: 'Diego', modules: ['tasks', 'financial'] },
      { key: 'exempleado@limaretail.com', name: 'Ex', modules: ['tasks'] }
    ]
  });
  const directorio = [
    { email: 'jorgeluis@limaretail.com', nombre: 'Jorge Luis', orden: 2 },
    { email: 'diegomachuca@limaretail.com', nombre: 'Diego M.', orden: 1 }
  ];
  const propias = [{ email: 'diegomachuca@limaretail.com', nombre: 'Diego M.', orden: 1, modulos: ['tasks'] }];
  ctx.panelSuite.users = ctx.aplicarPerfilesSuite(propias, directorio);

  // El que ya no está en la BBDD se cae de la lista, aunque siguiera en este navegador.
  assert.equal(ctx.suiteUserForEmail('exempleado@limaretail.com'), null);
  // El nombre lo trae el directorio; los módulos, la consulta a la tabla.
  assert.equal(ctx.suiteUserForEmail('jorgeluis@limaretail.com').name, 'Jorge Luis');
  assert.deepEqual(ids(ctx.currentSuiteUserModules()), ['tasks']);
  assert.equal(ctx.currentSuiteUserCanAccessModule('financial'), false);

  // Sin directorio no se toca la lista: la función exige is_lr_suite_pending_user(), así que vacío
  // significa «esta cuenta no está dada de alta», no «no hay nadie».
  assert.equal(ctx.aplicarPerfilesSuite(propias, []), null);
  assert.equal(ctx.aplicarPerfilesSuite([], null), null);
});

// Las tres respuestas de cargarPerfilesSuite por separado, porque las tres acaban en una pantalla
// distinta y confundirlas no se ve: la cuenta entra igual, con los permisos de la última vez.
const DIRECTORIO = [
  { email: 'jorgeluis@limaretail.com', nombre: 'Jorge Luis', orden: 2 },
  { email: 'diegomachuca@limaretail.com', nombre: 'Diego', orden: 1 }
];
const COMO_ESTABA = [{ key: 'diegomachuca@limaretail.com', name: 'Diego', modules: ['tasks'] }];

test('si Supabase falla a medias, los permisos no se amplían', async () => {
  // El directorio contesta y la tabla no: antes se rehacía la lista con lo que trae el directorio,
  // que no son los módulos, y «no se sabe» acababa valiendo «todos menos accesos».
  const ctx = entorno({
    sesion: 'diegomachuca@limaretail.com',
    usuarios: COMO_ESTABA,
    supabase: { perfiles: { error: { message: 'permission denied' } }, directorio: { data: DIRECTORIO } }
  });
  assert.equal(await ctx.cargarPerfilesSuite('diegomachuca@limaretail.com'), 'sin-respuesta');
  assert.deepEqual(ids(ctx.currentSuiteUserModules()), ['tasks']);
  assert.equal(ctx.currentSuiteUserCanAccessModule('financial'), false);
  assert.equal(ctx.guardado, 0, 'no debería haberse guardado nada');
});

test('un directorio vacío es una baja y no un corte de red', async () => {
  // El directorio exige is_lr_suite_pending_user(): si contesta sin error y sin nadie, es que a esta
  // cuenta le borraron la fila. Antes se quedaba la copia del navegador y entraba igual.
  const ctx = entorno({
    sesion: 'diegomachuca@limaretail.com',
    usuarios: COMO_ESTABA,
    supabase: { perfiles: { data: [] }, directorio: { data: [] } }
  });
  assert.equal(await ctx.cargarPerfilesSuite('DiegoMachuca@limaretail.com'), 'baja');
  assert.equal(ctx.suiteUserForEmail('diegomachuca@limaretail.com'), null);
  assert.equal(ctx.guardado, 1, 'la baja tiene que quedar guardada');
});

test('un corte de red deja la lista como estaba', async () => {
  const ctx = entorno({
    sesion: 'diegomachuca@limaretail.com',
    usuarios: COMO_ESTABA,
    supabase: { perfiles: { data: [] }, directorio: { error: { message: 'Failed to fetch' } } }
  });
  assert.equal(await ctx.cargarPerfilesSuite('diegomachuca@limaretail.com'), 'sin-respuesta');
  assert.equal(ctx.suiteUserForEmail('diegomachuca@limaretail.com').name, 'Diego');
  assert.equal(ctx.guardado, 0);
  // Y sin cliente de Supabase tampoco es una baja.
  const sinCliente = entorno({ usuarios: COMO_ESTABA });
  assert.equal(await sinCliente.cargarPerfilesSuite('diegomachuca@limaretail.com'), 'sin-respuesta');
});

test('cuando las dos consultas contestan, la BBDD manda', async () => {
  const ctx = entorno({
    sesion: 'diegomachuca@limaretail.com',
    usuarios: [...COMO_ESTABA, { key: 'exempleado@limaretail.com', name: 'Ex', modules: ['tasks'] }],
    supabase: {
      perfiles: { data: [{ email: 'diegomachuca@limaretail.com', nombre: 'Diego', orden: 1, modulos: ['tasks', 'agenda'] }] },
      directorio: { data: DIRECTORIO }
    }
  });
  assert.equal(await ctx.cargarPerfilesSuite('diegomachuca@limaretail.com'), 'ok');
  assert.deepEqual(ids(ctx.currentSuiteUserModules()), ['tasks', 'agenda']);
  assert.equal(ctx.suiteUserForEmail('exempleado@limaretail.com'), null);
  assert.equal(ctx.guardado, 1);
});

test('dar de alta no regala módulos', () => {
  // El formulario abría con los once marcados: crear a alguien sin tocar nada le daba la Suite
  // entera. Lo que se concede se marca a mano.
  const ctx = entorno();
  assert.deepEqual(lista(ctx.MODULOS_DEL_ALTA), []);
  // Y la reserva de quien no se sabe qué tiene sigue siendo permisiva, que es otra cosa: vaciarla
  // dejaría sin pantallas a todo el mundo cuando Supabase no contesta.
  assert.equal(lista(ctx.defaultSuiteUserModules('')).length, MODULOS.length - 1);
});

test('el historial sigue reconociendo lo que completó alguien que ya no es superadmin', () => {
  // Esto preguntaba por SUITE_SUPERADMIN_KEYS, que hasta hoy eran los dos correos de la casa.
  const ctx = entorno({
    sesion: 'jorgeluis@limaretail.com',
    usuarios: [
      { key: 'jorgeluis@limaretail.com', name: 'Jorge Luis' },
      { key: 'diegomachuca@limaretail.com', name: 'Diego' }
    ]
  });
  assert.equal(ctx.isCompletedTaskForActiveSuiteUser({ owner: 'Diego' }), true);
  assert.equal(ctx.isCompletedTaskForActiveSuiteUser({ owner: 'Jorge Luis' }), true);
  assert.equal(ctx.isCompletedTaskForActiveSuiteUser({ owner: 'Alguien de fuera' }), false);
  assert.equal(ctx.isCompletedTaskForActiveSuiteUser({ owner: '' }), false);
});

test('el archivo del módulo y la migración son el mismo archivo', () => {
  // La regla de la casa: lo que se ejecuta a mano al reinstalar y lo que aplica CI tienen que decir
  // lo mismo, o reinstalar deshace la migración en silencio.
  assert.equal(fs.readFileSync(sqlModulo, 'utf8'), fs.readFileSync(sqlMigracion, 'utf8'));
});

test('el SQL sostiene el rol único y la puerta ya no lleva correos escritos dentro', () => {
  const sql = fs.readFileSync(sqlModulo, 'utf8');
  // Un solo superadmin, por restricción de tabla y no por convención.
  assert.match(sql, /constraint lr_suite_perfiles_un_solo_superadmin\s+check \(rol <> 'superadmin' or email = 'jorgeluis@limaretail\.com'\)/);
  // La puerta de la Suite lee la tabla.
  const puerta = sql.match(/create or replace function public\.is_lr_suite_pending_user\(\)[^]*?\$puerta\$;/);
  assert.ok(puerta, 'falta is_lr_suite_pending_user()');
  assert.match(puerta[0], /join public\.lr_suite_perfiles/);
  assert.doesNotMatch(puerta[0], /diegomachuca/);
  assert.match(puerta[0], /email_confirmed_at is not null/);
  // Escribir la tabla es solo del superadmin, y cada quien lee su fila.
  assert.match(sql, /create policy lr_suite_perfiles_escritura[^]*?using \(\(select public\.lr_suite_es_superadmin\(\)\)\)/);
  assert.match(sql, /create policy lr_suite_perfiles_lectura[^]*?auth\.jwt\(\) ->> 'email'/);
  assert.match(sql, /revoke all on public\.lr_suite_perfiles from anon;/);
  // El directorio no reparte roles ni módulos.
  const directorio = sql.match(/create or replace function public\.lr_suite_directorio\(\)[^]*?\$directorio\$;/);
  assert.ok(directorio, 'falta lr_suite_directorio()');
  assert.doesNotMatch(directorio[0], /modulos|p\.rol/);
  // Y no se puede quedar sin superadmin.
  assert.match(sql, /create constraint trigger lr_suite_perfiles_guardar_superadmin/);
});

test('ningún otro SQL del repo vuelve a definir la identidad', () => {
  // Seis archivos la definían, cada uno con los dos correos de la casa escritos dentro, y todos se
  // ejecutan a mano al reinstalar su módulo: cualquiera de ellos devolvía la puerta a esos dos
  // correos y deshacía los roles sin que nada avisara, meses después y sin que nadie relacione las
  // dos cosas. Se revisa el repo entero y no una lista: un archivo nuevo entra solo.
  const sqls = [];
  const recorrer = (dir) => {
    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entrada.name === 'node_modules' || entrada.name.startsWith('.')) continue;
      const completo = path.join(dir, entrada.name);
      if (entrada.isDirectory()) recorrer(completo);
      else if (entrada.name.endsWith('.sql')) sqls.push(completo);
    }
  };
  ['src', 'supabase', 'scripts', 'tests'].forEach((carpeta) => recorrer(path.join(raiz, carpeta)));
  assert.ok(sqls.length > 50, `solo se encontraron ${sqls.length} archivos .sql`);

  const duenos = [sqlModulo, sqlMigracion];
  for (const completo of sqls) {
    if (duenos.includes(completo)) continue;
    const relativo = path.relative(raiz, completo);
    const sql = fs.readFileSync(completo, 'utf8');
    const soloAqui = [
      'is_lr_suite_pending_user', 'lr_suite_es_superadmin', 'is_lr_superadmin',
      // Las dos llaves de los permisos por módulo. La del mapa de claves de
      // lr_suite_private_data vive aquí y no en el archivo de esa tabla porque sus políticas se
      // crean en dos archivos distintos.
      'lr_suite_tiene_modulo', 'lr_suite_private_data_modulos'
    ];
    for (const funcion of soloAqui) {
      assert.doesNotMatch(
        sql,
        new RegExp(`create\\s+(or replace\\s+)?function\\s+public\\.${funcion}\\b`),
        `${relativo} define public.${funcion}(): solo perfiles.sql puede`
      );
    }
  }
});

// ── Que ningún módulo se quede con la puerta a secas sin decirlo ───────────────────────────────
// public.is_lr_suite_pending_user() solo dice «esta cuenta está dada de alta». Si una política o
// una función de un módulo pregunta únicamente por ella, ese módulo se puede pedir con la clave
// anónima sin tenerlo marcado, que es el agujero que cerró
// supabase/migrations/20261210120000_permisos_por_modulo.sql. Lo que esto cuida es que no vuelva a
// abrirse en silencio: cada sitio donde se llama a la puerta tiene que pedir además el módulo, o
// estar en la lista de abajo con su porqué.
const sinModulo = path.join(raiz, 'supabase/migrations/20261210120000_permisos_por_modulo.sql');

// Lo compartido, que no es de ningún módulo. Recortarlo dejaría a alguien sin poder trabajar.
const COMPARTIDO = {
  'tabla:lr_suite_pending_state':
    'los pendientes compartidos: la fila lleva también la presencia y el cronómetro de toda la Suite',
  'tabla:lr_suite_pending_history': 'el historial de los pendientes compartidos',
  'tabla:lr_suite_pending_backups': 'los respaldos de los pendientes compartidos',
  'tabla:messages':
    'realtime.messages, el canal lr-suite-pending-live por donde van la presencia y los pendientes',
  'tabla:lr_suite_push_suscripciones': 'los avisos push son de la cuenta, no de un módulo',
  'tabla:lr_suite_automation_components':
    'el Control de automatización no es un módulo de la barra: enseña los workflows de todos',
  'tabla:lr_suite_automation_runs': 'ídem, las ejecuciones del Control de automatización',
  'fn:lr_suite_automation_status': 'ídem, el estado que lee ese panel',
  'fn:run_lr_suite_automation': 'ídem, el botón que dispara esos workflows',
  'fn:lr_suite_directorio': 'los nombres y el orden del equipo hacen falta en todas las pantallas',
  'fn:lr_agente_tenant_actual':
    'no es una puerta: resuelve la identidad (null para la casa, su cliente para un cliente)',
  'fn:lr_suite_crm_puede':
    'la puerta del CRM fase 1, hoy inerte: 20261210150000 le quitó a authenticated todo lo ' +
    'lr_suite_crm_ y aún no hay módulo «crm» que acotar (llega con la fase 2)',
  'fn:lr_suite_crm_distintos':
    'ancla de las políticas «crm lee» que crm.sql crea al final con SQL dinámico: mismo caso, ' +
    'inertes mientras authenticated no tenga permisos sobre lr_suite_crm_'
};

// Y lo que la migración acota de otra forma que un conjunto al final, porque su política es un OR.
const EN_LA_MIGRACION = ['tabla:lr_agente_tenants', 'tabla:lr_agente_miembros'];

function sitiosSinModulo(carpeta) {
  const PUERTA = 'public.is_lr_suite_pending_user()';
  // Donde se la nombra sin llamarla: la guarda de instalación, el mensaje de esa guarda, los
  // permisos de la propia función y su definición.
  const NO_ES_UNA_LLAMADA = [
    'to_regprocedure', 'Falta public.is_lr_suite_pending_user', 'Faltan las llaves',
    'on function public.is_lr_suite_pending_user',
    'create or replace function public.is_lr_suite_pending_user',
    'comment on function public.is_lr_suite_pending_user',
    // Y el recurso de leer una definición del catálogo para reescribirla: ahí el nombre de la
    // puerta es el texto que se busca, no una llamada.
    'pg_get_functiondef'
  ];
  const sitios = {};
  const recorrer = (dir) => {
    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entrada.name === 'node_modules' || entrada.name.startsWith('.')) continue;
      const completo = path.join(dir, entrada.name);
      if (entrada.isDirectory()) { recorrer(completo); continue; }
      if (!entrada.name.endsWith('.sql')) continue;
      if (completo === sinModulo || completo === sqlMigracion) continue;
      // Fuera los comentarios de línea: ahí la puerta se nombra, no se llama.
      const limpio = fs.readFileSync(completo, 'utf8')
        .split(/\r?\n/).map((l) => l.replace(/(^|\s)--.*$/, '')).join('\n');
      // Por sentencia y no por línea: una política de UPDATE ocupa varias líneas y el módulo
      // puede estar en otra.
      let ancla = '(nada)';
      for (const trozo of limpio.split(';')) {
        const anclas = [...trozo.matchAll(
          /create\s+(?:or\s+replace\s+)?function\s+(?:public|lr_suite_internal)\.(\w+)|\bon\s+(?:public|realtime)\.(\w+)|ARRAY\['(lr_\w+)'/gi
        )];
        if (anclas.length) {
          const ultima = anclas[anclas.length - 1];
          ancla = ultima[1] ? `fn:${ultima[1]}` : `tabla:${ultima[2] || ultima[3]}`;
        }
        if (NO_ES_UNA_LLAMADA.some((s) => trozo.includes(s))) continue;
        if (!trozo.includes(PUERTA)) continue;
        // Dentro de comillas el nombre de la puerta es texto que se busca o se sustituye, no una
        // llamada. La excepción son las políticas que se crean con format(): ahí ese texto acaba
        // siendo una política de verdad.
        const sinTextos = trozo.replace(/'(?:[^']|'')*'/g, "''");
        if (!sinTextos.includes(PUERTA) && !/create\s+policy/i.test(trozo)) continue;
        if (trozo.includes('lr_suite_tiene_modulo')) continue;
        const donde = `${path.relative(raiz, completo).replace(/\\/g, '/')} · ${ancla}`;
        sitios[ancla] = sitios[ancla] || [];
        if (!sitios[ancla].includes(donde)) sitios[ancla].push(donde);
      }
    }
  };
  recorrer(path.join(raiz, carpeta));
  return sitios;
}

test('en los archivos de BBDD, lo que no pide el módulo está en la lista de lo compartido', () => {
  // Estos son los que se vuelven a ejecutar a mano al reinstalar un módulo: si uno devolviera sus
  // políticas a la puerta a secas, deshacía los permisos sin que nada avisara.
  const sitios = sitiosSinModulo('src');
  for (const [ancla, donde] of Object.entries(sitios)) {
    assert.ok(
      COMPARTIDO[ancla],
      `${donde.join(', ')} pregunta solo por is_lr_suite_pending_user(): acótalo con ` +
      `lr_suite_tiene_modulo('<módulo>') o apúntalo en COMPARTIDO con su porqué`
    );
  }
});

test('la lista de lo compartido no nombra nada que ya no exista', () => {
  // Una entrada que ya no corresponde a ningún sitio se queda ahí diciendo que algo es compartido
  // cuando a lo mejor es que lo acotaron y nadie la borró.
  const sitios = { ...sitiosSinModulo('src'), ...sitiosSinModulo('supabase/migrations') };
  for (const ancla of Object.keys(COMPARTIDO)) {
    assert.ok(sitios[ancla], `COMPARTIDO nombra ${ancla}, que ya no pregunta solo por la puerta`);
  }
});

test('todo lo que las migraciones dejaron con la puerta a secas está en el mapa por módulo', () => {
  // Las migraciones se aplican una vez y en orden, así que la última palabra la tiene la de los
  // permisos por módulo: lo que importa es que su mapa nombre todas. Si mañana una migración nueva
  // añade una función con la puerta a secas, esta prueba la pide clasificada.
  const mapa = fs.readFileSync(sinModulo, 'utf8');
  const sitios = sitiosSinModulo('supabase/migrations');
  for (const [ancla, donde] of Object.entries(sitios)) {
    const nombre = ancla.slice(ancla.indexOf(':') + 1);
    const clasificada = mapa.includes(`('${nombre}', array[`) || EN_LA_MIGRACION.includes(ancla);
    assert.ok(
      clasificada || COMPARTIDO[ancla],
      `${donde.join(', ')} pregunta solo por is_lr_suite_pending_user(): ponlo en el mapa de ` +
      `20261210120000_permisos_por_modulo.sql o en COMPARTIDO con su porqué`
    );
  }
});
