// El mes que se le pide al marcador, en hora de Lima.
//
// public.lr_acrm_marcador recorta el mes con date_trunc sobre p_mes y arma el rango
// «AT TIME ZONE 'America/Lima'». Quien le pasa un mes tiene que calcularlo en esa misma zona:
// Lima va cinco horas por detrás de UTC, así que durante las cinco primeras horas UTC del día 1
// un servidor en UTC pide el mes nuevo mientras en Lima todavía corre el anterior, y el marcador
// devuelve ceros. Pasó de verdad: el CI del 1 de enero de 2027 corrió a las 00:01 UTC y se
// cayeron embudo.mjs y no-interesado.mjs.
//
// Es la misma receta que la función «lima» de src/modules/prospeccion/acrm-panel.js, que es la que
// usa el panel que ve el cliente. Si la zona cambia, tiene que cambiar en los dos sitios.
export const mesDeLima = (fecha) =>
 new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Lima',year:'numeric',month:'2-digit'}).format(fecha)+'-01';
