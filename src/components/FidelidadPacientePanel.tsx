import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Gift, History, MessageCircle, SlidersHorizontal, Ticket } from 'lucide-react';
import { notify } from './ui/Feedback';
import { Card, CardBody, CardHeader } from './ui/Card';
import { ResponsiveModal } from './ui/ResponsiveModal';
import { Badge, type BadgeTone } from './ui/Badge';
import { Button } from './ui/Button';
import { Field } from './ui/Field';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { FidelidadSellos } from './FidelidadSellos';
import { enlaceWhatsapp, normalizarWhatsapp } from '../utils/whatsapp';
import {
  COLOR_FONDO_RESPALDO, ETIQUETA_ESTADO, ETIQUETA_MOVIMIENTO, formatearFecha, mensajeWhatsappTarjeta, pedirFidelidad, plural, urlAbsoluta,
  type EstadoTarjeta, type TarjetaFidelidadApi, type TarjetasPacienteApi
} from '../utils/fidelidad';

/** Lo mínimo de una cita que necesita el canje (la `Cita` de mockData cumple esta forma). */
export interface CitaCanjeable {
  id: number;
  idPaciente: number;
  idServicio?: number | null;
  estadoCita: string;
  fechaHora: string;
  idTarjetaFidelidadCanje?: number | null;
}

interface FidelidadPacientePanelProps {
  idPaciente: number;
  nombrePaciente: string;
  telefono?: string | null;
  /** Solo el Administrador puede ajustar sellos a mano. */
  esAdministrador: boolean;
  /** Citas del paciente (o todas: aquí se filtran) para elegir en cuál se usa la sesión gratis. */
  citas: CitaCanjeable[];
  /** Se llama tras canjear (la cita cambió de estado) para que la pantalla recargue sus citas. */
  onCanje?: () => void;
}

const TONO_ESTADO: Record<EstadoTarjeta, BadgeTone> = {
  ACTIVA: 'info', COMPLETA: 'success', CANJEADA: 'neutral', VENCIDA: 'warning', ANULADA: 'neutral'
};

const ESTADOS_CITA_CANJEABLES = ['PROGRAMADA', 'CONFIRMADA', 'COMPLETADA'];

const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0] ?? '';

/** Tarjetas de fidelidad de un paciente: sellos, historial, canje, ajuste y enlace para compartir. */
export default function FidelidadPacientePanel({ idPaciente, nombrePaciente, telefono, esAdministrador, citas, onCanje }: FidelidadPacientePanelProps) {
  const [datos, setDatos] = useState<TarjetasPacienteApi | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [enlace, setEnlace] = useState<{ idTarjeta: number; url: string } | null>(null);
  const [whatsappManual, setWhatsappManual] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState<number | null>(null);

  const [canjeando, setCanjeando] = useState<TarjetaFidelidadApi | null>(null);
  const [idCitaCanje, setIdCitaCanje] = useState('');
  const [ajustando, setAjustando] = useState<TarjetaFidelidadApi | null>(null);
  const [cantidadAjuste, setCantidadAjuste] = useState('');
  const [motivoAjuste, setMotivoAjuste] = useState('');
  const [errorModal, setErrorModal] = useState('');
  const [enviando, setEnviando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setDatos(await pedirFidelidad<TarjetasPacienteApi>(`/api/fidelidad/pacientes/${idPaciente}/tarjetas`));
      setErrorCarga('');
    } catch (err: any) {
      setErrorCarga(err.message || 'No se pudo cargar la tarjeta de fidelidad.');
    }
  }, [idPaciente]);

  useEffect(() => {
    setDatos(null);
    setEnlace(null);
    cargar();
  }, [cargar]);

  const citasParaCanje = useMemo(() => {
    if (!canjeando) return [];
    return citas
      .filter(c =>
        c.idPaciente === idPaciente &&
        c.idServicio === canjeando.programa.idServicioPremio &&
        ESTADOS_CITA_CANJEABLES.includes(c.estadoCita) &&
        c.idTarjetaFidelidadCanje == null
      )
      .sort((a, b) => b.fechaHora.localeCompare(a.fechaHora));
  }, [canjeando, citas, idPaciente]);

  const obtenerEnlace = async (t: TarjetaFidelidadApi): Promise<string> => {
    const { url } = await pedirFidelidad<{ url: string }>(`/api/fidelidad/tarjetas/${t.id}/enlace`, { method: 'POST', body: {} });
    const completa = urlAbsoluta(url);
    setEnlace({ idTarjeta: t.id, url: completa });
    return completa;
  };

  const copiarEnlace = async (t: TarjetaFidelidadApi) => {
    setOcupada(t.id);
    try {
      const url = await obtenerEnlace(t);
      try {
        await navigator.clipboard.writeText(url);
        notify.success('Enlace copiado.');
      } catch {
        notify.info('Copie el enlace del recuadro que apareció debajo de la tarjeta.');
      }
      cargar();
    } catch (err: any) {
      notify.error(err.message || 'No se pudo generar el enlace.');
    } finally {
      setOcupada(null);
    }
  };

  const enviarWhatsapp = async (t: TarjetaFidelidadApi) => {
    let numero: string | null = null;
    try {
      numero = normalizarWhatsapp(telefono);
    } catch {
      numero = null;
    }
    if (!numero) {
      notify.error('El paciente no tiene un teléfono válido para enviar el WhatsApp.');
      return;
    }
    setOcupada(t.id);
    try {
      const url = await obtenerEnlace(t);
      const wa = enlaceWhatsapp(numero, mensajeWhatsappTarjeta(primerNombre(nombrePaciente), t.programa.nombre, url));
      if (!wa) throw new Error('No se pudo armar el mensaje de WhatsApp.');
      // Algunos navegadores móviles bloquean la ventana abierta tras una espera: queda el enlace manual.
      const ventana = window.open(wa, '_blank', 'noopener,noreferrer');
      setWhatsappManual(ventana ? null : wa);
      cargar();
    } catch (err: any) {
      notify.error(err.message || 'No se pudo generar el enlace.');
    } finally {
      setOcupada(null);
    }
  };

  const confirmarCanje = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canjeando) return;
    if (!idCitaCanje) return setErrorModal('Elija la cita en la que se usa la sesión gratis.');
    setEnviando(true);
    setErrorModal('');
    try {
      await pedirFidelidad(`/api/fidelidad/tarjetas/${canjeando.id}/canjear`, { method: 'POST', body: { idCita: Number(idCitaCanje) } });
      setCanjeando(null);
      notify.success('Sesión gratis registrada. La cita quedó completada y no se factura.');
      await cargar();
      onCanje?.();
    } catch (err: any) {
      setErrorModal(err.message || 'No se pudo registrar el canje.');
    } finally {
      setEnviando(false);
    }
  };

  const confirmarAjuste = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ajustando) return;
    const cantidad = Number(cantidadAjuste);
    if (!Number.isInteger(cantidad) || cantidad === 0) return setErrorModal('Indique un número entero distinto de cero (negativo para quitar sellos).');
    if (!motivoAjuste.trim()) return setErrorModal('Indique el motivo del ajuste.');
    setEnviando(true);
    setErrorModal('');
    try {
      await pedirFidelidad(`/api/fidelidad/tarjetas/${ajustando.id}/ajuste`, { method: 'POST', body: { cantidad, motivo: motivoAjuste.trim() } });
      setAjustando(null);
      notify.success('Ajuste registrado.');
      await cargar();
    } catch (err: any) {
      setErrorModal(err.message || 'No se pudo registrar el ajuste.');
    } finally {
      setEnviando(false);
    }
  };

  const abrirCanje = (t: TarjetaFidelidadApi) => { setErrorModal(''); setIdCitaCanje(''); setCanjeando(t); };
  const abrirAjuste = (t: TarjetaFidelidadApi) => { setErrorModal(''); setCantidadAjuste(''); setMotivoAjuste(''); setAjustando(t); };

  if (errorCarga) return <p role="alert" className="text-sm text-danger">{errorCarga}</p>;
  if (!datos) return <p role="status" className="text-sm text-fg-muted">Cargando fidelidad…</p>;
  // Sin programa activo y sin historial no hay nada que mostrar.
  if (!datos.fidelidadActiva && datos.tarjetas.length === 0) return null;

  return (
    <section aria-labelledby={`fidelidad-paciente-${idPaciente}`} className="space-y-3">
      <h3 id={`fidelidad-paciente-${idPaciente}`} className="text-heading font-semibold text-fg tracking-tight flex items-center gap-2">
        <Ticket className="w-5 h-5 text-brand" aria-hidden="true" /> Fidelidad
      </h3>

      {datos.tarjetas.length === 0 && (
        <p className="text-sm text-fg-muted">Todavía no tiene sellos. Se suman al facturar los servicios del programa.</p>
      )}

      {datos.tarjetas.map(t => {
        const premio = t.programa.servicioPremioNombre ?? 'sesión gratis';
        const abierta = t.estado === 'ACTIVA' || t.estado === 'COMPLETA';
        return (
          <Card key={t.id}>
            <CardHeader
              title={t.programa.nombre}
              description={
                t.estado === 'COMPLETA' ? `Completa: tiene ${premio} gratis disponible.`
                  : t.estado === 'ACTIVA' ? `${plural(Math.max(0, t.programa.sellosRequeridos - t.sellos), 'sello falta', 'sellos faltan')} para ${premio} gratis.`
                    : undefined
              }
              actions={<Badge tone={TONO_ESTADO[t.estado]}>{ETIQUETA_ESTADO[t.estado]}</Badge>}
            />
            <CardBody className="space-y-4">
              <div className="rounded-card p-3" style={{ backgroundColor: t.programa.colorFondo || COLOR_FONDO_RESPALDO }}>
                <FidelidadSellos sellos={t.sellos} requeridos={t.programa.sellosRequeridos} colorFondo={t.programa.colorFondo} colorTexto={t.programa.colorTexto} compacto />
              </div>
              <p className="text-sm text-fg-muted">
                <strong className="text-fg tabular-nums">{t.sellos}</strong> de {plural(t.programa.sellosRequeridos, 'sello', 'sellos')}
                {t.estado === 'ACTIVA' && t.venceEn ? ` · vence el ${formatearFecha(t.venceEn)}` : ''}
                {t.estado === 'CANJEADA' && t.canjeadaEn ? ` · canjeada el ${formatearFecha(t.canjeadaEn)}` : ''}
              </p>

              <div className="flex flex-wrap gap-2">
                {t.estado === 'COMPLETA' && (
                  <Button size="sm" onClick={() => abrirCanje(t)} icon={<Gift className="w-4 h-4" aria-hidden="true" />}>Canjear sesión gratis</Button>
                )}
                {abierta && esAdministrador && (
                  <Button size="sm" variant="outline" onClick={() => abrirAjuste(t)} icon={<SlidersHorizontal className="w-4 h-4" aria-hidden="true" />}>Ajustar sellos</Button>
                )}
                <Button size="sm" variant="outline" disabled={ocupada === t.id} onClick={() => copiarEnlace(t)} icon={<Copy className="w-4 h-4" aria-hidden="true" />}>Copiar enlace</Button>
                <Button size="sm" variant="outline" disabled={ocupada === t.id} onClick={() => enviarWhatsapp(t)} icon={<MessageCircle className="w-4 h-4" aria-hidden="true" />}>WhatsApp</Button>
              </div>

              {enlace?.idTarjeta === t.id && (
                <div>
                  <label htmlFor={`fidelidad-enlace-${t.id}`} className="block text-xs font-semibold text-fg mb-1.5">Enlace de la tarjeta</label>
                  <Input id={`fidelidad-enlace-${t.id}`} readOnly value={enlace.url} onFocus={(e: any) => e.target.select()} />
                  {whatsappManual && (
                    <a href={whatsappManual} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-semibold text-brand underline">
                      Abrir WhatsApp
                    </a>
                  )}
                </div>
              )}

              <details className="group">
                <summary className="cursor-pointer min-h-11 flex items-center gap-2 text-sm font-semibold text-fg-muted hover:text-fg">
                  <History className="w-4 h-4" aria-hidden="true" /> Historial ({t.movimientos.length})
                </summary>
                {t.movimientos.length === 0 ? (
                  <p className="text-sm text-fg-muted py-2">Sin movimientos.</p>
                ) : (
                  <ul className="divide-y divide-border text-sm">
                    {t.movimientos.map(m => (
                      <li key={m.id} className="py-2 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-fg">{ETIQUETA_MOVIMIENTO[m.tipo]}</p>
                          <p className="text-xs text-fg-muted break-words">
                            {formatearFecha(m.creadoEn)}
                            {m.facturaConsecutivo ? ` · comprobante ${m.facturaConsecutivo}` : m.idFactura ? ` · factura #${m.idFactura}` : ''}
                            {m.idCita ? ` · cita #${m.idCita}` : ''}
                            {m.motivo ? ` · ${m.motivo}` : ''}
                          </p>
                        </div>
                        <span className={`font-semibold tabular-nums shrink-0 ${m.cantidad < 0 ? 'text-danger' : 'text-success'}`}>
                          {m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            </CardBody>
          </Card>
        );
      })}

      <ResponsiveModal
        open={canjeando != null}
        onClose={() => setCanjeando(null)}
        title="Canjear sesión gratis"
        icon={<Gift aria-hidden="true" />}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCanjeando(null)}>Cancelar</Button>
            <Button type="submit" form="form-fidelidad-canje" disabled={enviando || citasParaCanje.length === 0}>{enviando ? 'Registrando…' : 'Registrar canje'}</Button>
          </>
        }
      >
        <form id="form-fidelidad-canje" onSubmit={confirmarCanje} className="space-y-4">
          {errorModal && <p role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-xs text-danger font-semibold">{errorModal}</p>}
          <p className="text-sm text-fg-muted">
            La sesión gratis no genera comprobante: la cita queda completada, marcada como canje de fidelidad, y no se factura.
          </p>
          {citasParaCanje.length === 0 ? (
            <p className="text-sm text-fg">
              El paciente no tiene una cita de «{canjeando?.programa.servicioPremioNombre ?? 'el servicio de premio'}» pendiente o completada sin facturar. Agende la cita primero.
            </p>
          ) : (
            <Field label="Cita" required>
              <Select value={idCitaCanje} onChange={(e: any) => setIdCitaCanje(e.target.value)}>
                <option value="">Elija una cita…</option>
                {citasParaCanje.map(c => (
                  <option key={c.id} value={String(c.id)}>{c.fechaHora.replace('T', ' ')} · {c.estadoCita.toLowerCase()}</option>
                ))}
              </Select>
            </Field>
          )}
        </form>
      </ResponsiveModal>

      <ResponsiveModal
        open={ajustando != null}
        onClose={() => setAjustando(null)}
        title="Ajustar sellos"
        icon={<SlidersHorizontal aria-hidden="true" />}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAjustando(null)}>Cancelar</Button>
            <Button type="submit" form="form-fidelidad-ajuste" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar ajuste'}</Button>
          </>
        }
      >
        <form id="form-fidelidad-ajuste" onSubmit={confirmarAjuste} className="space-y-4">
          {errorModal && <p role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-xs text-danger font-semibold">{errorModal}</p>}
          <Field label="Sellos a sumar (o restar)" required hint="Use un número negativo para quitar sellos, por ejemplo -1.">
            <Input type="number" inputMode="numeric" step={1} value={cantidadAjuste} onChange={(e: any) => setCantidadAjuste(e.target.value)} />
          </Field>
          <Field label="Motivo" required hint="Queda en el historial de la tarjeta.">
            <Input type="text" maxLength={255} value={motivoAjuste} onChange={(e: any) => setMotivoAjuste(e.target.value)} />
          </Field>
        </form>
      </ResponsiveModal>
    </section>
  );
}
