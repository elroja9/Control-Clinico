import { useMemo, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, Download, FileText, Layers, Receipt, Search, Sigma, Percent } from 'lucide-react';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';
import { EmptyState } from './ui/EmptyState';
import { Field } from './ui/Field';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { StatCard } from './ui/StatCard';
import { notify } from './ui/Feedback';
import { colones, fechaCorta, nombreComprobante, useCatalogosHacienda } from '../utils/facturacion';
import { nombreCondicionImpuesto } from '../utils/comprobanteRecibido';
import { fechaCR } from '../utils/fechaCR';
import { armarConsulta, nombreArchivoDeCabecera, rangoDePeriodo, type PeriodoRapido } from '../utils/periodosReporte';
import {
  RUTAS_REPORTE_IVA,
  type ReporteIvaCompras,
  type ReporteIvaVentas,
  type ResumenTarifaIva,
  type TotalesReporteIva
} from '../utils/reportesIva';

type TipoReporteIva = 'compras' | 'ventas';

interface ReporteIvaPanelProps {
  tipo: TipoReporteIva;
}

const POR_PAGINA = 50;

const PERIODOS_RAPIDOS: Array<{ valor: PeriodoRapido; etiqueta: string }> = [
  { valor: 'MES_ANTERIOR', etiqueta: 'Mes anterior' },
  { valor: 'MES_ACTUAL', etiqueta: 'Mes actual' },
  { valor: 'TRIMESTRE_ANTERIOR', etiqueta: 'Trimestre anterior' },
  { valor: 'ANIO_EN_CURSO', etiqueta: 'Año en curso' }
];

// Los tipos de documento que se pueden emitir/recibir; las compras no llevan notas de débito.
const TIPOS_DOCUMENTO_COMPRAS = ['01', '03', '04'];
const TIPOS_DOCUMENTO_VENTAS = ['01', '02', '03', '04'];

const ESTADOS_COMPRA: Array<{ valor: string; etiqueta: string }> = [
  { valor: 'PENDIENTE', etiqueta: 'Pendiente' },
  { valor: 'IMPORTADA', etiqueta: 'Importada' },
  { valor: 'DESCARTADA', etiqueta: 'Descartada' }
];

const NOMBRE_ESTADO: Record<string, string> = Object.fromEntries(ESTADOS_COMPRA.map(e => [e.valor, e.etiqueta]));

/** Fila lista para pintar, igual para compras y ventas. */
interface FilaVista {
  clave: string;
  fecha: string | null;
  tipoDocumento: string;
  nombreTipo: string;
  consecutivo: string | null;
  tercero: string | null;
  identificacion: string | null;
  cabys: string | null;
  detalle: string;
  base: number;
  porcentajeIva: number;
  iva: number;
  total: number;
  estado?: string;
  condicionImpuesto?: string | null;
}

const montoCls = (n: number) => (n < 0 ? 'text-danger' : 'text-fg');

export default function ReporteIvaPanel({ tipo }: ReporteIvaPanelProps) {
  const esCompras = tipo === 'compras';
  const { catalogos } = useCatalogosHacienda();
  const idBase = `reporte-iva-${tipo}`;

  // Por omisión, el mes anterior: lo que el contador declara.
  const [desde, setDesde] = useState(() => rangoDePeriodo('MES_ANTERIOR', fechaCR()).desde);
  const [hasta, setHasta] = useState(() => rangoDePeriodo('MES_ANTERIOR', fechaCR()).hasta);
  const [tarifa, setTarifa] = useState('');
  const [tipoDocumento, setTipoDocumento] = useState('');
  const [tercero, setTercero] = useState(''); // proveedor (compras) o cliente (ventas)
  const [estado, setEstado] = useState('');
  const [actividad, setActividad] = useState('');
  const [alcance, setAlcance] = useState<'declarables' | 'todos'>('declarables');

  const [reporte, setReporte] = useState<ReporteIvaCompras | ReporteIvaVentas | null>(null);
  const [cargando, setCargando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [error, setError] = useState('');
  const [pagina, setPagina] = useState(1);

  const aplicarPeriodo = (p: PeriodoRapido) => {
    const r = rangoDePeriodo(p, fechaCR());
    setDesde(r.desde);
    setHasta(r.hasta);
  };

  // Opciones de tasa: del catálogo de Hacienda; si el servidor aún no las trae, las del último reporte.
  const opcionesTarifa = useMemo(() => {
    if (catalogos?.tarifasIva && catalogos.tarifasIva.length > 0) return catalogos.tarifasIva;
    const vistas = new Map<string, string>();
    for (const r of reporte?.resumenPorTarifa ?? []) {
      if (r.codigoTarifaIva) vistas.set(r.codigoTarifaIva, r.descripcion);
    }
    return Array.from(vistas, ([codigo, descripcion]) => ({ codigo, descripcion }));
  }, [catalogos, reporte]);

  const parametros = (): Record<string, string> => ({
    desde,
    hasta,
    tarifa,
    tipoDocumento,
    ...(esCompras ? { proveedor: tercero, estado, actividad } : { cliente: tercero, alcance })
  });

  const rutaDe = (excel: boolean) => {
    const base = esCompras
      ? (excel ? RUTAS_REPORTE_IVA.comprasExcel : RUTAS_REPORTE_IVA.compras)
      : (excel ? RUTAS_REPORTE_IVA.ventasExcel : RUTAS_REPORTE_IVA.ventas);
    return `${base}?${armarConsulta(parametros())}`;
  };

  const rangoValido = () => {
    if (!desde || !hasta) { setError('Indique las fechas "Desde" y "Hasta".'); return false; }
    if (desde > hasta) { setError('La fecha "Desde" no puede ser posterior a "Hasta".'); return false; }
    return true;
  };

  const consultar = async () => {
    setError('');
    if (!rangoValido()) return;
    setCargando(true);
    try {
      const res = await fetch(rutaDe(false));
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo cargar el reporte.');
      setReporte(data);
      setPagina(1);
    } catch (err: any) {
      setError(err.message || 'No se pudo cargar el reporte.');
    } finally {
      setCargando(false);
    }
  };

  const exportar = async () => {
    setError('');
    if (!rangoValido()) return;
    setExportando(true);
    try {
      // Misma sesión (cookie) que el resto de las llamadas a la API.
      const res = await fetch(rutaDe(true));
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'No se pudo generar el Excel.');
      }
      const blob = await res.blob();
      const nombre = nombreArchivoDeCabecera(res.headers.get('Content-Disposition'), `reporte-iva-${tipo}-${desde}-a-${hasta}.xlsx`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Se libera después: revocarla de inmediato puede cancelar la descarga en algunos navegadores.
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      notify.success('Excel descargado.');
    } catch (err: any) {
      setError(err.message || 'No se pudo generar el Excel.');
    } finally {
      setExportando(false);
    }
  };

  const filas: FilaVista[] = useMemo(() => {
    if (!reporte) return [];
    if (esCompras) {
      return (reporte as ReporteIvaCompras).filas.map(f => ({
        clave: `${f.idComprobante}-${f.numeroLinea}`,
        fecha: f.fechaEmision,
        tipoDocumento: f.tipoDocumento,
        nombreTipo: f.nombreTipo,
        consecutivo: f.consecutivo,
        tercero: f.proveedorNombre,
        identificacion: f.proveedorIdentificacion,
        cabys: f.codigoCabys,
        detalle: f.detalle,
        base: f.base,
        porcentajeIva: f.porcentajeIva,
        iva: f.montoIva,
        total: f.totalLinea,
        estado: f.estado,
        condicionImpuesto: f.condicionImpuesto
      }));
    }
    return (reporte as ReporteIvaVentas).filas.map(f => ({
      clave: `${f.idFactura}-${f.numeroLinea}`,
      fecha: f.fechaEmision,
      tipoDocumento: f.tipoDocumento,
      nombreTipo: f.nombreTipo,
      consecutivo: f.consecutivo,
      tercero: f.clienteNombre,
      identificacion: f.clienteIdentificacion,
      cabys: f.codigoCabys,
      detalle: f.detalle,
      base: f.base,
      porcentajeIva: f.porcentajeIva,
      iva: f.montoIva,
      total: f.totalLinea
    }));
  }, [reporte, esCompras]);

  const totalPaginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filas.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);
  const gastosSinXml = esCompras ? (reporte as ReporteIvaCompras | null)?.gastosSinXml ?? [] : [];
  const totales: TotalesReporteIva | undefined = reporte?.totales;
  const resumen: ResumenTarifaIva[] = reporte?.resumenPorTarifa ?? [];
  const tercerosEtiqueta = esCompras ? 'Proveedor' : 'Cliente';

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* Período */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Field label="Desde">
            <Input id={`${idBase}-desde`} type="date" value={desde} onChange={(e: any) => setDesde(e.target.value)} />
          </Field>
          <Field label="Hasta">
            <Input id={`${idBase}-hasta`} type="date" value={hasta} onChange={(e: any) => setHasta(e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Períodos rápidos">
          {PERIODOS_RAPIDOS.map(p => (
            <Button key={p.valor} variant="outline" size="sm" onClick={() => aplicarPeriodo(p.valor)}>
              {p.etiqueta}
            </Button>
          ))}
        </div>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Field label="Tasa de IVA">
          <Select id={`${idBase}-tarifa`} value={tarifa} onChange={(e: any) => setTarifa(e.target.value)}>
            <option value="">Todas las tasas</option>
            {opcionesTarifa.map(t => <option key={t.codigo} value={t.codigo}>{t.descripcion}</option>)}
          </Select>
        </Field>
        <Field label="Tipo de documento">
          <Select id={`${idBase}-tipo-doc`} value={tipoDocumento} onChange={(e: any) => setTipoDocumento(e.target.value)}>
            <option value="">Todos los tipos</option>
            {(esCompras ? TIPOS_DOCUMENTO_COMPRAS : TIPOS_DOCUMENTO_VENTAS).map(c => (
              <option key={c} value={c}>{nombreComprobante(c)} ({c})</option>
            ))}
          </Select>
        </Field>
        <Field label={tercerosEtiqueta} hint="Cédula o nombre">
          <Input id={`${idBase}-tercero`} type="search" value={tercero} onChange={(e: any) => setTercero(e.target.value)} placeholder={`${tercerosEtiqueta} (cédula o nombre)`} />
        </Field>
        {esCompras ? (
          <>
            <Field label="Estado">
              <Select id={`${idBase}-estado`} value={estado} onChange={(e: any) => setEstado(e.target.value)}>
                <option value="">Todos los estados</option>
                {ESTADOS_COMPRA.map(s => <option key={s.valor} value={s.valor}>{s.etiqueta}</option>)}
              </Select>
            </Field>
            <Field label="Actividad económica" hint="Código de actividad del emisor">
              <Input id={`${idBase}-actividad`} value={actividad} onChange={(e: any) => setActividad(e.target.value)} />
            </Field>
          </>
        ) : (
          <Field label="Alcance">
            <Select id={`${idBase}-alcance`} value={alcance} onChange={(e: any) => setAlcance(e.target.value)}>
              <option value="declarables">Declarables al D-104</option>
              <option value="todos">Todos</option>
            </Select>
          </Field>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={consultar} loading={cargando} icon={<Search className="w-4 h-4" aria-hidden="true" />}>
          Consultar
        </Button>
        <Button
          variant="outline"
          onClick={exportar}
          loading={exportando}
          disabled={cargando}
          icon={<Download className="w-4 h-4" aria-hidden="true" />}
        >
          Exportar a Excel
        </Button>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {cargando && <p role="status" className="text-sm text-fg-muted">Cargando reporte...</p>}

      {reporte && !cargando && totales && (
        <>
          {reporte.avisos.length > 0 && (
            <div role="status" className="p-3 rounded-control bg-warning-soft border border-warning/25 text-warning text-xs">
              <p className="font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                Avisos
              </p>
              <ul className="mt-1.5 list-disc pl-6 space-y-0.5">
                {reporte.avisos.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-3 2xl:grid-cols-5 gap-3">
            <StatCard label="Documentos" value={totales.documentos.toLocaleString('es-CR')} icon={<FileText />} className="min-w-0 max-sm:p-3.5" />
            <StatCard label="Líneas" value={totales.lineas.toLocaleString('es-CR')} icon={<Layers />} className="min-w-0 max-sm:p-3.5" />
            <StatCard label="Base" value={colones(totales.base)} icon={<Receipt />} className="min-w-0 max-sm:p-3.5 [&_.text-title]:break-words" />
            <StatCard label="IVA" value={colones(totales.iva)} icon={<Percent />} className="min-w-0 max-sm:p-3.5 [&_.text-title]:break-words" />
            <StatCard label="Total" value={colones(totales.total)} icon={<Sigma />} className="min-w-0 max-sm:p-3.5 [&_.text-title]:break-words" />
          </div>

          {/* Resumen por tasa */}
          <section aria-labelledby={`${idBase}-resumen`}>
            <h4 id={`${idBase}-resumen`} className="text-body font-semibold text-fg mb-2">Resumen por tasa</h4>
            <Card className="overflow-x-auto">
              <table className="w-full text-sm min-w-[34rem]">
                <caption className="sr-only">Base, IVA y total por tasa de IVA</caption>
                <thead className="bg-surface-muted">
                  <tr className="text-left text-fg-muted text-xs font-semibold border-b border-border">
                    <th scope="col" className="py-2.5 px-4">Tasa</th>
                    <th scope="col" className="py-2.5 px-4 text-right">Líneas</th>
                    <th scope="col" className="py-2.5 px-4 text-right">Base</th>
                    <th scope="col" className="py-2.5 px-4 text-right">IVA</th>
                    <th scope="col" className="py-2.5 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {resumen.length === 0 && (
                    <tr><td colSpan={5} className="py-3 px-4 text-fg-muted">Sin movimientos en el período.</td></tr>
                  )}
                  {resumen.map(r => (
                    <tr key={r.codigoTarifaIva ?? 'sin-tarifa'}>
                      <td className="py-2.5 px-4 text-fg">{r.descripcion} <span className="text-fg-subtle">({r.porcentajeIva} %)</span></td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{r.lineas}</td>
                      <td className={`py-2.5 px-4 text-right tabular-nums ${montoCls(r.base)}`}>{colones(r.base)}</td>
                      <td className={`py-2.5 px-4 text-right tabular-nums ${montoCls(r.iva)}`}>{colones(r.iva)}</td>
                      <td className={`py-2.5 px-4 text-right tabular-nums font-semibold ${montoCls(r.total)}`}>{colones(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </section>

          {/* Detalle */}
          <section aria-labelledby={`${idBase}-detalle`}>
            <h4 id={`${idBase}-detalle`} className="text-body font-semibold text-fg mb-2">Detalle por línea</h4>
            {filas.length === 0 ? (
              <Card>
                <EmptyState icon={<FileText />} title="Sin movimientos" description="No hay líneas con estos filtros en el período." />
              </Card>
            ) : (
              <Card>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[64rem]">
                    <caption className="sr-only">Detalle de líneas del reporte de IVA. Las notas de crédito se muestran en negativo.</caption>
                    <thead className="bg-surface-muted">
                      <tr className="text-left text-fg-muted font-semibold border-b border-border">
                        <th scope="col" className="py-2.5 px-3">Fecha</th>
                        <th scope="col" className="py-2.5 px-3">Tipo</th>
                        <th scope="col" className="py-2.5 px-3">Consecutivo</th>
                        <th scope="col" className="py-2.5 px-3">{tercerosEtiqueta}</th>
                        <th scope="col" className="py-2.5 px-3">CABYS</th>
                        <th scope="col" className="py-2.5 px-3">Detalle</th>
                        <th scope="col" className="py-2.5 px-3 text-right">Base</th>
                        <th scope="col" className="py-2.5 px-3 text-right">Tasa</th>
                        <th scope="col" className="py-2.5 px-3 text-right">IVA</th>
                        <th scope="col" className="py-2.5 px-3 text-right">Total</th>
                        {esCompras && <th scope="col" className="py-2.5 px-3">Estado</th>}
                        {esCompras && <th scope="col" className="py-2.5 px-3">Condición</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {visibles.map(f => (
                        <tr key={f.clave} className="align-top hover:bg-surface-muted/40">
                          <td className="py-2 px-3 whitespace-nowrap tabular-nums">{f.fecha ? fechaCorta(f.fecha) : '—'}</td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {f.tipoDocumento === '03' ? <Badge tone="danger">{f.nombreTipo}</Badge> : f.nombreTipo}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap tabular-nums">{f.consecutivo ?? '—'}</td>
                          <td className="py-2 px-3 min-w-40">
                            <span className="block text-fg">{f.tercero ?? '—'}</span>
                            {f.identificacion && <span className="block text-fg-subtle tabular-nums">{f.identificacion}</span>}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap tabular-nums">{f.cabys ?? '—'}</td>
                          <td className="py-2 px-3 min-w-48">{f.detalle}</td>
                          <td className={`py-2 px-3 text-right tabular-nums whitespace-nowrap ${montoCls(f.base)}`}>{colones(f.base)}</td>
                          <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">{f.porcentajeIva} %</td>
                          <td className={`py-2 px-3 text-right tabular-nums whitespace-nowrap ${montoCls(f.iva)}`}>{colones(f.iva)}</td>
                          <td className={`py-2 px-3 text-right tabular-nums whitespace-nowrap font-semibold ${montoCls(f.total)}`}>{colones(f.total)}</td>
                          {esCompras && <td className="py-2 px-3 whitespace-nowrap">{NOMBRE_ESTADO[f.estado ?? ''] ?? f.estado}</td>}
                          {esCompras && <td className="py-2 px-3 min-w-32">{f.condicionImpuesto ? nombreCondicionImpuesto(f.condicionImpuesto) : 'Sin registrar'}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {totalPaginas > 1 && (
                  <nav aria-label="Paginación del detalle" className="flex items-center justify-between gap-3 p-3 border-t border-border">
                    <p className="text-xs text-fg-muted" aria-live="polite">
                      Página {paginaActual} de {totalPaginas} · {filas.length} líneas
                    </p>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => setPagina(paginaActual - 1)} disabled={paginaActual <= 1} icon={<ChevronLeft className="w-4 h-4" aria-hidden="true" />}>
                        Anterior
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setPagina(paginaActual + 1)} disabled={paginaActual >= totalPaginas}>
                        Siguiente
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </nav>
                )}
              </Card>
            )}
          </section>

          {/* Gastos sin XML (solo compras) */}
          {esCompras && gastosSinXml.length > 0 && (
            <section aria-labelledby={`${idBase}-sin-xml`}>
              <h4 id={`${idBase}-sin-xml`} className="text-body font-semibold text-fg">Gastos sin XML</h4>
              <p className="text-xs text-fg-muted mb-2">Registrados a mano: no tienen detalle por línea, solo el IVA total de la compra.</p>
              <Card className="overflow-x-auto">
                <table className="w-full text-xs min-w-[44rem]">
                  <caption className="sr-only">Cuentas por pagar del período sin comprobante XML</caption>
                  <thead className="bg-surface-muted">
                    <tr className="text-left text-fg-muted font-semibold border-b border-border">
                      <th scope="col" className="py-2.5 px-3">Fecha</th>
                      <th scope="col" className="py-2.5 px-3">Proveedor</th>
                      <th scope="col" className="py-2.5 px-3">Factura</th>
                      <th scope="col" className="py-2.5 px-3">Condición</th>
                      <th scope="col" className="py-2.5 px-3 text-right">Total</th>
                      <th scope="col" className="py-2.5 px-3 text-right">IVA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {gastosSinXml.map(g => (
                      <tr key={g.idCuentaPagar} className="align-top">
                        <td className="py-2 px-3 whitespace-nowrap tabular-nums">{fechaCorta(g.fecha)}</td>
                        <td className="py-2 px-3">
                          <span className="block text-fg">{g.proveedorNombre ?? '—'}</span>
                          {g.proveedorIdentificacion && <span className="block text-fg-subtle tabular-nums">{g.proveedorIdentificacion}</span>}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap tabular-nums">{g.numeroFactura ?? '—'}</td>
                        <td className="py-2 px-3">{nombreCondicionImpuesto(g.condicionImpuesto)}</td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">{colones(g.montoTotal)}</td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap font-semibold">{colones(g.ivaAcreditable)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </section>
          )}
        </>
      )}
    </div>
  );
}
