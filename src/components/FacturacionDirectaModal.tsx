import React, { useMemo, useState } from 'react';
import { Patient, Servicio, Factura } from '../data/mockData';
import { Receipt, Search, UserPlus, Loader2, Check, AlertCircle, ChevronRight } from 'lucide-react';
import FacturarModal, { PayloadCrearFactura } from './FacturarModal';
import { identificacionValidaParaFactura, tipoExigeActividad, useCatalogosHacienda } from '../utils/facturacion';
import ActividadReceptorField from './ActividadReceptorField';
import { normalizarCodigoActividad } from '../utils/codigoActividad';
import { errorIdentificacion } from '../utils/identificacion';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { ResponsiveModal } from './ui/ResponsiveModal';

type TipoIdentificacion = Patient['tipoIdentificacion'];

/** Datos mínimos de un cliente nuevo; el resto de la ficha lo completa quien implementa onCrearCliente. */
export interface DatosClienteRapido {
  nombreCompleto: string;
  tipoIdentificacion: TipoIdentificacion;
  identificacion: string;
  correoElectronico: string;
  /** Actividad económica (formato 8610.0); opcional aquí, pero Hacienda la exige a la cédula jurídica al facturar. */
  codigoActividad?: string | null;
}

interface FacturacionDirectaModalProps {
  idCompania: number;
  /** Clientes de la empresa; aquí se filtran a los activos. */
  clientes: Patient[];
  servicios: Servicio[];
  ivaPorDefecto: number;
  plazoCreditoDefecto?: number;
  onCrearCliente: (datos: DatosClienteRapido) => Promise<Patient>;
  onCrearFactura: (payload: PayloadCrearFactura) => Promise<Factura>;
  onVerificarEstadoFactura: (idFactura: number) => Promise<Factura>;
  onClose: () => void;
  themeColor: string;
  etiquetaPersona?: string;
}

const TIPOS_ID: Array<{ value: TipoIdentificacion; label: string }> = [
  { value: '01', label: 'Cédula física' },
  { value: '02', label: 'Cédula jurídica' },
  { value: '03', label: 'DIMEX' },
  { value: '04', label: 'NITE' },
  { value: 'EXT', label: 'Extranjero sin identificación CR (tiquete)' }
];

// Tope de resultados mostrados: con catálogos grandes se pide afinar la búsqueda en vez de pintar todo.
const MAX_RESULTADOS = 30;

const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Facturación directa: elegir (o crear) un cliente y emitir el comprobante sin cita ni consulta.
 * Paso 1 elige el cliente; paso 2 es el FacturarModal de siempre.
 */
export default function FacturacionDirectaModal({
  idCompania,
  clientes,
  servicios,
  ivaPorDefecto,
  plazoCreditoDefecto,
  onCrearCliente,
  onCrearFactura,
  onVerificarEstadoFactura,
  onClose,
  themeColor,
  etiquetaPersona = 'Cliente'
}: FacturacionDirectaModalProps) {
  const minuscula = etiquetaPersona.toLowerCase();
  const [elegido, setElegido] = useState<Patient | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [creando, setCreando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [duplicado, setDuplicado] = useState<Patient | null>(null);
  const [nuevo, setNuevo] = useState<DatosClienteRapido>({ nombreCompleto: '', tipoIdentificacion: '01', identificacion: '', correoElectronico: '', codigoActividad: '' });
  const { catalogos } = useCatalogosHacienda();
  const pideActividad = tipoExigeActividad(catalogos, nuevo.tipoIdentificacion);

  const activos = useMemo(() => clientes.filter(c => c.activo !== false), [clientes]);
  const resultados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const qDigitos = q.replace(/\D/g, '');
    const lista = !q ? activos : activos.filter(c =>
      c.nombreCompleto.toLowerCase().includes(q)
      || (c.identificacion ?? '').toLowerCase().includes(q)
      || (qDigitos !== '' && (c.identificacion ?? '').replace(/\D/g, '').includes(qDigitos))
    );
    return [...lista].sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));
  }, [activos, busqueda]);

  if (elegido) {
    return (
      <FacturarModal
        idCompania={idCompania}
        idPaciente={elegido.id}
        idCita={null}
        nombrePaciente={elegido.nombreCompleto}
        paciente={elegido}
        etiquetaPersona={etiquetaPersona}
        servicios={servicios}
        ivaPorDefecto={ivaPorDefecto}
        plazoCreditoDefecto={plazoCreditoDefecto}
        cantidadesIniciales={{}}
        onCrearFactura={onCrearFactura}
        onVerificarEstadoFactura={onVerificarEstadoFactura}
        onClose={onClose}
        themeColor={themeColor}
      />
    );
  }

  const cerrarSiSePuede = () => { if (!guardando) onClose(); };

  const validarNuevo = (): string | null => {
    if (nuevo.nombreCompleto.trim().length < 3) return `Indique el nombre completo del ${minuscula}.`;
    if (nuevo.identificacion.trim()) {
      if (nuevo.tipoIdentificacion !== 'EXT') {
        const e = errorIdentificacion(nuevo.tipoIdentificacion, nuevo.identificacion);
        if (e) return `Identificación: ${e}`;
      }
    }
    if (nuevo.correoElectronico.trim() && !CORREO_VALIDO.test(nuevo.correoElectronico.trim())) return 'El correo electrónico no es válido.';
    if (pideActividad && nuevo.codigoActividad && !normalizarCodigoActividad(nuevo.codigoActividad)) return 'La actividad económica debe tener el formato 8610.0.';
    return null;
  };

  const handleCrear = async () => {
    const problema = validarNuevo();
    if (problema) { setError(problema); setDuplicado(null); return; }
    // No se crea un cliente con una identificación ya registrada (se comparan solo los dígitos).
    const digitos = nuevo.identificacion.replace(/\D/g, '');
    const existente = digitos ? clientes.find(c => (c.identificacion ?? '').replace(/\D/g, '') === digitos) : undefined;
    if (existente) {
      setError(`Ya existe un ${minuscula} con esa identificación: ${existente.nombreCompleto}`);
      setDuplicado(existente);
      return;
    }
    setDuplicado(null);
    setGuardando(true);
    setError('');
    try {
      const creado = await onCrearCliente({
        nombreCompleto: nuevo.nombreCompleto.trim(),
        tipoIdentificacion: nuevo.tipoIdentificacion,
        identificacion: nuevo.identificacion.trim(),
        correoElectronico: nuevo.correoElectronico.trim(),
        codigoActividad: pideActividad ? normalizarCodigoActividad(nuevo.codigoActividad) : null
      });
      setElegido(creado);
    } catch (err) {
      setError(err instanceof Error ? err.message : `No se pudo crear el ${minuscula}.`);
      setGuardando(false);
    }
  };

  const etiqueta = 'block text-fg text-xs font-semibold mb-1.5';
  // Aviso informativo: el servidor es quien decide el tipo de comprobante.
  const sinIdentificacionValida = !identificacionValidaParaFactura(nuevo.tipoIdentificacion, nuevo.identificacion);

  return (
    <ResponsiveModal
      open
      onClose={cerrarSiSePuede}
      title="Nueva factura"
      icon={<Receipt aria-hidden="true" />}
      accentColor={themeColor}
      closeDisabled={guardando}
      size="md"
      footer={creando ? (
        <>
          <Button variant="secondary" onClick={() => { setCreando(false); setError(''); }} disabled={guardando}>Volver</Button>
          <Button
            onClick={handleCrear}
            disabled={guardando}
            icon={guardando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Check className="w-4 h-4" aria-hidden="true" />}
          >
            {guardando ? 'Guardando…' : `Crear ${minuscula} y continuar`}
          </Button>
        </>
      ) : (
        <Button variant="secondary" fullWidth onClick={onClose}>Cancelar</Button>
      )}
    >
      <div className="space-y-4">
        {error && (
          <div role="alert" className="p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{error}</span>
            {duplicado && duplicado.activo !== false && (
              <Button size="sm" variant="secondary" className="ml-auto shrink-0" onClick={() => setElegido(duplicado)}>
                Seleccionarlo
              </Button>
            )}
          </div>
        )}

        {creando ? (
          <div className="space-y-3">
            <p className="text-sm text-fg-muted">Datos mínimos del {minuscula}. Podrá completar su ficha después.</p>
            <div>
              <label htmlFor="factdir-nombre" className={etiqueta}>Nombre completo</label>
              <Input id="factdir-nombre" value={nuevo.nombreCompleto} maxLength={150} autoComplete="off"
                onChange={(e: any) => setNuevo(prev => ({ ...prev, nombreCompleto: e.target.value }))} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="factdir-tipo" className={etiqueta}>Tipo de identificación</label>
                <Select id="factdir-tipo" value={nuevo.tipoIdentificacion}
                  onChange={(e: any) => setNuevo(prev => ({ ...prev, tipoIdentificacion: e.target.value as TipoIdentificacion }))}>
                  {TIPOS_ID.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </Select>
              </div>
              <div>
                <label htmlFor="factdir-ident" className={etiqueta}>Identificación (opcional)</label>
                <Input id="factdir-ident" maxLength={20} autoComplete="off"
                  inputMode={nuevo.tipoIdentificacion === 'EXT' ? 'text' : 'numeric'}
                  value={nuevo.identificacion}
                  onChange={(e: any) => setNuevo(prev => ({ ...prev, identificacion: e.target.value }))} />
              </div>
            </div>
            <div>
              <label htmlFor="factdir-correo" className={etiqueta}>Correo electrónico (recibe el comprobante)</label>
              <Input id="factdir-correo" type="email" autoCapitalize="none" maxLength={100}
                value={nuevo.correoElectronico}
                onChange={(e: any) => setNuevo(prev => ({ ...prev, correoElectronico: e.target.value }))} />
            </div>
            {pideActividad && (
              <ActividadReceptorField
                id="factdir-actividad"
                tipoIdentificacion={nuevo.tipoIdentificacion}
                identificacion={nuevo.identificacion}
                value={nuevo.codigoActividad ?? ''}
                onChange={codigo => setNuevo(prev => ({ ...prev, codigoActividad: codigo }))}
                label="Actividad económica (formato 8610.0, opcional)"
              />
            )}
            {sinIdentificacionValida && (
              <p className="text-xs text-info" aria-live="polite">
                Sin identificación costarricense válida se emitirá un Tiquete Electrónico en vez de una Factura.
              </p>
            )}
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="factdir-buscar" className="sr-only">Buscar {minuscula}</label>
              <Input id="factdir-buscar" type="search" autoComplete="off" value={busqueda}
                onChange={(e: any) => setBusqueda(e.target.value)}
                placeholder="Buscar por nombre o identificación" leadingIcon={<Search />} />
            </div>

            <Button variant="secondary" fullWidth icon={<UserPlus className="w-4 h-4" aria-hidden="true" />}
              onClick={() => { setCreando(true); setError(''); setNuevo(prev => ({ ...prev, nombreCompleto: prev.nombreCompleto || busqueda.trim().replace(/\d/g, '').trim() })); }}>
              Nuevo {minuscula}
            </Button>

            {resultados.length === 0 ? (
              <p className="text-sm text-fg-muted">
                {activos.length === 0 ? `Esta empresa aún no tiene ${minuscula}s registrados.` : `Ningún ${minuscula} coincide con «${busqueda.trim()}».`}
              </p>
            ) : (
              <ul className="space-y-2" aria-label={`${etiquetaPersona}s`}>
                {resultados.slice(0, MAX_RESULTADOS).map(c => (
                  <li key={c.id}>
                    <button type="button" onClick={() => setElegido(c)}
                      className="w-full min-h-11 p-3 flex items-center justify-between gap-3 text-left bg-surface-muted border border-border rounded-control hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-fg truncate">{c.nombreCompleto}</span>
                        <span className="block text-xs text-fg-muted tabular-nums truncate">{c.identificacion || 'Sin identificación'}</span>
                      </span>
                      <ChevronRight className="w-4 h-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {resultados.length > MAX_RESULTADOS && (
              <p className="text-xs text-fg-muted">Se muestran los primeros {MAX_RESULTADOS} de {resultados.length}. Afine la búsqueda para ver más.</p>
            )}
          </>
        )}
      </div>
    </ResponsiveModal>
  );
}
