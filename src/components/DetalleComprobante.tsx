import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Copy, Download, FileText, Loader2, Printer } from 'lucide-react';
import { notify } from './ui/Feedback';
import { Badge, type BadgeTone } from './ui/Badge';
import { Button } from './ui/Button';
import { ResponsiveModal } from './ui/ResponsiveModal';
import { copiarAlPortapapeles } from './hacienda/haciendaCliente';
import { colones, fechaCorta } from '../utils/facturacion';
import {
  nombreCodigoImpuesto,
  nombreCodigoTarifa,
  nombreTipoDocumento,
  nombreTipoIdentificacion,
  type DetalleComprobante,
  type ParteComprobante
} from '../utils/comprobanteRecibido';

// Detalle completo de un comprobante electrónico recibido (factura, tiquete, nota de crédito):
// la vista (DetalleComprobanteView) se reutiliza en el modal de importación y en el modal de consulta.

export interface DatosCorreoComprobante {
  id: number;
  estado: 'PENDIENTE' | 'IMPORTADA' | 'DESCARTADA';
  remitente: string | null;
  asunto: string | null;
  fechaCorreo: string | null;
  idCuentaPagar: number | null;
  motivoDescarte: string | null;
}

export type DetalleConCorreo = DetalleComprobante & { correo?: DatosCorreoComprobante | null };

export async function pedirJson<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'No se pudo completar la operación.');
  return data as T;
}

/** Monto en la moneda del comprobante: colones con ₡, dólares con $, otra moneda con su código. */
export function montoMoneda(n: number | null | undefined, moneda: string): string {
  const v = Number(n) || 0;
  if (!moneda || moneda === 'CRC') return colones(v);
  const num = v.toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moneda === 'USD' ? `$${num}` : `${moneda} ${num}`;
}

const ESTADO_TONO: Record<string, BadgeTone> = { PENDIENTE: 'warning', IMPORTADA: 'success', DESCARTADA: 'neutral' };
const ESTADO_TEXTO: Record<string, string> = { PENDIENTE: 'Pendiente', IMPORTADA: 'Importada', DESCARTADA: 'Descartada' };
export { ESTADO_TONO as TONO_ESTADO_CORREO, ESTADO_TEXTO as TEXTO_ESTADO_CORREO };

const escaparHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/** Imprime el contenido de un elemento en una ventana aparte con los mismos estilos de la app. */
function imprimirElemento(el: HTMLElement | null, titulo: string) {
  if (!el) return;
  const ventana = window.open('', '_blank', 'width=1000,height=800');
  if (!ventana) {
    notify.error('El navegador bloqueó la ventana de impresión. Permita las ventanas emergentes e intente de nuevo.');
    return;
  }
  const estilos = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map(n => n.outerHTML).join('');
  ventana.document.write(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><base href="${window.location.origin}/"><title>${escaparHtml(titulo)}</title>${estilos}</head>` +
    `<body class="bg-white text-fg p-6 font-sans">${el.innerHTML}</body></html>`
  );
  ventana.document.close();
  ventana.onload = () => { ventana.focus(); ventana.print(); };
}

function descargarTexto(texto: string, nombre: string) {
  const blob = new Blob([texto], { type: 'application/xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Descarga el XML original guardado en la bandeja, con la clave como nombre del archivo. */
export async function descargarXmlComprobante(idFacturaCorreo: number, clave: string) {
  try {
    const { xml } = await pedirJson<{ xml: string }>(`/api/facturas-correo/${idFacturaCorreo}/xml`);
    descargarTexto(xml, `${clave || `comprobante-${idFacturaCorreo}`}.xml`);
  } catch (err: any) {
    notify.error(err.message || 'No se pudo descargar el XML.');
  }
}

// ---------- Piezas de presentación ----------

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-2" aria-label={titulo}>
      <h4 className="text-xs font-semibold text-fg-muted uppercase tracking-wide">{titulo}</h4>
      {children}
    </section>
  );
}

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <div className="min-w-0">
      <dt className="text-caption text-fg-subtle">{etiqueta}</dt>
      <dd className="text-sm text-fg break-words">{children}</dd>
    </div>
  );
}

function ParteBloque({ titulo, parte }: { titulo: string; parte: ParteComprobante | null }) {
  const ubicacion = parte ? [parte.provincia, parte.canton, parte.distrito, parte.otrasSenas].filter(Boolean).join(', ') : '';
  return (
    <div className="p-3 rounded-control border border-border bg-surface-muted/40 min-w-0">
      <p className="text-xs font-semibold text-fg-muted uppercase tracking-wide mb-2">{titulo}</p>
      {!parte ? (
        <p className="text-sm text-fg-muted">Sin receptor identificado (tiquete).</p>
      ) : (
        <dl className="grid grid-cols-1 gap-2">
          <Dato etiqueta="Nombre">{parte.nombre}</Dato>
          <Dato etiqueta="Nombre comercial">{parte.nombreComercial}</Dato>
          <Dato etiqueta="Identificación">
            {parte.identificacion ? `${nombreTipoIdentificacion(parte.tipoIdentificacion)} · ${parte.identificacion}` : null}
          </Dato>
          <Dato etiqueta="Correo">{parte.correo}</Dato>
          <Dato etiqueta="Teléfono">{parte.telefono}</Dato>
          <Dato etiqueta="Ubicación">{ubicacion}</Dato>
        </dl>
      )}
    </div>
  );
}

function FilaResumen({ etiqueta, valor, fuerte = false }: { etiqueta: string; valor: ReactNode; fuerte?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${fuerte ? 'border-t border-border-strong pt-2 mt-1 font-bold text-fg' : ''}`}>
      <dt className={fuerte ? '' : 'text-fg-muted'}>{etiqueta}</dt>
      <dd className="tabular-nums text-right text-fg">{valor}</dd>
    </div>
  );
}

interface VistaProps {
  detalle: DetalleConCorreo;
  /** Sin la sección de datos del correo (cuando el XML se cargó a mano). */
  ocultarCorreo?: boolean;
}

export function DetalleComprobanteView({ detalle: d, ocultarCorreo = false }: VistaProps) {
  const m = d.moneda || 'CRC';
  const extranjera = m !== 'CRC';
  const r = d.resumen;
  const f = (n: number | null | undefined) => montoMoneda(n, m);
  const esNotaCredito = d.tipoDocumento === '03';
  const correo = d.correo ?? null;

  // [etiqueta, monto, mostrarSiempre]: las filas en 0 se ocultan salvo las marcadas.
  const filasAntes: Array<[string, number, boolean?]> = [
    ['Servicios gravados', r.totalServGravados],
    ['Servicios exentos', r.totalServExentos],
    ['Servicios exonerados', r.totalServExonerado],
    ['Servicios no sujetos', r.totalServNoSujeto],
    ['Mercancías gravadas', r.totalMercanciasGravadas],
    ['Mercancías exentas', r.totalMercanciasExentas],
    ['Mercancías exoneradas', r.totalMercExonerada],
    ['Mercancías no sujetas', r.totalMercNoSujeta],
    ['Total gravado', r.totalGravado],
    ['Total exento', r.totalExento],
    ['Total exonerado', r.totalExonerado],
    ['Total no sujeto', r.totalNoSujeto],
    ['Total venta', r.totalVenta, true],
    ['Descuentos', r.totalDescuentos],
    ['Venta neta', r.totalVentaNeta, true]
  ];
  const filasDespues: Array<[string, number, boolean?]> = [
    ['Total impuesto', r.totalImpuesto, true],
    ['IVA devuelto', r.totalIVADevuelto],
    ['Otros cargos', r.totalOtrosCargos]
  ];

  return (
    <div className="space-y-5 text-sm">
      {/* Encabezado */}
      <Seccion titulo="Encabezado">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={esNotaCredito ? 'warning' : 'brand'}>{d.nombreTipo || nombreTipoDocumento(d.tipoDocumento)}</Badge>
          {d.version && <span className="text-xs text-fg-subtle">Versión {d.version}</span>}
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
          <div className="sm:col-span-2 min-w-0">
            <dt className="text-caption text-fg-subtle">Clave</dt>
            <dd className="flex items-start gap-2">
              <span className="text-xs sm:text-sm text-fg break-all tabular-nums">{d.clave}</span>
              <button
                type="button"
                onClick={() => copiarAlPortapapeles(d.clave, 'Clave copiada')}
                className="shrink-0 w-10 h-10 -my-2 flex items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted print:hidden"
                aria-label="Copiar la clave del comprobante"
                title="Copiar clave"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
              </button>
            </dd>
          </div>
          <Dato etiqueta="Consecutivo"><span className="tabular-nums">{d.numeroConsecutivo}</span></Dato>
          <Dato etiqueta="Fecha de emisión">{fechaCorta(String(d.fechaEmision).slice(0, 10))}</Dato>
          <Dato etiqueta="Condición de venta">
            {d.condicionVentaNombre || d.condicionVenta}
            {d.plazoCredito ? ` · plazo ${d.plazoCredito} día(s)` : ''}
          </Dato>
          <Dato etiqueta="Medios de pago">
            {d.mediosPago.length > 0
              ? d.mediosPago.map(mp => `${mp.nombre || mp.codigo}${mp.monto != null ? ` (${f(mp.monto)})` : ''}`).join(', ')
              : null}
          </Dato>
          <Dato etiqueta="Moneda y tipo de cambio">
            {m}{extranjera ? ` · TC ${Number(d.tipoCambio).toLocaleString('es-CR', { maximumFractionDigits: 5 })}` : ''}
          </Dato>
          <Dato etiqueta="Actividad económica (emisor)">{d.codigoActividadEmisor}</Dato>
          <Dato etiqueta="Actividad económica (receptor)">{d.codigoActividadReceptor}</Dato>
        </dl>
      </Seccion>

      {/* Emisor y receptor */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <ParteBloque titulo="Emisor" parte={d.emisor} />
        <ParteBloque titulo="Receptor" parte={d.receptor} />
      </div>

      {d.receptorEsLaEmpresa === false && (
        <div role="alert" className="p-3 rounded-control bg-warning-soft border border-warning/25 text-xs text-fg flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-warning mt-0.5" aria-hidden="true" />
          <span>El receptor de este comprobante no es esta empresa: no da derecho a crédito fiscal.</span>
        </div>
      )}

      <p className="text-xs text-fg-muted">
        {d.proveedorExistente
          ? <>Proveedor registrado: <b className="text-fg">{d.proveedorExistente.nombre}</b></>
          : <>Se creará el proveedor: <b className="text-fg">{d.emisor.nombre}</b> ({d.emisor.identificacion})</>}
      </p>

      {/* Líneas */}
      <Seccion titulo={`Detalle de líneas (${d.lineas.length})`}>
        <ul className="divide-y divide-border border border-border rounded-control">
          {d.lineas.map(l => (
            <Fragment key={l.numeroLinea}>
              <TarjetaLinea linea={l} f={f} />
            </Fragment>
          ))}
        </ul>
      </Seccion>

      {d.otrosCargos.length > 0 && (
        <Seccion titulo="Otros cargos">
          <ul className="divide-y divide-border border border-border rounded-control">
            {d.otrosCargos.map((o, i) => (
              <li key={i} className="px-3 py-2 flex justify-between gap-3 text-xs">
                <span className="min-w-0 break-words">{o.detalle}{o.porcentaje != null ? ` (${o.porcentaje}%)` : ''} <span className="text-fg-subtle">· tipo {o.tipoDocumento}</span></span>
                <span className="tabular-nums shrink-0">{f(o.monto)}</span>
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      {d.referencias.length > 0 && (
        <Seccion titulo="Referencias">
          <ul className="divide-y divide-border border border-border rounded-control">
            {d.referencias.map((ref, i) => (
              <li key={i} className="px-3 py-2 text-xs break-words">
                <span className="font-semibold">{nombreTipoDocumento(ref.tipoDocumento)}</span> · {ref.numero}
                {ref.fechaEmision ? ` · ${fechaCorta(String(ref.fechaEmision).slice(0, 10))}` : ''}
                {ref.razon ? ` · ${ref.razon}` : ''}
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      {/* Resumen */}
      <Seccion titulo="Resumen del comprobante">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-4 rounded-control bg-brand-soft/40 border border-border space-y-2 text-sm self-start">
            <p className="text-xs font-semibold text-fg-muted uppercase tracking-wide">Para la contabilidad</p>
            <dl className="space-y-1.5">
              <FilaResumen etiqueta="Total en colones" valor={colones(d.totalComprobanteColones)} />
              <FilaResumen etiqueta="Impuesto en colones" valor={colones(d.totalImpuestoColones)} />
              {extranjera && (
                <FilaResumen etiqueta="Tipo de cambio" valor={`${m} · ${Number(d.tipoCambio).toLocaleString('es-CR', { maximumFractionDigits: 5 })}`} />
              )}
              <FilaResumen etiqueta="IVA acreditable sugerido" valor={colones(d.ivaAcreditableSugerido)} />
              <FilaResumen
                etiqueta="Crédito fiscal"
                valor={<Badge tone={d.permiteCreditoFiscal ? 'success' : 'warning'}>{d.permiteCreditoFiscal ? 'Permite crédito fiscal' : 'No da crédito fiscal'}</Badge>}
              />
            </dl>
          </div>
          <dl className="p-4 rounded-control bg-surface-muted/60 border border-border space-y-1.5 text-sm">
            {filasAntes.map(([etiqueta, v, siempre]) => (siempre || !!v) ? (
              <Fragment key={etiqueta}><FilaResumen etiqueta={etiqueta} valor={f(v)} /></Fragment>
            ) : null)}
            {r.desgloseImpuesto.map((di, i) => (
              <Fragment key={i}>
                <FilaResumen etiqueta={`${di.codigo === '01' ? 'IVA' : nombreCodigoImpuesto(di.codigo)} ${nombreCodigoTarifa(di.codigoTarifa)}`.trim()} valor={f(di.total)} />
              </Fragment>
            ))}
            {filasDespues.map(([etiqueta, v, siempre]) => (siempre || !!v) ? (
              <Fragment key={etiqueta}><FilaResumen etiqueta={etiqueta} valor={f(v)} /></Fragment>
            ) : null)}
            <FilaResumen etiqueta="TOTAL" valor={f(r.totalComprobante)} fuerte />
          </dl>
        </div>
      </Seccion>

      {d.advertencias.length > 0 && (
        <div role="status" className="p-3 rounded-control bg-warning-soft border border-warning/25 text-xs text-fg space-y-1">
          <p className="font-semibold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 text-warning" aria-hidden="true" />Advertencias</p>
          <ul className="list-disc pl-5 space-y-0.5">
            {d.advertencias.map((a, i) => <li key={i}>{a}</li>)}
          </ul>
        </div>
      )}

      {!ocultarCorreo && correo && (
        <Seccion titulo="Correo de origen">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
            <Dato etiqueta="Remitente">{correo.remitente}</Dato>
            <Dato etiqueta="Asunto">{correo.asunto}</Dato>
            <Dato etiqueta="Fecha del correo">{correo.fechaCorreo ? fechaCorta(String(correo.fechaCorreo).slice(0, 10)) : null}</Dato>
            <Dato etiqueta="Estado"><Badge tone={ESTADO_TONO[correo.estado] ?? 'neutral'}>{ESTADO_TEXTO[correo.estado] ?? correo.estado}</Badge></Dato>
            <Dato etiqueta="Cuenta por pagar">{correo.idCuentaPagar ? `#${correo.idCuentaPagar}` : null}</Dato>
            <Dato etiqueta="Motivo de descarte">{correo.motivoDescarte}</Dato>
          </dl>
        </Seccion>
      )}
    </div>
  );
}

const chipCls = 'inline-flex items-center px-2 py-0.5 rounded-control bg-surface-muted text-fg-muted text-xs';

function TarjetaLinea({ linea: l, f }: { linea: DetalleComprobante['lineas'][number]; f: (n: number | null | undefined) => string }) {
  const exoneraciones = l.impuestos.filter(i => i.exoneracion);
  return (
    <li className="p-3 space-y-1.5">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm text-fg break-words">
          <span className="text-fg-subtle tabular-nums mr-1.5">{l.numeroLinea}.</span>
          <span className="font-semibold">{l.detalle}</span>
        </p>
        <p className="shrink-0 text-sm font-semibold text-fg tabular-nums">{f(l.montoTotalLinea)}</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {l.codigoCabys && <span className={`${chipCls} tabular-nums`}>CABYS {l.codigoCabys}</span>}
        {l.codigosComerciales.length > 0 && <span className={chipCls}>Cód. {l.codigosComerciales.map(c => c.codigo).join(', ')}</span>}
        <span className={`${chipCls} tabular-nums`}>{l.cantidad} × {f(l.precioUnitario)}{l.unidadMedida ? ` (${l.unidadMedida})` : ''}</span>
        {Number(l.descuento) > 0 && <span className={`${chipCls} tabular-nums`}>Descuento {f(l.descuento)}</span>}
        {l.impuestos.map((i, k) => (
          <span key={k} className={`${chipCls} tabular-nums`}>
            {i.esIva ? 'IVA' : nombreCodigoImpuesto(i.codigo)} {nombreCodigoTarifa(i.codigoTarifa, i.tarifa)} &middot; {f(i.monto)}
          </span>
        ))}
      </div>
      {exoneraciones.map((i, k) => (
        <p key={k} className="p-2 rounded-control bg-info-soft/60 text-xs text-fg break-words">
          <span className="font-semibold">Exoneración:</span>{' '}
          documento {i.exoneracion!.numeroDocumento}{i.exoneracion!.institucion ? ` · ${i.exoneracion!.institucion}` : ''}
          {i.exoneracion!.porcentaje != null ? ` · ${i.exoneracion!.porcentaje} %` : ''} &middot; monto <span className="tabular-nums">{f(i.exoneracion!.monto)}</span>
        </p>
      ))}
    </li>
  );
}

// ---------- Modal de consulta ----------

interface ModalProps {
  /** Comprobante de la bandeja a mostrar; null = cerrado. */
  idFacturaCorreo: number | null;
  onClose: () => void;
  /** Si se pasa, el botón "Importar" aparece cuando el comprobante está pendiente. */
  onImportar?: (idFacturaCorreo: number) => void;
}

export function DetalleComprobanteModal({ idFacturaCorreo, onClose, onImportar }: ModalProps) {
  const [detalle, setDetalle] = useState<DetalleConCorreo | null>(null);
  const [error, setError] = useState('');
  const contenidoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (idFacturaCorreo == null) return;
    let cancelado = false;
    setDetalle(null);
    setError('');
    pedirJson<DetalleConCorreo>(`/api/facturas-correo/${idFacturaCorreo}/detalle`)
      .then(d => { if (!cancelado) setDetalle(d); })
      .catch(err => { if (!cancelado) setError(err.message || 'No se pudo cargar el comprobante.'); });
    return () => { cancelado = true; };
  }, [idFacturaCorreo]);

  if (idFacturaCorreo == null) return null;
  const pendiente = detalle?.correo?.estado === 'PENDIENTE';

  return (
    <ResponsiveModal
      open
      onClose={onClose}
      size="xl"
      title={detalle ? `${detalle.nombreTipo} ${detalle.numeroConsecutivo}` : 'Detalle del comprobante'}
      icon={<FileText aria-hidden="true" />}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cerrar</Button>
          {detalle && (
            <>
              <Button variant="outline" onClick={() => descargarXmlComprobante(idFacturaCorreo, detalle.clave)} icon={<Download className="w-4 h-4" aria-hidden="true" />}>Descargar XML</Button>
              <Button variant="outline" onClick={() => imprimirElemento(contenidoRef.current, `Comprobante ${detalle.numeroConsecutivo}`)} icon={<Printer className="w-4 h-4" aria-hidden="true" />}>Imprimir</Button>
              {onImportar && pendiente && <Button onClick={() => onImportar(idFacturaCorreo)}>Importar</Button>}
            </>
          )}
        </>
      }
    >
      {error ? (
        <p role="alert" className="p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs">{error}</p>
      ) : !detalle ? (
        <p className="flex items-center gap-2 text-sm text-fg-muted" role="status"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />Cargando comprobante…</p>
      ) : (
        <div ref={contenidoRef}>
          <DetalleComprobanteView detalle={detalle} />
        </div>
      )}
    </ResponsiveModal>
  );
}

export default DetalleComprobanteView;
