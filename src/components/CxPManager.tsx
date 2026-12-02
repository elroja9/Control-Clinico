import React, { useEffect, useState } from 'react';
import { CategoriaActivo, CuentaPagar, NotaCreditoProveedor, Proveedor, Servicio } from '../data/mockData';
import { Landmark, Plus, AlertCircle, DollarSign, Trash2, Upload, X, CheckCircle } from 'lucide-react';
import { notify, confirmar } from './ui/Feedback';
import { fechaCR } from '../utils/fechaCR';
import { colones, fechaCorta, plazoVencimiento, useCatalogosHacienda } from '../utils/facturacion';
import { OperacionCancelada } from '../utils/periodoCerrado';
import BandejaFacturasCorreo from './BandejaFacturasCorreo';
import { StatCard } from './ui/StatCard';
import { Card } from './ui/Card';
import { ResponsiveModal } from './ui/ResponsiveModal';
import { SegmentedControl } from './ui/SegmentedControl';
import { Badge, type BadgeTone } from './ui/Badge';
import { Button } from './ui/Button';
import { IconButton } from './ui/IconButton';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { EmptyState } from './ui/EmptyState';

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

export interface PagoCxpPayload {
  monto: number;
  medioPago: string;
  referencia: string;
  fecha: string;
}

export interface ClasificacionCxpPayload {
  esBienCapital: boolean;
  idCategoriaActivo?: number | null;
  fechaInicioUso?: string | null;
}

interface CxPManagerProps {
  cxp: CuentaPagar[];
  proveedores: Proveedor[];
  articulos: Servicio[];
  plazoCreditoDefecto?: number; // Personalizar › Parámetros contables
  onCrearCxp: (payload: {
    idProveedor: number;
    numeroFacturaProveedor: string;
    esServicio: boolean;
    montoTotal?: number;
    plazoDias: number;
    notas: string;
    ivaAcreditable: number;
    lineas?: Array<{ idServicio: number; cantidad: number; costoUnitario: number }>;
    fechaFactura?: string;
    claveComprobante?: string;
    esBienCapital?: boolean;
    idCategoriaActivo?: number;
    fechaInicioUso?: string;
  }) => Promise<string[]>; // devuelve los avisos del servidor
  onClasificarCxp: (idCuentaPagar: number, clasificacion: ClasificacionCxpPayload) => Promise<string[]>;
  onRegistrarPago: (idCuentaPagar: number, pago: PagoCxpPayload) => Promise<void>;
  onImportarXml: (xmlTexto: string, alimentaInventario: boolean, idFacturaCorreo?: number) => Promise<ImportarXmlResultado>;
  onAnularCxp: (idCuentaPagar: number, motivo: string) => Promise<string[]>;
  onAnularPago: (idCuentaPagar: number, idPago: number, motivo: string) => Promise<void>;
  soloLectura?: boolean; // sin permiso de modificar (Contador u otros roles): solo consulta
}

// Con la fecha de hoy en Costa Rica: con la fecha UTC, después de las 6 p.m. una cuenta que vence
// hoy ya aparecía VENCIDA.
function estadoEfectivo(c: CuentaPagar): 'PENDIENTE' | 'VENCIDA' | 'PAGADA' | 'ANULADA' {
  if (c.estado !== 'PENDIENTE') return c.estado;
  return c.fechaVencimiento < fechaCR() ? 'VENCIDA' : 'PENDIENTE';
}

const FILTROS = [['TODAS', 'Todas'], ['PENDIENTE', 'Al día'], ['VENCIDA', 'Vencidas'], ['PAGADA', 'Pagadas'], ['ANULADA', 'Anuladas']] as const;
type FiltroCxp = typeof FILTROS[number][0];

const CLAVE_LONGITUD = 50;

/** Fecha (yyyy-mm-dd) embebida en la clave (ddmmyy en posiciones 3..9); null si no es real o es futura. */
function fechaDeClave(clave: string): string | null {
  const dd = clave.slice(3, 5), mm = clave.slice(5, 7), yy = clave.slice(7, 9);
  const iso = `20${yy}-${mm}-${dd}`;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) return null;
  return iso > fechaCR() ? null : iso;
}

const MOTIVO_MIN = 5;
const MOTIVO_MAX = 255;
const accionTextoCls = 'min-h-11 px-3 rounded-control text-sm font-semibold text-danger hover:bg-danger-soft transition-colors';

const ESTADO_TONO: Record<string, BadgeTone> = {
  PENDIENTE: 'warning',
  VENCIDA: 'danger',
  PAGADA: 'success',
  ANULADA: 'neutral'
};

const labelCls = 'block text-fg font-semibold mb-1.5 text-xs';

interface LineaForm {
  idServicio: string;
  cantidad: string;
  costoUnitario: string;
}

const mostrarAvisos = (avisos?: string[]) => (avisos ?? []).forEach(a => notify.warning(a));

export default function CxPManager({ cxp, proveedores, articulos, plazoCreditoDefecto, onCrearCxp, onClasificarCxp, onRegistrarPago, onImportarXml, onAnularCxp, onAnularPago, soloLectura = false }: CxPManagerProps) {
  const { catalogos } = useCatalogosHacienda();
  // Categorías de activos depreciables (tabla activos_categorias) para clasificar bienes de capital.
  const [categorias, setCategorias] = useState<CategoriaActivo[]>([]);
  useEffect(() => {
    fetch('/api/activos-categorias')
      .then(res => (res.ok ? res.json() : []))
      .then(data => setCategorias(Array.isArray(data) ? data : []))
      .catch(() => setCategorias([]));
  }, []);
  const categoriasActivas = categorias.filter(c => c.activo);
  const nombreCategoria = (id?: number | null) => categorias.find(c => c.id === id)?.nombre ?? 'Sin categoría';
  const mediosPago = catalogos?.mediosPago ?? [];
  const nombreMedioPago = (codigo: string) => mediosPago.find(m => m.codigo === codigo)?.descripcion ?? codigo;
  const [filtro, setFiltro] = useState<FiltroCxp>('TODAS');

  // idFacturaCorreo: el XML vino de la bandeja de correo; tras importarlo se marca allí como IMPORTADA.
  const [xmlPendiente, setXmlPendiente] = useState<{ nombreArchivo: string; xmlTexto: string; idFacturaCorreo?: number } | null>(null);
  const [bandejaVersion, setBandejaVersion] = useState(0);
  const [xmlAlimentaInventario, setXmlAlimentaInventario] = useState(true);
  const [xmlError, setXmlError] = useState('');
  const [xmlImportando, setXmlImportando] = useState(false);
  const [xmlResultado, setXmlResultado] = useState<ImportarXmlResultado | null>(null);

  const [formAbierto, setFormAbierto] = useState(false);
  const [idProveedor, setIdProveedor] = useState('');
  const [numeroFactura, setNumeroFactura] = useState('');
  const [modo, setModo] = useState<'GASTO' | 'ARTICULOS'>('GASTO');
  const [montoTotal, setMontoTotal] = useState('');
  const plazoInicial = plazoCreditoDefecto != null ? String(plazoCreditoDefecto) : '';
  const [plazoDias, setPlazoDias] = useState(plazoInicial);
  const [notas, setNotas] = useState('');
  const [ivaAcreditable, setIvaAcreditable] = useState('');
  const [fechaFactura, setFechaFactura] = useState(() => fechaCR());
  const [claveComprobante, setClaveComprobante] = useState('');
  const [fechaDeClaveAuto, setFechaDeClaveAuto] = useState(false);
  const [lineas, setLineas] = useState<LineaForm[]>([{ idServicio: '', cantidad: '1', costoUnitario: '' }]);
  const [esBienCapital, setEsBienCapital] = useState(false);
  const [idCategoriaActivo, setIdCategoriaActivo] = useState('');
  const [fechaInicioUso, setFechaInicioUso] = useState(''); // vacío = la fecha de la factura
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Clasificar / quitar la clasificación de bien de capital en una cuenta ya registrada.
  const [clasificandoId, setClasificandoId] = useState<number | null>(null);
  const [claseCategoria, setClaseCategoria] = useState('');
  const [claseFechaUso, setClaseFechaUso] = useState('');
  const [claseError, setClaseError] = useState('');
  const [clasificando, setClasificando] = useState(false);

  const [abonandoId, setAbonandoId] = useState<number | null>(null);
  const [montoAbono, setMontoAbono] = useState('');
  const [medioPagoAbono, setMedioPagoAbono] = useState('');
  const [referenciaAbono, setReferenciaAbono] = useState('');
  const [fechaAbono, setFechaAbono] = useState(() => fechaCR());
  const [abonoError, setAbonoError] = useState('');
  const [abonando, setAbonando] = useState(false);

  // Anular una cuenta completa
  const [anulandoCuentaId, setAnulandoCuentaId] = useState<number | null>(null);
  const [motivoCuenta, setMotivoCuenta] = useState('');
  const [anulandoCuentaError, setAnulandoCuentaError] = useState('');
  const [anulandoCuenta, setAnulandoCuenta] = useState(false);

  // Revertir un abono
  const [revirtiendo, setRevirtiendo] = useState<{ idCuenta: number; idPago: number } | null>(null);
  const [motivoPago, setMotivoPago] = useState('');
  const [revirtiendoError, setRevirtiendoError] = useState('');
  const [revirtiendoPago, setRevirtiendoPago] = useState(false);

  const nombreProveedor = (idProveedor: number) => proveedores.find(p => p.id === idProveedor)?.nombre || `Proveedor #${idProveedor}`;
  // Cuenta cuyo abono se está registrando (se muestra en un modal)
  const cuentaAbono = abonandoId != null ? cxp.find(c => c.id === abonandoId) ?? null : null;

  // Las vencidas primero (por fecha de vencimiento): es lo que tesorería tiene que pagar ya.
  const ordenadas = [...cxp].sort((a, b) =>
    Number(estadoEfectivo(b) === 'VENCIDA') - Number(estadoEfectivo(a) === 'VENCIDA') || a.fechaVencimiento.localeCompare(b.fechaVencimiento));
  const visibles = ordenadas.filter(c => filtro === 'TODAS' || estadoEfectivo(c) === filtro);

  // Las cuentas anuladas y los abonos revertidos no cuentan en ningún total.
  const vigentes = cxp.filter(c => c.estado !== 'ANULADA');
  const totalPendiente = vigentes.filter(c => c.estado === 'PENDIENTE').reduce((s, c) => s + c.saldoPendiente, 0);
  const totalVencido = vigentes.filter(c => estadoEfectivo(c) === 'VENCIDA').reduce((s, c) => s + c.saldoPendiente, 0);
  const totalPagado = vigentes.reduce((s, c) => s + c.pagos.filter(p => !p.anulado).reduce((sp, p) => sp + p.monto, 0), 0);

  const cuentaAnular = anulandoCuentaId != null ? cxp.find(c => c.id === anulandoCuentaId) ?? null : null;
  const cuentaRevertir = revirtiendo ? cxp.find(c => c.id === revirtiendo.idCuenta) ?? null : null;
  const pagoRevertir = cuentaRevertir?.pagos.find(p => p.id === revirtiendo?.idPago) ?? null;

  const abrirForm = () => {
    setFechaFactura(fechaCR());
    setFechaDeClaveAuto(false);
    setClaveComprobante('');
    setIdProveedor('');
    setNumeroFactura('');
    setModo('GASTO');
    setMontoTotal('');
    setPlazoDias(plazoInicial);
    setNotas('');
    setIvaAcreditable('');
    setLineas([{ idServicio: '', cantidad: '1', costoUnitario: '' }]);
    setEsBienCapital(false);
    setIdCategoriaActivo('');
    setFechaInicioUso('');
    setError('');
    setFormAbierto(true);
  };

  const cuentaClasificar = clasificandoId != null ? cxp.find(c => c.id === clasificandoId) ?? null : null;

  const abrirClasificar = (c: CuentaPagar) => {
    setClasificandoId(c.id);
    setClaseCategoria(c.idCategoriaActivo ? String(c.idCategoriaActivo) : '');
    setClaseFechaUso(c.fechaInicioUso || c.fechaRegistro);
    setClaseError('');
  };

  const enviarClasificacion = async (c: CuentaPagar, clasificacion: ClasificacionCxpPayload) => {
    setClasificando(true);
    setClaseError('');
    try {
      const avisos = await onClasificarCxp(c.id, clasificacion);
      setClasificandoId(null);
      notify.success(clasificacion.esBienCapital ? 'Cuenta clasificada como bien de capital.' : 'Se quitó la clasificación de bien de capital.');
      mostrarAvisos(avisos);
    } catch (err: any) {
      if (!(err instanceof OperacionCancelada)) setClaseError(err.message || 'No se pudo guardar la clasificación.');
    } finally {
      setClasificando(false);
    }
  };

  const confirmarClasificar = async (c: CuentaPagar) => {
    if (!claseCategoria) {
      setClaseError('Seleccione la categoría del activo.');
      return;
    }
    if (!claseFechaUso) {
      setClaseError('Indique la fecha de inicio de uso.');
      return;
    }
    await enviarClasificacion(c, { esBienCapital: true, idCategoriaActivo: parseInt(claseCategoria), fechaInicioUso: claseFechaUso });
  };

  const handleXmlFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setXmlError('');
    setXmlResultado(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      setXmlPendiente({ nombreArchivo: file.name, xmlTexto: reader.result });
      setXmlAlimentaInventario(true);
      setFormAbierto(false);
    };
    reader.onerror = () => setXmlError('No se pudo leer el archivo.');
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmarImportacionXml = async () => {
    if (!xmlPendiente) return;
    const ok = await confirmar({
      title: '¿Importar esta factura de proveedor?',
      message: `Se registrará "${xmlPendiente.nombreArchivo}" como cuenta por pagar${xmlAlimentaInventario ? ' y se incrementará el inventario' : ''}. Si se equivoca, puede anularla después desde la lista.`,
      confirmText: 'Importar',
      tone: 'warning'
    });
    if (!ok) return;
    setXmlImportando(true);
    setXmlError('');
    try {
      // Desde la bandeja, el servidor marca la fila como IMPORTADA en la misma transacción.
      const resultado = await onImportarXml(xmlPendiente.xmlTexto, xmlAlimentaInventario, xmlPendiente.idFacturaCorreo);
      setXmlResultado(resultado);
      setXmlPendiente(null);
      if (xmlPendiente.idFacturaCorreo) setBandejaVersion(v => v + 1);
      mostrarAvisos(resultado.avisos);
    } catch (err: any) {
      if (!(err instanceof OperacionCancelada)) setXmlError(err.message || 'No se pudo importar el archivo XML.');
    } finally {
      setXmlImportando(false);
    }
  };

  const actualizarLinea = (idx: number, campo: keyof LineaForm, valor: string) => {
    setLineas(prev => prev.map((l, i) => {
      if (i !== idx) return l;
      const actualizada = { ...l, [campo]: valor };
      if (campo === 'idServicio') {
        const art = articulos.find(a => a.id === parseInt(valor));
        if (art && art.costoUnitario != null) actualizada.costoUnitario = art.costoUnitario.toString();
      }
      return actualizada;
    }));
  };

  const totalLineas = lineas.reduce((s, l) => s + (parseFloat(l.cantidad) || 0) * (parseFloat(l.costoUnitario) || 0), 0);
  const ivaFormulario = parseFloat(ivaAcreditable) || 0;

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idProveedor) {
      setError('Seleccione un proveedor.');
      return;
    }
    setGuardando(true);
    setError('');
    const plazo = Number(plazoDias);
    if (plazoDias.trim() === '' || !Number.isInteger(plazo) || plazo < 0) {
      setError('Indique el plazo de crédito en días (0 si es de contado).');
      setGuardando(false);
      return;
    }
    const ivaAcreditableNum = ivaAcreditable.trim() ? parseFloat(ivaAcreditable) : 0;
    if (!Number.isFinite(ivaAcreditableNum) || ivaAcreditableNum < 0) {
      setError('El IVA acreditable debe ser un monto válido (0 o mayor).');
      setGuardando(false);
      return;
    }
    if (claveComprobante.length > 0 && claveComprobante.length !== CLAVE_LONGITUD) {
      setError(`La clave del comprobante debe tener ${CLAVE_LONGITUD} dígitos (lleva ${claveComprobante.length}).`);
      setGuardando(false);
      return;
    }
    if (ivaAcreditableNum > 0 && claveComprobante.length !== CLAVE_LONGITUD) {
      setError('Para acreditar IVA indique la clave de 50 dígitos de la factura electrónica del proveedor.');
      setGuardando(false);
      return;
    }
    if (!fechaFactura || fechaFactura > fechaCR()) {
      setError('La fecha de la factura es obligatoria y no puede ser futura.');
      setGuardando(false);
      return;
    }
    if (esBienCapital && !idCategoriaActivo) {
      setError('Seleccione la categoría del bien de capital.');
      setGuardando(false);
      return;
    }
    const usoDesde = fechaInicioUso || fechaFactura;
    if (esBienCapital && !/^\d{4}-\d{2}-\d{2}$/.test(usoDesde)) {
      setError('Indique la fecha de inicio de uso del bien.');
      setGuardando(false);
      return;
    }
    const comunes = {
      fechaFactura,
      ...(claveComprobante ? { claveComprobante } : {}),
      ...(esBienCapital ? { esBienCapital: true, idCategoriaActivo: parseInt(idCategoriaActivo), fechaInicioUso: usoDesde } : {})
    };
    try {
      let avisos: string[] = [];
      if (modo === 'GASTO') {
        const monto = parseFloat(montoTotal);
        if (!Number.isFinite(monto) || monto <= 0) {
          setError('Indique un monto total válido.');
          setGuardando(false);
          return;
        }
        avisos = await onCrearCxp({
          idProveedor: parseInt(idProveedor),
          numeroFacturaProveedor: numeroFactura.trim(),
          esServicio: true,
          montoTotal: monto,
          plazoDias: plazo,
          notas: notas.trim(),
          ivaAcreditable: ivaAcreditableNum,
          ...comunes
        });
      } else {
        const lineasValidas = lineas.filter(l => l.idServicio && parseFloat(l.cantidad) > 0);
        if (lineasValidas.length === 0) {
          setError('Agregue al menos un artículo con cantidad mayor a cero.');
          setGuardando(false);
          return;
        }
        avisos = await onCrearCxp({
          idProveedor: parseInt(idProveedor),
          numeroFacturaProveedor: numeroFactura.trim(),
          esServicio: false,
          plazoDias: plazo,
          notas: notas.trim(),
          ivaAcreditable: ivaAcreditableNum,
          lineas: lineasValidas.map(l => ({
            idServicio: parseInt(l.idServicio),
            cantidad: parseFloat(l.cantidad),
            costoUnitario: parseFloat(l.costoUnitario) || 0
          })),
          ...comunes
        });
      }
      setFormAbierto(false);
      mostrarAvisos(avisos);
    } catch (err: any) {
      if (!(err instanceof OperacionCancelada)) setError(err.message || 'No se pudo registrar la cuenta por pagar.');
    } finally {
      setGuardando(false);
    }
  };

  const abrirAbono = (c: CuentaPagar) => {
    setAbonandoId(c.id);
    setMontoAbono('');
    setMedioPagoAbono('');
    setReferenciaAbono('');
    setFechaAbono(fechaCR());
    setAbonoError('');
  };

  const confirmarAbono = async (c: CuentaPagar) => {
    const monto = parseFloat(montoAbono);
    if (!Number.isFinite(monto) || monto <= 0) {
      setAbonoError('Indique un monto válido.');
      return;
    }
    const centimos = Math.round(monto * 100);
    if (Math.abs(monto * 100 - centimos) > 1e-6) {
      setAbonoError('El monto admite máximo 2 decimales.');
      return;
    }
    if (centimos > Math.round(c.saldoPendiente * 100)) {
      setAbonoError(`El abono no puede superar el saldo pendiente (${colones(c.saldoPendiente)}).`);
      return;
    }
    if (!medioPagoAbono) {
      setAbonoError('Seleccione el medio de pago.');
      return;
    }
    if (!fechaAbono || fechaAbono > fechaCR()) {
      setAbonoError('La fecha del abono es obligatoria y no puede ser futura.');
      return;
    }
    setAbonando(true);
    setAbonoError('');
    try {
      await onRegistrarPago(c.id, { monto, medioPago: medioPagoAbono, referencia: referenciaAbono.trim(), fecha: fechaAbono });
      setAbonandoId(null);
    } catch (err: any) {
      setAbonoError(err.message || 'No se pudo registrar el abono.');
    } finally {
      setAbonando(false);
    }
  };

  const confirmarAnularCuenta = async (c: CuentaPagar) => {
    const motivo = motivoCuenta.trim();
    if (motivo.length < MOTIVO_MIN) {
      setAnulandoCuentaError(`Indique el motivo (mínimo ${MOTIVO_MIN} caracteres).`);
      return;
    }
    setAnulandoCuenta(true);
    setAnulandoCuentaError('');
    try {
      const avisos = await onAnularCxp(c.id, motivo);
      setAnulandoCuentaId(null);
      notify.success('Cuenta por pagar anulada.');
      mostrarAvisos(avisos);
    } catch (err: any) {
      if (!(err instanceof OperacionCancelada)) setAnulandoCuentaError(err.message || 'No se pudo anular la cuenta por pagar.');
    } finally {
      setAnulandoCuenta(false);
    }
  };

  const confirmarRevertirPago = async () => {
    if (!revirtiendo) return;
    const motivo = motivoPago.trim();
    if (motivo.length < MOTIVO_MIN) {
      setRevirtiendoError(`Indique el motivo (mínimo ${MOTIVO_MIN} caracteres).`);
      return;
    }
    setRevirtiendoPago(true);
    setRevirtiendoError('');
    try {
      await onAnularPago(revirtiendo.idCuenta, revirtiendo.idPago, motivo);
      setRevirtiendo(null);
      notify.success('Abono revertido.');
    } catch (err: any) {
      setRevirtiendoError(err.message || 'No se pudo revertir el abono.');
    } finally {
      setRevirtiendoPago(false);
    }
  };

  return (
    <section aria-labelledby="cxp-titulo">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h3 id="cxp-titulo" className="text-heading font-semibold text-fg tracking-tight">Cuentas por Pagar</h3>
          <p className="text-body text-fg-muted">Facturas de proveedores y sus abonos</p>
        </div>
        {/* Contador (soloLectura): sin crear, importar ni pagar */}
        {!soloLectura && (
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">
          {!formAbierto && (
            <Button onClick={abrirForm} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
              Registrar Compra
            </Button>
          )}
          <label
            className="cursor-pointer inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-control border border-border-strong bg-surface text-fg text-sm font-semibold shadow-xs hover:bg-surface-muted transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-(--focus-ring)"
            title="Importar la compra directamente desde el XML de Factura/Tiquete Electrónico del proveedor"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            Cargar Factura XML
            <input type="file" accept=".xml" onChange={handleXmlFileChange} className="sr-only" />
          </label>
        </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <StatCard label="Saldo por pagar" value={colones(totalPendiente)} icon={<Landmark />} className="bg-warning-soft border-warning/25" />
        <StatCard label="De eso, vencido" value={colones(totalVencido)} icon={<AlertCircle />} className={totalVencido > 0 ? 'bg-danger-soft border-danger/25' : undefined} />
        <StatCard label="Pagado (abonos)" value={colones(totalPagado)} icon={<DollarSign />} className="bg-success-soft border-success/25" />
      </div>

      <BandejaFacturasCorreo
        version={bandejaVersion}
        soloLectura={soloLectura}
        onImportar={(f, xml) => {
          setXmlError('');
          setXmlResultado(null);
          setXmlPendiente({ nombreArchivo: `${f.emisorNombre} · ${f.numeroConsecutivo} (correo)`, xmlTexto: xml, idFacturaCorreo: f.id });
          setXmlAlimentaInventario(true);
          setFormAbierto(false);
        }}
      />

      {xmlError && (
        <div role="alert" className="p-3 mb-4 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{xmlError}</span>
        </div>
      )}

      {xmlResultado && (
        <div className="p-4 mb-4 rounded-card bg-success-soft border border-success/20 text-success text-xs flex items-start gap-2">
          <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            {xmlResultado.tipo === 'NOTA_CREDITO' && xmlResultado.notaCredito ? (
              <>
                <p className="font-semibold tabular-nums">
                  Nota de crédito aplicada a la factura {xmlResultado.cxp.numeroFacturaProveedor || `#${xmlResultado.cxp.id}`}: rebajó {colones(xmlResultado.notaCredito.montoAplicado)}
                  {xmlResultado.notaCredito.saldoAFavor > 0 ? `; saldo a favor ${colones(xmlResultado.notaCredito.saldoAFavor)}` : ''}.
                </p>
                <p className="tabular-nums">Proveedor: {xmlResultado.proveedor.nombre} &middot; Total de la nota {colones(xmlResultado.notaCredito.montoTotal)} &middot; IVA {colones(xmlResultado.notaCredito.ivaAcreditable)}</p>
              </>
            ) : (
              <>
                <p className="font-semibold">Factura importada correctamente.</p>
                <p className="tabular-nums">Proveedor: {xmlResultado.proveedor.nombre} &middot; Total {colones(xmlResultado.cxp.montoTotal)} &middot; IVA acreditable {colones(xmlResultado.cxp.ivaAcreditable)} &middot; {xmlResultado.articulosAfectados ?? 0} artículo(s) afectado(s) en inventario.</p>
              </>
            )}
            {xmlResultado.avisoCreditoFiscal && <p className="mt-1 font-semibold text-warning">{xmlResultado.avisoCreditoFiscal}</p>}
            {(xmlResultado.avisosUnidades ?? []).map((aviso, i) => <p key={i} className="mt-1 font-semibold text-warning">{aviso}</p>)}
          </div>
          <button type="button" onClick={() => setXmlResultado(null)} className="ml-auto shrink-0 w-10 h-10 -m-2 flex items-center justify-center rounded-control text-success hover:bg-success/10 transition-colors" aria-label="Cerrar aviso"><X className="w-4 h-4" aria-hidden="true" /></button>
        </div>
      )}

      {xmlPendiente && (
        <Card className="p-4 mb-4 space-y-3 border-brand/30">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-brand-ink flex items-center gap-1.5 min-w-0">
              <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Archivo: {xmlPendiente.nombreArchivo}</span>
            </span>
            <IconButton label="Descartar archivo" icon={<X className="w-4 h-4" aria-hidden="true" />} onClick={() => setXmlPendiente(null)} />
          </div>
          <label className="flex items-start gap-3 p-3 bg-surface-muted rounded-control border border-border cursor-pointer min-h-11">
            <input
              type="checkbox"
              checked={xmlAlimentaInventario}
              onChange={(e) => setXmlAlimentaInventario(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            <span>
              <span className="block text-xs font-semibold text-fg">Esta compra alimenta el inventario</span>
              <span className="block text-xs text-fg-muted mt-0.5">
                Desactive si es una factura de <b>servicios</b> (alquiler, honorarios, servicios públicos, etc.) — se registrará la cuenta por pagar sin crear ni actualizar artículos.
              </span>
            </span>
          </label>
          <Button
            fullWidth
            onClick={handleConfirmarImportacionXml}
            disabled={xmlImportando}
            icon={<CheckCircle className="w-4 h-4" aria-hidden="true" />}
          >
            {xmlImportando ? 'Importando...' : 'Confirmar e Importar'}
          </Button>
        </Card>
      )}

      <ResponsiveModal
        open={formAbierto}
        onClose={() => setFormAbierto(false)}
        title="Registrar compra"
        icon={<Landmark aria-hidden="true" />}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormAbierto(false)}>Cancelar</Button>
            <Button type="submit" form="form-cxp-compra" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Registrar'}
            </Button>
          </>
        }
      >
        <form id="form-cxp-compra" onSubmit={handleGuardar} className="space-y-4">
          {error && (
            <div role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="cxpmanager-proveedor" className={labelCls}>Proveedor *</label>
              <Select id="cxpmanager-proveedor" value={idProveedor} onChange={(e: any) => setIdProveedor(e.target.value)}>
                <option value="">Seleccione...</option>
                {proveedores.filter(p => p.activo).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </Select>
            </div>
            <div>
              <label htmlFor="cxpmanager-factura-del-proveedor" className={labelCls}># Factura del Proveedor</label>
              <Input id="cxpmanager-factura-del-proveedor" type="text" value={numeroFactura} onChange={(e: any) => setNumeroFactura(e.target.value)} />
            </div>
            <div>
              <label htmlFor="cxpmanager-plazo-de-credito-dias" className={labelCls}>Plazo de crédito (días, 0 = contado)</label>
              <Input id="cxpmanager-plazo-de-credito-dias" type="number" min="0" value={plazoDias} onChange={(e: any) => setPlazoDias(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="cxpmanager-fecha-factura" className={labelCls}>Fecha de la factura *</label>
              <Input id="cxpmanager-fecha-factura" type="date" value={fechaFactura} max={fechaCR()} onChange={(e: any) => { setFechaFactura(e.target.value); setFechaDeClaveAuto(false); }} />
              {fechaDeClaveAuto && <p className="mt-1 text-xs text-fg-muted">Tomada de la clave del comprobante.</p>}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="cxpmanager-clave" className={labelCls}>Clave del comprobante electrónico (50 dígitos)</label>
              <Input
                id="cxpmanager-clave"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={CLAVE_LONGITUD}
                value={claveComprobante}
                onChange={(e: any) => {
                  const clave = String(e.target.value).replace(/\D/g, '').slice(0, CLAVE_LONGITUD);
                  setClaveComprobante(clave);
                  if (clave.length !== CLAVE_LONGITUD) {
                    setIvaAcreditable('');
                  } else {
                    const fecha = fechaDeClave(clave);
                    if (fecha) { setFechaFactura(fecha); setFechaDeClaveAuto(true); }
                    if (!numeroFactura.trim()) setNumeroFactura(clave.slice(21, 41));
                  }
                }}
                placeholder="Opcional si no hay IVA acreditable"
                className="tabular-nums"
              />
              <p className="text-xs text-fg-muted mt-1.5 tabular-nums" aria-live="polite">{claveComprobante.length}/{CLAVE_LONGITUD}</p>
            </div>
          </div>

          <SegmentedControl
            ariaLabel="Tipo de compra"
            value={modo}
            onChange={(v) => setModo(v)}
            options={[
              { value: 'GASTO', label: 'Gasto (sin inventario)' },
              { value: 'ARTICULOS', label: 'Compra de Artículos' }
            ]}
          />

          {modo === 'GASTO' ? (
            <div>
              <label htmlFor="cxpmanager-monto-total" className={labelCls}>Monto Total con IVA (₡) *</label>
              <Input id="cxpmanager-monto-total" type="number" min="0" step="0.01" value={montoTotal} onChange={(e: any) => setMontoTotal(e.target.value)} placeholder="ej: alquiler, servicios, honorarios" className="tabular-nums" />
            </div>
          ) : (
            <div className="space-y-3">
              {lineas.map((l, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-end p-3 rounded-control bg-surface-muted border border-border">
                  <div className="col-span-12 sm:col-span-5">
                    <label htmlFor={`cxp-linea-art-${idx}`} className={labelCls}>Artículo</label>
                    <Select id={`cxp-linea-art-${idx}`} value={l.idServicio} onChange={(e: any) => actualizarLinea(idx, 'idServicio', e.target.value)}>
                      <option value="">Seleccione...</option>
                      {articulos.map(a => <option key={a.id} value={a.id}>{a.nombre} (stock: {a.stock ?? 0})</option>)}
                    </Select>
                  </div>
                  <div className="col-span-5 sm:col-span-2">
                    <label htmlFor={`cxp-linea-cant-${idx}`} className={labelCls}>Cantidad</label>
                    <Input id={`cxp-linea-cant-${idx}`} type="number" min="0" step="1" value={l.cantidad} onChange={(e: any) => actualizarLinea(idx, 'cantidad', e.target.value)} className="tabular-nums" />
                  </div>
                  <div className="col-span-5 sm:col-span-4">
                    <label htmlFor={`cxp-linea-costo-${idx}`} className={labelCls}>Costo unit. sin IVA (₡)</label>
                    <Input id={`cxp-linea-costo-${idx}`} type="number" min="0" step="0.01" value={l.costoUnitario} onChange={(e: any) => actualizarLinea(idx, 'costoUnitario', e.target.value)} className="tabular-nums" />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex justify-end">
                    {lineas.length > 1 && (
                      <IconButton label={`Quitar línea ${idx + 1}`} icon={<Trash2 className="w-4 h-4" aria-hidden="true" />} onClick={() => setLineas(prev => prev.filter((_, i) => i !== idx))} className="text-danger hover:bg-danger-soft" title="Quitar línea" />
                    )}
                  </div>
                </div>
              ))}
              <Button variant="ghost" size="sm" onClick={() => setLineas(prev => [...prev, { idServicio: '', cantidad: '1', costoUnitario: '' }])} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                Agregar artículo
              </Button>
              {/* La deuda con el proveedor incluye el IVA de su factura (igual que una compra importada desde XML). */}
              <dl className="p-4 bg-surface-muted border border-border rounded-card text-sm space-y-1.5">
                <div className="flex justify-between"><dt className="text-fg-muted">Base (subtotal)</dt><dd className="font-medium text-fg tabular-nums">{colones(totalLineas)}</dd></div>
                <div className="flex justify-between"><dt className="text-fg-muted">IVA</dt><dd className="font-medium text-fg tabular-nums">{colones(ivaFormulario)}</dd></div>
                <div className="flex justify-between items-baseline border-t border-border-strong pt-2"><dt className="font-semibold text-fg">Total a pagar</dt><dd className="font-bold text-fg text-heading tabular-nums">{colones(totalLineas + ivaFormulario)}</dd></div>
              </dl>
              <p className="text-xs text-fg-muted">Esto incrementa las existencias del artículo y actualiza su costo unitario al costo de esta compra.</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cxpmanager-notas" className={labelCls}>Notas</label>
              <Input id="cxpmanager-notas" type="text" value={notas} onChange={(e: any) => setNotas(e.target.value)} />
            </div>
            <div>
              <label htmlFor="cxpmanager-iva-acreditable" className={labelCls}>IVA de la factura del proveedor (₡)</label>
              <Input id="cxpmanager-iva-acreditable" type="number" min="0" step="0.01" value={ivaAcreditable} onChange={(e: any) => setIvaAcreditable(e.target.value)} disabled={claveComprobante.length !== CLAVE_LONGITUD} placeholder="Según la factura de compra recibida" className="tabular-nums" />
              <p className="text-xs text-fg-muted mt-1.5">
                {claveComprobante.length === CLAVE_LONGITUD
                  ? 'Tómelo del desglose de IVA de la factura. Es crédito fiscal en el D-104 y, en una compra de artículos, se suma al total a pagar.'
                  : 'El crédito fiscal requiere la factura electrónica del proveedor: digite la clave de 50 dígitos para habilitar este campo.'}
              </p>
            </div>
          </div>

          {/* Bien de capital: no se deduce completo en el año de la compra, se deprecia en el D-101. */}
          <div className="p-3 bg-surface-muted rounded-control border border-border space-y-3">
            <label className="flex items-start gap-3 cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={esBienCapital}
                onChange={(e) => setEsBienCapital(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span>
                <span className="block text-xs font-semibold text-fg">Bien de capital (activo depreciable)</span>
                <span className="block text-xs text-fg-muted mt-0.5">Equipo, mobiliario, vehículos o mejoras de larga duración: en el D-101 se deprecian en varios años en lugar de deducirse completos este año. El IVA acreditable no cambia.</span>
              </span>
            </label>
            {esBienCapital && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cxpmanager-categoria-activo" className={labelCls}>Categoría del activo *</label>
                  <Select id="cxpmanager-categoria-activo" value={idCategoriaActivo} onChange={(e: any) => setIdCategoriaActivo(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {categoriasActivas.map(c => <option key={c.id} value={c.id}>{c.nombre} ({c.tasaDepreciacionAnual}% anual)</option>)}
                  </Select>
                </div>
                <div>
                  <label htmlFor="cxpmanager-fecha-uso" className={labelCls}>Fecha de inicio de uso</label>
                  <Input id="cxpmanager-fecha-uso" type="date" value={fechaInicioUso || fechaFactura} onChange={(e: any) => setFechaInicioUso(e.target.value)} />
                </div>
              </div>
            )}
          </div>

        </form>
      </ResponsiveModal>

      <Card>
        <div className="p-3 sm:p-4 border-b border-border">
          <SegmentedControl
            ariaLabel="Filtrar cuentas por pagar"
            size="sm"
            value={filtro}
            onChange={(v) => setFiltro(v)}
            options={FILTROS.map(([f, etiqueta]) => ({ value: f, label: etiqueta }))}
            className="sm:w-auto sm:inline-flex max-w-full overflow-x-auto [&>button]:shrink-0 [&>button]:min-w-max [&>button]:min-h-11 [&>button]:whitespace-nowrap"
          />
        </div>

        {visibles.length === 0 && (
          <EmptyState icon={<Landmark />} title="Sin cuentas por pagar" description="No hay cuentas por pagar en este filtro." />
        )}

        <div className="divide-y divide-border">
        {visibles.map(c => {
          const estado = estadoEfectivo(c);
          const plazo = c.estado === 'PENDIENTE' ? plazoVencimiento(c.fechaVencimiento) : null;
          const anulada = c.estado === 'ANULADA';
          const notasCredito = c.notasCredito ?? [];
          const saldoAFavor = notasCredito.reduce((s, n) => s + n.saldoAFavor, 0);
          return (
            <div key={c.id} className="p-4 hover:bg-surface-muted/40 transition-colors">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-fg text-body block">
                    {nombreProveedor(c.idProveedor)}{c.numeroFacturaProveedor ? ` · ${c.numeroFacturaProveedor}` : ''}
                  </span>
                  <span className="text-xs text-fg-muted block">
                    {c.esServicio ? 'Gasto' : `${c.lineas.length} artículo(s)`} &middot; Registrada {fechaCorta(c.fechaRegistro)} &middot; Vence {fechaCorta(c.fechaVencimiento)}
                    {plazo && <span className={`font-semibold ${plazo.vencida ? 'text-danger' : 'text-fg'}`}> ({plazo.texto})</span>}
                  </span>
                  {c.ivaAcreditable > 0 && <span className="text-xs text-fg-muted block tabular-nums">IVA acreditable {colones(c.ivaAcreditable)}</span>}
                  {c.esBienCapital && (
                    <span className="mt-1 inline-block"><Badge tone="info">Bien de capital · {nombreCategoria(c.idCategoriaActivo)}</Badge></span>
                  )}
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-right tabular-nums">
                    {anulada ? (
                      <span className="block text-body font-semibold text-fg-subtle line-through">{colones(c.montoTotal)}</span>
                    ) : (
                      <>
                        <span className="block text-body font-semibold text-fg">{colones(c.saldoPendiente)}</span>
                        <span className="block text-caption text-fg-subtle">de {colones(c.montoTotal)}</span>
                      </>
                    )}
                  </div>
                  <Badge tone={ESTADO_TONO[estado]}>{estado}</Badge>
                  {!soloLectura && !anulada && c.estado === 'PENDIENTE' && (
                    <button type="button" onClick={() => abrirAbono(c)} title="Registrar abono" className="w-11 h-11 flex items-center justify-center rounded-control text-success hover:bg-success-soft" aria-label={`Registrar abono a ${nombreProveedor(c.idProveedor)}${c.numeroFacturaProveedor ? `, factura ${c.numeroFacturaProveedor}` : ''}`}>
                      <DollarSign className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                  {!soloLectura && !anulada && (
                    c.esBienCapital ? (
                      <button
                        type="button"
                        onClick={() => enviarClasificacion(c, { esBienCapital: false })}
                        disabled={clasificando}
                        className="min-h-11 px-3 rounded-control text-sm font-semibold text-fg-muted hover:bg-surface-muted transition-colors"
                        aria-label={`Quitar la clasificación de bien de capital de la cuenta de ${nombreProveedor(c.idProveedor)}`}
                      >
                        Quitar clasificación
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => abrirClasificar(c)}
                        className="min-h-11 px-3 rounded-control text-sm font-semibold text-brand-ink hover:bg-brand-soft transition-colors"
                        aria-label={`Clasificar como bien de capital la cuenta de ${nombreProveedor(c.idProveedor)}`}
                      >
                        Clasificar como bien de capital
                      </button>
                    )
                  )}
                  {!soloLectura && !anulada && notasCredito.length === 0 && (
                    <button
                      type="button"
                      onClick={() => { setAnulandoCuentaId(c.id); setMotivoCuenta(''); setAnulandoCuentaError(''); }}
                      className={accionTextoCls}
                      aria-label={`Anular la cuenta de ${nombreProveedor(c.idProveedor)}${c.numeroFacturaProveedor ? `, factura ${c.numeroFacturaProveedor}` : ''}`}
                    >
                      Anular
                    </button>
                  )}
                </div>
              </div>

              {anulada && (
                <div className="mt-2 p-2.5 rounded-control bg-surface-muted border border-border text-xs text-fg-muted">
                  <p><span className="font-semibold text-fg">Cuenta anulada</span>{c.anuladaEn ? ` el ${fechaCorta(c.anuladaEn)}` : ''}{c.anuladaPor ? ` por ${c.anuladaPor}` : ''}.</p>
                  {c.motivoAnulacion && <p className="break-words">Motivo: {c.motivoAnulacion}</p>}
                </div>
              )}

              {c.pagos.length > 0 && (
                <div className="mt-2 pl-3 border-l-2 border-border space-y-0.5">
                  {c.pagos.map(p => (
                    <div key={p.id} className={`flex flex-wrap items-center justify-between gap-x-3 ${p.anulado ? 'opacity-70' : ''}`}>
                      <div className="text-xs text-fg-muted tabular-nums min-w-0">
                        <p className={p.anulado ? 'line-through' : ''}>
                          {fechaCorta(p.fecha)} &middot; {colones(p.monto)} &middot; {nombreMedioPago(p.medioPago)}{p.referencia ? ` (${p.referencia})` : ''}
                        </p>
                        {p.anulado && (
                          <p className="text-danger break-words">
                            Revertido{p.anuladoEn ? ` el ${fechaCorta(p.anuladoEn)}` : ''}{p.anuladoPor ? ` por ${p.anuladoPor}` : ''}{p.motivoAnulacion ? `: ${p.motivoAnulacion}` : ''}
                          </p>
                        )}
                      </div>
                      {!soloLectura && !anulada && !p.anulado && (
                        <button
                          type="button"
                          onClick={() => { setRevirtiendo({ idCuenta: c.id, idPago: p.id }); setMotivoPago(''); setRevirtiendoError(''); }}
                          className={accionTextoCls}
                          aria-label={`Revertir el abono de ${colones(p.monto)} del ${fechaCorta(p.fecha)}`}
                        >
                          Revertir
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {notasCredito.length > 0 && (
                <div className="mt-2 pl-3 border-l-2 border-warning/40 space-y-0.5">
                  <p className="text-xs font-semibold text-fg">Notas de crédito del proveedor</p>
                  {notasCredito.map(n => (
                    <p key={n.id} className="text-xs text-fg-muted tabular-nums break-words">
                      {fechaCorta(n.fecha)} &middot; N.º {n.numeroComprobante || n.claveComprobante.slice(21, 41)} &middot; {colones(n.montoTotal)} &middot; aplicado {colones(n.montoAplicado)} &middot; saldo a favor {colones(n.saldoAFavor)} &middot; IVA {colones(n.ivaAcreditable)}
                    </p>
                  ))}
                  {saldoAFavor > 0 && (
                    <p className="text-xs font-semibold text-success tabular-nums">Saldo a favor del proveedor: {colones(saldoAFavor)}</p>
                  )}
                  {!anulada && (
                    <p className="text-xs text-fg-muted">Con notas de crédito aplicadas, esta cuenta no se puede anular.</p>
                  )}
                </div>
              )}

            </div>
          );
        })}
        </div>
      </Card>

      {/* Abono: mismo estado (abonandoId) que antes abría el panel bajo la fila */}
      <ResponsiveModal
        open={cuentaAbono != null}
        onClose={() => setAbonandoId(null)}
        title={cuentaAbono ? `Registrar abono · ${nombreProveedor(cuentaAbono.idProveedor)}` : 'Registrar abono'}
        icon={<DollarSign aria-hidden="true" />}
        size="sm"
        footer={cuentaAbono && (
          <>
            <Button variant="ghost" onClick={() => setAbonandoId(null)}>Cancelar</Button>
            <Button onClick={() => confirmarAbono(cuentaAbono)} disabled={abonando}>
              {abonando ? 'Guardando…' : 'Registrar Abono'}
            </Button>
          </>
        )}
      >
        {cuentaAbono && (
          <div className="space-y-4">
            <dl className="p-3 rounded-control bg-surface-muted border border-border text-sm space-y-1">
              {cuentaAbono.numeroFacturaProveedor && (
                <div className="flex justify-between gap-3"><dt className="text-fg-muted">Factura</dt><dd className="font-medium text-fg text-right break-all">{cuentaAbono.numeroFacturaProveedor}</dd></div>
              )}
              <div className="flex justify-between gap-3"><dt className="text-fg-muted">Saldo pendiente</dt><dd className="font-semibold text-fg tabular-nums">{colones(cuentaAbono.saldoPendiente)}</dd></div>
            </dl>
            {abonoError && (
              <div role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{abonoError}</span>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label htmlFor={`cxp-monto-${cuentaAbono.id}`} className={labelCls}>Monto (₡)</label>
                <Input id={`cxp-monto-${cuentaAbono.id}`} type="number" min="0" step="0.01" inputMode="decimal" value={montoAbono} onChange={(e: any) => setMontoAbono(e.target.value)} className="tabular-nums" />
                <Button variant="ghost" size="sm" className="mt-1.5" onClick={() => setMontoAbono(cuentaAbono.saldoPendiente.toFixed(2))}>
                  Pagar saldo completo
                </Button>
              </div>
              <div>
                <label htmlFor={`cxp-fecha-${cuentaAbono.id}`} className={labelCls}>Fecha del pago</label>
                <Input id={`cxp-fecha-${cuentaAbono.id}`} type="date" value={fechaAbono} max={fechaCR()} onChange={(e: any) => setFechaAbono(e.target.value)} />
              </div>
              <div>
                <label htmlFor={`cxp-medio-${cuentaAbono.id}`} className={labelCls}>Medio de pago *</label>
                <Select id={`cxp-medio-${cuentaAbono.id}`} value={medioPagoAbono} onChange={(e: any) => setMedioPagoAbono(e.target.value)}>
                  <option value="">Seleccione...</option>
                  {mediosPago.map(m => <option key={m.codigo} value={m.codigo}>{m.descripcion}</option>)}
                </Select>
              </div>
              <div>
                <label htmlFor={`cxp-ref-${cuentaAbono.id}`} className={labelCls}>Referencia</label>
                <Input id={`cxp-ref-${cuentaAbono.id}`} type="text" value={referenciaAbono} onChange={(e: any) => setReferenciaAbono(e.target.value)} placeholder="ej: # comprobante" />
              </div>
            </div>
          </div>
        )}
      </ResponsiveModal>

      {/* Clasificar una cuenta como bien de capital */}
      <ResponsiveModal
        open={cuentaClasificar != null}
        onClose={() => setClasificandoId(null)}
        title={cuentaClasificar ? `Bien de capital · ${nombreProveedor(cuentaClasificar.idProveedor)}` : 'Bien de capital'}
        icon={<Landmark aria-hidden="true" />}
        size="sm"
        footer={cuentaClasificar && (
          <>
            <Button variant="ghost" onClick={() => setClasificandoId(null)}>Cancelar</Button>
            <Button onClick={() => confirmarClasificar(cuentaClasificar)} disabled={clasificando}>
              {clasificando ? 'Guardando…' : 'Clasificar'}
            </Button>
          </>
        )}
      >
        {cuentaClasificar && (
          <div className="space-y-4">
            <p className="text-xs text-fg-muted">En el D-101 esta compra deja de deducirse completa en el año de la factura y se deprecia por años desde la fecha de inicio de uso. El crédito fiscal del D-104 no cambia.</p>
            {claseError && (
              <div role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{claseError}</span>
              </div>
            )}
            <div>
              <label htmlFor="cxp-clase-categoria" className={labelCls}>Categoría del activo *</label>
              <Select id="cxp-clase-categoria" value={claseCategoria} onChange={(e: any) => setClaseCategoria(e.target.value)}>
                <option value="">Seleccione...</option>
                {categoriasActivas.map(c => <option key={c.id} value={c.id}>{c.nombre} ({c.tasaDepreciacionAnual}% anual)</option>)}
              </Select>
            </div>
            <div>
              <label htmlFor="cxp-clase-fecha" className={labelCls}>Fecha de inicio de uso *</label>
              <Input id="cxp-clase-fecha" type="date" value={claseFechaUso} onChange={(e: any) => setClaseFechaUso(e.target.value)} />
            </div>
          </div>
        )}
      </ResponsiveModal>

      {/* Anular cuenta por pagar */}
      <ResponsiveModal
        open={cuentaAnular != null}
        onClose={() => setAnulandoCuentaId(null)}
        title={cuentaAnular ? `Anular cuenta · ${nombreProveedor(cuentaAnular.idProveedor)}` : 'Anular cuenta'}
        icon={<AlertCircle aria-hidden="true" />}
        size="sm"
        footer={cuentaAnular && (
          <>
            <Button variant="ghost" onClick={() => setAnulandoCuentaId(null)}>Cancelar</Button>
            <Button variant="danger" onClick={() => confirmarAnularCuenta(cuentaAnular)} disabled={anulandoCuenta}>
              {anulandoCuenta ? 'Anulando…' : 'Anular cuenta'}
            </Button>
          </>
        )}
      >
        {cuentaAnular && (
          <div className="space-y-4">
            <div className="p-3 rounded-control bg-warning-soft border border-warning/25 text-xs text-fg space-y-1">
              <p className="font-semibold">Al anular esta cuenta:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                {!cuentaAnular.esServicio && <li>Se descuentan del inventario los artículos comprados.</li>}
                <li>Se revierten sus pagos.</li>
                <li>Sale del D-104 y del D-101.</li>
              </ul>
              <p>Esta acción no se puede deshacer.</p>
            </div>
            {anulandoCuentaError && (
              <div role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{anulandoCuentaError}</span>
              </div>
            )}
            <div>
              <label htmlFor="cxp-anular-motivo" className={labelCls}>Motivo de la anulación *</label>
              <Input id="cxp-anular-motivo" type="text" maxLength={MOTIVO_MAX} value={motivoCuenta} onChange={(e: any) => setMotivoCuenta(e.target.value)} placeholder={`Mínimo ${MOTIVO_MIN} caracteres`} />
            </div>
          </div>
        )}
      </ResponsiveModal>

      {/* Revertir un abono */}
      <ResponsiveModal
        open={pagoRevertir != null}
        onClose={() => setRevirtiendo(null)}
        title="Revertir abono"
        icon={<DollarSign aria-hidden="true" />}
        size="sm"
        footer={pagoRevertir && (
          <>
            <Button variant="ghost" onClick={() => setRevirtiendo(null)}>Cancelar</Button>
            <Button variant="danger" onClick={confirmarRevertirPago} disabled={revirtiendoPago}>
              {revirtiendoPago ? 'Revirtiendo…' : 'Revertir abono'}
            </Button>
          </>
        )}
      >
        {pagoRevertir && (
          <div className="space-y-4">
            <p className="text-sm text-fg tabular-nums">
              Se revertirá el abono de <b>{colones(pagoRevertir.monto)}</b> del {fechaCorta(pagoRevertir.fecha)} y el monto volverá al saldo pendiente de la cuenta.
            </p>
            {revirtiendoError && (
              <div role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{revirtiendoError}</span>
              </div>
            )}
            <div>
              <label htmlFor="cxp-revertir-motivo" className={labelCls}>Motivo *</label>
              <Input id="cxp-revertir-motivo" type="text" maxLength={MOTIVO_MAX} value={motivoPago} onChange={(e: any) => setMotivoPago(e.target.value)} placeholder={`Mínimo ${MOTIVO_MIN} caracteres`} />
            </div>
          </div>
        )}
      </ResponsiveModal>
    </section>
  );
}
