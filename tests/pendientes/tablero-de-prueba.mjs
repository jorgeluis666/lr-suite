// El tablero de Pendientes, para las pruebas que montan funciones en una caja.
//
// En el index.html las tareas abiertas y las cerradas viven en un objeto, «tablero», y el código
// movido las lee como tablero.tareas y tablero.completadas. Estas pruebas llevaban años dándole al
// contexto «tasks» y «completedTasks» sueltos, y describen cada caso mejor así: «tasks» es lo que
// se lee en la hoja y en el resto del proyecto.
//
// Esto no es un parche para que pasen: hace que «tablero» sea un **alias vivo** del mismo
// almacenamiento, que es exactamente la relación que hay en producción —tablero.tareas ES la lista
// de tareas, no una copia—. Una escritura por cualquiera de los dos nombres la ve el otro, también
// cuando se reasigna el array entero, que es justo el fallo que el objeto vino a evitar.
//
//   vm.createContext(contexto);
//   ponerTablero(contexto);      // <- después de createContext, no antes
export function ponerTablero(contexto) {
  contexto.tablero = {
    get tareas() { return contexto.tasks; },
    set tareas(v) { contexto.tasks = v; },
    get completadas() { return contexto.completedTasks; },
    set completadas(v) { contexto.completedTasks = v; },
  };
  return contexto;
}
