// Las tandas que ya salieron del index.html.
//
// Por qué existe: cada módulo exporta un objeto y el index.html lo desestructura con los mismos
// nombres. Si los dos lados se desincronizan —alguien renombra en un sitio, o añade una función y
// olvida exportarla— no hay error al cargar: el nombre queda en undefined y revienta el día que
// alguien abra el tablero. Esto los ata.
//
// Está escrito para la lista, no para un módulo: una tanda nueva solo tiene que añadirse abajo y
// hereda las seis comprobaciones. Sustituye a tests/pendientes-subtareas.cjs, que solo miraba la
// primera. Ver MODULARIDAD.md.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');

// Cada tanda: el archivo, el nombre global y lo que recibe inyectado (vacío si no recibe nada).
// La carpeta es la de src/modules; por omisión, lista-pendientes. Los del ACRM viven en
// prospeccion, que es donde están sus nueve vecinos.
const TANDAS = [
  {archivo: 'subtareas.js', global: 'LRPendientesSubtareas', inyecta: ['findPendingTaskById', 'taskTimer']},
  {archivo: 'formato.js', global: 'LRPendientesFormato', inyecta: []},
  {archivo: 'cronometro.js', global: 'LRPendientesCronometro',
    inyecta: ['taskByTimerId', 'localTaskIdForTimer', 'touchTaskStateVersion',
      'publishTaskSync', 'queueSharedPendingSave', 'pendingSyncSourceId', 'updateTaskTimerDom',
      'publishSharedTimerState']},
  {archivo: 'operaciones.js', global: 'LRPendientesOperaciones',
    inyecta: [
      'nextTaskStamp', 'applySubtaskBoardSync', 'syncBoardTargets', 'showLiveActivity',
      'openSubtaskSyncSelect', 'canCurrentUserControlTask', 'setEditingPresence',
      'saveTaskState', 'findSyncedSubtaskPartner', 'SUBTASK_SYNC_FIELDS',
      'syncBoardFromDestino', 'pendingBoardViewLabel', 'TASK_UPDATED_AT_INDEX',
      'taskEditStamp', 'ofrecerDeshacer', 'restoreDeletedSubtask'
    ]},
  {archivo: 'agente-nucleo.js', global: 'LRPendientesAgente',
    inyecta: [
      // La tanda 57 trajo el dock del agente a este mismo archivo, y con él NUEVE inyecciones
      // desaparecieron de esta lista: agentePerfil, agenteResponsables, agenteAbrir,
      // agenteResolver, agenteTurno, agenteEnviar, agenteIrAlAviso, agenteSincronizarDock y
      // agenteDibujar. El núcleo ya no las pide por cable: las tiene al lado. A cambio entraron
      // tres que el dock necesita del marco: state (un objeto que se muta), saveActiveModule y
      // render. Treinta en total, seis menos que antes.
      'state', 'saveActiveModule', 'render',
      // La tanda 58 trajo el agente del tablero a este mismo archivo. Dos inyecciones más
      // desaparecieron —tasksAgenteInforme y tasksAgenteEjecutarExtendido, que el núcleo llamaba
      // desde el otro lado del cable— y entraron nueve que esas dos necesitan del index: la
      // sincronización de destinos y el histórico de completadas, que siguen allí. Treinta y
      // siete en total. Es la primera tanda de la campaña que SUBE los cables de un módulo, y se
      // acepta a sabiendas: lo que el agente puede hacer sobre el tablero es lógica de producto,
      // y en el index es lógica que el cliente no puede recibir actualizada. Ver MODULARIDAD.md.
      'sincro', 'criticalRoutePalette', 'canCurrentUserControlTask',
      'loadArchivedCompletedTasks', 'syncBoardTargets', 'restoreCompletedTask',
      'openCompletedTaskHistory', 'downloadCompletedTasksTable', 'syncBoardFromDestino',
      'gastoAgenteInforme', 'gastoAgenteEjecutar',
      'gastoAgenteEtiqueta', 'acrmAgenteInforme', 'acrmAgenteEjecutar', 'acrmAgenteEtiqueta',
      'findPendingTaskById', 'pendingScoreForUser',
      'dailyWorkedSecondsForUser', 'tablero', 'pendingTaskCategory', 'TASK_COLOR_INDEX',
      'manualPendingCategories', 'pendingListById',
      'createPendingTask', 'toggleTaskTimer', 'completeTask', 'reorderTaskByDrop',
      'saveTaskState', 'updatePendingTaskOwner',
      'openTasksDailySecondsForUser',
      'activeDailySecondsForUser', 'taskTimer'
    ]},
  {archivo: 'agentes-pantalla.js', global: 'LRAgentesPantalla',
    inyecta: [
      'panelAgentes', 'AGENTES_NOMBRES', 'AGENTES_FOTOS', 'badge', 'AGENTES_TIPOS',
      'AGENTES_WA', 'agendaTexto', 'AGENTES_WA_MODULOS', 'AGENTES_WA_REGLAS_TOPE',
      'AGENTES_WA_TRASPASO', 'AGENTES_WA_TIPOS', 'agendaBadgeVeredicto',
      'AGENTES_HERRAMIENTAS',
      // La tanda 55, que cerró la pantalla: lo que carga, guarda y escucha. state es un objeto
      // que se muta y los seis restantes son funciones; ningún «let» que el módulo reasigne.
      'state', 'render', 'shell', 'motivoSinLibreria', 'preguntar', 'funcionLlamar',
      'textoDeArchivo'
    ]},
  {archivo: 'acrm-whatsapp.js', global: 'LRACRMWhatsApp', carpeta: 'prospeccion',
    inyecta: [
      'agendaLlamar', 'acrmLeads', 'motivoSinLibreria', 'agendaDesdeAhora', 'agendaHora',
      'acrmAvisosEncendidos', 'preguntar', 'acrmAvisosCambiar', 'panelAcrm', 'acrmLeadNivelHtml',
      'acrmLeadAbrirDesdeFuera'
    ]},
  {archivo: 'pantalla.js', global: 'LRAgenda', carpeta: 'agenda',
    inyecta: [
      // La tanda 51 se llevó la pantalla y sus tres cargas, así que CUATRO inyecciones
      // desaparecieron de esta lista: agendaModule, cargarAgendaResumen, cargarAgendaChat y
      // cargarAgendaConfig. El index ya no se las pasa; las recupera del api, porque es él quien
      // llama a tres de ellas desde render() y desde el refresco automático.
      'panelAgenda', 'getSuiteAccessSession', 'AGENDA_VENTANA_MS', 'AGENDA_DIAS_SEMANA',
      'AGENDA_ALTA_CAMPOS', 'AGENDA_ALTA_IDENTIDAD',
      'shell', 'header', 'state'
    ]},
  {archivo: 'gasto-panel.js', global: 'LRGasto', carpeta: 'alertas-gasto',
    inyecta: [
      'panelGasto', 'GASTO_NOTIF_SALTO', 'GASTO_NOTIF_SALTO_MINIMO',
      'GASTO_NOTIF_SALTO_ALTO', 'GASTO_DIARIO_TECHO', 'currentSuiteUserCanAccessModule',
      'GASTO_NOTIF_ORDEN', 'rerenderGasto', 'getSuiteAccessSession',
      'GASTO_INFORME_HORAS', 'clientesProyectos', 'GASTO_TOLERANCIA',
      // panelClientes entró en la cuadragésima tanda, cuando gastoMarcaArchivada se fue al módulo:
      // ya no hace falta inyectar la función, basta el objeto del que lee la lista.
      'GASTO_SUBUSO', 'GASTO_PLATAFORMAS', 'panelClientes',
      'GASTO_ORDEN_ESTADO', 'ensureGastoCargado', 'GASTO_MARCA_NUEVA',
      'GASTO_AGENTE_MAX_CUENTAS', 'focusGastoMarca', 'createPendingTask',
      // La tanda 51: gastoModule y wireGastoModule entraron aquí y solo pidieron estas dos.
      'shell', 'state'
    ]},
  {archivo: 'financial-panel.js', global: 'LRFinancialPanel', carpeta: 'estado-perdidas-ganancias',
    inyecta: [
      'suiteUserForEmail', 'keywordsAgencyLoad', 'FINANCIAL_STALE_HOURS',
      'variation', 'trend', 'metric', 'compactMoney',
      // El bloque financiero entero entró aquí en la tanda 49. panelFinancial y
      // financialIndicatorRows salieron de esta lista porque ya no se inyectan: el archivo los
      // trae. ensureFinancialLoaded se queda en el index, que es de quien es la carga diferida.
      'state', 'shell', 'render', 'normalizeXlsHeader', 'PRIVATE_DATA_TABLE',
      'ensureFinancialLoaded'
    ]},
  {archivo: 'pantalla.js', global: 'LRClientesPantalla', carpeta: 'clientes',
    inyecta: [
      'CLIENTES_OWNER', 'panelClientes', 'CLIENTES_DOMINIO',
      'CLIENTES_ABIERTAS_KEY', 'CLIENTES_MAP_STALE_HOURS',
      'ensureGastoCargado', 'panelGasto',
      'state', 'render', 'shell', 'salirSuave', 'wireAutomationModule', 'ofrecerDeshacer',
      'getSuiteAccessSession', 'PRIVATE_DATA_TABLE'
    ]},
  {archivo: 'panel.js', global: 'LRAutomation', carpeta: 'control-automatizacion',
    inyecta: [
      'panelAutomation', 'suiteUserForEmail', 'AUTOMATION_DEFAULT_COMPONENTS',
      'AUTOMATION_HEALTH', 'AUTOMATION_MESSAGE_MS', 'AUTOMATION_THRESHOLDS',
      'AUTOMATION_STAGES', 'modules', 'metric',
      'AUTOMATION_SOURCES', 'AUTOMATION_RUN_STATUS', 'AUTOMATION_HISTORY',
      'AUTOMATION_CADENCE', 'AUTOMATION_FINANCIAL_TABS', 'AUTOMATION_DISCOVERY',
      'ensureAutomationLoaded'
    ]},
  {archivo: 'pantalla.js', global: 'LRACRMPantalla', carpeta: 'prospeccion',
    inyecta: [
      'acrmLeadCotizacion','QUOTE_SERVICES','QUOTE_SERVICE_OTHER','quoteServiceName',
      'quoteContactabilityCell','avisoCotizaciones','getSuiteAccessSession',
      'guardarCotizacion','panelAcrm','refrescarCotizaciones','quoteEstado',
      'cargaDiferida','preguntar','quoteBreakdown','quoteHasBreakdown',
      'quoteMargin','QUOTE_ESTADOS','quoteGastos','QUOTE_ORIGENES','quoteOrigen','quoteContactSchedule',
      'quoteContactsDone','quoteCerrada','QUOTE_CONTACT_OFFSETS','leadsVisibles','tablero',
      'funcionLlamar',
      // La tanda 52 trajo la pantalla, y con ella estas nueve. Las cinco que faltan de la lista de
      // antes —acrmCotNuevaGuardar, acrmLeadsPintar, acrmPerdidasResumen, acrmAvisosIr y
      // acrmAgenteEnlaces— no se quitaron por limpieza: ya no se inyectan, porque viven dentro.
      'state','panelAgentes','render','metric','saveActiveModule','motivoSinLibreria','modules',
      'shell','AGENTES_WA'
    ]},
  {archivo: 'pantalla.js', global: 'LRKeywordsPantalla', carpeta: 'analisis-palabras-clave',
    inyecta: [
      'PRIVATE_DATA_TABLE', 'getSuiteAccessSession', 'rerenderKeywords', 'shell', 'header'
    ]},
  {archivo: 'cotizaciones.js', global: 'LRCotizaciones', carpeta: 'prospeccion',
    inyecta: [
      'getSuiteAccessSession', 'PRIVATE_DATA_TABLE', 'leadsVisibles',
      'acrmLeadsPintar', 'cargaDiferida', 'spreadsheetRowsFromText', 'normalizeXlsHeader',
      'cargarUnaVez'
    ]},
  {archivo: 'sesion.js', global: 'LRAcceso', carpeta: 'acceso',
    inyecta: [
      'agendarVolcadoDeSesion', 'modules', 'getStoredModuleOrder',
      'saveModuleOrder', 'migrateDiegoCredentialsOnce',
      'LEGACY_AUTH_KEYS', 'motivoSinLibreria', 'suiteNotificationsHtml',
      'wireSuiteNotificationControls', 'bootSuite',
      // La pantalla de usuarios y claves, tanda 48.
      'state', 'shell', 'header', 'signOutSuite'
    ]},
  {archivo: 'sincronizacion.js', global: 'LRPendientesSincronizacion',
    inyecta: [
      // La tanda 60 se llevó dentro las siete que el index le pasaba «porque repintan la
      // pantalla» —applySharedPendingRow, applySharedLivePayload, applySharedTimerPayload,
      // flushSharedPendingSave, loadSharedPendingDb, recoverSharedSession y publishPresenceSync—
      // y a cambio el módulo necesita diecisiete nombres nuevos del marco. Sube de 24 a 34: es el
      // precio de que el index se quede sin la capa que habla con Supabase.
      'sincro', 'tablero', 'taskTimer', 'pendingSyncSourceId', 'alAbrirLaBaseCompartida',
      'TASKS_STORAGE_KEY', 'COMPLETED_STORAGE_KEY', 'mergePendingTaskLists',
      'mergeCompletedTaskHistory', 'rememberTaskFieldSignatures', 'updatePendingSyncStatusDom',
      'motivoSinLibreria', 'currentPendingPresenceEntry', 'writePendingPresence',
      'applyPresenceSyncPayload', 'applyAssignmentNotificationPayload',
      'state', 'panelClientes', 'PRESENCE_STORAGE_KEY',
      'renderPresenceFromSync', 'ensureTaskIds', 'ensureTaskStartDates', 'persistTaskStateVersion',
      'showLiveActivity', 'updateTaskTimerDom', 'applyTaskSyncPayload', 'loadClientesPrivados',
      'loadClientesCarpetas', 'render', 'saveTaskState', 'refreshTaskStateFromStorage',
      'pruneTaskTombstones'
    ]},
  // La tanda 53. Ninguno de los trece es un «let» que el módulo reasigne: los dos …Overrides se
  // mutan, y draggedTaskId —que sí se reasigna siete veces— viajó dentro del módulo.
  {archivo: 'orden.js', global: 'LRPendientesOrden', carpeta: 'lista-pendientes',
    inyecta: [
      'tablero', 'TASK_CATEGORY_INDEX', 'TASK_MANUAL_ORDER_INDEX', 'TASK_ROUTE_PIN_INDEX',
      'CRITICAL_ROUTE_HEADINGS_STORAGE_KEY', 'CRITICAL_ROUTE_RESPONSIBLES_STORAGE_KEY',
      'criticalRouteHeadingOverrides', 'criticalRouteResponsibleOverrides',
      'defaultCriticalRouteColors', 'canCurrentUserControlTask', 'setEditingPresence',
      'saveTaskState', 'tasksModule'
    ]},
  // La tanda 54. Doce cables y ninguno es un «let» que el módulo reasigne: state y tablero son
  // objetos que se MUTAN, TASK_UPDATED_AT_INDEX es un número fijo y las nueve restantes son
  // funciones. Las dos listas de «de aquí no se arrastra» viajaron dentro.
  {archivo: 'subtareas-pantalla.js', global: 'LRPendientesSubtareasPantalla', carpeta: 'lista-pendientes',
    inyecta: [
      'state', 'tablero', 'TASK_UPDATED_AT_INDEX', 'tasksModule', 'setEditingPresence',
      'canCurrentUserControlTask', 'showLiveActivity', 'saveTaskState', 'nextTaskStamp',
      'taskEditStamp', 'syncBoardTargets', 'ensureSyncBoardForList'
    ]},
  {archivo: 'completadas.js', global: 'LRPendientesCompletadas',
    inyecta: [
      // La tanda 59, el histórico de completadas. Trece, y son pocas para lo que el archivo hace
      // porque el grupo se llevó su propio estado dentro: cierreTarea, closingTaskIds,
      // restoringTaskKeys y las tres constantes de almacenamiento solo las leía él, así que
      // inyectarlas habría sido pasarle lo que ya era suyo. De 17 cables a 13.
      'tablero', 'state', 'taskTimer', 'sincro', 'editingState', 'TASK_UPDATED_AT_INDEX',
      'TASK_MANUAL_ORDER_INDEX', 'refreshPendingSurfaces', 'saveTaskState',
      'setEditingPresence', 'nextTaskStamp',
    ]},
  {archivo: 'tablero-pantalla.js', global: 'LRPendientesTableroPantalla',
    inyecta: [
      // La tanda 56, la última pantalla: cuatro objetos de estado que se mutan, dos constantes de
      // arranque y diez funciones del marco. Ningún «let» que el módulo reasigne: los tres que
      // tenía (lastTasksRenderSignature, tasksRerenderPending, salidaDeFocoLista) viajaron dentro.
      'state', 'tablero', 'taskTimer', 'editingState', 'criticalRoutePalette', 'TASK_COLOR_INDEX',
      'showLiveActivity', 'setEditingPresence', 'saveTaskState', 'canCurrentUserControlTask',
      'updateTaskTimerDom', 'salirSuave', 'renderPresenceFromSync', 'updateLiveActivityNotice',
      'shell', 'header'
    ]},
  {archivo: 'lista.js', global: 'LRPendientesLista',
    inyecta: [
      'taskEditStamp', 'TASK_CATEGORY_INDEX', 'TASK_COLOR_INDEX', 'hasManualOrder',
      'TASK_MANUAL_ORDER_INDEX', 'taskTimer', 'TASK_BACKUP_STORAGE_KEY',
      'tablero', 'mergeCompletedTaskHistory', 'PRESENCE_STORAGE_KEY',
      'prunePresenceMap', 'applyingPresenceSync', 'publishPresenceSync', 'sincro',
      'showLiveActivity', 'flushSharedPendingSave', 'validateSharedPendingState', 'cierreTarea',
      'restoreCompletedTask', 'criticalRoutePalette', 'canCurrentUserControlTask', 'saveTaskState',
      'dialogoListas', 'TASK_UPDATED_AT_INDEX', 'nextTaskStamp', 'criticalRouteColor',
      'createPendingTask'
    ]},
  {archivo: 'asignaciones.js', global: 'LRPendientesAsignaciones',
    inyecta: [
      // La tanda 62: el grupo más barato de la campaña, once cables para once piezas, y no por
      // mérito propio sino por llegar tarde: sus dependencias ya estaban repartidas en siete
      // módulos que existían. pendingSyncSourceId entra como VALOR y aquí es seguro, porque es un
      // const que lista.js calcula una vez; si pasara a ser un «let» reasignado, este módulo
      // compararía contra el valor viejo y tomaría por ajenos sus propios avisos, sin un error.
      'escapeHtml', 'fmtDateTime', 'isSameSuitePerson', 'currentSuiteUserName',
      'showLiveActivity', 'pendingSyncSourceId', 'agenteAvisar', 'textoAvisoAsignacion',
      'createAssignmentNotice', 'publishAssignmentNotification'
    ]},
  {archivo: 'estado.js', global: 'LRPendientesEstado',
    inyecta: [
      // La tanda 64: el guardado y las marcas de edición. Dejó fuera el encendido (loadTaskState)
      // y la fusión (applyTaskSyncPayload) porque juntas costaban 44 cables en vez de 17.
      //
      // La tanda 67 se trajo la fusión, y ya no cuesta 44: cuesta 9. No porque la función haya
      // cambiado, sino porque las tandas 65 y 66 fueron metiendo aquí dentro justo lo que ella
      // necesitaba —el almacén, las claves, ensureTaskIds, saveTaskState—, así que al llegar se
      // encontró media factura pagada. Con ella vinieron refreshTaskStateFromStorage, que no sabe
      // hacer nada sin la fusión, y retirarClavesAntiguas.
      //
      // loadTaskState sigue en el index A PROPÓSITO, y no por lo que cuesta: no es estado, es el
      // encendido de Pendientes. Arranca el tiempo real, la BBDD compartida, la presencia y dos
      // setInterval. Su sitio es un módulo de arranque; traerla aquí le daría a este módulo
      // temporizadores vivos y el orden de arranque de toda la pestaña.
      //
      // tablero, sincro y taskTimer entran como VALOR y aquí es seguro: son const que nadie
      // reasigna, solo se mutan por dentro. Si alguien reemplazara uno entero, este módulo
      // escribiría en el viejo y las tareas dejarían de guardarse sin dar un error.
      'tablero', 'sincro', 'taskTimer', 'taskId', 'taskCreatedAt', 'taskTombstones',
      'saveLocalPendingBackup', 'publishTaskSync',
      'queueSharedPendingSave', 'pendingSubtaskStamp', 'taskDateInputValue', 'localDayKey',
      'COMPLETED_STORAGE_KEY', 'TASK_UPDATED_AT_INDEX', 'TASK_SUBTASKS_INDEX',
      // Los trece de la 67. Salen de otros seis módulos y el index solo los reparte; que estado.js
      // se los pidiera a ellos, como pidió el almacén en la 66, exige antes resolver el orden de
      // carga, porque lista.js depende a su vez de este módulo. readStoredJson NO está aquí: esa
      // la trae el almacén del núcleo, y es lo que la 66 dejó pagado.
      'pendingSyncSourceId', 'mergeTaskTombstones', 'mergePendingTaskLists',
      'mergeCompletedTaskHistory', 'mergeTaskTimerSnapshot', 'hasActiveTaskTimers',
      'ensureTaskTimerInterval', 'stopTaskTimerIntervalIfIdle', 'renderTasksIfActive',
      'retirarCopiaDeSincronizacion', 'completedTaskIdentity', 'LEGACY_COMPLETED_STORAGE_KEYS',
      'TIMER_STORAGE_KEY'
    ]},
];

// Estado que la Suite reescribe desde fuera: si alguna tanda se lo lleva, esas asignaciones dejarían
// de verse desde dentro y el tablero mostraría datos congelados.
const NO_SE_MUDA = ['tasks', 'completedTasks', 'taskTimer', 'state', 'quotes', 'suiteUsers',
  // Los objetos de estado del index. Antes esta lista nombraba sharedPendingAvailable,
  // sharedLiveChannel, sharedLiveReady y sharedLiveSubscribed, que la vigesimoctava tanda metió
  // dentro de «sincro»: desde entonces vigilaba nombres muertos, que es no vigilar nada.
  'sincro', 'tablero'];

// Lo que un módulo necesita YA CARGADO, no al llamarlo.
//
// agente-nucleo.js arma AGENTE_PERFILES al cargar el archivo, y ahí dentro lee
// LRPendientesCatalogo.consultas. En el navegador eso funciona porque su etiqueta <script> va
// después de agente-catalogo.js; aquí hay que darle lo mismo o revienta al requerirlo. Esto no es
// un apaño de la prueba: es la misma dependencia de orden, escrita donde se ve.
require(path.join(raiz, 'src/modules/lista-pendientes/agente-catalogo.js'));

for (const tanda of TANDAS) {
  const carpeta = tanda.carpeta || 'lista-pendientes';
  const ruta = path.join(raiz, 'src/modules', carpeta, tanda.archivo);
  const modulo = fs.readFileSync(ruta, 'utf8');
  const api = require(ruta);
  const exporta = Object.keys(api).filter((n) => n !== 'configurar');

  function desestructurados() {
    // Sin llaves dentro: si no, el match empieza en el primer «const {» del archivo y se traga
    // medio index.html.
    // Acepta la desestructuración con red y sin ella: la forma cambió, lo que dice no.
    const m = html.match(new RegExp(`const \\{([^{}]*)\\} = window\\.${tanda.global}(?: \\|\\| \\{\\})?;`));
    assert.ok(m, `El index.html ya no desestructura window.${tanda.global}`);
    // Sin los comentarios, por lo mismo que abajo: dentro de una desestructuración son legales.
    return m[1].replace(/\/\/[^\r\n]*/g, '').split(',').map((x) => x.trim()).filter(Boolean);
  }

  test(`${tanda.archivo}: todo lo que el index.html pide, el módulo lo exporta`, () => {
    const faltan = desestructurados().filter((n) => !(n in api));
    assert.deepStrictEqual(faltan, [], `El index.html pide nombres que no existen: ${faltan}`);
  });

  test(`${tanda.archivo}: el index.html lo carga antes de usarlo`, () => {
    // La ETIQUETA, no la ruta a secas. Buscar el texto suelto dejaba esta prueba sin dientes en seis
    // de las nueve tandas: los comentarios que explican dónde se fue cada módulo nombran su propia
    // ruta, así que indexOf la encontraba aunque la etiqueta no existiera. Lo cazó una mordida en la
    // vigesimoquinta —quitar la etiqueta y ver que nadie se enteraba—, no una prueba.
    const etiqueta = html.indexOf(`<script src="./src/modules/${carpeta}/${tanda.archivo}`);
    const uso = html.indexOf(`window.${tanda.global}`);
    assert.notStrictEqual(etiqueta, -1, 'Falta la etiqueta <script>: todo sería undefined');
    assert.ok(etiqueta < uso, 'El módulo se usa antes de cargarse');
  });

  test(`${tanda.archivo}: nada quedó declarado dos veces`, () => {
    // Un duplicado no siempre da error de sintaxis, pero deja dos versiones vivas y gana la última.
    // Sería invisible hasta que diverjan.
    const dobles = exporta.filter((n) => new RegExp(`^      (?:const|let|var|function|async function) ${n}\\b`, 'm').test(html));
    assert.deepStrictEqual(dobles, [], `Siguen declarados en el index.html: ${dobles}`);
  });

  test(`${tanda.archivo}: recibe lo que no se pudo llevar`, () => {
    if (!tanda.inyecta.length) {
      assert.ok(!modulo.includes('function configurar'),
        'Este módulo no debería recibir nada: si ahora lo necesita, toca estado y va en otra tanda');
      return;
    }
    assert.strictEqual(typeof api.configurar, 'function', 'El módulo ya no acepta configurar()');
    for (const dep of tanda.inyecta) {
      assert.ok(new RegExp(`window\\.${tanda.global}\\??\\.configurar\\??\\.?\\(\\{[^]*?${dep},`).test(html),
        `El index.html ya no inyecta ${dep}: el módulo trabajaría a ciegas`);
      // Y EL OTRO LADO: que el módulo tenga dónde guardarlo. Esta mitad faltaba, y la encontró una
      // mordida de la tanda 53 que borró un muñón y pasó sin castigo. Sin la declaración, el
      // «dep = deps.dep» de configurar() es una asignación a un nombre que no existe: en modo
      // estricto eso es ReferenceError, y como configurar() se llama al arrancar, mata el <script>
      // del index entero. No es «falla ese módulo»: es la Suite en blanco, como en la tanda 52.
      assert.ok(new RegExp(`^  (?:let|const|var) ${dep}\\b`, 'm').test(modulo),
        `${tanda.archivo} recibe ${dep} y no lo declara: configurar() lanzaría ReferenceError al `
        + 'arrancar y la Suite entera se quedaría en blanco');
    }
  });

  // Esta prueba existe porque faltó: el 17 de diciembre de 2025 la cuarta tanda dejó el sitio
  // caído. La llamada a configurar() pasaba SUBTASK_SYNC_FIELDS y TASK_UPDATED_AT_INDEX, dos
  // «const» declarados MÁS ABAJO en el script. Un «const» no se iza: al evaluar el objeto saltó
  // «Cannot access … before initialization» y el script en línea murió ahí, así que ni siquiera
  // llegó a declararse el arranque. Las funciones sí se izan, por eso catorce de los dieciséis
  // nombres no daban problema y el fallo parecía imposible.
  test(`${tanda.archivo}: lo que recibe ya está declarado cuando se le llama`, () => {
    if (!tanda.inyecta.length) return;
    const lineas = html.split('\n');
    // Acepta la llamada con red y sin ella, por lo mismo.
    const llamada = lineas.findIndex((l) => new RegExp(`window\\.${tanda.global}\\??\\.configurar\\??\\.?\\(\\{`).test(l));
    assert.ok(llamada >= 0, `No encuentro la llamada a configurar de ${tanda.global}`);
    const tarde = [];
    for (const dep of tanda.inyecta) {
      // Las funciones se izan: da igual dónde estén.
      if (new RegExp(`^ {6}(?:async )?function ${dep}\\b`, 'm').test(html)) continue;
      const declara = lineas.findIndex((l) => new RegExp(`^ {6}(?:const|let|var) ${dep}\\b`).test(l));
      if (declara < 0) continue; // viene de otro sitio, no de este script
      if (declara > llamada) tarde.push(`${dep} (línea ${declara + 1}, y se le llama en la ${llamada + 1})`);
    }
    assert.deepStrictEqual(tarde, [],
      `Se le pasan nombres que todavía no existen, y eso mata el script entero: ${tarde.join('; ')}`);
  });

  test(`${tanda.archivo}: la llamada real y esta lista dicen lo mismo`, () => {
    // La prueba de arriba comprueba la lista de «inyecta», no lo que el index pasa de verdad. Y tiene
    // que dar por buenos los nombres que no se declaran en el script —escapeHtml y los suyos viven en
    // el ámbito léxico global que comparten todos los archivos—, así que un nombre inventado se le
    // colaba: añadir una dependencia al configurar() y olvidarse de declararla no lo veía nadie, y eso
    // es un ReferenceError que mata el script entero al cargar.
    //
    // Esto lo ata por el otro lado: lo que la llamada pasa y lo que esta lista dice han de coincidir.
    // Si no coinciden, o falta una declaración o la lista se quedó vieja; las dos cosas hay que verlas.
    //
    // Un módulo que no recibe nada no tiene llamada, y eso está bien.
    if (!tanda.inyecta.length) return;
    // Acepta la llamada con red y sin ella, por lo mismo.
    const m = html.match(new RegExp(`window\\.${tanda.global}\\??\\.configurar\\??\\.?\\(\\{([^]*?)\\}\\);`));
    assert.ok(m, `No encuentro la llamada a configurar de ${tanda.global}`);
    // Los comentarios de dentro de la llamada se quitan antes de partir por comas: si no, el
    // comentario se pega al nombre que va debajo y la guarda dice que las dos listas no casan
    // cuando lo que pasa es que una explica algo. Treinta y un módulos no llevaban ninguno;
    // sincronizacion.js sí, porque siete de sus dependencias piden explicación.
    const pasa = m[1].replace(/^[^\S\r\n]*\/\/.*$/gm, '').split(",")
      .map((x) => x.trim()).filter(Boolean).sort();
    const dice = [...tanda.inyecta].sort();
    assert.deepStrictEqual(pasa, dice,
      `El configurar() de ${tanda.global} y la lista de esta guarda no dicen lo mismo`);
  });

  test(`${tanda.archivo}: no se trajo estado que la Suite reescribe`, () => {
    const mudados = NO_SE_MUDA.filter((n) => {
      if (!new RegExp(`^  (?:const|let|var) ${n} = `, 'm').test(modulo)) return false;
      // Lo declara. Si además lo recibe, es un muñón —de cualquier forma, vacía o con sus campos a
      // cero— y está bien. Si no lo recibe, se trajo el estado que el index reescribe.
      return !new RegExp(`deps\\.${n}\\b`).test(modulo);
    });
    assert.deepStrictEqual(mudados, [], `Estado mudado al módulo: ${mudados}`);
  });

  test(`${tanda.archivo}: sigue el contrato de la casa`, () => {
    assert.ok(modulo.startsWith('(function (root) {'), 'Perdió el envoltorio IIFE');
    assert.ok(modulo.includes("'use strict';"), 'Perdió el use strict');
    assert.ok(modulo.includes('module.exports = api;') && modulo.includes(`root.${tanda.global} = api;`),
      'Perdió la exportación doble: o no lo ve el navegador, o no lo ven las pruebas');
  });
}

test('agente-nucleo.js se carga después de agente-catalogo.js', () => {
  // AGENTE_PERFILES lee LRPendientesCatalogo AL CARGAR, no al llamar. Si alguien sube la etiqueta
  // con las otras cuatro tandas por simetría, el módulo revienta al arrancar y se lleva la página.
  const catalogo = html.indexOf('agente-catalogo.js?v=');
  const nucleo = html.indexOf('agente-nucleo.js?v=');
  assert.ok(catalogo >= 0 && nucleo >= 0, 'Falta alguna de las dos etiquetas <script>');
  assert.ok(catalogo < nucleo,
    'agente-nucleo.js se carga antes que agente-catalogo.js: AGENTE_PERFILES revienta al arrancar');
});

// Lo que el index.html sigue nombrando, lo tiene que recuperar.
//
// Por qué existe, y es una lección cara: la herramienta que decide qué se lleva una tanda mira las
// referencias DENTRO de otras declaraciones. Una llamada suelta de nivel superior —como el
// «alAbrirBaseCompartida(() => agenteResumenDiarioInstalar())» de la sexta tanda— no está dentro de
// ninguna, así que no la ve, y el nombre se va sin que nadie lo recupere. No falla al cargar: falla
// el día que alguien entra y se abre la base compartida, con un ReferenceError y la pantalla en
// blanco. Esto lo ata por el otro lado, que es el que no se puede olvidar.
for (const tanda of TANDAS) {
  test(`${tanda.archivo}: el index recupera todo lo que sigue nombrando`, () => {
    const api = require(path.join(raiz, 'src/modules', tanda.carpeta || 'lista-pendientes', tanda.archivo));
    const exporta = Object.keys(api).filter((n) => n !== 'configurar');
    // Acepta la desestructuración con red y sin ella: la forma cambió, lo que dice no.
    const m = html.match(new RegExp(`const \\{([^{}]*)\\} = window\\.${tanda.global}(?: \\|\\| \\{\\})?;`));
    assert.ok(m, `El index.html ya no desestructura window.${tanda.global}`);
    // Quitando los comentarios: dentro de una desestructuración son JavaScript legal, y la del
    // ACRM lleva dos explicando por qué recupera acrmAvisosInstalar. Sin esto, cada trozo entre
    // comas del comentario entraba como si fuera un nombre. Sin «$»: este archivo es CRLF.
    const recupera = new Set(m[1].replace(/\/\/[^\r\n]*/g, '').split(',')
      .map((x) => x.trim()).filter(Boolean));
    // El index sin el bloque de la desestructuración, que si no se cuenta a sí mismo.
    const resto = html.replace(m[0], '');
    // Dos formas de nombrarlo, y la segunda costó un susto de verdad. La primera es una llamada:
    // «agendaHora(x)». La segunda es pasárselo a OTRO módulo como propiedad abreviada, que es lo que
    // hace el index en los configurar() de sus vecinos: el nombre solo, en su línea, con una coma.
    //
    // Al sacar la agenda, agentes-pantalla seguía recibiendo agendaTexto y agendaBadgeVeredicto, que
    // acababan de mudarse al módulo nuevo, y esto no lo vio porque solo buscaba llamadas. Un módulo al
    // que le llega «undefined» no se queja al cargar: se queja el día que dibuja.
    // Y una TERCERA forma, que es la que se coló al sacar automation: no nombrarlo con paréntesis.
    // Un objeto, un array o un Set que el index usa por su propiedad, o se lo pasa a una función, no
    // lleva «(» detrás, así que las dos de arriba no lo ven. automationRerun es justo eso: el index
    // hace Object.assign(automationRerun, ...) y lee automationRerun.message. Quitarle la línea de la
    // desestructuración pasaba la guarda sin una queja, y es un ReferenceError en cuanto se usa.
    //
    // Esta forma ya no es rara: clientesAbiertas (un Set), automationLoad y automationRerun viajan a
    // su módulo y el index los recupera porque los MUTA. Son el patrón, no la excepción.
    //
    // Se mira sobre el texto sin comentarios, para que nombrarlo en una explicación no cuente como uso:
    // hay un «(ver gastoPatch)» y un «en SUBTASK_GAUGE_LENGTH, en el guion» que si no, se cuelan.
    //
    // Y ojo con el «$»: este archivo es CRLF. «.» no cruza el «\r» y «$» no casa detrás de él, así que
    // un /\/\/.*$/ NO quita nada. Es el mismo tropiezo que se comió dos comentarios de cola en
    // agrupar-estado.cjs y que cortó los cuerpos por su primera línea en el comparador. Tercera vez.
    const sinComentarios = resto.replace(/\/\*[^]*?\*\//g, '').replace(/\/\/[^\r\n]*/g, '');
    const llamada = (n) => new RegExp("(?<![\\w.$])" + n + "\\s*\\(").test(sinComentarios);
    const pasadoAOtro = (n) => new RegExp("^\\s*" + n + ",\\s*$", "m").test(sinComentarios);
    const propiedad = (n) => new RegExp("(?<![\\w.$])" + n + "\\.\\w").test(sinComentarios);
    const argumento = (n) => new RegExp("(?<![\\w.$])" + n + "\\s*[,)\\]]").test(sinComentarios);
    const huerfanos = exporta.filter((n) => !recupera.has(n)
      && (llamada(n) || pasadoAOtro(n) || propiedad(n) || argumento(n)));
    assert.deepStrictEqual(huerfanos, [],
      `El index.html llama a estos y no los recupera de ${tanda.global}, así que son ReferenceError en cuanto se usen: ${huerfanos.join(', ')}`);
  });
}

test('ningún módulo extraído pinta donde el espacio en blanco se ve', () => {
  // sacar-modulo.cjs re-sangra los cuerpos cuatro columnas a la izquierda, y dentro de una plantilla
  // eso cambia el HTML que sale: al sacar automation, automationSectionHtml pasó de 17.008 a 15.792
  // caracteres. Comprobado carácter a carácter: los 1.216 de diferencia son 1.216 espacios y nada más.
  // Mismo DOM —207 elementos—, mismas clases, mismo texto. El navegador colapsa ese espacio.
  //
  // Pasa en TODAS las extracciones desde la primera, no solo en esta, y no se había visto porque el
  // comparador de cuerpos recorta cada línea antes de comparar, que es justo lo que lo esconde.
  //
  // Es inocuo mientras nadie pinte dentro de algo donde el espacio SÍ se ve. Ahí dejaría de serlo, y
  // en silencio: el texto saldría con sangría de más o de menos. Esto lo ata.
  const culpables = [];
  for (const tanda of TANDAS) {
    const ruta = path.join(__dirname, '..', 'src', 'modules', tanda.carpeta || 'lista-pendientes',
      tanda.archivo);
    if (!fs.existsSync(ruta)) continue;
    const texto = fs.readFileSync(ruta, 'utf8');
    // No basta con que haya un <textarea> o un <pre>: hoy hay treinta y pico y ninguno sufre, porque
    // TODOS llevan su contenido en la MISMA línea que las etiquetas —«<textarea ...>${escapeHtml(x)}«/
    // textarea>»— y la re-sangría solo mueve el espacio que hay al principio de una línea.
    //
    // Lo que haría daño es abrir la etiqueta y poner el contenido en la línea siguiente: ahí la sangría
    // entra dentro del valor, y un textarea sale con espacios de más que el usuario ve y guarda.
    for (const etiqueta of [/<pre[^>]*>[^\S\r\n]*\r?\n/, /<textarea[^>]*>[^\S\r\n]*\r?\n/]) {
      if (etiqueta.test(texto)) culpables.push(`${tanda.archivo} (${etiqueta})`);
    }
  }
  assert.deepStrictEqual(culpables, [],
    'Un módulo extraído pinta dentro de algo donde el espacio en blanco se ve, y la re-sangría de '
    + 'sacar-modulo.cjs se lo mete dentro del valor. Pon el contenido en la misma línea que las '
    + 'etiquetas, como los otros treinta: ' + culpables.join(', '));
});

test('ningún módulo se quedó con el marcador de la herramienta', () => {
  // sacar-modulo.cjs escribe «RELLENA AQUÍ» dentro del IIFE para que nadie publique un módulo sin
  // explicar qué es ni dónde se cortó. Se quita al escribir la cabecera de verdad, pero hasta hoy
  // nada lo vigilaba: en la vigesimonovena tanda sobrevivió a la extracción y lo pilló de rebote el
  // comparador de piezas, no una prueba.
  const culpables = [];
  for (const tanda of TANDAS) {
    const ruta = path.join(__dirname, '..', 'src', 'modules', tanda.carpeta || 'lista-pendientes',
      tanda.archivo);
    if (!fs.existsSync(ruta)) continue;
    if (/RELLENA AQU/.test(fs.readFileSync(ruta, 'utf8'))) culpables.push(tanda.archivo);
  }
  assert.deepStrictEqual(culpables, [],
    'Un módulo salió con el marcador de sacar-modulo.cjs dentro. Escribe la cabecera de verdad '
    + '(qué es el módulo, qué no se trajo y por qué, qué espera encontrar ya cargado) y quita el '
    + 'marcador: ' + culpables.join(', '));
});

for (const tanda of TANDAS) {
  if (!tanda.inyecta.length) continue;
  const carpeta = tanda.carpeta || 'lista-pendientes';
  const modulo = fs.readFileSync(path.join(raiz, 'src', 'modules', carpeta, tanda.archivo), 'utf8');

  test(`${tanda.archivo}: configurar() acepta todo lo que el index le pasa`, () => {
    // El index puede pasar un nombre que configurar() no recoge, y no falla nada: el módulo se queda
    // con el muñón —un objeto vacío, una función que no hace nada— y enseña vacío para siempre. La
    // guarda de arriba compara la llamada con la lista de «inyecta»; esta compara la lista con lo que
    // el módulo recoge de verdad.
    const faltan = tanda.inyecta.filter(
      (n) => !new RegExp(`if \\(deps\\.${n}(?: !== undefined)?\\)`).test(modulo));
    assert.deepStrictEqual(faltan, [],
      `${tanda.archivo} no recoge en configurar() lo que el index le pasa: ${faltan}`);
  });
}

for (const tanda of TANDAS) {
  const carpeta = tanda.carpeta || 'lista-pendientes';
  const modulo = fs.readFileSync(path.join(raiz, 'src', 'modules', carpeta, tanda.archivo), 'utf8');

  test(`${tanda.archivo}: ninguna declaración quedó en los dos archivos a la vez`, () => {
    // Si el index declara un nombre que el módulo también declara, cada lado trabaja con su propia
    // copia y no falla nada: crear una lista en una pantalla no aparecería en la otra. Lo encontró
    // una mordida que se escapaba, no una prueba. Los muñones no cuentan: el módulo los declara a
    // propósito para recibir los del index.
    const recibe = new Set([...modulo.matchAll(/if \(deps\.(\w+)(?: !== undefined)?\)/g)].map((x) => x[1]));
    const suyas = new Set();
    for (const m of modulo.matchAll(/^  (?:const|let|var) (\w+) =/gm)) suyas.add(m[1]);
    for (const m of modulo.matchAll(/^  (?:async )?function (\w+)\(/gm)) suyas.add(m[1]);
    const dobles = [...suyas].filter((n) => !recibe.has(n)
      && new RegExp(`^ {6}(?:const|let|var|(?:async )?function) ${n}\\b`, 'm').test(html));
    assert.deepStrictEqual(dobles, [],
      `${tanda.archivo} declara esto y el index también: cada lado usaría su copia y nadie se entera`);
  });

  test(`${tanda.archivo}: no exporta ningún «let» que él mismo reasigna`, () => {
    // Exportar un «let» reasignable es el corte 3 de cerrar-grupo.cjs visto desde dentro: el index
    // hace «const {x} = window.LRModulo», que es una FOTO del valor de ese momento. El módulo
    // reasigna su «let» y el index sigue mirando el valor de arranque. No falla nada: enseña viejo.
    //
    // Los muñones de configurar() no cuentan: se reasignan una vez al arrancar y nadie los exporta.
    const api = modulo.match(/const api = \{([^]*?)\};/);
    if (!api) return;
    const exporta = new Set(api[1].split(',').map((s) => s.trim()).filter(Boolean));
    const malos = [];
    for (const m of modulo.matchAll(/^  let (\w+)\b/gm)) {
      const n = m[1];
      if (!exporta.has(n)) continue;
      // ¿Lo reasigna el propio módulo fuera de configurar()? Una asignación a secas, no «.campo =».
      const reasigna = new RegExp(`^(?!    if \\(deps\\.)\\s*${n} = `, 'm').test(modulo);
      if (reasigna) malos.push(n);
    }
    assert.deepStrictEqual(malos, [],
      `${tanda.archivo} exporta un «let» que reasigna: el index se queda con una foto del valor de `
      + `arranque y no se entera de nada. Quítalo del api o guárdalo en un objeto: ${malos}`);
  });
}
