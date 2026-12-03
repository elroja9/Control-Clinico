import React, { useState } from 'react';
import { CuentaCobrar, Patient, SaldoFavorCliente } from '../data/mockData';
import { Wallet, AlertCircle, DollarSign, PiggyBank, Undo2 } from 'lucide-react';
import { fechaCR } from '../utils/fechaCR';
import { StatCard } from './ui/StatCard';
import { Card } from './ui/Card';
import { ResponsiveModal } from './ui/ResponsiveModal';
import { SegmentedControl } from './ui/SegmentedControl';
import { Badge, type BadgeTone } from './ui/Badge';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { EmptyState } from './ui/EmptyState';
import { notify } from './ui/Feedback';
import { colones, fechaCorta, plazoVencimiento, useCatalogosHacienda } from '../utils/facturacion';

interface CxCManagerProps {
  cxc: CuentaCobrar[];
  patients: Patient[];
  onRegistrarPago: (idCuentaCobrar: number, monto: number, medioPago: string, referencia: string, fecha: string) => Promise<void>;
  saldosFavor: SaldoFavorCliente[];
  onAplicarSaldoFavor: (idSaldo: number, idCuentaCobrar: number, monto: number) => Promise<void>;
  onDevolverSaldoFavor: (idSaldo: number, devolucion: { monto: number; medioPago: string; referencia: string; fecha: string }) => Promise<void>;
  puedeGestionarSaldos?: boolean; // solo Administrador: aplicar y devolver saldos a favor
  soloLectura?: boolean; // Contador: sin registrar abonos
  /** Cómo se llama a la persona atendida en esta empresa (singular, minúscula): «cliente», «paciente»… */
  persona?: string;
}

// Con la fecha de hoy en Costa Rica: con la fecha UTC, después de las 6 p.m. una cuenta que vence
// hoy ya aparecía VENCIDA.
function estadoEfectivo(c: CuentaCobrar): 'PENDIENTE' | 'VENCIDA' | 'PAGADA' | 'ANULADA' {
  if (c.estado !== 'PENDIENTE') return c.estado;
  return c.fechaVencimiento < fechaCR() ? 'VENCIDA' : 'PENDIENTE';
}

const ESTADO_TONO: Record<string, BadgeTone> = {
  PENDIENTE: 'warning',
  VENCIDA: 'danger',
  PAGADA: 'success',
  ANULADA: 'neutral'
};

const ESTADO_ETIQUETA: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  VENCIDA: 'Vencida',
  PAGADA: 'Pagada',
  ANULADA: 'Anulada'
};

/** Etiqueta legible del estado; una cuenta con abonos y saldo por cobrar se muestra como «Abono parcial». */
function etiquetaEstado(estado: string, c: CuentaCobrar): string {
  if (estado === 'PENDIENTE' && c.saldoPendiente > 0 && c.saldoPendiente < c.montoTotal) return 'Abono parcial';
  return ESTADO_ETIQUETA[estado] ?? estado;
}

const SALDO_TONO: Record<string, BadgeTone> = {
  DISPONIBLE: 'success',
  AGOTADO: 'neutral',
  REVERTIDO: 'neutral'
};

const FILTROS = [['TODAS', 'Todas'], ['PENDIENTE', 'Al día'], ['VENCIDA', 'Vencidas'], ['PAGADA', 'Pagadas']] as const;

/** Monto como texto con 2 decimales para un campo numérico (el servidor acepta el saldo exacto). */
const textoMonto = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

export default function CxCManager({ cxc, patients, onRegistrarPago, saldosFavor, onAplicarSaldoFavor, onDevolverSaldoFavor, puedeGestionarSaldos = false, soloLectura = false, persona = 'paciente' }: CxCManagerProps) {
  const { catalogos } = useCatalogosHacienda();
  const mediosPago = catalogos?.mediosPago ?? [];
  const nombreMedioPago = (codigo: string | null) => (codigo ? mediosPago.find(m => m.codigo === codigo)?.descripcion ?? codigo : '');

  const [filtro, setFiltro] = useState<'TODAS' | 'PENDIENTE' | 'VENCIDA' | 'PAGADA'>('TODAS');
  const [abonandoId, setAbonandoId] = useState<number | null>(null);
  const [montoAbono, setMontoAbono] = useState('');
  const [medioPagoAbono, setMedioPagoAbono] = useState('');
  const [fechaAbono, setFechaAbono] = useState('');
  const [referenciaAbono, setReferenciaAbono] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  // Saldo a favor: aplicar a una factura pendiente o devolver
  const [aplicandoId, setAplicandoId] = useState<number | null>(null);
  const [cuentaDestinoId, setCuentaDestinoId] = useState('');
  const [montoAplicar, setMontoAplicar] = useState('');
  const [devolviendoId, setDevolviendoId] = useState<number | null>(null);
  const [montoDevolucion, setMontoDevolucion] = useState('');
  const [medioPagoDevolucion, setMedioPagoDevolucion] = useState('');
  const [fechaDevolucion, setFechaDevolucion] = useState('');
  const [referenciaDevolucion, setReferenciaDevolucion] = useState('');

  const nombrePaciente = (idPaciente: number, cuenta?: CuentaCobrar) =>
    patients.find(p => p.id === idPaciente)?.nombreCompleto || cuenta?.receptorNombre || `${persona.charAt(0).toUpperCase()}${persona.slice(1)} #${idPaciente}`;
  const nombreCliente = (s: SaldoFavorCliente) =>
    patients.find(p => p.id === s.idPaciente)?.nombreCompleto || s.clienteNombre || `${persona.charAt(0).toUpperCase()}${persona.slice(1)} #${s.idPaciente}`;
  const origenTexto = (s: SaldoFavorCliente) => {
    const ref = s.consecutivoOrigen ? ` ${s.consecutivoOrigen}` : '';
    return s.origen === 'ANULACION' ? `Anulación de factura${ref}` : `Nota de crédito${ref}`;
  };

  // Cuenta cuyo abono se está registrando (se muestra en un modal)
  const cuentaAbono = abonandoId != null ? cxc.find(c => c.id === abonandoId) ?? null : null;
  const saldoAplicando = aplicandoId != null ? saldosFavor.find(s => s.id === aplicandoId) ?? null : null;
  const saldoDevolviendo = devolviendoId != null ? saldosFavor.find(s => s.id === devolviendoId) ?? null : null;
  // Facturas pendientes del MISMO cliente del saldo que se aplica
  const cuentasDelCliente = saldoAplicando ? cxc.filter(c => c.estado === 'PENDIENTE' && c.idPaciente === saldoAplicando.idPaciente) : [];
  const cuentaDestino = cuentasDelCliente.find(c => String(c.id) === cuentaDestinoId) ?? null;

  // Las vencidas primero (por fecha de vencimiento): es lo que tesorería tiene que gestionar hoy.
  const ordenadas = [...cxc].sort((a, b) =>
    Number(estadoEfectivo(b) === 'VENCIDA') - Number(estadoEfectivo(a) === 'VENCIDA') || a.fechaVencimiento.localeCompare(b.fechaVencimiento));
  const visibles = ordenadas.filter(c => filtro === 'TODAS' || estadoEfectivo(c) === filtro);

  const saldoPorCobrar = cxc.filter(c => c.estado === 'PENDIENTE').reduce((s, c) => s + c.saldoPendiente, 0);
  const totalVencido = cxc.filter(c => estadoEfectivo(c) === 'VENCIDA').reduce((s, c) => s + c.saldoPendiente, 0);
  // Lo cobrado de cuentas anuladas ya pasó a ser saldo a favor del cliente: no cuenta como cobrado.
  const totalCobrado = cxc.filter(c => c.estado !== 'ANULADA').reduce((s, c) => s + c.pagos.reduce((sp, p) => sp + p.monto, 0), 0);
  const totalSaldoFavor = saldosFavor.filter(s => s.estado === 'DISPONIBLE').reduce((s, x) => s + x.saldoDisponible, 0);
  // Los revertidos (nota rechazada por Hacienda) no se muestran: ya no existen.
  const saldosVisibles = saldosFavor.filter(s => s.estado !== 'REVERTIDO');

  const abrirAbono = (c: CuentaCobrar) => {
    setAbonandoId(c.id);
    setMontoAbono('');
    setMedioPagoAbono('');
    setFechaAbono(fechaCR());
    setReferenciaAbono('');
    setError('');
  };

  const confirmarAbono = async (c: CuentaCobrar) => {
    const monto = parseFloat(montoAbono);
    if (!Number.isFinite(monto) || monto <= 0) {
      setError('Indique un monto válido.');
      return;
    }
    if (monto > c.saldoPendiente + 0.005) {
      setError(`El abono no puede superar el saldo pendiente (${colones(c.saldoPendiente)}).`);
      return;
    }
    if (!medioPagoAbono) {
      setError('Seleccione el medio de pago.');
      return;
    }
    if (!fechaAbono) {
      setError('Indique la fecha del abono.');
      return;
    }
    setGuardando(true);
    setError('');
    try {
      await onRegistrarPago(c.id, monto, medioPagoAbono, referenciaAbono.trim(), fechaAbono);
      setAbonandoId(null);
      const saldoRestante = Math.max(0, Math.round((c.saldoPendiente - monto) * 100) / 100);
      notify.success(saldoRestante > 0
        ? `Abono de ${colones(monto)} registrado. Saldo pendiente: ${colones(saldoRestante)}.`
        : 'Factura pagada en su totalidad.');
    } catch (err: any) {
      setError(err.message || 'No se pudo registrar el abono.');
    } finally {
      setGuardando(false);
    }
  };

  const abrirAplicar = (s: SaldoFavorCliente) => {
    setAplicandoId(s.id);
    setCuentaDestinoId('');
    setMontoAplicar('');
    setError('');
  };

  // Al elegir la factura se propone el máximo que se puede aplicar.
  const elegirCuentaDestino = (idCuenta: string) => {
    setCuentaDestinoId(idCuenta);
    const cuenta = cuentasDelCliente.find(c => String(c.id) === idCuenta);
    if (cuenta && saldoAplicando) setMontoAplicar(textoMonto(Math.min(cuenta.saldoPendiente, saldoAplicando.saldoDisponible)));
  };

  const confirmarAplicar = async (s: SaldoFavorCliente) => {
    const monto = parseFloat(montoAplicar);
    if (!cuentaDestino) {
      setError('Seleccione la factura pendiente a la que se aplica el saldo.');
      return;
    }
    if (!Number.isFinite(monto) || monto <= 0) {
      setError('Indique un monto válido.');
      return;
    }
    if (monto > s.saldoDisponible + 0.005) {
      setError(`El monto no puede superar el saldo a favor disponible (${colones(s.saldoDisponible)}).`);
      return;
    }
    if (monto > cuentaDestino.saldoPendiente + 0.005) {
      setError(`El monto no puede superar el saldo pendiente de la factura (${colones(cuentaDestino.saldoPendiente)}).`);
      return;
    }
    setGuardando(true);
    setError('');
    try {
      await onAplicarSaldoFavor(s.id, cuentaDestino.id, monto);
      setAplicandoId(null);
    } catch (err: any) {
      setError(err.message || 'No se pudo aplicar el saldo a favor.');
    } finally {
      setGuardando(false);
    }
  };

  const abrirDevolver = (s: SaldoFavorCliente) => {
    setDevolviendoId(s.id);
    setMontoDevolucion(textoMonto(s.saldoDisponible));
    setMedioPagoDevolucion('');
    setFechaDevolucion(fechaCR());
    setReferenciaDevolucion('');
    setError('');
  };

  const confirmarDevolver = async (s: SaldoFavorCliente) => {
    const monto = parseFloat(montoDevolucion);
    if (!Number.isFinite(monto) || monto <= 0) {
      setError('Indique un monto válido.');
      return;
    }
    if (monto > s.saldoDisponible + 0.005) {
      setError(`La devolución no puede superar el saldo a favor disponible (${colones(s.saldoDisponible)}).`);
      return;
    }
    if (!medioPagoDevolucion) {
      setError('Seleccione el medio de pago de la devolución.');
      return;
    }
    if (!fechaDevolucion) {
      setError('Indique la fecha de la devolución.');
      return;
    }
    setGuardando(true);
    setError('');
    try {
      await onDevolverSaldoFavor(s.id, { monto, medioPago: medioPagoDevolucion, referencia: referenciaDevolucion.trim(), fecha: fechaDevolucion });
      setDevolviendoId(null);
    } catch (err: any) {
      setError(err.message || 'No se pudo registrar la devolución.');
    } finally {
      setGuardando(false);
    }
  };

  const labelCls = 'block text-fg font-semibold mb-1.5 text-xs';
  const alerta = error && (
    <div role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-1.5">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{error}</span>
    </div>
  );

  return (
    <section aria-labelledby="cxc-titulo">
      <div className="mb-4">
        <h3 id="cxc-titulo" className="text-heading font-semibold text-fg tracking-tight">Cuentas por Cobrar</h3>
        <p className="text-body text-fg-muted">Facturas emitidas a crédito y sus abonos</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <StatCard label="Saldo por cobrar" value={colones(saldoPorCobrar)} icon={<Wallet />} className="bg-warning-soft border-warning/25" />
        <StatCard label="De eso, vencido" value={colones(totalVencido)} icon={<AlertCircle />} className={totalVencido > 0 ? 'bg-danger-soft border-danger/25' : undefined} />
        <StatCard label="Cobrado (abonos)" value={colones(totalCobrado)} icon={<DollarSign />} className="bg-success-soft border-success/25" />
        <StatCard label="Saldo a favor de clientes" value={colones(totalSaldoFavor)} icon={<PiggyBank />} className={totalSaldoFavor > 0 ? 'bg-info-soft border-info/25' : undefined} />
      </div>

      {saldosVisibles.length > 0 && (
        <Card className="mb-4">
          <div className="p-3 sm:p-4 border-b border-border">
            <h4 className="text-body font-semibold text-fg">Saldos a favor</h4>
            <p className="text-xs text-fg-muted">Dinero que el cliente ya pagó y no corresponde a ninguna factura: se aplica a otra factura suya pendiente o se devuelve.</p>
          </div>
          <ul className="divide-y divide-border">
            {saldosVisibles.map(s => (
              <li key={s.id} className="p-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-fg text-body block">{nombreCliente(s)}</span>
                    <span className="text-xs text-fg-muted block">{origenTexto(s)} &middot; {fechaCorta(s.fechaCreacion ?? s.creadoEn)}</span>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-right tabular-nums">
                      <span className="block text-body font-semibold text-fg">{colones(s.saldoDisponible)}</span>
                      <span className="block text-caption text-fg-subtle">disponible de {colones(s.monto)}</span>
                    </div>
                    <Badge tone={SALDO_TONO[s.estado]}>{s.estado === 'DISPONIBLE' ? 'DISPONIBLE' : 'AGOTADO'}</Badge>
                  </div>
                </div>

                {s.movimientos.length > 0 && (
                  <ul className="mt-2 pl-3 border-l-2 border-border space-y-0.5" aria-label="Movimientos del saldo a favor">
                    {s.movimientos.map(m => (
                      <li key={m.id} className="text-xs text-fg-muted tabular-nums">
                        {fechaCorta(m.fecha)} &middot; {m.tipo === 'APLICACION' ? 'Aplicado a factura' : 'Devuelto'} {colones(m.monto)}
                        {m.medioPago ? ` · ${nombreMedioPago(m.medioPago)}` : ''}{m.referencia ? ` (${m.referencia})` : ''}
                      </li>
                    ))}
                  </ul>
                )}

                {puedeGestionarSaldos && !soloLectura && s.estado === 'DISPONIBLE' && (
                  <div className="mt-3 flex flex-col sm:flex-row gap-2">
                    <Button variant="secondary" className="min-h-11" onClick={() => abrirAplicar(s)}>
                      <PiggyBank className="w-4 h-4" aria-hidden="true" /> Aplicar a factura pendiente
                    </Button>
                    <Button variant="ghost" className="min-h-11" onClick={() => abrirDevolver(s)}>
                      <Undo2 className="w-4 h-4" aria-hidden="true" /> Registrar devolución
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <div className="p-3 sm:p-4 border-b border-border">
          <SegmentedControl
            ariaLabel="Filtrar cuentas por cobrar"
            size="sm"
            value={filtro}
            onChange={(v) => setFiltro(v)}
            options={FILTROS.map(([f, etiqueta]) => ({ value: f, label: etiqueta }))}
            className="sm:w-auto sm:inline-flex max-w-full overflow-x-auto [&>button]:shrink-0 [&>button]:min-w-max [&>button]:min-h-11 [&>button]:whitespace-nowrap"
          />
        </div>

        {visibles.length === 0 && (
          <EmptyState icon={<Wallet />} title="Sin cuentas por cobrar" description="No hay cuentas por cobrar en este filtro." />
        )}

        <ul className="divide-y divide-border">
        {visibles.map(c => {
          const estado = estadoEfectivo(c);
          const plazo = c.estado === 'PENDIENTE' ? plazoVencimiento(c.fechaVencimiento) : null;
          return (
            <li key={c.id} className="p-4 hover:bg-surface-muted/40 transition-colors">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-fg text-body block">{nombrePaciente(c.idPaciente, c)}</span>
                  <span className="text-xs text-fg-muted block">
                    Factura {c.facturaConsecutivo} &middot; Emitida {fechaCorta(c.fechaEmision)} &middot; {c.plazoDias} días &middot; Vence {fechaCorta(c.fechaVencimiento)}
                    {plazo && <span className={`font-semibold ${plazo.vencida ? 'text-danger' : 'text-fg'}`}> ({plazo.texto})</span>}
                  </span>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-right tabular-nums">
                    <span className="block text-body font-semibold text-fg">{colones(c.saldoPendiente)}</span>
                    <span className="block text-caption text-fg-subtle">de {colones(c.montoTotal)}</span>
                  </div>
                  <Badge tone={ESTADO_TONO[estado]}>{etiquetaEstado(estado, c)}</Badge>
                  {!soloLectura && c.estado === 'PENDIENTE' && (
                    <button
                      type="button"
                      onClick={() => abrirAbono(c)}
                      title="Registrar abono"
                      className="w-11 h-11 flex items-center justify-center rounded-control text-success hover:bg-success-soft"
                      aria-label={`Registrar abono de ${nombrePaciente(c.idPaciente, c)}, factura ${c.facturaConsecutivo}`}
                    >
                      <DollarSign className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {c.pagos.length > 0 && (
                <ul className="mt-2 pl-3 border-l-2 border-border space-y-0.5" aria-label="Abonos">
                  {c.pagos.map(p => (
                    <li key={p.id} className="text-xs text-fg-muted tabular-nums">
                      {fechaCorta(p.fecha)} &middot; {colones(p.monto)} &middot; {nombreMedioPago(p.medioPago)}{p.referencia ? ` (${p.referencia})` : ''}
                      {p.registradoPor ? ` · ${p.registradoPor}` : ''}
                    </li>
                  ))}
                </ul>
              )}
              {c.estado === 'ANULADA' && c.pagos.length > 0 && (
                <p className="mt-1 text-xs text-fg-subtle">Factura anulada: lo cobrado quedó como saldo a favor del cliente.</p>
              )}

            </li>
          );
        })}
        </ul>
      </Card>

      {/* Abono */}
      <ResponsiveModal
        open={cuentaAbono != null}
        onClose={() => setAbonandoId(null)}
        title={cuentaAbono ? `Registrar abono · ${nombrePaciente(cuentaAbono.idPaciente, cuentaAbono)}` : 'Registrar abono'}
        icon={<DollarSign aria-hidden="true" />}
        size="sm"
        footer={cuentaAbono && (
          <>
            <Button variant="ghost" onClick={() => setAbonandoId(null)}>Cancelar</Button>
            <Button onClick={() => confirmarAbono(cuentaAbono)} disabled={guardando}>
              {guardando ? 'Guardando…' : 'Registrar abono'}
            </Button>
          </>
        )}
      >
        {cuentaAbono && (
          <div className="space-y-4">
            <dl className="p-3 rounded-control bg-surface-muted border border-border text-sm space-y-1">
              <div className="flex justify-between gap-3"><dt className="text-fg-muted">Factura</dt><dd className="font-medium text-fg text-right break-all">{cuentaAbono.facturaConsecutivo}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-fg-muted">Saldo pendiente</dt><dd className="font-semibold text-fg tabular-nums">{colones(cuentaAbono.saldoPendiente)}</dd></div>
            </dl>
            {alerta}
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label htmlFor={`cxc-monto-${cuentaAbono.id}`} className={labelCls}>Monto (₡)</label>
                <div className="flex gap-2">
                  <Input id={`cxc-monto-${cuentaAbono.id}`} type="number" min="0" step="0.01" inputMode="decimal" value={montoAbono} onChange={(e: any) => setMontoAbono(e.target.value)} className="tabular-nums" />
                  <Button type="button" variant="secondary" className="min-h-11 shrink-0" onClick={() => setMontoAbono(textoMonto(cuentaAbono.saldoPendiente))}>
                    Cobrar saldo completo
                  </Button>
                </div>
              </div>
              <div>
                <label htmlFor={`cxc-medio-${cuentaAbono.id}`} className={labelCls}>Medio de pago</label>
                <Select id={`cxc-medio-${cuentaAbono.id}`} value={medioPagoAbono} onChange={(e: any) => setMedioPagoAbono(e.target.value)}>
                  <option value="">Seleccione…</option>
                  {mediosPago.map(m => (
                    <option key={m.codigo} value={m.codigo}>{m.descripcion}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label htmlFor={`cxc-fecha-${cuentaAbono.id}`} className={labelCls}>Fecha del abono</label>
                <Input id={`cxc-fecha-${cuentaAbono.id}`} type="date" min={cuentaAbono.fechaEmision.slice(0, 10)} max={fechaCR()} value={fechaAbono} onChange={(e: any) => setFechaAbono(e.target.value)} />
              </div>
              <div>
                <label htmlFor={`cxc-ref-${cuentaAbono.id}`} className={labelCls}>Referencia</label>
                <Input id={`cxc-ref-${cuentaAbono.id}`} type="text" value={referenciaAbono} onChange={(e: any) => setReferenciaAbono(e.target.value)} placeholder="ej: # comprobante SINPE" />
              </div>
            </div>
          </div>
        )}
      </ResponsiveModal>

      {/* Aplicar saldo a favor a una factura pendiente del mismo cliente */}
      <ResponsiveModal
        open={saldoAplicando != null}
        onClose={() => setAplicandoId(null)}
        title={saldoAplicando ? `Aplicar saldo a favor · ${nombreCliente(saldoAplicando)}` : 'Aplicar saldo a favor'}
        icon={<PiggyBank aria-hidden="true" />}
        size="sm"
        footer={saldoAplicando && (
          <>
            <Button variant="ghost" onClick={() => setAplicandoId(null)}>Cancelar</Button>
            <Button onClick={() => confirmarAplicar(saldoAplicando)} disabled={guardando || cuentasDelCliente.length === 0}>
              {guardando ? 'Guardando…' : 'Aplicar saldo'}
            </Button>
          </>
        )}
      >
        {saldoAplicando && (
          <div className="space-y-4">
            <dl className="p-3 rounded-control bg-surface-muted border border-border text-sm space-y-1">
              <div className="flex justify-between gap-3"><dt className="text-fg-muted">Origen</dt><dd className="font-medium text-fg text-right">{origenTexto(saldoAplicando)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-fg-muted">Saldo a favor disponible</dt><dd className="font-semibold text-fg tabular-nums">{colones(saldoAplicando.saldoDisponible)}</dd></div>
            </dl>
            {alerta}
            {cuentasDelCliente.length === 0 ? (
              <p className="text-sm text-fg-muted">Este cliente no tiene facturas pendientes. Puede aplicar el saldo cuando le emita una factura a crédito, o registrar una devolución.</p>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label htmlFor="cxc-saldo-cuenta" className={labelCls}>Factura pendiente</label>
                  <Select id="cxc-saldo-cuenta" value={cuentaDestinoId} onChange={(e: any) => elegirCuentaDestino(e.target.value)}>
                    <option value="">Seleccione…</option>
                    {cuentasDelCliente.map(c => (
                      <option key={c.id} value={c.id}>Factura {c.facturaConsecutivo} · saldo {colones(c.saldoPendiente)}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label htmlFor="cxc-saldo-monto" className={labelCls}>Monto a aplicar (₡)</label>
                  <Input id="cxc-saldo-monto" type="number" min="0" step="0.01" inputMode="decimal" value={montoAplicar} onChange={(e: any) => setMontoAplicar(e.target.value)} className="tabular-nums" />
                </div>
              </div>
            )}
          </div>
        )}
      </ResponsiveModal>

      {/* Devolución de saldo a favor */}
      <ResponsiveModal
        open={saldoDevolviendo != null}
        onClose={() => setDevolviendoId(null)}
        title={saldoDevolviendo ? `Registrar devolución · ${nombreCliente(saldoDevolviendo)}` : 'Registrar devolución'}
        icon={<Undo2 aria-hidden="true" />}
        size="sm"
        footer={saldoDevolviendo && (
          <>
            <Button variant="ghost" onClick={() => setDevolviendoId(null)}>Cancelar</Button>
            <Button onClick={() => confirmarDevolver(saldoDevolviendo)} disabled={guardando}>
              {guardando ? 'Guardando…' : 'Registrar devolución'}
            </Button>
          </>
        )}
      >
        {saldoDevolviendo && (
          <div className="space-y-4">
            <dl className="p-3 rounded-control bg-surface-muted border border-border text-sm space-y-1">
              <div className="flex justify-between gap-3"><dt className="text-fg-muted">Origen</dt><dd className="font-medium text-fg text-right">{origenTexto(saldoDevolviendo)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-fg-muted">Saldo a favor disponible</dt><dd className="font-semibold text-fg tabular-nums">{colones(saldoDevolviendo.saldoDisponible)}</dd></div>
            </dl>
            <p className="text-xs text-fg-muted">La devolución del dinero se hace fuera del sistema; aquí solo queda registrada.</p>
            {alerta}
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label htmlFor="cxc-dev-monto" className={labelCls}>Monto (₡)</label>
                <Input id="cxc-dev-monto" type="number" min="0" step="0.01" inputMode="decimal" value={montoDevolucion} onChange={(e: any) => setMontoDevolucion(e.target.value)} className="tabular-nums" />
              </div>
              <div>
                <label htmlFor="cxc-dev-medio" className={labelCls}>Medio de pago</label>
                <Select id="cxc-dev-medio" value={medioPagoDevolucion} onChange={(e: any) => setMedioPagoDevolucion(e.target.value)}>
                  <option value="">Seleccione…</option>
                  {mediosPago.map(m => (
                    <option key={m.codigo} value={m.codigo}>{m.descripcion}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label htmlFor="cxc-dev-fecha" className={labelCls}>Fecha de la devolución</label>
                <Input id="cxc-dev-fecha" type="date" max={fechaCR()} value={fechaDevolucion} onChange={(e: any) => setFechaDevolucion(e.target.value)} />
              </div>
              <div>
                <label htmlFor="cxc-dev-ref" className={labelCls}>Referencia</label>
                <Input id="cxc-dev-ref" type="text" value={referenciaDevolucion} onChange={(e: any) => setReferenciaDevolucion(e.target.value)} placeholder="ej: # de transferencia" />
              </div>
            </div>
          </div>
        )}
      </ResponsiveModal>
    </section>
  );
}
