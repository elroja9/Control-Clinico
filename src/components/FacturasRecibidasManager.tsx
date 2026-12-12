import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Ban, ChevronDown, Download, FileText, Inbox, RefreshCw, Search, Settings, SlidersHorizontal } from 'lucide-react';
import type { FacturaCorreo } from '../data/mockData';
import { notify } from './ui/Feedback';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { EmptyState } from './ui/EmptyState';
import { IconButton } from './ui/IconButton';
import { Input } from './ui/Input';
import { ResponsiveModal } from './ui/ResponsiveModal';
import { Select } from './ui/Select';
import { StatCard } from './ui/StatCard';
import { useDebouncedValue } from './hacienda/haciendaCliente';
import { colones, fechaCorta } from '../utils/facturacion';
import { fechaCR } from '../utils/fechaCR';
import { nombreTipoDocumento, type FacturaCorreoResumen } from '../utils/comprobanteRecibido';
import { DetalleComprobanteModal, pedirJson, TEXTO_ESTADO_CORREO, TONO_ESTADO_CORREO } from './DetalleComprobante';
import ImportarComprobanteModal, {
  ResultadoImportacion,
  type FuenteImportacion,
  type ImportarXmlPayload,
  type ImportarXmlResultado
} from './ImportarComprobanteModal';

// Pantalla "Facturas recibidas": comprobantes de proveedores que el servidor leyó del buzón de la
// empresa (server/correoProveedores.ts). Permite consultar el detalle completo, importarlos como
// cuenta por pagar (con clasificación de crédito fiscal) o descartarlos.

interface Props {
  onImportarXml: (payload: ImportarXmlPayload) => Promise<ImportarXmlResultado>;
  /** Avisa a App que cambió la cantidad de pendientes (importar, descartar, revisar) para refrescar la insignia del menú. */
  onCambioPendientes?: () => void;
  /** Navega a Cuentas por pagar (enlace "Ver cuenta" de una factura importada). */
  onVerCuentas?: () => void;
  /** Navega a la configuración del correo entrante. */
  onIrConfiguracionCorreo?: () => void;
  soloLectura?: boolean; // Contador y Profesional: solo consulta (sin revisar, importar ni descartar)
}

type FiltroEstado = 'PENDIENTE' | 'IMPORTADA' | 'DESCARTADA' | 'TODAS';

const labelCls = 'block text-fg font-semibold mb-1.5 text-xs';
const MOTIVO_MAX = 255;
const RANGO = 'RANGO';
const NOMBRES_MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Primer y último día de un mes 'YYYY-MM'. */
function rangoDelMes(mes: string): { desde: string; hasta: string } {
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(a, m, 0).getDate();
  return { desde: `${mes}-01`, hasta: `${mes}-${String(ultimo).padStart(2, '0')}` };
}

/** Los últimos 12 meses, contando desde hoy en hora de Costa Rica (el más reciente primero). */
function ultimosMeses(): { valor: string; etiqueta: string }[] {
  const [a, m] = fechaCR().split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(a, m - 1 - i, 1);
    return {
      valor: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      etiqueta: `${NOMBRES_MES[d.getMonth()]} ${d.getFullYear()}`
    };
  });
}

export default function FacturasRecibidasManager({ onImportarXml, onCambioPendientes, onVerCuentas, onIrConfiguracionCorreo, soloLectura = false }: Props) {
  const [estado, setEstado] = useState<FiltroEstado>('PENDIENTE');
  const [periodo, setPeriodo] = useState(''); // '' = todos, 'YYYY-MM' o RANGO
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false); // solo móvil
  const q = useDebouncedValue(busqueda.trim(), 400);
  const meses = ultimosMeses();

  const [facturas, setFacturas] = useState<FacturaCorreo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [pendientes, setPendientes] = useState(0);
  const [recarga, setRecarga] = useState(0);

  const [revisando, setRevisando] = useState(false);
  const [sinBuzon, setSinBuzon] = useState(false);

  const [idDetalle, setIdDetalle] = useState<number | null>(null);
  const [fuenteImportar, setFuenteImportar] = useState<FuenteImportacion | null>(null);
  const [resultado, setResultado] = useState<ImportarXmlResultado | null>(null);

  const [descartando, setDescartando] = useState<FacturaCorreo | null>(null);
  const [motivo, setMotivo] = useState('');
  const [errorDescarte, setErrorDescarte] = useState('');
  const [guardandoDescarte, setGuardandoDescarte] = useState(false);

  const rango = periodo === RANGO ? { desde, hasta } : periodo ? rangoDelMes(periodo) : { desde: '', hasta: '' };
  const hayFiltrosActivos = estado !== 'PENDIENTE' || periodo !== '' || q !== '';

  useEffect(() => {
    let cancelado = false;
    setCargando(true);
    const params = new URLSearchParams({ estado });
    if (rango.desde) params.set('desde', rango.desde);
    if (rango.hasta) params.set('hasta', rango.hasta);
    if (q) params.set('q', q);
    pedirJson<FacturaCorreo[]>(`/api/facturas-correo?${params.toString()}`)
      .then(f => { if (!cancelado) { setFacturas(Array.isArray(f) ? f : []); setError(''); } })
      .catch(err => { if (!cancelado) { setFacturas([]); setError(err.message || 'No se pudo cargar la lista.'); } })
      .finally(() => { if (!cancelado) setCargando(false); });
    pedirJson<FacturaCorreoResumen>('/api/facturas-correo/resumen')
      .then(r => { if (!cancelado && typeof r?.pendientes === 'number') setPendientes(r.pendientes); })
      .catch(() => { /* la insignia es informativa */ });
    return () => { cancelado = true; };
    // rango se deriva de periodo/desde/hasta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado, periodo, desde, hasta, q, recarga]);

  const refrescar = useCallback(() => {
    setRecarga(n => n + 1);
    onCambioPendientes?.();
  }, [onCambioPendientes]);

  const totalMonto = facturas.reduce((s, f) => s + (f.tipoDocumento === '03' ? -f.montoTotal : f.montoTotal), 0);

  const revisarAhora = async () => {
    setRevisando(true);
    try {
      const res = await fetch('/api/facturas-correo/revisar-ahora', { method: 'POST' });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) {
        // 400: la empresa no tiene configurado el buzón de correo entrante.
        if (res.status === 400 && /correo entrante/i.test(String(r.error ?? ''))) setSinBuzon(true);
        throw new Error(r.error || 'No se pudo revisar el correo.');
      }
      setSinBuzon(false);
      const partes = [
        r.nuevos ? `${r.nuevos} factura(s) nueva(s)` : 'Sin facturas nuevas',
        r.yaRegistrados ? `${r.yaRegistrados} ya estaban registradas` : '',
        `${r.revisados} correo(s) revisado(s)`,
        r.buzonAlDia ? '' : 'quedan correos por revisar en la próxima pasada'
      ].filter(Boolean);
      notify.success(partes.join(' · ') + '.');
      for (const f of (r.carpetasConError ?? []) as { carpeta: string; error: string }[]) {
        notify.warning(`No se pudo revisar la carpeta "${f.carpeta}": ${f.error}`);
      }
      refrescar();
    } catch (err: any) {
      notify.error(err.message || 'No se pudo revisar el correo.');
    } finally {
      setRevisando(false);
    }
  };

  const abrirDescarte = (f: FacturaCorreo) => {
    setDescartando(f);
    setMotivo('');
    setErrorDescarte('');
  };

  const confirmarDescarte = async () => {
    if (!descartando) return;
    setGuardandoDescarte(true);
    setErrorDescarte('');
    try {
      await pedirJson(`/api/facturas-correo/${descartando.id}/estado`, 'POST', {
        estado: 'DESCARTADA',
        motivoDescarte: motivo.trim() || 'Descartada desde la bandeja'
      });
      setDescartando(null);
      notify.success('Comprobante descartado.');
      refrescar();
    } catch (err: any) {
      setErrorDescarte(err.message || 'No se pudo descartar el comprobante.');
    } finally {
      setGuardandoDescarte(false);
    }
  };

  const sinFiltros = !hayFiltrosActivos;

  return (
    <section aria-labelledby="facturas-recibidas-titulo">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h3 id="facturas-recibidas-titulo" className="text-heading font-semibold text-fg tracking-tight">Facturas recibidas</h3>
          <p className="text-body text-fg-muted">Comprobantes electrónicos de proveedores recibidos por correo</p>
        </div>
        {!soloLectura && (
          <Button
            variant="outline"
            onClick={revisarAhora}
            disabled={revisando}
            icon={<RefreshCw className={`w-4 h-4 ${revisando ? 'animate-spin' : ''}`} aria-hidden="true" />}
            className="w-full sm:w-auto"
          >
            {revisando ? 'Revisando…' : 'Revisar correo ahora'}
          </Button>
        )}
      </div>

      {sinBuzon && (
        <div role="alert" className="p-3 mb-4 rounded-control bg-warning-soft border border-warning/25 text-xs text-fg flex flex-col sm:flex-row sm:items-center gap-2">
          <span className="flex items-start gap-2 flex-1">
            <AlertCircle className="w-4 h-4 shrink-0 text-warning mt-0.5" aria-hidden="true" />
            Esta empresa no tiene configurado el buzón de correo entrante, por eso no llegan facturas automáticamente.
          </span>
          {onIrConfiguracionCorreo && (
            <Button size="sm" variant="outline" onClick={onIrConfiguracionCorreo} icon={<Settings className="w-4 h-4" aria-hidden="true" />}>
              Configurar correo entrante
            </Button>
          )}
        </div>
      )}

      {/* Móvil: resumen compacto en una sola fila */}
      <Card className="sm:hidden mb-4 p-3 grid grid-cols-[1fr_1.7fr_1fr] divide-x divide-border text-center" aria-label="Resumen">
        <div className="px-1">
          <p className="text-caption text-fg-muted">Comprobantes</p>
          <p className="text-sm font-semibold text-fg tabular-nums">{facturas.length}</p>
        </div>
        <div className="px-1 min-w-0">
          <p className="text-caption text-fg-muted">Monto</p>
          <p className="text-sm font-semibold text-fg tabular-nums break-words">{colones(totalMonto)}</p>
        </div>
        <div className="px-1">
          <p className="text-caption text-fg-muted">Pendientes</p>
          <p className={`text-sm font-semibold tabular-nums ${pendientes > 0 ? 'text-warning' : 'text-fg'}`}>{pendientes}</p>
        </div>
      </Card>
      <div className="hidden sm:grid grid-cols-3 gap-3 mb-4">
        <StatCard label="Comprobantes en el filtro" value={facturas.length} icon={<FileText />} />
        <StatCard label="Monto total (₡)" value={colones(totalMonto)} icon={<Inbox />} />
        <StatCard label="Pendientes por revisar" value={pendientes} icon={<AlertCircle />} className={pendientes > 0 ? 'bg-warning-soft border-warning/25' : undefined} />
      </div>

      {resultado && <ResultadoImportacion resultado={resultado} onCerrar={() => setResultado(null)} />}

      <Card>
        <div className="p-3 sm:p-4 border-b border-border">
          {/* Móvil: los filtros van en un desplegable */}
          <button
            type="button"
            onClick={() => setFiltrosAbiertos(v => !v)}
            aria-expanded={filtrosAbiertos}
            aria-controls="fr-filtros"
            className="sm:hidden w-full min-h-11 flex items-center justify-between gap-2 text-sm font-semibold text-fg"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-fg-subtle" aria-hidden="true" />
              Filtros
              {hayFiltrosActivos && <span className="w-2 h-2 rounded-full bg-brand" aria-hidden="true" />}
              {hayFiltrosActivos && <span className="sr-only">(hay filtros activos)</span>}
            </span>
            <ChevronDown className={`w-4 h-4 text-fg-subtle transition-transform ${filtrosAbiertos ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>

          <div id="fr-filtros" className={`${filtrosAbiertos ? 'grid' : 'hidden'} sm:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3 sm:mt-0`}>
            <div>
              <label htmlFor="fr-estado" className={labelCls}>Estado</label>
              <Select id="fr-estado" value={estado} onChange={(e: any) => setEstado(e.target.value as FiltroEstado)}>
                <option value="PENDIENTE">Pendientes</option>
                <option value="IMPORTADA">Importadas</option>
                <option value="DESCARTADA">Descartadas</option>
                <option value="TODAS">Todas</option>
              </Select>
            </div>
            <div>
              <label htmlFor="fr-periodo" className={labelCls}>Período</label>
              <Select id="fr-periodo" value={periodo} onChange={(e: any) => { setPeriodo(e.target.value); setDesde(''); setHasta(''); }}>
                <option value="">Todos</option>
                {meses.map(m => <option key={m.valor} value={m.valor}>{m.etiqueta}</option>)}
                <option value={RANGO}>Rango personalizado</option>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="fr-buscar" className={labelCls}>Buscar</label>
              <Input id="fr-buscar" type="search" leadingIcon={<Search />} value={busqueda} onChange={(e: any) => setBusqueda(e.target.value)} placeholder="Emisor, cédula, consecutivo o clave" />
            </div>
            {periodo === RANGO && (
              <>
                <div>
                  <label htmlFor="fr-desde" className={labelCls}>Desde</label>
                  <Input id="fr-desde" type="date" value={desde} max={hasta || undefined} onChange={(e: any) => setDesde(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="fr-hasta" className={labelCls}>Hasta</label>
                  <Input id="fr-hasta" type="date" value={hasta} min={desde || undefined} onChange={(e: any) => setHasta(e.target.value)} />
                </div>
              </>
            )}
          </div>
        </div>

        {error ? (
          <p role="alert" className="p-4 text-xs text-danger">{error}</p>
        ) : cargando && facturas.length === 0 ? (
          <p className="p-4 text-xs text-fg-muted" role="status">Cargando comprobantes…</p>
        ) : facturas.length === 0 ? (
          <EmptyState
            icon={<Inbox />}
            title="Sin comprobantes"
            description={sinFiltros
              ? 'No hay facturas pendientes. Configure el buzón en Personalizar → Correo entrante para que las facturas de sus proveedores lleguen aquí.'
              : 'No hay comprobantes con este filtro.'}
            action={sinFiltros && onIrConfiguracionCorreo
              ? <Button size="sm" variant="outline" onClick={onIrConfiguracionCorreo} icon={<Settings className="w-4 h-4" aria-hidden="true" />}>Configurar correo entrante</Button>
              : undefined}
          />
        ) : (
          <ul className="divide-y divide-border" aria-busy={cargando}>
            {facturas.map(f => {
              const pendiente = f.estado === 'PENDIENTE';
              const extranjera = f.moneda && f.moneda !== 'CRC';
              return (
                <li key={f.id} className="p-3 sm:p-4 hover:bg-surface-muted/40 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                    {/* Toda esta zona abre el detalle */}
                    <button
                      type="button"
                      onClick={() => setIdDetalle(f.id)}
                      aria-label={`Ver detalle de ${f.emisorNombre}, ${nombreTipoDocumento(f.tipoDocumento)} ${f.numeroConsecutivo}`}
                      className="min-w-0 flex-1 flex items-start justify-between gap-3 text-left rounded-control -m-1 p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)"
                    >
                      <span className="min-w-0 block">
                        <span className="block font-semibold text-fg text-body break-words">{f.emisorNombre}</span>
                        <span className="mt-0.5 block text-xs text-fg-muted break-words tabular-nums">
                          Cédula {f.emisorIdentificacion} &middot; {nombreTipoDocumento(f.tipoDocumento)} {f.numeroConsecutivo}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-control bg-surface-muted text-fg tabular-nums whitespace-nowrap">
                            {fechaCorta(String(f.fechaEmision).slice(0, 10))}
                          </span>
                          <span className="break-words">De: {f.remitente || 'remitente desconocido'}</span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="block text-body font-semibold text-fg">{f.tipoDocumento === '03' ? '−' : ''}{colones(f.montoTotal)}</span>
                        {extranjera && (
                          <span className="block text-caption text-fg-subtle">
                            {f.moneda}{f.tipoCambio > 0 ? ` · TC ${f.tipoCambio}` : ' · sin tipo de cambio'}
                          </span>
                        )}
                      </span>
                    </button>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <div className="flex flex-col items-start sm:items-end gap-0.5">
                        <Badge tone={TONO_ESTADO_CORREO[f.estado] ?? 'neutral'}>{TEXTO_ESTADO_CORREO[f.estado] ?? f.estado}</Badge>
                        {f.estado === 'IMPORTADA' && f.idCuentaPagar && onVerCuentas && (
                          <button type="button" onClick={onVerCuentas} className="min-h-8 text-xs font-semibold text-brand-ink hover:underline">
                            Ver cuenta #{f.idCuentaPagar}
                          </button>
                        )}
                      </div>
                      {!soloLectura && pendiente && (
                        <div className="flex items-center gap-1">
                          <Button size="sm" onClick={() => setFuenteImportar({ tipo: 'correo', idFacturaCorreo: f.id })} icon={<Download className="w-4 h-4" aria-hidden="true" />} aria-label={`Importar ${f.emisorNombre} ${f.numeroConsecutivo}`}>
                            Importar
                          </Button>
                          <IconButton
                            label={`Descartar ${f.emisorNombre} ${f.numeroConsecutivo}`}
                            title="Descartar"
                            icon={<Ban className="w-4 h-4" aria-hidden="true" />}
                            onClick={() => abrirDescarte(f)}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  {f.estado === 'DESCARTADA' && f.motivoDescarte && (
                    <p className="mt-1 text-xs text-fg-muted break-words">Motivo del descarte: {f.motivoDescarte}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <DetalleComprobanteModal
        idFacturaCorreo={idDetalle}
        onClose={() => setIdDetalle(null)}
        onImportar={soloLectura ? undefined : (id) => { setIdDetalle(null); setFuenteImportar({ tipo: 'correo', idFacturaCorreo: id }); }}
      />

      <ImportarComprobanteModal
        fuente={fuenteImportar}
        onClose={() => setFuenteImportar(null)}
        onImportarXml={onImportarXml}
        onImportado={(r) => {
          setFuenteImportar(null);
          setResultado(r);
          refrescar();
        }}
      />

      <ResponsiveModal
        open={descartando != null}
        onClose={() => { if (!guardandoDescarte) setDescartando(null); }}
        title="Descartar comprobante"
        icon={<Ban aria-hidden="true" />}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDescartando(null)} disabled={guardandoDescarte}>Cancelar</Button>
            <Button variant="danger" onClick={confirmarDescarte} disabled={guardandoDescarte}>
              {guardandoDescarte ? 'Descartando…' : 'Descartar'}
            </Button>
          </>
        }
      >
        {descartando && (
          <div className="space-y-4">
            <p className="text-sm text-fg">
              El comprobante {descartando.numeroConsecutivo} de {descartando.emisorNombre} saldrá de pendientes sin registrarse como cuenta por pagar.
            </p>
            {errorDescarte && (
              <p role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs">{errorDescarte}</p>
            )}
            <div>
              <label htmlFor="fr-motivo-descarte" className={labelCls}>Motivo (opcional)</label>
              <Input id="fr-motivo-descarte" type="text" maxLength={MOTIVO_MAX} value={motivo} onChange={(e: any) => setMotivo(e.target.value)} placeholder="Ej.: no corresponde a la empresa" />
            </div>
          </div>
        )}
      </ResponsiveModal>
    </section>
  );
}
