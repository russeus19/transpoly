import { ECONOMIA, OPERACION, DEMANDA } from '../config/economia.js';
import { useState } from 'react';
import { mapaEstaciones, presupuestoBorrador, minutosBorrador, tramosBorrador, COLORES_LINEA } from '../sim/red.js';
import { eur, num, signo, fechaTxt } from '../juego/partida.js';
import { METRICAS } from '../juego/geojson.js';

function Cabecera({ titulo, onCerrar }) {
  return (
    <div className="sh"><h2>{titulo}</h2><button className="x" onClick={onCerrar} aria-label="Cerrar">×</button></div>
  );
}
const Stat = ({ t, v, cls = '' }) => <div className="stat"><small>{t}</small><b className={`num ${cls}`}>{v}</b></div>;
const tono = (v) => (v >= 0 ? 'pos' : 'neg');

// Velocidad máxima de la vía de un tramo y a qué va el tren.
function velTxt(t) {
  if (!t.existente) return `vía nueva ${OPERACION.velMaxKmh} km/h`;
  if (!t.vVia) return `sin dato (se suponen ${OPERACION.velViaSinDatoKmh} km/h)`;
  const [a, b] = t.vVia.map(Math.round);
  const rango = a === b ? `${a}` : `${a}–${b}`;
  return `vía ${rango} km/h${b > OPERACION.velTrenKmh ? ` · tren ${OPERACION.velTrenKmh}` : ''}`;
}

function ListaTramos({ tramos, nombre }) {
  if (!tramos.length) return null;
  return (
    <details className="tramos">
      <summary>Tramos y velocidades</summary>
      {tramos.map((t, k) => (
        <div key={k}>
          <b>{nombre(k)} → {nombre(k + 1)}</b>
          <span>{t.km.toFixed(1)} km · {velTxt(t)} · {Math.round(t.min)} min</span>
        </div>
      ))}
      <p className="note">Velocidad máxima según OpenStreetMap; el tiempo incluye acelerar y frenar.</p>
    </details>
  );
}

export function PanelVia({ S, obra, g, edif, cruces, modo, onModo, viaSel, usadaPor, onDemoler, onTipo, onDeshacer, onCerrar, onConstruir }) {
  const n = obra.puntos.length;
  const coste = g.km * ECONOMIA.via[obra.tipo].eurKm;
  const aNivel = obra.tipo === 'superficie' ? cruces.filter((c) => c.aNivel).length : 0;
  const choca = obra.tipo !== 'tunel' && edif && edif.n > 0;
  const comprobando = obra.tipo !== 'tunel' && edif && edif.comprobando;
  const falta = coste > S.dinero;
  const ini = obra.puntos[0], fin = obra.puntos[n - 1];
  const extremo = (p) => (!p ? '' : p.eng ? (p.eng.nodo != null ? `en ${S.red.estaciones.find((e) => e.id === p.eng.nodo)?.desvio ? 'un desvío' : S.red.estaciones.find((e) => e.id === p.eng.nodo)?.nombre}` : 'en plena vía (desvío nuevo)') : 'final de vía');
  const viaInfo = viaSel != null ? S.red.vias.find((v) => v.id === viaSel) : null;
  return (
    <>
      <Cabecera titulo="Vía" onCerrar={onCerrar} />
      <div className="seg" role="group" aria-label="Herramienta">
        <button className={modo === 'construir' ? 'on' : ''} onClick={() => onModo('construir')}>Construir<small>toca punto a punto</small></button>
        <button className={modo === 'demoler' ? 'on' : ''} onClick={() => onModo('demoler')}>Demoler<small>toca una vía tuya</small></button>
      </div>
      {modo === 'demoler' ? (
        <>
          <p className="hint">{viaInfo ? `Vía de ${viaInfo.km.toFixed(1)} km (${ECONOMIA.via[viaInfo.tipo]?.nombre.toLowerCase() || viaInfo.tipo}).` : 'Toca una vía tuya para demolerla. Solo se puede si ninguna línea pasa por ella; no se recupera el dinero.'}</p>
          {viaInfo && usadaPor.length > 0 && <p className="warn">No se puede: la usa{usadaPor.length > 1 ? 'n' : ''} {usadaPor.map((l) => l.nombre).join(', ')}.</p>}
          {viaInfo && <div className="acts"><button className="btn pri" disabled={usadaPor.length > 0} onClick={onDemoler}>Demoler</button></div>}
        </>
      ) : (
        <>
          <p className="hint">{n === 0
            ? 'Toca donde empieza la vía: en el campo, en una estación o sobre una vía tuya (ahí se hace el desvío). Luego toca punto a punto por dónde pasa.'
            : 'Sigue tocando por dónde pasa. Arrastra los puntos para ajustarla; mantén pulsado uno para quitarlo. Acaba sobre una vía o estación para unirla.'}</p>
          <div className="seg" role="group" aria-label="Tipo de vía">
            {Object.entries(ECONOMIA.via).filter(([, v]) => !v.soloAuto).map(([k, v]) => (
              <button key={k} className={obra.tipo === k ? 'on' : ''} onClick={() => onTipo(k)}>{v.nombre}<small>{eur(v.eurKm)}/km</small></button>
            ))}
          </div>
          {n > 0 && (
            <div className="rows">
              <div><span>Empieza · acaba</span><span>{extremo(ini)} · {n > 1 ? extremo(fin) : '…'}</span></div>
              <div><span>Longitud</span><span>{g.km.toFixed(2)} km</span></div>
              {Number.isFinite(g.radioMinM) && <div><span>Curva más cerrada</span><span>radio {Math.round(g.radioMinM)} m</span></div>}
              <div className="tot"><span>Coste</span><span className={falta ? 'neg' : ''}>{eur(coste)}</span></div>
            </div>
          )}
          {comprobando && <p className="hint">Comprobando edificios…</p>}
          {choca && <p className="warn">Atraviesa {edif.n} edificio{edif.n === 1 ? '' : 's'} (en rojo oscuro). Hazla en túnel o cambia el trazado.</p>}
          {aNivel > 0 && <p className="warn">Cruza {aNivel} vía{aNivel === 1 ? '' : 's'} a nivel. Hazla en viaducto o túnel, o acábala sobre esa vía para unirlas.</p>}
          {edif && edif.error && <p className="note">No se ha podido comprobar si hay edificios.</p>}
          {falta && <p className="warn">No tienes dinero suficiente ({eur(S.dinero)}).</p>}
          <div className="acts">
            <button className="btn" onClick={onDeshacer} disabled={!n}>Deshacer</button>
            <button className="btn" onClick={onCerrar}>Cerrar</button>
            <button className="btn pri" onClick={onConstruir} disabled={n < 2 || falta || choca || comprobando || aNivel > 0}>Construir</button>
          </div>
        </>
      )}
    </>
  );
}

export function PanelLinea({ S, borrador, prevision, estado, onTunel, onSubterranea, onTipo, onDeshacer, onQuitar, onInvertir, onCerrar, onConstruir }) {
  const editada = borrador.editando != null ? S.red.lineas.find((l) => l.id === borrador.editando) : null;
  const p = presupuestoBorrador(S.red, borrador);
  const est = mapaEstaciones(S.red);
  const falta = p.total > S.dinero;
  const pendientes = (borrador.pendientes || []).length;
  const radios = (borrador.tramos || []).map((t) => (t && Number.isFinite(t.radioMinM) ? t.radioMinM : Infinity));
  const radioMin = Math.min(Infinity, ...radios);
  const nombrePunto = (pt) => (pt.id != null ? est.get(pt.id).nombre : pt.nombre);
  const tramoTxt = (i) => `${nombrePunto(borrador.puntos[i])} → ${nombrePunto(borrador.puntos[i + 1])}`;
  const extraTunel = (i) => borrador.tramos[i].km * (ECONOMIA.via.tunel.eurKm - ECONOMIA.via[borrador.tipoVia].eurKm);
  const enTunel = (borrador.tramos || []).map((t, i) => (t && t.tunel && !t.existente ? i : -1)).filter((i) => i >= 0);
  const subterraneas = borrador.puntos.map((pt, i) => (pt.subterranea && pt.id == null && !pt.real ? i : -1)).filter((i) => i >= 0);
  const esD = (pt) => !!(pt && (pt.desvio || (pt.id != null && est.get(pt.id).desvio)));
  const extremoDesvio = borrador.puntos.length > 1 && (esD(borrador.puntos[0]) || esD(borrador.puntos[borrador.puntos.length - 1]));
  const bloqueado = extremoDesvio || estado.choques.length > 0 || estado.comprobando.length > 0 ||
    estado.puntosChoque.length > 0 || estado.puntosComprobando.length > 0;
  const sinComprobar = estado.sinComprobar.length + estado.puntosSinComprobar.length;
  const res = prevision ? prevision.ingresos - prevision.costes : 0;
  return (
    <>
      <Cabecera titulo={editada ? `Modificar ${editada.nombre}` : 'Nueva línea'} onCerrar={onCerrar} />
      <p className="hint">{editada
        ? 'Toca el mapa para alargar la línea por el final; «Invertir» para alargarla por el principio. Quita paradas con ×. Arrastra el punto blanco de un tramo nuevo para curvarlo.'
        : borrador.puntos.length
        ? 'Toca para añadir paradas. Arrastra el punto blanco de un tramo nuevo para curvarlo; mantén pulsado un punto para quitarlo. Para salirte de una vía que ya existe, agarra el trazado rojo continuo donde quieras separarte y tira. Junto a la vía real, la línea va por ella y sale mucho más barata.'
        : 'Toca el mapa o una estación real (círculos marrones) para empezar. Mira la demanda para decidir por dónde pasar.'}</p>
      {borrador.puntos.length > 0 && (
        <div className="stops">{borrador.puntos.map((pt, i) => (
          <span key={i} className={pt.id == null ? 'n' : ''}>{esD(pt) ? '↳ Desvío' : `${i + 1}. ${pt.id != null ? est.get(pt.id).nombre : pt.nombre}`}
            {borrador.puntos.length > 2 && <button className="mini" onClick={() => onQuitar(i)} aria-label="Quitar parada">×</button>}</span>
        ))}
        {borrador.puntos.length > 1 && <button className="mini inv" onClick={onInvertir} disabled={estado.comprobando.length > 0 || estado.puntosComprobando.length > 0}>⇄ Invertir</button>}</div>
      )}
      <div className="seg" role="group" aria-label="Tipo de vía">
        {Object.entries(ECONOMIA.via).filter(([, v]) => !v.soloAuto).map(([k, v]) => (
          <button key={k} className={borrador.tipoVia === k ? 'on' : ''} onClick={() => onTipo(k)}>{v.nombre}<small>{eur(v.eurKm)}/km</small></button>
        ))}
      </div>
      <div className="rows">
        <div><span>Longitud · tiempo de viaje</span><span>{p.km.toFixed(1)} km · {Math.round(minutosBorrador(S.red, borrador))} min</span></div>
        <div><span>Estaciones (nuevas {p.nuevas}{p.subterraneas ? `, ${p.subterraneas} subterráneas` : ''} · reales {p.reales})</span><span>{eur(p.costeEst)}</span></div>
        <div><span>Vía (nueva {p.kmNuevos.toFixed(1)} km · existente {p.kmExistentes.toFixed(1)} km{p.kmCompartidos > 0.05 ? ` · ya tuya ${p.kmCompartidos.toFixed(1)} km` : ''})</span><span>{eur(p.costeVias)}</span></div>
        {(p.kmTunel > 0.05 || p.kmViaducto > 0.05) && <div><span>Superficie · túnel · viaducto</span><span>{(p.km - p.kmTunel - p.kmViaducto).toFixed(1)} · {p.kmTunel.toFixed(1)} · {p.kmViaducto.toFixed(1)} km</span></div>}
        {!editada && <div><span>Trenes ({OPERACION.trenesIniciales})</span><span>{eur(p.costeTrenes)}</span></div>}
        {Number.isFinite(radioMin) && <div><span>Curva más cerrada</span><span>radio {Math.round(radioMin)} m</span></div>}
        <div className="tot"><span>Total</span><span className={falta ? 'neg' : ''}>{eur(p.total)}</span></div>
      </div>
      <ListaTramos tramos={tramosBorrador(S.red, borrador)} nombre={(k) => nombrePunto(borrador.puntos[k])} />
      {prevision && (
        <>
          <div className="grid">
            <Stat t="Viajeros/día" v={signo(prevision.viajeros, num)} />
            <Stat t="Resultado/día" v={signo(res)} cls={tono(res)} />
            <Stat t="Ingresos/día" v={signo(prevision.ingresos)} />
            <Stat t="Costes/día" v={signo(prevision.costes)} />
          </div>
          {!editada && prevision.perdidos > 500 && <p className="warn">Con {OPERACION.trenesIniciales} trenes se quedarán en el andén unos {num(prevision.perdidos)} viajeros al día. Podrás añadir trenes después.</p>}
        </>
      )}
      {(estado.comprobando.length > 0 || estado.puntosComprobando.length > 0) && <p className="hint">Comprobando si hay edificios en el trazado y las estaciones…</p>}
      {estado.puntosChoque.map((i) => (
        <div className="choque" key={`e${i}`}>
          <p className="warn">La estación {borrador.puntos[i].nombre} queda sobre {borrador.puntos[i].edificios} edificio{borrador.puntos[i].edificios === 1 ? '' : 's'}.</p>
          <button className="btn" onClick={() => onSubterranea(i)}>Hacerla subterránea (+{eur(ECONOMIA.estacionSubterranea - ECONOMIA.estacion)})</button>
        </div>
      ))}
      {estado.choques.map((i) => (
        <div className="choque" key={i}>
          <p className="warn">{tramoTxt(i)} atraviesa {borrador.tramos[i].edificios} edificio{borrador.tramos[i].edificios === 1 ? '' : 's'}. No se puede construir en {ECONOMIA.via[borrador.tipoVia].nombre.toLowerCase()}.</p>
          <button className="btn" onClick={() => onTunel(i)}>Hacerlo en túnel (+{eur(extraTunel(i))})</button>
        </div>
      ))}
      {enTunel.length > 0 && (
        <div className="stops">{enTunel.map((i) => (
          <span key={i}>{tramoTxt(i)} en túnel <button className="mini" onClick={() => onTunel(i)} aria-label="Quitar túnel">×</button></span>
        ))}</div>
      )}
      {subterraneas.length > 0 && (
        <div className="stops">{subterraneas.map((i) => (
          <span key={i}>{borrador.puntos[i].nombre} subterránea <button className="mini" onClick={() => onSubterranea(i)} aria-label="Quitar subterránea">×</button></span>
        ))}</div>
      )}
      {sinComprobar > 0 && <p className="note">No se ha podido comprobar si hay edificios en {sinComprobar} tramo{sinComprobar === 1 ? '' : 's'} o estación{sinComprobar === 1 ? '' : 'es'}.</p>}
      {extremoDesvio && <p className="warn">La línea tiene que empezar y acabar en una estación, no en un desvío.</p>}
      {falta && <p className="warn">No tienes dinero suficiente ({eur(S.dinero)}).</p>}
      <div className="acts">
        <button className="btn" onClick={onDeshacer} disabled={!borrador.puntos.length && !pendientes}>Deshacer</button>
        <button className="btn" onClick={onCerrar}>Cancelar</button>
        <button className="btn pri" onClick={onConstruir} disabled={borrador.puntos.length < 2 || falta || bloqueado}>{editada ? 'Guardar' : 'Construir'}</button>
      </div>
    </>
  );
}

export function PanelLineas({ S, asig, costes, infos, onTrenes, onNueva, onTrazado, onCambiar, onCerrarLinea, onCerrar }) {
  const [abierta, setAbierta] = useState(null);
  const [confirmar, setConfirmar] = useState(null);
  if (!S.red.lineas.length) {
    return (
      <>
        <Cabecera titulo="Líneas" onCerrar={onCerrar} />
        <p className="hint">Aún no hay líneas. Empieza uniendo zonas con mucha demanda entre sí.</p>
        <div className="acts"><button className="btn pri" onClick={onNueva}>Nueva línea</button></div>
      </>
    );
  }
  const est = mapaEstaciones(S.red);
  return (
    <>
      <Cabecera titulo="Líneas" onCerrar={onCerrar} />
      {S.red.lineas.map((l, L) => {
        const r = asig.lineas[l.id] || { viajeros: 0, ingresos: 0, perdidos: 0, ocupacionMax: 0 };
        const c = costes.porLinea[l.id] || 0;
        const res = r.ingresos - c;
        const inf = infos[L];
        const occColor = r.ocupacionMax > 1 ? '#c0271b' : r.ocupacionMax > 0.8 ? '#f2b800' : '#137a3a';
        return (
          <div className="card" key={l.id}>
            <div className="lh">
              <span className="badge" style={{ background: l.color }}>{l.nombre}</span>
              <p>{est.get(l.paradas[0]).nombre} – {est.get(l.paradas[l.paradas.length - 1]).nombre}<br />
                {l.paradas.length} estaciones · {inf.kmTotal.toFixed(1)} km · {Math.round(inf.minIda)} min</p>
            </div>
            <div className="grid">
              <Stat t="Viajeros/día" v={num(r.viajeros)} />
              <Stat t="Resultado/día" v={signo(res)} cls={tono(res)} />
              <Stat t="Ingresos/día" v={eur(r.ingresos)} />
              <Stat t="Operación/día" v={eur(c)} />
            </div>
            <ListaTramos tramos={inf.tramos} nombre={(k) => est.get(l.paradas[k]).nombre} />
            {inf.sinRuta && <p className="warn">No hay vía que una todas sus paradas: la línea no circula.</p>}
            <small className="hint">Ocupación en hora punta: {Math.round(r.ocupacionMax * 100)} %</small>
            <div className="meter"><i style={{ width: `${Math.min(1, r.ocupacionMax) * 100}%`, background: occColor }} /></div>
            {r.perdidos > 300 && <p className="warn">{num(r.perdidos)} viajeros/día no caben en los trenes.</p>}
            <div className="fleet">
              <button onClick={() => onTrenes(l.id, -1)} disabled={!l.trenes} aria-label="Quitar tren">−</button>
              <b className="num">{l.trenes}</b>
              <button onClick={() => onTrenes(l.id, 1)} disabled={S.dinero < ECONOMIA.tren} aria-label="Añadir tren">+</button>
              <small>trenes · cada {Number.isFinite(inf.intervalo) ? `${Math.round(inf.intervalo)} min` : '—'}<br />
                +{eur(ECONOMIA.tren)} / −{eur(ECONOMIA.tren * ECONOMIA.ventaTrenFactor)}</small>
            </div>
            {abierta !== l.id
              ? <div className="acts"><button className="btn" onClick={() => { setAbierta(l.id); setConfirmar(null); }}>Editar</button></div>
              : (
                <div className="editar">
                  <input value={l.nombre} maxLength={14} aria-label="Nombre de la línea" onChange={(e) => onCambiar(l.id, { nombre: e.target.value })} />
                  <div className="colores">{COLORES_LINEA.map((c) => (
                    <button key={c} className={c === l.color ? 'on' : ''} style={{ background: c }} onClick={() => onCambiar(l.id, { color: c })} aria-label={`Color ${c}`} />
                  ))}</div>
                  {confirmar === l.id
                    ? <p className="warn">Se venden {l.trenes} trenes por {eur(l.trenes * ECONOMIA.tren * ECONOMIA.ventaTrenFactor)} y se desmantelan las vías y estaciones que solo usa esta línea, sin reembolso.</p>
                    : null}
                  <div className="acts">
                    <button className="btn" onClick={() => setAbierta(null)}>Listo</button>
                    {confirmar === l.id
                      ? <button className="btn danger" onClick={() => { onCerrarLinea(l.id); setAbierta(null); setConfirmar(null); }}>Sí, cerrar</button>
                      : <button className="btn" onClick={() => setConfirmar(l.id)}>Cerrar línea</button>}
                    <button className="btn pri" onClick={() => onTrazado(l.id)}>Modificar trazado</button>
                  </div>
                </div>
              )}
          </div>
        );
      })}
      <p className="note">Cifras de un día laborable. Sábados ×{DEMANDA.factorDia[6]}, domingos ×{DEMANDA.factorDia[0]}.</p>
    </>
  );
}

const NOMBRES_MODO = { coche: 'Coche', bus: 'Bus', metro: 'Metro', tren: 'Tren', pie: 'A pie/bici' };
const COLORES_MODO = { coche: '#e34a33', bus: '#2b8cbe', metro: '#7b3f98', tren: '#31a354', pie: '#b8b2a7' };

function BarraModal({ reparto }) {
  if (!reparto) return null;
  const modos = Object.keys(NOMBRES_MODO);
  return (
    <>
      <div className="modal">{modos.map((m) => <i key={m} style={{ width: `${reparto[m] * 100}%`, background: COLORES_MODO[m] }} />)}</div>
      <div className="modal-ley">{modos.map((m) => (
        <span key={m}><b style={{ background: COLORES_MODO[m] }} />{NOMBRES_MODO[m]} {Math.round(reparto[m] * 100)} %</span>
      ))}</div>
    </>
  );
}

const fmtLey = (v, unidad) => (unidad === '%' ? `${Math.round(v)} %` : v >= 10000 ? `${Math.round(v / 1000)} mil` : num(v));

export function PanelDemanda({ prep, asig, metrica, onMetrica, leyenda, zonaSel, onCerrarZona, onCerrar }) {
  const def = METRICAS[metrica];
  const z = zonaSel != null ? prep.zonas[zonaSel] : null;
  const pobTotal = prep.zonas.reduce((s, x) => s + (x.pob || 0), 0);
  return (
    <>
      <Cabecera titulo="Demanda" onCerrar={onCerrar} />
      <div className="chips" role="group" aria-label="Capa">
        {Object.entries(METRICAS).map(([k, m]) => (
          <button key={k} className={metrica === k ? 'on' : ''} onClick={() => onMetrica(k)}>{m.nombre}</button>
        ))}
      </div>
      <p className="hint" style={{ margin: '6px 0 4px' }}>{def.titulo}</p>
      <div className="leyenda">{leyenda.map((l, i) => (
        <span key={i}><b style={{ background: l.color }} />{fmtLey(l.hasta, def.unidad)}</span>
      ))}</div>
      {z ? (
        <div className="card ficha">
          <div className="sh"><h3>{z.nombre}</h3><button className="x" onClick={onCerrarZona} aria-label="Cerrar ficha">×</button></div>
          <p className="hint" style={{ margin: 0 }}>{z.tipo === 'barrio' ? `Barrio de ${z.distrito}` : 'Municipio'}</p>
          <div className="grid">
            <Stat t="Población" v={num(z.pob || 0)} />
            <Stat t="Densidad" v={`${num((z.pob || 0) / Math.max(z.area, 0.01))} hab/km²`} />
            <Stat t="Viajes que salen/día" v={num(z.generados)} />
            <Stat t="Cerca de tus estaciones" v={`${Math.round(Math.min(1, asig.captacion[zonaSel] || 0) * 100)} %`} />
          </div>
          <p className="hint" style={{ margin: '4px 0' }}>Cómo se mueven hoy (EDM2018)</p>
          <BarraModal reparto={z.reparto} />
          <p className="hint" style={{ margin: '10px 0 0' }}>Adónde van (viajes/día)</p>
          <ul className="flows">{(prep.porOrigen[zonaSel] || []).slice(0, 5).map((p, i) => (
            <li key={i}><span>{prep.zonas[p.d].nombre}</span><span className="num">{num(p.dia)}</span></li>
          ))}</ul>
        </div>
      ) : (
        <>
          <div className="grid">
            <Stat t="Población" v={num(pobTotal)} />
            <Stat t="Viajes entre zonas/día" v={num(prep.viajesDia)} />
          </div>
          {prep.repartoRegional && <><p className="hint" style={{ margin: '4px 0' }}>Reparto de todos los viajes de la región</p><BarraModal reparto={prep.repartoRegional} /></>}
          <p className="hint" style={{ marginTop: 10 }}>Toca una zona del mapa para ver su ficha y adónde viaja su gente.</p>
        </>
      )}
      <p className="note">{prep.fuente}.</p>
    </>
  );
}

export function PanelFinanzas({ S, asig, costes, onCerrar }) {
  const h = S.historial.slice(-14);
  const max = Math.max(1, ...h.map((d) => Math.abs(d.ingresos - d.costes)));
  const ingDia = asig.ingresosDia;
  const resDia = ingDia - costes.totalDia;
  return (
    <>
      <Cabecera titulo="Finanzas" onCerrar={onCerrar} />
      <div className="grid">
        <Stat t="Caja" v={eur(S.dinero)} cls={S.dinero < 0 ? 'neg' : ''} />
        <Stat t="Hoy" v={signo(S.hoy.ingresos - S.hoy.costes)} cls={tono(S.hoy.ingresos - S.hoy.costes)} />
      </div>
      <p className="hint" style={{ margin: 0 }}>Resultado de los últimos días</p>
      <div className="bars">
        {h.length ? h.map((d) => {
          const r = d.ingresos - d.costes;
          return (
            <div key={d.dia}>
              <span>{fechaTxt(d.dia, false)}</span>
              <i style={{ width: `${Math.abs(r) / max * 100}%`, background: r >= 0 ? '#137a3a' : '#c0271b' }} />
              <span className={tono(r)}>{signo(r)}</span>
            </div>
          );
        }) : <p className="hint">Aún no ha terminado ningún día.</p>}
      </div>
      <p className="hint" style={{ margin: '12px 0 0' }}>Día laborable previsto</p>
      <div className="rows">
        <div><span>Ingresos por billetes</span><span className="pos">{eur(ingDia)}</span></div>
        <div><span>Operación ({num(costes.trenKmDia)} tren-km)</span><span>−{eur(costes.operacion)}</span></div>
        {costes.canon > 0 && <div><span>Canon por vía existente</span><span>−{eur(costes.canon)}</span></div>}
        <div><span>Mantenimiento de vía</span><span>−{eur(costes.mantenimiento)}</span></div>
        <div><span>Estaciones</span><span>−{eur(costes.estaciones)}</span></div>
        <div className="tot"><span>Resultado</span><span className={tono(resDia)}>{signo(resDia)}</span></div>
      </div>
      <p className="note">Tarifa: {ECONOMIA.tarifaBase.toLocaleString('es-ES', { minimumFractionDigits: 2 })} € + {ECONOMIA.tarifaKm.toLocaleString('es-ES')} €/km (máx. {ECONOMIA.tarifaMax.toLocaleString('es-ES')} €); con abonos se ingresa de media el {Math.round(ECONOMIA.factorIngreso * 100)} %.</p>
    </>
  );
}

export function PanelEstacion({ S, asig, estacionId, onDesde, onCerrar }) {
  const e = S.red.estaciones.find((x) => x.id === estacionId);
  if (!e) return null;
  const lineas = S.red.lineas.filter((l) => (e.desvio ? (l.ruta || []) : l.paradas).includes(e.id));
  const r = asig.estaciones[e.id] || { subidas: 0 };
  if (e.desvio) {
    return (
      <>
        <Cabecera titulo="Desvío" onCerrar={onCerrar} />
        <div className="stops">{lineas.map((l) => <span key={l.id} className="badge" style={{ background: l.color }}>{l.nombre}</span>)}</div>
        <p className="hint">Aquí se separan las vías. Los trenes pasan sin parar.</p>
      </>
    );
  }
  return (
    <>
      <Cabecera titulo={e.nombre} onCerrar={onCerrar} />
      <div className="stops">{lineas.map((l) => <span key={l.id} className="badge" style={{ background: l.color }}>{l.nombre}</span>)}</div>
      <div className="grid">
        <Stat t="Viajeros que suben/día" v={num(r.subidas)} />
        <Stat t="Líneas" v={lineas.length} />
      </div>
      <div className="acts"><button className="btn pri" onClick={onDesde}>Nueva línea desde aquí</button></div>
    </>
  );
}
