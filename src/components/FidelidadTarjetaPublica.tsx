import { useEffect, useState } from 'react';
import { AlertCircle, Gift, Loader2 } from 'lucide-react';
import { FidelidadSellos } from './FidelidadSellos';
import {
  COLOR_FONDO_RESPALDO, COLOR_TEXTO_RESPALDO, formatearFecha, plural, pedirFidelidad,
  type TarjetaPublicaApi
} from '../utils/fidelidad';

interface FidelidadTarjetaPublicaProps {
  /** Token de 64 caracteres hexadecimales de la URL /fidelidad/<token>. */
  token: string;
}

/** Página pública (sin sesión, mobile-first) con la tarjeta de sellos del paciente. */
export default function FidelidadTarjetaPublica({ token }: FidelidadTarjetaPublicaProps) {
  const [tarjeta, setTarjeta] = useState<TarjetaPublicaApi | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);

  // La página es privada: se pide a los buscadores que no la indexen.
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => { document.head.removeChild(meta); };
  }, []);

  useEffect(() => {
    let cancelado = false;
    setCargando(true);
    setError('');
    pedirFidelidad<TarjetaPublicaApi>(`/api/public/fidelidad/${encodeURIComponent(token)}`)
      .then(datos => { if (!cancelado) setTarjeta(datos); })
      .catch((err: Error) => { if (!cancelado) setError(err.message || 'No se pudo cargar la tarjeta.'); })
      .finally(() => { if (!cancelado) setCargando(false); });
    return () => { cancelado = true; };
  }, [token]);

  if (cargando) {
    return (
      <main className="min-h-dvh flex items-center justify-center p-6 bg-surface-muted">
        <p role="status" className="flex items-center gap-2 text-fg-muted">
          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> Cargando su tarjeta…
        </p>
      </main>
    );
  }

  if (error || !tarjeta) {
    return (
      <main className="min-h-dvh flex items-center justify-center p-6 bg-surface-muted">
        <div role="alert" className="max-w-sm w-full text-center bg-surface border border-border rounded-card shadow-xs p-6">
          <AlertCircle className="w-10 h-10 mx-auto text-danger" aria-hidden="true" />
          <h1 className="mt-3 text-base font-semibold text-fg">No encontramos su tarjeta</h1>
          <p className="mt-1.5 text-sm text-fg-muted">{error || 'El enlace no es válido. Pida a su clínica que se lo envíe de nuevo.'}</p>
        </div>
      </main>
    );
  }

  const { clinica, programa, paciente, sellos, estado, venceEn, premioPendiente, premiosPendientes } = tarjeta;
  const fondo = programa.colorFondo || clinica.colorPrimario || COLOR_FONDO_RESPALDO;
  const texto = programa.colorTexto || COLOR_TEXTO_RESPALDO;
  const premio = programa.premio ? `sesión gratis de ${programa.premio}` : 'sesión gratis';
  const faltan = Math.max(0, programa.sellosRequeridos - sellos);

  let mensaje: string;
  if (estado === 'COMPLETA') mensaje = `¡Completó su tarjeta! Pida su ${premio} en su próxima cita.`;
  else if (estado === 'CANJEADA') mensaje = `Ya usó su ${premio}. ¡Gracias por su confianza!`;
  else if (estado === 'VENCIDA') mensaje = 'Esta tarjeta venció. Consulte en la clínica para iniciar una nueva.';
  else if (estado === 'ANULADA') mensaje = 'Esta tarjeta ya no está disponible.';
  else mensaje = faltan === 1
    ? `Le falta 1 sello para su ${premio}.`
    : `Le faltan ${faltan} sellos para su ${premio}.`;

  return (
    <main className="min-h-dvh bg-surface-muted flex flex-col items-center px-4 py-6 sm:py-10">
      <div className="w-full max-w-md">
        <header className="flex items-center gap-3 mb-4 min-w-0">
          {clinica.logoUrl && (
            <img src={clinica.logoUrl} alt="" className="w-10 h-10 rounded-control object-contain bg-surface border border-border shrink-0" />
          )}
          <p className="text-sm font-semibold text-fg truncate">{clinica.nombre}</p>
        </header>

        {premioPendiente && estado !== 'COMPLETA' && (
          <div role="status" className="mb-4 rounded-card border-2 border-success bg-success-soft p-4 flex items-start gap-3">
            <Gift className="w-6 h-6 shrink-0 text-success" aria-hidden="true" />
            <p className="text-sm font-semibold text-fg">
              {premiosPendientes > 1
                ? `¡Tiene ${premiosPendientes} ${programa.premio ? `sesiones gratis de ${programa.premio}` : 'sesiones gratis'} por usar! Pídalas en su próxima cita.`
                : `¡Tiene una ${programa.premio ? `sesión gratis de ${programa.premio}` : 'sesión gratis'} por usar! Pídala en su próxima cita.`}
            </p>
          </div>
        )}

        <section
          aria-labelledby="fidelidad-titulo"
          className="rounded-card shadow-md p-5 sm:p-6"
          style={{ backgroundColor: fondo, color: texto }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 id="fidelidad-titulo" className="text-lg font-bold leading-tight text-balance">{programa.nombre}</h1>
              {programa.descripcion && <p className="mt-1 text-sm opacity-90">{programa.descripcion}</p>}
            </div>
            <Gift className="w-7 h-7 shrink-0 opacity-90" aria-hidden="true" />
          </div>

          {paciente.primerNombre && <p className="mt-4 text-sm opacity-90">Tarjeta de <strong>{paciente.primerNombre}</strong></p>}

          <div className="mt-4 rounded-card p-3 sm:p-4" style={{ backgroundColor: 'rgba(0,0,0,0.12)' }}>
            <FidelidadSellos sellos={sellos} requeridos={programa.sellosRequeridos} colorFondo={fondo} colorTexto={texto} />
          </div>

          <p className="mt-4 text-2xl font-bold tabular-nums">
            {Math.min(sellos, programa.sellosRequeridos)} <span className="text-base font-semibold opacity-90">de {plural(programa.sellosRequeridos, 'sello', 'sellos')}</span>
          </p>
          <p role="status" className="mt-1 text-sm font-medium">{mensaje}</p>
          {venceEn && estado === 'ACTIVA' && <p className="mt-2 text-xs opacity-90">Válida hasta el {formatearFecha(venceEn)}.</p>}
        </section>

        <p className="mt-4 text-xs text-fg-muted text-center">
          Cada servicio facturado del programa suma un sello. Esta tarjeta es personal: no comparta el enlace.
        </p>
      </div>
    </main>
  );
}
