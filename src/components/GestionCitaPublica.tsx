import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Calendar, Check, Clock, Home, Building2, Loader2, MessageCircle, User as UserIcon, XCircle } from 'lucide-react';
import { enlaceWhatsapp } from '../utils/whatsapp';
import { Avatar } from './ui/Avatar';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Field } from './ui/Field';
import { Input } from './ui/Input';
import { Textarea } from './ui/Textarea';
import { cx } from './ui/cx';

// Pantalla pública (sin sesión) con que el paciente ve, cancela o reprograma su cita desde el enlace
// /agendar/gestion/<token> que recibe al reservar y en los correos. El token es la credencial: el servidor solo
// devuelve datos mínimos y decide qué se puede hacer (plazos, máximos y permisos de la clínica).

interface GestionCita {
  clinica: { nombre: string; logoUrl: string | null; colorPrimario: string | null; whatsapp: string | null };
  cita: {
    estadoCita: 'PROGRAMADA' | 'CONFIRMADA' | 'CANCELADA' | 'COMPLETADA' | 'NO_ASISTIO';
    fechaHora: string;
    duracionMinutos: number;
    tipoVisita: 'CONSULTORIO' | 'DOMICILIO';
    profesional: string;
    especialidad: string | null;
    servicio: string | null;
    canceladaPor: 'PACIENTE' | 'CLINICA' | null;
  };
  paciente: { nombre: string };
  /** La clínica atiende este tipo de visita solo por WhatsApp: no se reprograma en línea, se pide por ese medio. */
  soloWhatsapp?: boolean;
  puedeCancelar: boolean;
  motivoNoCancelar: string | null;
  puedeReprogramar: boolean;
  motivoNoReprogramar: string | null;
  puedeReprogramarDesdeCancelada: boolean;
  motivoNoReprogramarDesdeCancelada: string | null;
}

interface ProfesionalOpcion {
  id: number;
  nombre: string;
  especialidad: string | null;
  esActual: boolean;
}

type Modo = 'ver' | 'cancelar' | 'reprogramar';

const ETIQUETA_ESTADO: Record<GestionCita['cita']['estadoCita'], { texto: string; tone: 'success' | 'warning' | 'neutral' | 'danger' | 'info' }> = {
  PROGRAMADA: { texto: 'Pendiente de confirmar', tone: 'warning' },
  CONFIRMADA: { texto: 'Confirmada', tone: 'success' },
  CANCELADA: { texto: 'Cancelada', tone: 'danger' },
  COMPLETADA: { texto: 'Atendida', tone: 'info' },
  NO_ASISTIO: { texto: 'No asistió', tone: 'neutral' }
};

const MOTIVO_MAX = 500;

const aFechaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const fechaLegible = (f: string) => {
  const [y, m, d] = f.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-CR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

const horaLegible = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const hh = h % 12 || 12;
  return `${hh}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
};

/** Token de la URL /agendar/gestion/<token> (o '' si no hay). */
const tokenDeLaUrl = () => window.location.pathname.replace(/\/+$/, '').split('/').pop() ?? '';

async function leerJson(res: Response): Promise<any> {
  return res.json().catch(() => ({}));
}

export default function GestionCitaPublica() {
  const [token, setToken] = useState(tokenDeLaUrl);
  const [datos, setDatos] = useState<GestionCita | null>(null);
  const [cargando, setCargando] = useState(true);
  // Enlace inválido o servicio no disponible: no hay cita que mostrar.
  const [errorCarga, setErrorCarga] = useState('');
  const [modo, setModo] = useState<Modo>('ver');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);

  const [motivo, setMotivo] = useState('');

  const [profesionales, setProfesionales] = useState<ProfesionalOpcion[]>([]);
  const [profesionalId, setProfesionalId] = useState<number | null>(null);
  const [fecha, setFecha] = useState(() => aFechaLocal(new Date()));
  const [horarios, setHorarios] = useState<string[]>([]);
  const [cargandoHorarios, setCargandoHorarios] = useState(false);
  const [hora, setHora] = useState('');

  const colorPrimario = datos?.clinica.colorPrimario || '#0d9488';

  const cargar = async (tokenActual: string) => {
    setCargando(true);
    try {
      const res = await fetch(`/api/public/citas/gestion/${encodeURIComponent(tokenActual)}`);
      const data = await leerJson(res);
      if (!res.ok) {
        setDatos(null);
        setErrorCarga(data.error || 'No se pudo cargar la cita.');
        return;
      }
      setErrorCarga('');
      setDatos(data as GestionCita);
    } catch {
      setDatos(null);
      setErrorCarga('No se pudo conectar con el servidor. Intente de nuevo.');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    void cargar(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const volver = () => {
    setModo('ver');
    setError('');
  };

  const abrirCancelar = () => {
    setAviso('');
    setError('');
    setMotivo('');
    setModo('cancelar');
  };

  const confirmarCancelar = async () => {
    if (!motivo.trim()) {
      setError('Indique el motivo de la cancelación.');
      return;
    }
    setEnviando(true);
    setError('');
    try {
      const res = await fetch(`/api/public/citas/gestion/${encodeURIComponent(token)}/cancelar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo: motivo.trim() })
      });
      const data = await leerJson(res);
      if (!res.ok) throw new Error(data.error || 'No se pudo cancelar la cita.');
      setAviso('Su cita fue cancelada.');
      setModo('ver');
      await cargar(token);
    } catch (err: any) {
      setError(err?.message || 'No se pudo cancelar la cita.');
    } finally {
      setEnviando(false);
    }
  };

  const abrirReprogramar = async () => {
    setAviso('');
    setError('');
    setHora('');
    setHorarios([]);
    setFecha(aFechaLocal(new Date()));
    setModo('reprogramar');
    try {
      const res = await fetch(`/api/public/citas/gestion/${encodeURIComponent(token)}/opciones`);
      const data = await leerJson(res);
      if (!res.ok) throw new Error(data.error || 'No se pudieron cargar las opciones.');
      const lista = data as ProfesionalOpcion[];
      setProfesionales(lista);
      setProfesionalId((lista.find(p => p.esActual) ?? lista[0])?.id ?? null);
      if (lista.length === 0) setError('No hay profesionales disponibles para reprogramar esta cita. Comuníquese con la clínica.');
    } catch (err: any) {
      setError(err?.message || 'No se pudieron cargar las opciones.');
    }
  };

  // Horarios libres del día y profesional elegidos (el servidor excluye la propia cita de la ocupación).
  useEffect(() => {
    if (modo !== 'reprogramar' || !profesionalId || !fecha) return;
    let vigente = true;
    setCargandoHorarios(true);
    setHora('');
    fetch(`/api/public/citas/gestion/${encodeURIComponent(token)}/disponibilidad?fecha=${encodeURIComponent(fecha)}&idUsuario=${profesionalId}`)
      .then(async res => {
        const data = await leerJson(res);
        if (!res.ok) throw new Error(data.error || 'No se pudieron cargar los horarios.');
        if (vigente) { setHorarios(data as string[]); setError(''); }
      })
      .catch(err => { if (vigente) { setHorarios([]); setError(err?.message || 'No se pudieron cargar los horarios.'); } })
      .finally(() => { if (vigente) setCargandoHorarios(false); });
    return () => { vigente = false; };
  }, [modo, profesionalId, fecha, token]);

  const confirmarReprogramar = async () => {
    if (!hora || !profesionalId) return;
    setEnviando(true);
    setError('');
    try {
      const res = await fetch(`/api/public/citas/gestion/${encodeURIComponent(token)}/reprogramar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fechaHora: `${fecha}T${hora}`, idUsuario: profesionalId })
      });
      const data = await leerJson(res);
      if (!res.ok) throw new Error(data.error || 'No se pudo reprogramar la cita.');
      // Al reprogramar el enlace cambia: se sigue con el nuevo (el anterior deja de funcionar).
      let tokenSiguiente = token;
      if (typeof data.enlaceGestion === 'string') {
        const nuevo = data.enlaceGestion.replace(/\/+$/, '').split('/').pop() ?? '';
        if (/^[0-9a-f]{64}$/.test(nuevo)) {
          tokenSiguiente = nuevo;
          window.history.replaceState(null, '', data.enlaceGestion);
          setToken(nuevo);
        }
      }
      setAviso(data.tipo === 'NUEVA'
        ? 'Listo: su nueva cita quedó agendada. Guarde este enlace, es el de su cita nueva.'
        : 'Listo: su cita fue reprogramada. Guarde este enlace, es el de su cita actualizada.');
      setModo('ver');
      await cargar(tokenSiguiente);
    } catch (err: any) {
      setError(err?.message || 'No se pudo reprogramar la cita.');
    } finally {
      setEnviando(false);
    }
  };

  const diasRapidos = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return {
      iso: aFechaLocal(d),
      semana: d.toLocaleDateString('es-CR', { weekday: 'short' }).replace('.', ''),
      dia: d.getDate(),
      mes: d.toLocaleDateString('es-CR', { month: 'short' }).replace('.', '')
    };
  });

  const [fechaCita, horaCita] = (datos?.cita.fechaHora ?? '').split('T');
  const estado = datos ? ETIQUETA_ESTADO[datos.cita.estadoCita] : null;
  const esActiva = datos?.cita.estadoCita === 'PROGRAMADA' || datos?.cita.estadoCita === 'CONFIRMADA';
  const desdeCancelada = !!datos && (datos.cita.estadoCita === 'CANCELADA' || datos.cita.estadoCita === 'NO_ASISTIO');
  const puedeMover = !!datos && (esActiva ? datos.puedeReprogramar : desdeCancelada ? datos.puedeReprogramarDesdeCancelada : false);
  const motivoNoMover = datos ? (esActiva ? datos.motivoNoReprogramar : desdeCancelada ? datos.motivoNoReprogramarDesdeCancelada : null) : null;
  const enlaceContacto = datos
    ? enlaceWhatsapp(
        datos.clinica.whatsapp,
        `Hola, ${datos.soloWhatsapp && (esActiva || desdeCancelada) ? 'quisiera reprogramar' : 'necesito ayuda con'} mi cita del ${fechaCita ? fechaLegible(fechaCita) : ''}${horaCita ? ` a las ${horaLegible(horaCita)}` : ''}.`
      )
    : null;

  const botonWhatsapp = enlaceContacto && (
    <a
      href={enlaceContacto}
      target="_blank"
      rel="noopener noreferrer"
      className="w-full min-h-12 bg-success hover:brightness-110 text-white font-semibold text-sm rounded-control inline-flex items-center justify-center gap-2 transition-[filter] shadow-xs"
    >
      <MessageCircle className="w-4 h-4" aria-hidden="true" /> Escribir a la clínica por WhatsApp
    </a>
  );

  const backBtn = 'min-h-11 -ml-2 px-2 rounded-lg text-sm text-fg-muted hover:text-fg hover:bg-surface-muted inline-flex items-center gap-1.5 transition-colors';

  return (
    <div className="min-h-screen bg-bg font-sans text-fg pt-safe" style={{ '--brand': colorPrimario } as React.CSSProperties}>
      <div className="w-full max-w-xl mx-auto px-safe py-6 sm:py-10">
        <header className="flex items-center gap-3 mb-6 sm:mb-8">
          {datos?.clinica.logoUrl ? (
            <img src={datos.clinica.logoUrl} alt="" width={48} height={48} className="w-12 h-12 rounded-card object-cover border border-border bg-surface" referrerPolicy="no-referrer" />
          ) : (
            <img src="/logo-tuanis-192.webp" alt="" width={48} height={48} className="w-12 h-12" />
          )}
          <div className="min-w-0">
            <h1 className="text-heading font-semibold tracking-tight text-fg truncate">{datos ? datos.clinica.nombre : 'Gestionar mi cita'}</h1>
            <p className="text-body text-fg-muted">{datos ? 'Gestione su cita' : 'TuanisBooking'}</p>
          </div>
        </header>

        <main className="min-w-0 bg-surface rounded-panel border border-border shadow-md p-4 min-[400px]:p-5 sm:p-8 space-y-5">
          {cargando && (
            <div className="flex items-center justify-center gap-2 text-sm text-fg-muted py-10" role="status">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Cargando su cita…
            </div>
          )}

          {!cargando && !datos && (
            <section className="space-y-3 text-center py-6" role="alert">
              <AlertCircle className="w-10 h-10 mx-auto text-danger" aria-hidden="true" />
              <h2 className="text-heading font-semibold text-fg">No encontramos su cita</h2>
              <p className="text-body text-fg-muted">{errorCarga}</p>
            </section>
          )}

          {!cargando && datos && (
            <>
              {aviso && (
                <p role="status" className="p-3 rounded-control bg-success-soft border border-success/25 text-success text-sm flex items-start gap-2">
                  <Check className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> <span>{aviso}</span>
                </p>
              )}
              {error && (
                <div role="alert" className="p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {modo === 'ver' && (
                <section className="space-y-5" aria-labelledby="gestion-titulo">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 id="gestion-titulo" className="text-heading font-semibold tracking-tight text-fg">
                        {datos.paciente.nombre ? `Hola, ${datos.paciente.nombre}` : 'Su cita'}
                      </h2>
                      <p className="text-body text-fg-muted">Estos son los datos de su cita.</p>
                    </div>
                    {estado && <Badge tone={estado.tone}>{estado.texto}</Badge>}
                  </div>

                  <dl className="rounded-card border border-border bg-surface-muted p-4 sm:p-5 space-y-3 text-sm">
                    <div className="flex items-start gap-3">
                      <Calendar className="w-4 h-4 mt-0.5 text-brand-ink shrink-0" aria-hidden="true" />
                      <div>
                        <dt className="text-xs text-fg-subtle">Fecha</dt>
                        <dd className="font-semibold text-fg first-letter:uppercase">{fechaCita ? fechaLegible(fechaCita) : ''}</dd>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <Clock className="w-4 h-4 mt-0.5 text-brand-ink shrink-0" aria-hidden="true" />
                      <div>
                        <dt className="text-xs text-fg-subtle">Hora</dt>
                        <dd className="font-semibold text-fg">{horaCita ? horaLegible(horaCita) : ''} <span className="font-normal text-fg-muted">({datos.cita.duracionMinutos} min)</span></dd>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <UserIcon className="w-4 h-4 mt-0.5 text-brand-ink shrink-0" aria-hidden="true" />
                      <div>
                        <dt className="text-xs text-fg-subtle">Profesional</dt>
                        <dd className="font-semibold text-fg">{datos.cita.profesional}</dd>
                        {datos.cita.especialidad && <dd className="text-xs text-fg-muted">{datos.cita.especialidad}</dd>}
                      </div>
                    </div>
                    {datos.cita.servicio && (
                      <div className="pl-7">
                        <dt className="text-xs text-fg-subtle">Servicio</dt>
                        <dd className="font-semibold text-fg">{datos.cita.servicio}</dd>
                      </div>
                    )}
                    <div className="flex items-start gap-3">
                      {datos.cita.tipoVisita === 'DOMICILIO'
                        ? <Home className="w-4 h-4 mt-0.5 text-brand-ink shrink-0" aria-hidden="true" />
                        : <Building2 className="w-4 h-4 mt-0.5 text-brand-ink shrink-0" aria-hidden="true" />}
                      <div>
                        <dt className="text-xs text-fg-subtle">Tipo de visita</dt>
                        <dd className="font-semibold text-fg">{datos.cita.tipoVisita === 'DOMICILIO' ? 'A domicilio' : 'En consultorio'}</dd>
                      </div>
                    </div>
                  </dl>

                  {datos.cita.estadoCita === 'CANCELADA' && (
                    <p className="text-sm text-fg-muted">
                      {datos.cita.canceladaPor === 'CLINICA' ? 'La clínica canceló esta cita.' : 'Esta cita fue cancelada.'}
                    </p>
                  )}

                  <div className="space-y-3">
                    {desdeCancelada && puedeMover && (
                      <Button size="lg" fullWidth onClick={abrirReprogramar} icon={<Calendar className="w-4 h-4" aria-hidden="true" />}>
                        Elegir nueva fecha
                      </Button>
                    )}
                    {esActiva && puedeMover && (
                      <Button size="lg" fullWidth onClick={abrirReprogramar} icon={<Calendar className="w-4 h-4" aria-hidden="true" />}>
                        Reprogramar
                      </Button>
                    )}
                    {esActiva && datos.puedeCancelar && (
                      <Button size="lg" fullWidth variant="outline" onClick={abrirCancelar} icon={<XCircle className="w-4 h-4" aria-hidden="true" />}>
                        Cancelar cita
                      </Button>
                    )}
                  </div>

                  {/* Qué no se puede hacer y por qué, con la salida de contactar a la clínica. */}
                  {(((esActiva || desdeCancelada) && !puedeMover && motivoNoMover) || (esActiva && !datos.puedeCancelar && datos.motivoNoCancelar)) && (
                    <div className="space-y-2 text-sm text-fg-muted bg-surface-muted border border-border rounded-control p-3">
                      {esActiva && !datos.puedeCancelar && datos.motivoNoCancelar && <p>{datos.motivoNoCancelar}</p>}
                      {(esActiva || desdeCancelada) && !puedeMover && motivoNoMover && <p>{motivoNoMover}</p>}
                    </div>
                  )}
                  {datos.soloWhatsapp && (esActiva || desdeCancelada) && (
                    <p className="text-sm text-fg-muted">
                      {datos.clinica.whatsapp
                        ? 'Esta clínica atiende los cambios de este tipo de cita por WhatsApp. Escríbanos y le ayudamos.'
                        : 'Esta clínica atiende los cambios de este tipo de cita por WhatsApp, pero aún no tiene un número configurado. Comuníquese con la clínica.'}
                    </p>
                  )}
                  {botonWhatsapp}
                </section>
              )}

              {modo === 'cancelar' && (
                <section className="space-y-5" aria-labelledby="cancelar-titulo">
                  <button type="button" onClick={volver} className={backBtn}><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Volver</button>
                  <div>
                    <h2 id="cancelar-titulo" className="text-heading font-semibold tracking-tight text-fg">¿Cancelar su cita?</h2>
                    <p className="text-body text-fg-muted">
                      {fechaCita ? <span className="first-letter:uppercase inline-block">{fechaLegible(fechaCita)}</span> : null}{horaCita ? ` a las ${horaLegible(horaCita)}` : ''} con {datos.cita.profesional}.
                    </p>
                  </div>
                  <Field label="Motivo de la cancelación" hint={`Obligatorio. Máximo ${MOTIVO_MAX} caracteres.`}>
                    <Textarea
                      rows={3}
                      maxLength={MOTIVO_MAX}
                      value={motivo}
                      onChange={(e: any) => setMotivo(e.target.value)}
                      placeholder="Cuéntenos por qué cancela"
                    />
                  </Field>
                  <div className="space-y-3">
                    <Button size="lg" fullWidth variant="danger" loading={enviando} disabled={!motivo.trim()} onClick={confirmarCancelar}>
                      Sí, cancelar mi cita
                    </Button>
                    <Button size="lg" fullWidth variant="outline" onClick={volver} disabled={enviando}>
                      No, conservar mi cita
                    </Button>
                  </div>
                </section>
              )}

              {modo === 'reprogramar' && (
                <section className="space-y-5" aria-labelledby="reprogramar-titulo">
                  <button type="button" onClick={volver} className={backBtn}><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Volver</button>
                  <div>
                    <h2 id="reprogramar-titulo" className="text-heading font-semibold tracking-tight text-fg">
                      {desdeCancelada ? 'Elija una nueva fecha' : 'Reprograme su cita'}
                    </h2>
                    <p className="text-body text-fg-muted">Elija el profesional (si hay varios), el día y el horario.</p>
                  </div>

                  {profesionales.length > 1 && (
                    <fieldset className="min-w-0 space-y-2">
                      <legend className="block text-sm font-semibold text-fg mb-2">Profesional</legend>
                      {profesionales.map(p => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setProfesionalId(p.id)}
                          aria-pressed={profesionalId === p.id}
                          className={cx(
                            'w-full flex items-center gap-3 p-3 rounded-card border-2 transition-colors text-left bg-surface',
                            profesionalId === p.id ? 'border-brand bg-brand-soft' : 'border-border hover:border-brand/50 hover:bg-surface-muted'
                          )}
                        >
                          <Avatar name={p.nombre} size="sm" />
                          <span className="min-w-0">
                            <span className="block font-semibold text-fg truncate">{p.nombre}{p.esActual ? ' (actual)' : ''}</span>
                            {p.especialidad && <span className="block text-xs text-fg-muted">{p.especialidad}</span>}
                          </span>
                        </button>
                      ))}
                    </fieldset>
                  )}

                  <fieldset className="min-w-0">
                    <legend className="block text-sm font-semibold text-fg mb-2">Fecha</legend>
                    <div className="-mx-1 px-1 flex gap-2 overflow-x-auto overscroll-x-contain snap-x snap-mandatory scroll-px-1 pb-2 scrollbar-thin">
                      {diasRapidos.map(d => {
                        const activo = fecha === d.iso;
                        return (
                          <button
                            key={d.iso}
                            type="button"
                            onClick={() => setFecha(d.iso)}
                            aria-pressed={activo}
                            aria-label={fechaLegible(d.iso)}
                            className={cx(
                              'snap-start shrink-0 w-16 min-h-20 rounded-card border-2 flex flex-col items-center justify-center transition-colors',
                              activo ? 'border-brand-solid bg-brand-solid text-brand-fg shadow-sm' : 'border-border bg-surface text-fg hover:border-brand/50 hover:bg-surface-muted'
                            )}
                          >
                            <span className={cx('text-xs font-medium capitalize', activo ? 'text-brand-fg' : 'text-fg-muted')}>{d.semana}</span>
                            <span className="text-heading font-semibold tabular-nums leading-tight">{d.dia}</span>
                            <span className={cx('text-xs capitalize', activo ? 'text-brand-fg' : 'text-fg-subtle')}>{d.mes}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-3 w-full sm:max-w-xs">
                      <Field label="Otra fecha">
                        <Input type="date" value={fecha} onChange={(e: any) => setFecha(e.target.value)} min={aFechaLocal(new Date())} className="px-2.5!" />
                      </Field>
                    </div>
                  </fieldset>

                  <fieldset className="min-w-0">
                    <legend className="block text-sm font-semibold text-fg mb-2">Horarios disponibles</legend>
                    {cargandoHorarios ? (
                      <div className="flex items-center gap-2 text-sm text-fg-muted py-3" role="status"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Buscando horarios…</div>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                        {horarios.map(h => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => setHora(h)}
                            aria-pressed={hora === h}
                            className={cx(
                              'min-h-12 rounded-control border-2 text-sm font-semibold tabular-nums transition-colors',
                              hora === h ? 'border-brand-solid bg-brand-solid text-brand-fg shadow-sm' : 'border-border bg-surface text-fg hover:border-brand/50 hover:bg-brand-soft'
                            )}
                          >
                            {h}
                          </button>
                        ))}
                        {horarios.length === 0 && (
                          <p className="col-span-3 sm:col-span-4 text-fg-muted text-sm text-center py-5 bg-surface-muted rounded-card border border-dashed border-border-strong">
                            No hay horarios libres ese día. Pruebe con otra fecha.
                          </p>
                        )}
                      </div>
                    )}
                  </fieldset>

                  <Button size="lg" fullWidth loading={enviando} disabled={!hora || !profesionalId} onClick={confirmarReprogramar}>
                    {desdeCancelada ? 'Confirmar nueva cita' : 'Confirmar nuevo horario'}
                  </Button>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
