import { ECONOMIA, OPERACION, DEMANDA } from '../config/economia.js';
import { mapaEstaciones, presupuestoBorrador } from '../sim/red.js';
import { eur, num, signo, fechaTxt } from '../juego/partida.js';

function Cabecera({ titulo, onCerrar }) {
  return (
    <div className="sh"><h2>{titulo}</h2><button className="x" onClick={onCerrar} aria-label="Cerrar">×</button></div>
  );
}
const Stat = ({ t, v, cls = '' }) => <div className="stat"><small>{t}</small><b className={`num ${cls}`}>{v}</b></div>;
const tono = (v) => (v >= 0 ? 'pos' : 'neg');

export function PanelLinea({ S, borrador, prevision, estado, onTunel, onSubterranea, onModo, onTipo, onDeshacer, onCerrar, onConstruir }) {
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
  const subterraneas = borrador.puntos.map((pt, i) => (pt.subterranea && pt.id == null ? i : -1)).filter((i) => i >= 0);
  const bloqueado = estado.choques.length > 0 || estado.comprobando.length > 0 ||
    estado.puntosChoque.length > 0 || estado.puntosComprobando.length > 0;
  const sinComprobar = estado.sinComprobar.length + estado.puntosSinComprobar.length;
  const res = prevision ? prevision.ingresos - prevision.costes : 0;
  return (
    <>
      <Cabecera titulo="Nueva línea" onCerrar={onCerrar} />
      <div className="seg" role="group" aria-label="Al tocar el mapa">
        <button className={borrador.modo !== 'curva' ? 'on' : ''} onClick={() => onModo('estacion')}>Estación<small>toca para poner parada</small></button>
        <button className={borrador.modo === 'curva' ? 'on' : ''} onClick={() => onModo('curva')}>Curva<small>toca para guiar la vía</small></button>
      </div>
      <p className="hint">{borrador.modo === 'curva'
        ? `Toca por dónde quieres que pase la vía; la siguiente estación cerrará el tramo con curvas de radio realista.${pendientes ? ` ${pendientes} punto${pendientes === 1 ? '' : 's'} de paso.` : ''}`
        : borrador.puntos.length
        ? 'Sigue tocando para añadir paradas. Entre dos puntos junto a la vía real, la línea va por ella y sale mucho más barata.'
        : 'Toca el mapa o una estación real (círculos marrones) para empezar. Mira la demanda para decidir por dónde pasar.'}</p>
      {borrador.puntos.length > 0 && (
        <div className="stops">{borrador.puntos.map((pt, i) => (
          <span key={i} className={pt.id == null ? 'n' : ''}>{i + 1}. {pt.id != null ? est.get(pt.id).nombre : pt.nombre}</span>
        ))}</div>
      )}
      <div className="seg" role="group" aria-label="Tipo de vía">
        {Object.entries(ECONOMIA.via).filter(([, v]) => !v.soloAuto).map(([k, v]) => (
          <button key={k} className={borrador.tipoVia === k ? 'on' : ''} onClick={() => onTipo(k)}>{v.nombre}<small>{eur(v.eurKm)}/km</small></button>
        ))}
      </div>
      <div className="rows">
        <div><span>Longitud</span><span>{p.km.toFixed(1)} km</span></div>
        <div><span>Estaciones (nuevas {p.nuevas}{p.subterraneas ? `, ${p.subterraneas} subterráneas` : ''} · reales {p.reales})</span><span>{eur(p.costeEst)}</span></div>
        <div><span>Vía (nueva {p.kmNuevos.toFixed(1)} km · existente {p.kmExistentes.toFixed(1)} km)</span><span>{eur(p.costeVias)}</span></div>
        <div><span>Trenes ({OPERACION.trenesIniciales})</span><span>{eur(p.costeTrenes)}</span></div>
        {Number.isFinite(radioMin) && <div><span>Curva más cerrada</span><span>radio {Math.round(radioMin)} m</span></div>}
        <div className="tot"><span>Total</span><span className={falta ? 'neg' : ''}>{eur(p.total)}</span></div>
      </div>
      {prevision && (
        <>
          <div className="grid">
            <Stat t="Viajeros/día" v={'+' + num(prevision.viajeros)} />
            <Stat t="Resultado/día" v={signo(res)} cls={tono(res)} />
            <Stat t="Ingresos/día" v={'+' + eur(prevision.ingresos)} />
            <Stat t="Costes/día" v={'+' + eur(prevision.costes)} />
          </div>
          {prevision.perdidos > 500 && <p className="warn">Con {OPERACION.trenesIniciales} trenes se quedarán en el andén unos {num(prevision.perdidos)} viajeros al día. Podrás añadir trenes después.</p>}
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
      {falta && <p className="warn">No tienes dinero suficiente ({eur(S.dinero)}).</p>}
      <div className="acts">
        <button className="btn" onClick={onDeshacer} disabled={!borrador.puntos.length && !pendientes}>Deshacer</button>
        <button className="btn" onClick={onCerrar}>Cancelar</button>
        <button className="btn pri" onClick={onConstruir} disabled={borrador.puntos.length < 2 || falta || bloqueado}>Construir</button>
      </div>
    </>
  );
}

export function PanelLineas({ S, asig, costes, infos, onTrenes, onNueva, onCerrar }) {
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
              <p>{est.get(l.estaciones[0]).nombre} – {est.get(l.estaciones[l.estaciones.length - 1]).nombre}<br />
                {l.estaciones.length} estaciones · {inf.kmTotal.toFixed(1)} km · {Math.round(inf.minIda)} min</p>
            </div>
            <div className="grid">
              <Stat t="Viajeros/día" v={num(r.viajeros)} />
              <Stat t="Resultado/día" v={signo(res)} cls={tono(res)} />
              <Stat t="Ingresos/día" v={eur(r.ingresos)} />
              <Stat t="Operación/día" v={eur(c)} />
            </div>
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
          </div>
        );
      })}
      <p className="note">Cifras de un día laborable. Sábados ×{DEMANDA.factorDia[6]}, domingos ×{DEMANDA.factorDia[0]}.</p>
    </>
  );
}

export function PanelDemanda({ prep, asig, top, onCerrar }) {
  return (
    <>
      <Cabecera titulo="Demanda" onCerrar={onCerrar} />
      <div className="legend"><span>Menos viajes</span><i /><span>Más</span></div>
      <div className="grid">
        <Stat t="Viajes/día entre zonas" v={num(prep.viajesDia)} />
        <Stat t="A tu alcance" v={num(asig.potencialDia)} />
      </div>
      <p className="hint" style={{ margin: 0 }}>Mayores flujos (viajes/día, todos los modos)</p>
      <ul className="flows">{top.map((p, i) => (
        <li key={i}><span>{prep.zonas[p.o].nombre} → {prep.zonas[p.d].nombre}</span><span className="num">{num(p.dia)}</span></li>
      ))}</ul>
      <p className="note">{prep.fuente}{prep.real ? '' : '. Los datos MITMA reales sustituirán esta estimación.'}</p>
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
  const lineas = S.red.lineas.filter((l) => l.estaciones.includes(e.id));
  const r = asig.estaciones[e.id] || { subidas: 0 };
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
