import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle, ChevronDown, Download, Loader2, X } from 'lucide-react';
import type { CategoriaActivo, CuentaPagar, NotaCreditoProveedor, Proveedor } from '../data/mockData';
import { confirmar, notify } from './ui/Feedback';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { ResponsiveModal } from './ui/ResponsiveModal';
import { colones, fechaCorta } from '../utils/facturacion';
import { fechaCR } from '../utils/fechaCR';
import { OperacionCancelada } from '../utils/periodoCerrado';
import {
  CONDICIONES_IMPUESTO,
  nombreCondicionImpuesto,
  type CondicionImpuesto
} from '../utils/comprobanteRecibido';
import { DetalleComprobanteView, montoMoneda, pedirJson, type DetalleConCorreo } from './DetalleComprobante';

// Importación de un comprobante recibido como cuenta por pagar, con la clasificación tributaria
// (crédito fiscal, crédito parcial, bien de capital o gasto sin crédito). Lo usan la pantalla
// "Facturas recibidas" (XML de la bandeja de correo) y "Cuentas por pagar" (XML cargado a mano).

export interface ImportarXmlResultado {
  tipo?: 'FACTURA' | 'NOTA_CREDITO';
  cxp: CuentaPagar; // la cuenta creada (factura) o la cuenta original actualizada (nota de crédito)
  proveedor: Proveedor;
  notaCredito?: NotaCreditoProveedor;
  articulosAfectados?: number;
  avisoCreditoFiscal?: string | null; // por qué la compra no da crédito fiscal (tiquete, otra cédula)
  avisosUnidades?: string[]; // artículos nuevos cuya unidad del proveedor no está en el catálogo de Hacienda
  avisos?: string[];
}

export interface ImportarXmlPayload {
  xmlTexto: string;
  alimentaInventario: boolean;
  idFacturaCorreo?: number;
  condicionImpuesto: CondicionImpuesto;
  ivaAcreditableParcial?: number; // colones; solo con condición '02'
  idCategoriaActivo?: number; // solo con condición '03'
  fechaInicioUso?: string; // solo con condición '03'
}

export type FuenteImportacion =
  | { tipo: 'correo'; idFacturaCorreo: number }
  | { tipo: 'xml'; xmlTexto: string; nombreArchivo: string };

interface Props {
  fuente: FuenteImportacion | null; // null = cerrado
  onClose: () => void;
  onImportarXml: (payload: ImportarXmlPayload) => Promise<ImportarXmlResultado>;
  onImportado: (resultado: ImportarXmlResultado) => void;
}

const labelCls = 'block text-fg font-semibold mb-1.5 text-xs';

export const mostrarAvisos = (avisos?: string[]) => (avisos ?? []).forEach(a => notify.warning(a));

/** Resultado de una importación (factura o nota de crédito), el mismo aviso que antes en Cuentas por pagar. */
export function ResultadoImportacion({ resultado, onCerrar }: { resultado: ImportarXmlResultado; onCerrar: () => void }) {
  return (
    <div className="p-4 mb-4 rounded-card bg-success-soft border border-success/20 text-success text-xs flex items-start gap-2">
      <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div>
        {resultado.tipo === 'NOTA_CREDITO' && resultado.notaCredito ? (
          <>
            <p className="font-semibold tabular-nums">
              Nota de crédito aplicada a la factura {resultado.cxp.numeroFacturaProveedor || `#${resultado.cxp.id}`}: rebajó {colones(resultado.notaCredito.montoAplicado)}
              {resultado.notaCredito.saldoAFavor > 0 ? `; saldo a favor ${colones(resultado.notaCredito.saldoAFavor)}` : ''}.
            </p>
            <p className="tabular-nums">Proveedor: {resultado.proveedor.nombre} &middot; Total de la nota {colones(resultado.notaCredito.montoTotal)} &middot; IVA {colones(resultado.notaCredito.ivaAcreditable)}</p>
          </>
        ) : (
          <>
            <p className="font-semibold">Factura importada correctamente.</p>
            <p className="tabular-nums">Proveedor: {resultado.proveedor.nombre} &middot; Total {colones(resultado.cxp.montoTotal)} &middot; IVA acreditable {colones(resultado.cxp.ivaAcreditable)} &middot; {resultado.articulosAfectados ?? 0} artículo(s) afectado(s) en inventario.</p>
          </>
        )}
        {resultado.avisoCreditoFiscal && <p className="mt-1 font-semibold text-warning">{resultado.avisoCreditoFiscal}</p>}
        {(resultado.avisosUnidades ?? []).map((aviso, i) => <p key={i} className="mt-1 font-semibold text-warning">{aviso}</p>)}
      </div>
      <button type="button" onClick={onCerrar} className="ml-auto shrink-0 w-10 h-10 -m-2 flex items-center justify-center rounded-control text-success hover:bg-success/10 transition-colors" aria-label="Cerrar aviso"><X className="w-4 h-4" aria-hidden="true" /></button>
    </div>
  );
}

export default function ImportarComprobanteModal({ fuente, onClose, onImportarXml, onImportado }: Props) {
  const [detalle, setDetalle] = useState<DetalleConCorreo | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [categorias, setCategorias] = useState<CategoriaActivo[]>([]);
  const [mostrarDetalle, setMostrarDetalle] = useState(false);

  const [condicion, setCondicion] = useState<CondicionImpuesto>('01');
  const [ivaParcial, setIvaParcial] = useState('');
  const [idCategoria, setIdCategoria] = useState('');
  const [fechaUso, setFechaUso] = useState('');
  const [alimentaInventario, setAlimentaInventario] = useState(true);
  const [error, setError] = useState('');
  const [importando, setImportando] = useState(false);

  // Una sola clave de efecto por fuente: el objeto `fuente` cambia de identidad en cada render del padre.
  const claveFuente = fuente ? (fuente.tipo === 'correo' ? `c-${fuente.idFacturaCorreo}` : `x-${fuente.nombreArchivo}-${fuente.xmlTexto.length}`) : '';

  useEffect(() => {
    if (!fuente) return;
    let cancelado = false;
    setDetalle(null);
    setErrorCarga('');
    setError('');
    setMostrarDetalle(false);
    setIvaParcial('');
    setIdCategoria('');
    setAlimentaInventario(false);

    const carga = fuente.tipo === 'correo'
      ? pedirJson<DetalleConCorreo>(`/api/facturas-correo/${fuente.idFacturaCorreo}/detalle`)
      : pedirJson<DetalleConCorreo>('/api/comprobantes-recibidos/detalle', 'POST', { xmlTexto: fuente.xmlTexto });
    carga
      .then(d => {
        if (cancelado) return;
        setDetalle(d);
        setCondicion(d.permiteCreditoFiscal ? '01' : '04');
        setFechaUso(String(d.fechaEmision).slice(0, 10));
        // Alimenta inventario solo si hay mercancías y ningún servicio.
        const rs = d.resumen;
        const mercancias = (rs.totalMercanciasGravadas || 0) + (rs.totalMercanciasExentas || 0) + (rs.totalMercExonerada || 0) + (rs.totalMercNoSujeta || 0);
        const servicios = (rs.totalServGravados || 0) + (rs.totalServExentos || 0) + (rs.totalServExonerado || 0) + (rs.totalServNoSujeto || 0);
        setAlimentaInventario(mercancias > 0 && servicios === 0);
      })
      .catch(err => { if (!cancelado) setErrorCarga(err.message || 'No se pudo leer el comprobante.'); });
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveFuente]);

  // Categorías de activos depreciables, solo cuando se necesitan (bien de capital).
  useEffect(() => {
    if (condicion !== '03' || categorias.length > 0) return;
    fetch('/api/activos-categorias')
      .then(res => (res.ok ? res.json() : []))
      .then(data => setCategorias(Array.isArray(data) ? data : []))
      .catch(() => setCategorias([]));
  }, [condicion, categorias.length]);

  if (!fuente) return null;

  const esNotaCredito = detalle?.tipoDocumento === '03';
  const permiteCredito = detalle?.permiteCreditoFiscal ?? true;
  const sugerido = detalle?.ivaAcreditableSugerido ?? 0;
  const parcialNum = parseFloat(ivaParcial);
  const ivaAcreditableResultante =
    condicion === '04' ? 0 : condicion === '02' ? (Number.isFinite(parcialNum) ? parcialNum : 0) : sugerido;
  const categoriasActivas = categorias.filter(c => c.activo);

  const cerrar = () => { if (!importando) onClose(); };

  const confirmarImportacion = async () => {
    if (!detalle) return;
    setError('');

    if (!esNotaCredito) {
      if (condicion === '02') {
        const centimos = Math.round(parcialNum * 100);
        if (!Number.isFinite(parcialNum) || parcialNum <= 0) { setError('Indique el IVA acreditable parcial (mayor que cero).'); return; }
        if (Math.abs(parcialNum * 100 - centimos) > 1e-6) { setError('El IVA acreditable admite máximo 2 decimales.'); return; }
        if (parcialNum >= sugerido) { setError(`El IVA acreditable parcial debe ser menor que el IVA del comprobante (${colones(sugerido)}).`); return; }
      }
      if (condicion === '03') {
        if (!idCategoria) { setError('Seleccione la categoría del bien de capital.'); return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaUso)) { setError('Indique la fecha de inicio de uso del bien.'); return; }
        if (fechaUso > fechaCR()) { setError('La fecha de inicio de uso no puede ser futura.'); return; }
      }
    }

    const alimenta = !esNotaCredito && condicion !== '03' && alimentaInventario;
    const ok = await confirmar({
      title: esNotaCredito ? '¿Aplicar esta nota de crédito?' : '¿Importar este comprobante de proveedor?',
      message: esNotaCredito
        ? 'La nota de crédito se aplicará a la factura original del proveedor.'
        : `Se registrará como cuenta por pagar (${nombreCondicionImpuesto(condicion)})${alimenta ? ' y se incrementará el inventario' : ''}. Si se equivoca, puede anularla después desde la lista.`,
      confirmText: esNotaCredito ? 'Aplicar' : 'Importar',
      tone: 'warning'
    });
    if (!ok) return;

    setImportando(true);
    try {
      // Desde la bandeja el XML se lee del servidor; el servidor marca la fila como IMPORTADA en la misma transacción.
      const xmlTexto = fuente.tipo === 'xml'
        ? fuente.xmlTexto
        : (await pedirJson<{ xml: string }>(`/api/facturas-correo/${fuente.idFacturaCorreo}/xml`)).xml;
      const payload: ImportarXmlPayload = {
        xmlTexto,
        alimentaInventario: alimenta,
        condicionImpuesto: esNotaCredito ? '01' : condicion,
        ...(fuente.tipo === 'correo' ? { idFacturaCorreo: fuente.idFacturaCorreo } : {}),
        ...(!esNotaCredito && condicion === '02' ? { ivaAcreditableParcial: parcialNum } : {}),
        ...(!esNotaCredito && condicion === '03' ? { idCategoriaActivo: parseInt(idCategoria), fechaInicioUso: fechaUso } : {})
      };
      const resultado = await onImportarXml(payload);
      mostrarAvisos(resultado.avisos);
      onImportado(resultado);
    } catch (err: any) {
      if (!(err instanceof OperacionCancelada)) setError(err.message || 'No se pudo importar el comprobante.');
    } finally {
      setImportando(false);
    }
  };

  return (
    <ResponsiveModal
      open
      onClose={cerrar}
      closeDisabled={importando}
      size="xl"
      title={fuente.tipo === 'xml' ? `Importar factura XML · ${fuente.nombreArchivo}` : 'Importar comprobante recibido'}
      icon={<Download aria-hidden="true" />}
      footer={
        <>
          <Button variant="ghost" onClick={cerrar} disabled={importando}>Cancelar</Button>
          <Button onClick={confirmarImportacion} disabled={!detalle || importando} icon={<CheckCircle className="w-4 h-4" aria-hidden="true" />}>
            {importando ? 'Importando…' : 'Confirmar e importar'}
          </Button>
        </>
      }
    >
      {errorCarga ? (
        <p role="alert" className="p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />{errorCarga}
        </p>
      ) : !detalle ? (
        <p className="flex items-center gap-2 text-sm text-fg-muted" role="status"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />Leyendo el comprobante…</p>
      ) : (
        <div className="space-y-4">
          {/* Resumen compacto + detalle completo colapsable */}
          <div className="p-3 rounded-control bg-surface-muted border border-border text-sm space-y-1">
            <p className="font-semibold text-fg break-words">{detalle.emisor.nombre} <span className="font-normal text-fg-muted">· {detalle.nombreTipo} {detalle.numeroConsecutivo}</span></p>
            <p className="text-xs text-fg-muted tabular-nums">
              {fechaCorta(String(detalle.fechaEmision).slice(0, 10))} &middot; Total {montoMoneda(detalle.resumen.totalComprobante, detalle.moneda)}
              {detalle.moneda !== 'CRC' ? ` (${colones(detalle.totalComprobanteColones)})` : ''}
              {' '}&middot; IVA {colones(detalle.totalImpuestoColones)}
            </p>
            <p className="text-xs text-fg-muted">
              {detalle.proveedorExistente
                ? <>Proveedor registrado: <b className="text-fg">{detalle.proveedorExistente.nombre}</b></>
                : <>Se creará el proveedor: <b className="text-fg">{detalle.emisor.nombre}</b> ({detalle.emisor.identificacion})</>}
            </p>
            <button
              type="button"
              onClick={() => setMostrarDetalle(v => !v)}
              aria-expanded={mostrarDetalle}
              className="min-h-10 inline-flex items-center gap-1 text-xs font-semibold text-brand-ink hover:underline"
            >
              <ChevronDown className={`w-4 h-4 transition-transform ${mostrarDetalle ? 'rotate-180' : ''}`} aria-hidden="true" />
              {mostrarDetalle ? 'Ocultar detalle del comprobante' : 'Ver detalle completo del comprobante'}
            </button>
          </div>
          {mostrarDetalle && <DetalleComprobanteView detalle={detalle} ocultarCorreo />}

          {error && (
            <div role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {esNotaCredito ? (
            <div className="p-3 rounded-control bg-info-soft border border-info/20 text-xs text-fg">
              Esta es una <b>nota de crédito</b>: rebaja la factura original del proveedor, por lo que no requiere clasificación.
            </div>
          ) : (
            <fieldset className="p-3 rounded-control border border-border space-y-3">
              <legend className="px-1 text-sm font-semibold text-fg">Clasificación</legend>
              <p className="text-xs text-fg-muted">Condición del impuesto de esta compra</p>
              {!permiteCredito && (
                <p role="status" className="p-2.5 rounded-control bg-warning-soft border border-warning/25 text-xs text-fg">
                  Los tiquetes y comprobantes sin receptor no dan crédito fiscal.
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CONDICIONES_IMPUESTO.map(c => {
                  const deshabilitada = !permiteCredito && (c.codigo === '01' || c.codigo === '02');
                  return (
                    <label
                      key={c.codigo}
                      className={`flex items-start gap-3 p-3 rounded-control border min-h-11 ${
                        condicion === c.codigo ? 'border-brand bg-brand-soft/50' : 'border-border'
                      } ${deshabilitada ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-surface-muted'}`}
                    >
                      <input
                        type="radio"
                        name="condicion-impuesto"
                        value={c.codigo}
                        checked={condicion === c.codigo}
                        disabled={deshabilitada}
                        onChange={() => setCondicion(c.codigo)}
                        className="mt-0.5 h-4 w-4 shrink-0"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-fg">{c.nombre}</span>
                        <span className="block text-xs text-fg-muted mt-0.5">{c.descripcion}</span>
                      </span>
                    </label>
                  );
                })}
              </div>

              {condicion === '02' && (
                <div>
                  <label htmlFor="importar-iva-parcial" className={labelCls}>IVA acreditable (₡) *</label>
                  <Input
                    id="importar-iva-parcial"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={ivaParcial}
                    onChange={(e: any) => setIvaParcial(e.target.value)}
                    placeholder={`Mayor que 0 y menor que ${colones(sugerido)}`}
                    className="tabular-nums"
                  />
                  <p className="text-xs text-fg-muted mt-1.5">El IVA del comprobante es {colones(sugerido)}; indique la parte que sí se acredita.</p>
                </div>
              )}

              {condicion === '03' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="importar-categoria-activo" className={labelCls}>Categoría del activo *</label>
                    <Select id="importar-categoria-activo" value={idCategoria} onChange={(e: any) => setIdCategoria(e.target.value)}>
                      <option value="">Seleccione...</option>
                      {categoriasActivas.map(c => <option key={c.id} value={c.id}>{c.nombre} ({c.tasaDepreciacionAnual}% anual)</option>)}
                    </Select>
                  </div>
                  <div>
                    <label htmlFor="importar-fecha-uso" className={labelCls}>Fecha de inicio de uso *</label>
                    <Input id="importar-fecha-uso" type="date" value={fechaUso} max={fechaCR()} onChange={(e: any) => setFechaUso(e.target.value)} />
                  </div>
                  <p className="sm:col-span-2 text-xs text-fg-muted">Un bien de capital no alimenta el inventario: se deprecia en el D-101.</p>
                </div>
              )}

              <p className="text-sm text-fg tabular-nums" aria-live="polite">
                IVA acreditable: <b>{colones(ivaAcreditableResultante)}</b>
              </p>

              {condicion !== '03' && (
                <label className="flex items-start gap-3 p-3 bg-surface-muted rounded-control border border-border cursor-pointer min-h-11">
                  <input
                    type="checkbox"
                    checked={alimentaInventario}
                    onChange={(e) => setAlimentaInventario(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  <span>
                    <span className="block text-xs font-semibold text-fg">Esta compra alimenta el inventario</span>
                    <span className="block text-xs text-fg-muted mt-0.5">
                      Desactive si es una factura de <b>servicios</b> (alquiler, honorarios, servicios públicos, etc.) — se registrará la cuenta por pagar sin crear ni actualizar artículos.
                    </span>
                  </span>
                </label>
              )}
            </fieldset>
          )}
        </div>
      )}
    </ResponsiveModal>
  );
}
