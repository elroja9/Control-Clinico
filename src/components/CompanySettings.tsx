import React, { useState, useEffect, useRef } from 'react';
import PlantillaDietaManager from './PlantillaDietaManager';
import { Company, CompaniaSmtpConfig, SmtpConfigInput, HaciendaConfig, HaciendaConfigInput, User, HorarioAtencion, HorarioDomicilio, DiaSemana, DEFAULT_HORARIO_ATENCION, Servicio, PorcentajeDieta, PlantillaDieta, PerfilCompania } from '../data/mockData';
import CorreoEntranteSettings from './CorreoEntranteSettings';
import FidelidadProgramasManager from './FidelidadProgramasManager';
import { COSTA_RICA_PROVINCIAS } from '../data/costaRicaLocations';
import { Plus, Check, Settings, Sparkles, Building, Mail, ShieldCheck, Upload, AlertCircle, Users as UsersIcon, UserPlus, Power, Clock, Receipt, Edit, X, Palette, CalendarCheck, Gift } from 'lucide-react';
import { notify, confirmar } from './ui/Feedback';
import { terminosEmpresa } from '../utils/terminosEmpresa';
import { baseDesdePrecioConIva, formatearColones, ivaEfectivo, precioConIva } from '../utils/precios';
import { useCatalogosHacienda } from '../utils/facturacion';
import { TIPOS_IDENTIFICACION, errorIdentificacion, normalizarIdentificacion } from '../utils/identificacion';
import type { TipoIdentificacion } from '../utils/identificacion';
import ActividadEmpresaField from './ActividadEmpresaField';
import { ChipsSugeridos } from './hacienda/CabysSelector';
import { useCabysSugeridos } from './hacienda/haciendaCliente';
import { hayVariasEspecialidades } from '../utils/especialidades';
import { aceptaReservaEnLinea,normalizarReservasEnLinea } from '../utils/reservasEnLinea';
import type { ReservasEnLinea } from '../utils/reservasEnLinea';
import { CAMPOS_CONFIG_RESERVA, RANGOS_CONFIG_RESERVA, configReservaDe, errorConfigReserva, textosConfigReserva, type ConfigReserva, type TextosConfigReserva } from '../utils/reservaConfig';
import RolesManager from './RolesManager';
import { useRolesCompania, claveRol } from '../hooks/useRolesCompania';
import type { RolCompania } from '../utils/rolesModulos';
import { Avatar, Badge, Button, Card, CardBody, CardFooter, CardHeader, CollapsibleSection, EmptyState, Field, IconButton, Input, SegmentedControl, Select, Textarea, cx } from './ui';
import { buttonSizes, buttonVariants } from './ui/Button';

// MySQL devuelve tinyint (0/1) y en memoria boolean; sin dato = reserva automática activa.
const reservaActiva = (v: boolean | number | null | undefined): boolean => (v == null ? true : !!v);

const ETIQUETA_RESERVAS_EN_LINEA: Record<ReservasEnLinea, string> = {
  TODAS: 'Consultorio y domicilio',
  SOLO_CONSULTORIO: 'Solo en consultorio',
  SOLO_DOMICILIO: 'Solo a domicilio',
  NINGUNA: 'Desactivadas'
};

// Contadores de consecutivo que el Administrador puede corregir (ver POST /api/hacienda-config).
const CAMPOS_CONSECUTIVO = [
  { campo: 'ultimoConsecutivo', etiqueta: 'Facturas' },
  { campo: 'ultimoConsecutivoNc', etiqueta: 'Notas de Crédito' },
  { campo: 'ultimoConsecutivoNd', etiqueta: 'Notas de Débito' },
  { campo: 'ultimoConsecutivoTe', etiqueta: 'Tiquetes' }
] as const;

// Numeración mínima por tipo de documento (empresa que viene de otro sistema).
const CAMPOS_NUMERACION_MINIMA = [
  { campo: 'numeracionMinimaFe', etiqueta: 'Facturas' },
  { campo: 'numeracionMinimaNc', etiqueta: 'Notas de Crédito' },
  { campo: 'numeracionMinimaNd', etiqueta: 'Notas de Débito' },
  { campo: 'numeracionMinimaTe', etiqueta: 'Tiquetes' }
] as const;
type CampoMinimo = typeof CAMPOS_NUMERACION_MINIMA[number]['campo'];
const MINIMOS_VACIOS: Record<CampoMinimo, string> = { numeracionMinimaFe: '', numeracionMinimaNc: '', numeracionMinimaNd: '', numeracionMinimaTe: '' };

interface ResultadoPruebaHacienda {
  ok: boolean;
  problemas: string[];
  avisos: string[];
  certificado: { sujeto: string; emisor: string; validoHasta: string; expirado: boolean } | null;
  idp: { ok: boolean; omitido?: boolean; ambiente: string; mensaje?: string; expiraEnSeg?: number | null } | null;
  verificadaEn: string | null;
}

const MAX_TRAMOS_DOMICILIO = 4;
const DIAS_HORARIO: DiaSemana[] = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];

function horarioDomicilioVacio(): HorarioDomicilio {
  return { lunes: [], martes: [], miercoles: [], jueves: [], viernes: [], sabado: [], domingo: [] };
}

// Normaliza lo que llega de la empresa (puede ser null o venir incompleto).
function horarioDomicilioDesdeEmpresa(h: HorarioDomicilio | null | undefined): HorarioDomicilio {
  const base = horarioDomicilioVacio();
  if (!h) return base;
  for (const dia of DIAS_HORARIO) base[dia] = (h[dia] || []).map(t => ({ abre: t.abre, cierra: t.cierra }));
  return base;
}

function tramosDesdeHorarioAtencion(horario: HorarioAtencion): HorarioDomicilio {
  const resultado = horarioDomicilioVacio();
  for (const dia of DIAS_HORARIO) {
    const { abre, cierra } = horario[dia];
    if (abre && cierra) resultado[dia] = [{ abre, cierra }];
  }
  return resultado;
}

// Devuelve un mensaje de error por día con tramos inválidos (abre < cierra, sin solapes).
function validarHorarioDomicilio(h: HorarioDomicilio): Partial<Record<DiaSemana, string>> {
  const errores: Partial<Record<DiaSemana, string>> = {};
  for (const dia of DIAS_HORARIO) {
    const tramos = h[dia];
    if (tramos.some(t => !t.abre || !t.cierra)) { errores[dia] = 'Complete la hora de apertura y de cierre de cada tramo.'; continue; }
    if (tramos.some(t => t.abre >= t.cierra)) { errores[dia] = 'La hora de apertura debe ser menor que la de cierre.'; continue; }
    const ordenados = [...tramos].sort((a, b) => (a.abre < b.abre ? -1 : a.abre > b.abre ? 1 : 0));
    for (let i = 1; i < ordenados.length; i++) {
      if (ordenados[i].abre < ordenados[i - 1].cierra) { errores[dia] = 'Los tramos no pueden solaparse.'; break; }
    }
  }
  return errores;
}

// --- Piezas visuales compartidas (solo presentación) ---

export type SeccionId = 'empresa' | 'marca' | 'horarios' | 'servicios' | 'usuarios' | 'roles' | 'smtp' | 'correo-entrante' | 'hacienda' | 'reservas' | 'dietas' | 'fidelidad';

const SECCION_PREFIJO = 'cs-';

// Campos del formulario de agenda y reserva en línea (rangos y valores por defecto: src/utils/reservaConfig.ts).
const UNIDAD_CONFIG_RESERVA: Record<keyof ConfigReserva, string> = {
  pasoMinutos: 'min',
  duracionConsultorioMin: 'min',
  duracionDomicilioMin: 'min',
  anticipacionMinMinutos: 'min',
  diasMaxAdelanto: 'días',
  maxTiempoTrasladoDefectoMin: 'min',
  permiteCancelarPaciente: '1 = sí, 0 = no',
  permiteReprogramarPaciente: '1 = sí, 0 = no',
  cancelacionMinHoras: 'horas',
  reprogramacionMinHoras: 'horas',
  maxReprogramaciones: 'veces',
};
const CAMPOS_FORMULARIO_RESERVA: Array<{ clave: keyof ConfigReserva; hint: string }> = [
  { clave: 'pasoMinutos', hint: 'Cada cuántos minutos se ofrece un horario de inicio.' },
  { clave: 'duracionConsultorioMin', hint: 'Cuando la cita en consultorio no tiene servicio.' },
  { clave: 'duracionDomicilioMin', hint: 'Cuando la cita a domicilio no tiene servicio.' },
  { clave: 'anticipacionMinMinutos', hint: 'Tiempo mínimo antes de la cita para poder reservar en línea.' },
  { clave: 'diasMaxAdelanto', hint: 'Hasta cuántos días adelante se puede reservar en línea.' },
  { clave: 'maxTiempoTrasladoDefectoMin', hint: 'Traslado máximo que se asigna a los profesionales nuevos.' },
];
// Autogestión de la cita por el paciente: dos interruptores (se guardan como 1 / 0) y tres cantidades.
const INTERRUPTORES_AUTOGESTION: Array<{ clave: keyof ConfigReserva; etiqueta: string }> = [
  { clave: 'permiteCancelarPaciente', etiqueta: 'El paciente puede cancelar su cita desde el enlace del correo' },
  { clave: 'permiteReprogramarPaciente', etiqueta: 'El paciente puede reprogramar su cita desde el enlace del correo' },
];
const CAMPOS_FORMULARIO_AUTOGESTION: Array<{ clave: keyof ConfigReserva; hint: string }> = [
  { clave: 'cancelacionMinHoras', hint: 'Horas mínimas antes de la cita para que el paciente la cancele.' },
  { clave: 'reprogramacionMinHoras', hint: 'Horas mínimas antes de la cita para que el paciente la reprograme.' },
  { clave: 'maxReprogramaciones', hint: 'Cuántas veces puede el paciente reprogramar la misma cita.' },
];

/** Ancla de una sección del índice lateral. En móvil el título queda bajo el header de la app
 *  (4rem + zona segura superior) y bajo el selector sticky "Ir a la sección" (~3.75rem). */
function Seccion({ id, children }: { id: SeccionId; children: React.ReactNode }) {
  return (
    <section id={`${SECCION_PREFIJO}${id}`} className="scroll-mt-[calc(8.5rem+env(safe-area-inset-top,0px))] lg:scroll-mt-24">
      {children}
    </section>
  );
}

/** Texto corto en móvil y completo desde sm (para que dos botones quepan en una fila a 360px). */
const textoAdaptable = (corto: string, largo: string) => (
  <>
    <span className="sm:hidden">{corto}</span>
    <span className="hidden sm:inline">{largo}</span>
  </>
);

/** Pie de tarjeta de un formulario: en móvil queda fijo abajo, sobre la barra de inicio de iOS
 *  (mismo patrón que el formulario de servicio); desde sm vuelve a ser el pie normal. */
const pieFijoMovil = 'max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:bg-surface-muted! max-sm:pb-[calc(1rem+env(safe-area-inset-bottom,0px))]!';

// --- Secciones plegables: cuáles están abiertas se recuerda por empresa en este navegador ---
const claveSeccionesAbiertas = (idCompania: number) => `cc_config_secciones_abiertas_${idCompania}`;

function leerSeccionesAbiertas(idCompania: number): SeccionId[] {
  try {
    const valor = JSON.parse(localStorage.getItem(claveSeccionesAbiertas(idCompania)) || '[]');
    return Array.isArray(valor) ? valor.filter((s): s is SeccionId => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

// Horas comparables aunque una venga como "08:00:00" y la otra como "08:00".
const hhmm = (h: string | null | undefined) => (h ? h.slice(0, 5) : null);

function mismoHorarioAtencion(a: HorarioAtencion, b: HorarioAtencion): boolean {
  return DIAS_HORARIO.every(d => hhmm(a[d]?.abre) === hhmm(b[d]?.abre) && hhmm(a[d]?.cierra) === hhmm(b[d]?.cierra));
}

function mismoHorarioDomicilio(a: HorarioDomicilio, b: HorarioDomicilio): boolean {
  return DIAS_HORARIO.every(d => a[d].length === b[d].length
    && a[d].every((t, i) => hhmm(t.abre) === hhmm(b[d][i].abre) && hhmm(t.cierra) === hhmm(b[d][i].cierra)));
}

const tituloConIcono = (icono: React.ReactNode, texto: string) => (
  <span className="inline-flex items-center gap-2">
    <span className="text-brand-ink [&_svg]:w-5 [&_svg]:h-5" aria-hidden="true">{icono}</span>
    {texto}
  </span>
);

// Segmentado (opción única) para tipo de servicio y modalidad.
const segmento = (activo: boolean) => cx(
  'min-h-11 px-3 rounded-control border-2 text-sm font-semibold transition-colors',
  activo ? 'border-brand bg-brand-soft text-brand-ink' : 'border-border text-fg-muted hover:bg-surface-muted'
);

const filaCheck = 'flex items-start gap-3 min-h-10 py-1 cursor-pointer text-sm text-fg';
const cajaCheck = 'mt-0.5 w-5 h-5 shrink-0 accent-brand-solid';
interface CompanySettingsProps {
  companies: Company[];
  selectedCompanyId: number;
  onSelectCompany: (id: number) => void;
  onUpdateCompany: (company: Company) => Promise<boolean>;
  /** Resuelve con la empresa creada (id real del servidor) o null si falló. */
  onAddCompany: (company: Company) => Promise<Company | null>;
  smtpConfigs: CompaniaSmtpConfig[];
  onUpdateSmtpConfig: (config: SmtpConfigInput) => void;
  users: User[];
  currentUser: User;
  onSaveUser: (user: User, opciones?: { mensajeExito?: string }) => Promise<boolean>;
  /** Se llama al cambiar roles o el rol de un usuario, para que la sesión relea sus módulos. */
  onRolesCambiados?: () => void;
  servicios: Servicio[];
  /** Devuelve true si se guardó (false = el servidor lo rechazó y el formulario debe seguir abierto). */
  onSaveServicio: (servicio: Servicio) => Promise<boolean> | void;
  onCargarServiciosDefecto: (idCompania: number) => Promise<Servicio[]>;
  onAjustarStock: (idServicio: number, nuevoStock: number, notas: string) => Promise<void>;
  porcentajesDieta: PorcentajeDieta[];
  onSavePorcentajeDieta: (porcentaje: PorcentajeDieta) => void;
  onDeletePorcentajeDieta: (id: number) => void;
  plantillasDieta: PlantillaDieta[];
  onSavePlantillaDieta: (plantilla: PlantillaDieta) => void;
  onDeletePlantillaDieta: (id: number) => void;
  /** Empresa de plataforma (lo decide el servidor): no emite comprobantes electrónicos. */
  esCompaniaPlataforma?: boolean;
  /** Sección que se abre y se enfoca al entrar (p. ej. desde la guía «Primeros pasos»). */
  seccionInicial?: SeccionId | null;
  /** Avisa si el formulario de Empresa tiene cambios sin guardar (para confirmar al salir de la pestaña). */
  onCambiosSinGuardar?: (hay: boolean) => void;
}

/** Sugeridos de CABYS del perfil de la empresa; el hook carga solo mientras el formulario está abierto. */
function CabysSugeridosServicio({ seleccionado, onSelect }: { seleccionado: string; onSelect: (codigo: string) => void }) {
  const sugeridos = useCabysSugeridos();
  return <ChipsSugeridos {...sugeridos} titulo="Códigos sugeridos" seleccionado={seleccionado} onSelect={(item) => onSelect(item.codigo)} />;
}

export default function CompanySettings({
  companies,
  selectedCompanyId,
  onSelectCompany,
  onUpdateCompany,
  onAddCompany,
  smtpConfigs,
  onUpdateSmtpConfig,
  users,
  currentUser,
  onSaveUser,
  onRolesCambiados,
  servicios,
  onSaveServicio,
  onCargarServiciosDefecto,
  onAjustarStock,
  porcentajesDieta,
  onSavePorcentajeDieta,
  onDeletePorcentajeDieta,
  plantillasDieta,
  onSavePlantillaDieta,
  onDeletePlantillaDieta,
  esCompaniaPlataforma = false,
  seccionInicial = null,
  onCambiosSinGuardar
}: CompanySettingsProps) {
  const currentCompany = companies.find(c => c.id === selectedCompanyId) || companies[0];
  const especialidadesClinica: string[] = currentCompany.especialidades || [];
  const variasEspecialidades = hayVariasEspecialidades(especialidadesClinica);
  // Textos propios del perfil Legal; null en los demás perfiles (conservan los textos originales)
  const t = terminosEmpresa(currentCompany);
  const esLegalEmpresa = currentCompany.perfilCompania === 'Legal';
  // Solo la etiqueta: el valor guardado sigue siendo CONSULTORIO. Un despacho atiende en «oficina».
  const lugar = esLegalEmpresa ? 'oficina' : 'consultorio';
  const Lugar = esLegalEmpresa ? 'Oficina' : 'Consultorio';
  const etiquetaReservas: Record<ReservasEnLinea, string> = esLegalEmpresa
    ? { ...ETIQUETA_RESERVAS_EN_LINEA, TODAS: 'Oficina y domicilio', SOLO_CONSULTORIO: 'Solo en oficina' }
    : ETIQUETA_RESERVAS_EN_LINEA;

  // Forms for editing/creating
  const [isEditing, setIsEditing] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  // New collaborator ("Usuarios" section) form
  const [isAddingUser, setIsAddingUser] = useState(false);
  const [editUserId, setEditUserId] = useState<number | null>(null);
  const [editUserNombre, setEditUserNombre] = useState('');
  const [editUserCorreo, setEditUserCorreo] = useState('');
  const [guardandoEditUser, setGuardandoEditUser] = useState(false);
  const [newUserNombre, setNewUserNombre] = useState('');
  const [newUserUsuario, setNewUserUsuario] = useState('');
  const [newUserCorreo, setNewUserCorreo] = useState('');
  const [newUserContrasena, setNewUserContrasena] = useState('');
  // Rol elegido, como clave de claveRol(): 'base:Profesional' o 'rol:12' (rol propio de la empresa)
  const [newUserRolClave, setNewUserRolClave] = useState('base:Profesional');
  const [editUserRolClave, setEditUserRolClave] = useState('');
  // El formulario de "Roles y accesos" está abierto (bloquea plegar la sección)
  const [rolesEditando, setRolesEditando] = useState(false);

  // Roles de la empresa (solo los pide el Administrador). Sin respuesta, el selector ofrece los tres roles base.
  const { roles: rolesEmpresa, cargando: cargandoRoles, error: errorRoles, recargar: recargarRoles } = useRolesCompania(currentUser.rol === 'Administrador');
  const opcionesRol: RolCompania[] = rolesEmpresa.length > 0
    ? rolesEmpresa
    : (['Administrador', 'Profesional', 'Contador'] as const).map(r => ({ id: null, nombre: r, rolBase: r, esSistema: true, editable: r !== 'Administrador', modulos: [], usuarios: 0 }));
  const rolDeClave = (clave: string): RolCompania | undefined => opcionesRol.find(r => claveRol(r) === clave);
  // Clave del rol actual de un usuario: su rol propio si lo tiene y existe; si no, su rol base.
  const claveRolDeUsuario = (u: User): string => {
    const propio = u.idRol != null ? rolesEmpresa.find(r => !r.esSistema && r.id === u.idRol) : undefined;
    return propio ? claveRol(propio) : `base:${u.rol}`;
  };
  const nombreRolDeUsuario = (u: User): string => {
    const propio = u.idRol != null ? rolesEmpresa.find(r => !r.esSistema && r.id === u.idRol) : undefined;
    return propio ? propio.nombre : u.rol;
  };
  // Cambió el rol de alguien o los módulos de un rol: se relee la lista (conteos) y la sesión.
  const alCambiarRoles = () => {
    void recargarRoles();
    onRolesCambiados?.();
  };
  // Especialidad ('' = todas las especialidades de la clínica)
  const [newUserEspecialidad, setNewUserEspecialidad] = useState('');
  const [editUserEspecialidad, setEditUserEspecialidad] = useState('');
  const [servicioEspecialidad, setServicioEspecialidad] = useState('');

  const [horario, setHorario] = useState<HorarioAtencion>(currentCompany.horarioAtencion || DEFAULT_HORARIO_ATENCION);
  const [horarioGuardado, setHorarioGuardado] = useState(false);
  const [domicilioActivo, setDomicilioActivo] = useState<boolean>(
    DIAS_HORARIO.some(d => (currentCompany.horarioDomicilio?.[d]?.length ?? 0) > 0)
  );
  const [horarioDom, setHorarioDom] = useState<HorarioDomicilio>(horarioDomicilioDesdeEmpresa(currentCompany.horarioDomicilio));

  // Porcentajes de Déficit/Superávit para Dietas
  const [nuevoPorcentaje, setNuevoPorcentaje] = useState('');
  const porcentajesDeEstaEmpresa = porcentajesDieta.filter(p => p.idCompania === currentCompany.id);

  const handleAgregarPorcentaje = () => {
    const valor = parseFloat(nuevoPorcentaje);
    if (isNaN(valor) || valor < 0 || valor > 100) {
      notify.warning('Ingrese un porcentaje entre 0 y 100.');
      return;
    }
    if (porcentajesDeEstaEmpresa.some(p => Number(p.porcentaje) === valor)) {
      notify.warning('Ese porcentaje ya está en la lista.');
      return;
    }
    onSavePorcentajeDieta({ id: 0, idCompania: currentCompany.id, porcentaje: valor });
    setNuevoPorcentaje('');
  };

  // Servicios / Artículos section (catálogo único — ver tipo TipoServicio en mockData.ts)
  const [isServicioFormOpen, setIsServicioFormOpen] = useState(false);
  const [servicioEditId, setServicioEditId] = useState<number | null>(null);
  const [servicioTipo, setServicioTipo] = useState<'SERVICIO' | 'ARTICULO'>('SERVICIO');
  const [servicioNombre, setServicioNombre] = useState('');
  const [servicioPrecio, setServicioPrecio] = useState('');
  const [servicioPrecioConIva, setServicioPrecioConIva] = useState('');
  const [servicioPrecioEditado, setServicioPrecioEditado] = useState<'base' | 'total'>('base');
  const [servicioIva, setServicioIva] = useState('');
  const [servicioDuracion, setServicioDuracion] = useState('30');
  const [servicioCabys, setServicioCabys] = useState('');
  // Vacío = la unidad por omisión del catálogo (según sea servicio o mercancía); ver unidadEfectiva.
  const [servicioUnidadMedida, setServicioUnidadMedida] = useState('');
  const { catalogos: catalogosHacienda } = useCatalogosHacienda();
  // Resultado de verificar el CABYS (13 dígitos) contra el catálogo de Hacienda.
  const [verificacionCabys, setVerificacionCabys] = useState<{ codigo: string; estado: 'EXISTE' | 'NO_EXISTE' | 'SIN_RESPUESTA'; descripcion: string } | null>(null);
  const [servicioStock, setServicioStock] = useState('0');
  const [servicioStockMinimo, setServicioStockMinimo] = useState('');
  const [servicioCostoUnitario, setServicioCostoUnitario] = useState('');
  const [servicioCodigoBarras, setServicioCodigoBarras] = useState('');
  const [servicioModalidad, setServicioModalidad] = useState<'CONSULTORIO' | 'DOMICILIO' | 'AMBOS'>('AMBOS');
  const [servicioPrecioVariable, setServicioPrecioVariable] = useState(false);
  const [cabysResultados, setCabysResultados] = useState<Array<{ codigo: string; descripcion: string; impuesto?: number | null }>>([]);
  // La última búsqueda de CABYS falló (Hacienda no respondió): no es lo mismo que "sin resultados"
  const [cabysError, setCabysError] = useState(false);
  const [buscandoCabys, setBuscandoCabys] = useState(false);
  // Texto de la última búsqueda de CABYS que terminó sin resultados ('' = ninguna)
  const [cabysSinResultados, setCabysSinResultados] = useState('');
  const [cargandoServiciosDefecto, setCargandoServiciosDefecto] = useState(false);
  const [mensajeServiciosDefecto, setMensajeServiciosDefecto] = useState('');
  const [ajustandoStockId, setAjustandoStockId] = useState<number | null>(null);
  const [ajusteStockValor, setAjusteStockValor] = useState('');
  const [ajusteStockNotas, setAjusteStockNotas] = useState('');
  const [ajusteStockGuardando, setAjusteStockGuardando] = useState(false);

  // CABYS de 13 dígitos (escrito o elegido del buscador): se verifica contra Hacienda.
  const cabysCompleto = /^\d{13}$/.test(servicioCabys.trim()) ? servicioCabys.trim() : null;
  useEffect(() => {
    if (!cabysCompleto) { setVerificacionCabys(null); return; }
    let vigente = true;
    setVerificacionCabys(null);
    fetch(`/api/hacienda/cabys/verificar?codigo=${cabysCompleto}`)
      .then(async res => {
        const data = await res.json().catch(() => ({}));
        if (!vigente) return;
        setVerificacionCabys(res.ok
          ? { codigo: cabysCompleto, estado: data.estado, descripcion: data.descripcion || '' }
          : { codigo: cabysCompleto, estado: 'SIN_RESPUESTA', descripcion: '' });
      })
      .catch(() => { if (vigente) setVerificacionCabys({ codigo: cabysCompleto, estado: 'SIN_RESPUESTA', descripcion: '' }); });
    return () => { vigente = false; };
  }, [cabysCompleto]);
  const cabysInexistente = verificacionCabys?.codigo === cabysCompleto && verificacionCabys?.estado === 'NO_EXISTE';

  // Unidades del catálogo de Hacienda (BD). Con CABYS válido el tipo sale del CABYS (0-4 mercancía,
  // 5-9 servicio); si no, del tipo del servicio. Un servicio admite unidades de servicio o la genérica
  // (la de mercancía por omisión); una mercancía, solo unidades que no sean de servicio.
  const esMercanciaForm = cabysCompleto ? /^[0-4]/.test(cabysCompleto) : servicioTipo === 'ARTICULO';
  const unidadesDisponibles = (catalogosHacienda?.unidadesMedida ?? []).filter(u =>
    esMercanciaForm ? !u.esServicio : (u.esServicio || u.codigo === catalogosHacienda?.unidadMedidaMercancia)
  );
  const unidadDefecto = (esMercanciaForm ? catalogosHacienda?.unidadMedidaMercancia : catalogosHacienda?.unidadMedidaServicio) ?? '';
  const unidadEfectiva = unidadesDisponibles.some(u => u.codigo === servicioUnidadMedida) ? servicioUnidadMedida : unidadDefecto;

  // Índice de secciones: sección resaltada en el índice (solo navegación, no afecta datos).
  const [seccionActiva, setSeccionActiva] = useState<SeccionId>('empresa');
  // Secciones abiertas (todas empiezan cerradas); se recuerdan por empresa en localStorage.
  const [seccionesAbiertas, setSeccionesAbiertas] = useState<SeccionId[]>(() => leerSeccionesAbiertas(selectedCompanyId));
  useEffect(() => {
    setSeccionesAbiertas(leerSeccionesAbiertas(selectedCompanyId));
  }, [selectedCompanyId]);

  useEffect(() => {
    setIsAddingUser(false);
    setNewUserNombre('');
    setNewUserUsuario('');
    setNewUserCorreo('');
    setNewUserContrasena('');
    setNewUserRolClave('base:Profesional');
    setHorario(currentCompany.horarioAtencion || DEFAULT_HORARIO_ATENCION);
    setDomicilioActivo(DIAS_HORARIO.some(d => (currentCompany.horarioDomicilio?.[d]?.length ?? 0) > 0));
    setHorarioDom(horarioDomicilioDesdeEmpresa(currentCompany.horarioDomicilio));
    setIsServicioFormOpen(false);
    setMensajeServiciosDefecto('');
  }, [selectedCompanyId]);

  // Edit fields
  const [editName, setEditName] = useState(currentCompany.nombreComercial);
  const [editRazon, setEditRazon] = useState(currentCompany.razonSocial);
  const [editTipoId, setEditTipoId] = useState<TipoIdentificacion>(currentCompany.tipoIdentificacion || '02');
  const [editIdent, setEditIdent] = useState(currentCompany.identificacion);
  const [editCorreo, setEditCorreo] = useState(currentCompany.correoEmisor);
  const [editIva, setEditIva] = useState(currentCompany.ivaPorDefecto);
  const [editActividad, setEditActividad] = useState(currentCompany.actividadEconomica || '');
  const [editColorPri, setEditColorPri] = useState(currentCompany.colorPrimario);
  const [editColorSide, setEditColorSide] = useState(currentCompany.colorSidebar);
  const [editLogo, setEditLogo] = useState(currentCompany.logoUrl);
  const [logoError, setLogoError] = useState('');
  const [editPerfil, setEditPerfil] = useState<PerfilCompania>(currentCompany.perfilCompania || 'Ambas');
  const [editRequiereConfirmacion, setEditRequiereConfirmacion] = useState(currentCompany.requiereConfirmacionCitas || false);
  const [editRegimenSimplificado, setEditRegimenSimplificado] = useState(currentCompany.regimenSimplificado || false);
  // MySQL devuelve tinyint (0/1): sin dato = reserva automática activa.
  const [editReservaAutoConsultorio, setEditReservaAutoConsultorio] = useState(reservaActiva(currentCompany.reservaAutoConsultorio));
  const [editReservaAutoDomicilio, setEditReservaAutoDomicilio] = useState(reservaActiva(currentCompany.reservaAutoDomicilio));
  const [editReservasEnLinea, setEditReservasEnLinea] = useState<ReservasEnLinea>(normalizarReservasEnLinea(currentCompany.reservasEnLinea));
  const reservasEnLineaActual = normalizarReservasEnLinea(currentCompany.reservasEnLinea);
  const editAceptaConsultorio = aceptaReservaEnLinea(editReservasEnLinea, 'CONSULTORIO');
  const editAceptaDomicilio = aceptaReservaEnLinea(editReservasEnLinea, 'DOMICILIO');
  const [editWhatsappReservas, setEditWhatsappReservas] = useState(currentCompany.whatsappReservas || '');
  const [editMensajeWhatsapp, setEditMensajeWhatsapp] = useState(currentCompany.mensajeWhatsappReservas || '');
  const [editPlazoClientes, setEditPlazoClientes] = useState(String(currentCompany.plazoCreditoClientesDias ?? ''));
  const [editPlazoProveedores, setEditPlazoProveedores] = useState(String(currentCompany.plazoCreditoProveedoresDias ?? ''));
  // Parámetros de agenda y reserva en línea (como texto mientras se edita; se validan al guardar).
  const [editConfigReserva, setEditConfigReserva] = useState<TextosConfigReserva>(textosConfigReserva(currentCompany));
  const configReservaGuardada = configReservaDe(currentCompany);
  const [editProvincia, setEditProvincia] = useState(currentCompany.provincia || '');
  const [editCanton, setEditCanton] = useState(currentCompany.canton || '');
  const [editDistrito, setEditDistrito] = useState(currentCompany.distrito || '');
  const [editOtrasSenas, setEditOtrasSenas] = useState(currentCompany.otrasSenas || '');

  // Ubicación fiscal: selects en cascada sobre el catálogo oficial DTA (src/data/costaRicaLocations.ts)
  // — Company usa códigos string tal cual (a diferencia de Patient, que codifica IDs numéricos).
  const provinciaSeleccionada = COSTA_RICA_PROVINCIAS.find(p => p.codigo === editProvincia);
  const cantonesDisponiblesCompania = provinciaSeleccionada?.cantones || [];
  const cantonSeleccionado = cantonesDisponiblesCompania.find(c => c.codigo === editCanton);
  const distritosDisponiblesCompania = cantonSeleccionado?.distritos || [];

  const handleCambiarProvinciaFiscal = (codigo: string) => {
    setEditProvincia(codigo);
    setEditCanton('');
    setEditDistrito('');
  };

  const handleCambiarCantonFiscal = (codigo: string) => {
    setEditCanton(codigo);
    setEditDistrito('');
  };

  // --- SMTP Configuration State ---
  const [smtpProveedor, setSmtpProveedor] = useState<CompaniaSmtpConfig['proveedor']>('OTRO');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpSeguridad, setSmtpSeguridad] = useState<CompaniaSmtpConfig['smtpSeguridad']>('TLS');
  const [smtpUsuario, setSmtpUsuario] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpRemitenteNombre, setSmtpRemitenteNombre] = useState('');
  const [smtpRemitenteCorreo, setSmtpRemitenteCorreo] = useState('');
  const [smtpRecordatorioHoras, setSmtpRecordatorioHoras] = useState(24);
  const [smtpActivo, setSmtpActivo] = useState(false);
  const [smtpProbando, setSmtpProbando] = useState(false);

  // --- Hacienda Digital Signature State ---
  const [haciendaAmbiente, setHaciendaAmbiente] = useState<'SANDBOX' | 'PRODUCCION' | 'PRUEBAS_LOCAL'>('PRUEBAS_LOCAL');
  const [haciendaUsuarioAtv, setHaciendaUsuarioAtv] = useState('');
  const [haciendaPasswordAtv, setHaciendaPasswordAtv] = useState('');
  const [haciendaTienePasswordAtv, setHaciendaTienePasswordAtv] = useState(false);
  const [haciendaCertificadoBase64, setHaciendaCertificadoBase64] = useState('');
  const [haciendaCertificadoNombreNuevo, setHaciendaCertificadoNombreNuevo] = useState('');
  const [haciendaCertificadoPin, setHaciendaCertificadoPin] = useState('');
  const [haciendaTieneCertificado, setHaciendaTieneCertificado] = useState(false);
  const [haciendaCertificadoNombreArchivo, setHaciendaCertificadoNombreArchivo] = useState<string | null>(null);
  const [haciendaCertificadoVenceEn, setHaciendaCertificadoVenceEn] = useState<string | null>(null);
  const [haciendaGuardando, setHaciendaGuardando] = useState(false);
  const [haciendaMensaje, setHaciendaMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [haciendaProbando, setHaciendaProbando] = useState(false);
  const [haciendaInfoCertificado, setHaciendaInfoCertificado] = useState<{ sujeto: string; emisor: string; validoHasta: string; expirado: boolean } | null>(null);
  // Último consecutivo ya emitido por tipo, tal como está en el servidor, y lo que el
  // Administrador escriba para corregirlo (vacío = no tocar).
  const [haciendaConsecutivos, setHaciendaConsecutivos] = useState({ ultimoConsecutivo: 0, ultimoConsecutivoNc: 0, ultimoConsecutivoNd: 0, ultimoConsecutivoTe: 0 });
  const [haciendaCorreccion, setHaciendaCorreccion] = useState({ ultimoConsecutivo: '', ultimoConsecutivoNc: '', ultimoConsecutivoNd: '', ultimoConsecutivoTe: '' });
  // Sucursal/terminal del consecutivo, numeración mínima, correo automático y verificación.
  const [haciendaSucursal, setHaciendaSucursal] = useState('');
  const [haciendaTerminal, setHaciendaTerminal] = useState('');
  const [haciendaMinimos, setHaciendaMinimos] = useState<Record<CampoMinimo, string>>(MINIMOS_VACIOS);
  const [haciendaCorreoAutomatico, setHaciendaCorreoAutomatico] = useState(true);
  const [haciendaVerificada, setHaciendaVerificada] = useState<{ ok: boolean; en: string | null }>({ ok: false, en: null });
  const [haciendaPrueba, setHaciendaPrueba] = useState<ResultadoPruebaHacienda | null>(null);
  const [haciendaTextoAjuste, setHaciendaTextoAjuste] = useState('');
  const [haciendaAjustando, setHaciendaAjustando] = useState(false);
  const [smtpTieneContrasena, setSmtpTieneContrasena] = useState(false);
  // Ambiente y usuario ATV tal como están guardados (para detectar cambios sin guardar).
  const [haciendaGuardada, setHaciendaGuardada] = useState<{ ambiente: string; usuarioAtv: string } | null>(null);

  // Sync SMTP fields when company changes
  useEffect(() => {
    const matched = smtpConfigs.find(s => s.idCompania === selectedCompanyId) || {
      id: 0,
      idCompania: selectedCompanyId,
      proveedor: 'OTRO',
      smtpHost: '',
      smtpPort: 587,
      smtpSeguridad: 'TLS',
      smtpUsuario: '',
      smtpPasswordCifrado: '',
      remitenteNombre: '',
      remitenteCorreo: '',
      recordatorioHorasAntes: 24,
      activo: false
    };
    setSmtpProveedor(matched.proveedor);
    setSmtpHost(matched.smtpHost);
    setSmtpPort(matched.smtpPort);
    setSmtpSeguridad(matched.smtpSeguridad);
    setSmtpUsuario(matched.smtpUsuario);
    setSmtpPassword('');
    setSmtpTieneContrasena(!!(matched as CompaniaSmtpConfig).tieneContrasena);
    setSmtpRemitenteNombre(matched.remitenteNombre);
    setSmtpRemitenteCorreo(matched.remitenteCorreo);
    setSmtpRecordatorioHoras(matched.recordatorioHorasAntes);
    setSmtpActivo(matched.activo);
  }, [selectedCompanyId, smtpConfigs]);

  // Sync Hacienda config when company changes
  useEffect(() => {
    setHaciendaMensaje(null);
    setHaciendaInfoCertificado(null);
    setHaciendaCertificadoBase64('');
    setHaciendaCertificadoNombreNuevo('');
    setHaciendaCertificadoPin('');
    setHaciendaPasswordAtv('');
    setHaciendaCorreccion({ ultimoConsecutivo: '', ultimoConsecutivoNc: '', ultimoConsecutivoNd: '', ultimoConsecutivoTe: '' });
    setHaciendaPrueba(null);
    setHaciendaTextoAjuste('');
    fetch(`/api/hacienda-config/${selectedCompanyId}`)
      .then(res => res.json())
      .then((data: HaciendaConfig) => {
        setHaciendaAmbiente(data.ambiente);
        setHaciendaUsuarioAtv(data.usuarioAtv);
        setHaciendaGuardada({ ambiente: data.ambiente, usuarioAtv: data.usuarioAtv });
        setHaciendaTienePasswordAtv(data.tienePasswordAtv);
        setHaciendaTieneCertificado(data.tieneCertificado);
        setHaciendaCertificadoNombreArchivo(data.certificadoNombreArchivo);
        setHaciendaCertificadoVenceEn(data.certificadoVenceEn);
        aplicarConfigHacienda(data);
      })
      .catch(err => console.error('Error cargando configuración de Hacienda:', err));
  }, [selectedCompanyId]);

  const handleSaveSmtp = (e: React.FormEvent) => {
    e.preventDefault();
    const matched = smtpConfigs.find(s => s.idCompania === selectedCompanyId);
    const updatedSmtp: SmtpConfigInput = {
      // Sin configuración previa, id 0: el servidor asigna el real (el tipo exige el campo)
      id: matched ? matched.id : 0,
      idCompania: selectedCompanyId,
      proveedor: smtpProveedor,
      smtpHost: smtpHost,
      smtpPort: smtpPort,
      smtpSeguridad: smtpSeguridad,
      smtpUsuario: smtpUsuario,
      ...(smtpPassword.trim() ? { smtpPassword: smtpPassword.trim() } : {}),
      remitenteNombre: smtpRemitenteNombre,
      remitenteCorreo: smtpRemitenteCorreo,
      recordatorioHorasAntes: smtpRecordatorioHoras,
      activo: smtpActivo
    };
    onUpdateSmtpConfig(updatedSmtp);
    notify.success('Configuración de correo y notificaciones guardada.');
  };

  const handleCertificadoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as ArrayBuffer;
      const base64 = btoa(new Uint8Array(result).reduce((data, byte) => data + String.fromCharCode(byte), ''));
      setHaciendaCertificadoBase64(base64);
      setHaciendaCertificadoNombreNuevo(file.name);
    };
    reader.readAsArrayBuffer(file);
  };

  // Numeración, sucursal/terminal, correo automático y verificación tal como los devuelve el servidor.
  const aplicarConfigHacienda = (data: HaciendaConfig) => {
    setHaciendaConsecutivos({ ultimoConsecutivo: data.ultimoConsecutivo || 0, ultimoConsecutivoNc: data.ultimoConsecutivoNc || 0, ultimoConsecutivoNd: data.ultimoConsecutivoNd || 0, ultimoConsecutivoTe: data.ultimoConsecutivoTe || 0 });
    setHaciendaSucursal(data.sucursal || '');
    setHaciendaTerminal(data.terminal || '');
    setHaciendaMinimos({
      numeracionMinimaFe: String(data.numeracionMinimaFe || 0), numeracionMinimaNc: String(data.numeracionMinimaNc || 0),
      numeracionMinimaNd: String(data.numeracionMinimaNd || 0), numeracionMinimaTe: String(data.numeracionMinimaTe || 0)
    });
    setHaciendaCorreoAutomatico(data.correoAutomatico !== false);
    setHaciendaVerificada({ ok: !!data.configVerificada, en: data.configVerificadaEn ?? null });
  };

  // Sube la numeración desde una clave o consecutivo pegado de otro sistema (solo sube).
  const handleAjustarNumeracion = async () => {
    const texto = haciendaTextoAjuste.replace(/[\s-]/g, '');
    if (!/^\d{20}$|^\d{50}$/.test(texto)) {
      notify.error('Pegue una clave de 50 dígitos o un consecutivo de 20 dígitos.');
      return;
    }
    const ok = await confirmar({
      title: '¿Subir la numeración desde este número?',
      message: 'El contador de ese tipo de comprobante queda, como mínimo, en el número pegado; el siguiente comprobante usará ese más uno. No se puede volver a bajar.',
      confirmText: 'Subir numeración',
      tone: 'warning'
    });
    if (!ok) return;
    setHaciendaAjustando(true);
    try {
      const res = await fetch('/api/hacienda-config/ajustar-numeracion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo ajustar la numeración.');
      aplicarConfigHacienda(data.config);
      setHaciendaTextoAjuste('');
      notify.success(`Numeración de ${data.nombre} ajustada: el siguiente será, como mínimo, el ${data.secuencialPegado + 1}.`);
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setHaciendaAjustando(false);
    }
  };

  const handleSaveHacienda = async (e: React.FormEvent) => {
    e.preventDefault();
    setHaciendaGuardando(true);
    setHaciendaMensaje(null);
    try {
      const payload: HaciendaConfigInput = {
        idCompania: selectedCompanyId,
        ambiente: haciendaAmbiente,
        usuarioAtv: haciendaUsuarioAtv.trim(),
        ...(haciendaPasswordAtv.trim() ? { passwordAtv: haciendaPasswordAtv.trim() } : {}),
        ...(haciendaCertificadoBase64 ? { certificadoP12Base64: haciendaCertificadoBase64, certificadoNombreArchivo: haciendaCertificadoNombreNuevo } : {}),
        ...(haciendaCertificadoPin.trim() ? { certificadoPin: haciendaCertificadoPin.trim() } : {}),
        ...(haciendaSucursal.trim() ? { sucursal: haciendaSucursal.trim() } : {}),
        ...(haciendaTerminal.trim() ? { terminal: haciendaTerminal.trim() } : {}),
        correoAutomatico: haciendaCorreoAutomatico,
        ...Object.fromEntries(CAMPOS_NUMERACION_MINIMA
          .filter(({ campo }) => haciendaMinimos[campo].trim() !== '')
          .map(({ campo }) => [campo, Number(haciendaMinimos[campo])])),
        ...Object.fromEntries(CAMPOS_CONSECUTIVO
          .filter(({ campo }) => haciendaCorreccion[campo].trim() !== '')
          .map(({ campo }) => [campo, Number(haciendaCorreccion[campo])]))
      };
      if (haciendaSucursal.trim() && !/^\d{3}$/.test(haciendaSucursal.trim())) throw new Error('La sucursal debe tener exactamente 3 dígitos (ej. 001).');
      if (haciendaTerminal.trim() && !/^\d{5}$/.test(haciendaTerminal.trim())) throw new Error('La terminal debe tener exactamente 5 dígitos (ej. 00001).');
      const correcciones = CAMPOS_CONSECUTIVO.filter(({ campo }) => haciendaCorreccion[campo].trim() !== '');
      if (correcciones.some(({ campo }) => Number(haciendaCorreccion[campo]) < haciendaConsecutivos[campo])) {
        throw new Error('El último consecutivo solo se puede subir: bajarlo volvería a emitir números que Hacienda ya tiene.');
      }
      // Subir la numeración no se puede deshacer: un error de dedo salta números para siempre.
      if (correcciones.length > 0) {
        const ok = await confirmar({
          title: '¿Subir la numeración ante Hacienda?',
          message: `${correcciones.map(({ campo, etiqueta }) => `${etiqueta}: ${haciendaConsecutivos[campo]} → ${Number(haciendaCorreccion[campo])}`).join(' · ')}. El siguiente comprobante usará ese número más uno. No se puede volver a bajar.`,
          confirmText: 'Subir numeración',
          tone: 'warning'
        });
        if (!ok) return;
      }
      const res = await fetch('/api/hacienda-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar la configuración.');
      setHaciendaGuardada({ ambiente: payload.ambiente, usuarioAtv: payload.usuarioAtv });
      setHaciendaTienePasswordAtv(data.tienePasswordAtv);
      setHaciendaTieneCertificado(data.tieneCertificado);
      setHaciendaCertificadoNombreArchivo(data.certificadoNombreArchivo);
      setHaciendaCertificadoVenceEn(data.certificadoVenceEn);
      setHaciendaPasswordAtv('');
      setHaciendaCertificadoBase64('');
      setHaciendaCertificadoNombreNuevo('');
      setHaciendaCertificadoPin('');
      aplicarConfigHacienda(data);
      setHaciendaCorreccion({ ultimoConsecutivo: '', ultimoConsecutivoNc: '', ultimoConsecutivoNd: '', ultimoConsecutivoTe: '' });
      setHaciendaMensaje({ tipo: 'ok', texto: 'Configuración de Hacienda guardada con éxito.' });
    } catch (err: any) {
      setHaciendaMensaje({ tipo: 'error', texto: err.message });
      // En móvil el mensaje queda fuera de pantalla (el botón Guardar es fijo abajo): se avisa también con notify.
      notify.error(err.message);
    } finally {
      setHaciendaGuardando(false);
    }
  };

  // Prueba el SMTP guardado: el servidor envía el correo solo al correo del usuario en sesión.
  const handleProbarSmtp = async () => {
    setSmtpProbando(true);
    try {
      const res = await fetch('/api/smtp-configs/probar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idCompania: selectedCompanyId })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        const destino = Array.isArray(data.accepted) && data.accepted.length > 0 ? data.accepted.join(', ') : 'su correo';
        notify.success(`Correo de prueba enviado a ${destino}.`);
      } else {
        notify.error(data.error || 'No se pudo enviar el correo de prueba.');
      }
    } catch (err: any) {
      notify.error(err.message || 'No se pudo enviar el correo de prueba.');
    } finally {
      setSmtpProbando(false);
    }
  };

  // «Probar configuración»: .p12 + PIN localmente y un inicio de sesión REAL en el IdP de Hacienda
  // con el usuario ATV guardado (no envía comprobantes). Prueba lo GUARDADO, no lo escrito sin guardar.
  const handleProbarCertificado = async () => {
    setHaciendaProbando(true);
    setHaciendaMensaje(null);
    setHaciendaInfoCertificado(null);
    setHaciendaPrueba(null);
    try {
      const res = await fetch('/api/hacienda/probar-configuracion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idCompania: selectedCompanyId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo probar la configuración.');
      setHaciendaPrueba(data);
      if (data.certificado) setHaciendaInfoCertificado(data.certificado);
      setHaciendaVerificada({ ok: !!data.ok, en: data.verificadaEn ?? null });
      if (data.ok) notify.success('La configuración de Hacienda funciona: certificado vigente e inicio de sesión correcto.');
    } catch (err: any) {
      setHaciendaMensaje({ tipo: 'error', texto: err.message });
    } finally {
      setHaciendaProbando(false);
    }
  };

  // Trigger state updates when company changes
  const handleSelect = (id: number) => {
    onSelectCompany(id);
    const comp = companies.find(c => c.id === id);
    if (comp) cargarCamposEdicion(comp);
    setIsEditing(false);
    setIsAdding(false);
  };

  // Vuelve los campos del formulario de empresa a lo guardado (al elegir otra empresa o descartar cambios)
  const cargarCamposEdicion = (comp: Company) => {
    setEditName(comp.nombreComercial);
    setEditRazon(comp.razonSocial);
    setEditTipoId(comp.tipoIdentificacion || '02');
    setEditIdent(comp.identificacion);
    setEditCorreo(comp.correoEmisor);
    setEditIva(comp.ivaPorDefecto);
    setEditActividad(comp.actividadEconomica || '');
    setEditColorPri(comp.colorPrimario);
    setEditColorSide(comp.colorSidebar);
    setEditLogo(comp.logoUrl);
    setEditPerfil(comp.perfilCompania || 'Ambas');
    setEditRequiereConfirmacion(comp.requiereConfirmacionCitas || false);
    setEditRegimenSimplificado(comp.regimenSimplificado || false);
    setEditReservaAutoConsultorio(reservaActiva(comp.reservaAutoConsultorio));
    setEditReservaAutoDomicilio(reservaActiva(comp.reservaAutoDomicilio));
    setEditReservasEnLinea(normalizarReservasEnLinea(comp.reservasEnLinea));
    setEditWhatsappReservas(comp.whatsappReservas || '');
    setEditMensajeWhatsapp(comp.mensajeWhatsappReservas || '');
    setEditPlazoClientes(String(comp.plazoCreditoClientesDias ?? ''));
    setEditPlazoProveedores(String(comp.plazoCreditoProveedoresDias ?? ''));
    setEditConfigReserva(textosConfigReserva(comp));
    setEditProvincia(comp.provincia || '');
    setEditCanton(comp.canton || '');
    setEditDistrito(comp.distrito || '');
    setEditOtrasSenas(comp.otrasSenas || '');
  };

  // Al abrir la edición, o al cambiar de empresa, los campos parten de lo guardado (el servidor puede haber
  // normalizado lo que se digitó la vez anterior; sin esto el formulario nacería «sucio»).
  useEffect(() => {
    if (isEditing && currentCompany) cargarCamposEdicion(currentCompany);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing]);
  useEffect(() => {
    setIsEditing(false);
    setIsAdding(false);
    if (currentCompany) cargarCamposEdicion(currentCompany);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCompanyId]);

  // Comparación tolerante: null, undefined y '' son iguales, y los números se comparan como texto recortado
  const igual = (a: unknown, b: unknown) => String(a ?? '').trim() === String(b ?? '').trim();
  // La cédula se valida según su tipo, salvo que ni el tipo ni la cédula hayan cambiado (registros viejos
  // con otro formato no deben quedar bloqueados). En el alta no hay nada guardado con qué comparar.
  const identSinCambios = !isAdding &&
    editTipoId === (currentCompany.tipoIdentificacion || '02') &&
    normalizarIdentificacion(editIdent) === normalizarIdentificacion(currentCompany.identificacion);
  const errIdentEmpresa = identSinCambios || !editIdent.trim() ? null : errorIdentificacion(editTipoId, editIdent);

  // Hay cambios sin guardar en el formulario de Empresa / Marca / Reservas
  const empresaSinGuardar = isEditing && !isAdding && !(
    igual(editName, currentCompany.nombreComercial) &&
    igual(editRazon, currentCompany.razonSocial) &&
    editTipoId === (currentCompany.tipoIdentificacion || '02') &&
    igual(editIdent, currentCompany.identificacion) &&
    igual(editCorreo, currentCompany.correoEmisor) &&
    Number(editIva) === Number(currentCompany.ivaPorDefecto) &&
    igual(editActividad, currentCompany.actividadEconomica) &&
    igual(editColorPri, currentCompany.colorPrimario) &&
    igual(editColorSide, currentCompany.colorSidebar) &&
    igual(editLogo, currentCompany.logoUrl) &&
    igual(editPerfil, currentCompany.perfilCompania || 'Ambas') &&
    editRequiereConfirmacion === !!currentCompany.requiereConfirmacionCitas &&
    editRegimenSimplificado === !!currentCompany.regimenSimplificado &&
    editReservaAutoConsultorio === reservaActiva(currentCompany.reservaAutoConsultorio) &&
    editReservaAutoDomicilio === reservaActiva(currentCompany.reservaAutoDomicilio) &&
    editReservasEnLinea === normalizarReservasEnLinea(currentCompany.reservasEnLinea) &&
    igual(editWhatsappReservas, currentCompany.whatsappReservas) &&
    igual(editMensajeWhatsapp, currentCompany.mensajeWhatsappReservas) &&
    igual(editPlazoClientes, currentCompany.plazoCreditoClientesDias) &&
    igual(editPlazoProveedores, currentCompany.plazoCreditoProveedoresDias) &&
    (Object.keys(CAMPOS_CONFIG_RESERVA) as Array<keyof ConfigReserva>).every(k => igual(editConfigReserva[k], configReservaGuardada[k])) &&
    igual(editProvincia, currentCompany.provincia) &&
    igual(editCanton, currentCompany.canton) &&
    igual(editDistrito, currentCompany.distrito) &&
    igual(editOtrasSenas, currentCompany.otrasSenas)
  );

  // Avisa al cerrar o recargar la pestaña mientras haya cambios sin guardar
  useEffect(() => {
    if (!empresaSinGuardar) return;
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [empresaSinGuardar]);

  // App lo usa para pedir confirmación al cambiar de pestaña con cambios sin guardar
  useEffect(() => {
    onCambiosSinGuardar?.(empresaSinGuardar);
    return () => onCambiosSinGuardar?.(false);
  }, [empresaSinGuardar]);

  const cancelarEdicionEmpresa = async () => {
    if (empresaSinGuardar) {
      const ok = await confirmar({
        title: '¿Descartar los cambios?',
        message: 'Hay cambios sin guardar en los datos de la empresa. Si cancela ahora, se perderán.',
        confirmText: 'Descartar cambios',
        cancelText: 'Seguir editando',
        tone: 'warning'
      });
      if (!ok) return;
    }
    cargarCamposEdicion(currentCompany);
    setIsEditing(false);
    setIsAdding(false);
  };

  const MAX_LOGO_FILE_BYTES = 2 * 1024 * 1024; // 2MB — el archivo se guarda como data URL en la BD (columna LONGTEXT)

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError('');
    if (!file.type.startsWith('image/')) {
      setLogoError('Seleccione un archivo de imagen (PNG, JPG, etc.).');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_LOGO_FILE_BYTES) {
      setLogoError('La imagen no puede superar 2MB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setEditLogo(reader.result);
    };
    reader.onerror = () => setLogoError('No se pudo leer el archivo.');
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const saveEdit = async () => {
    if (errIdentEmpresa) {
      notify.error(errIdentEmpresa);
      return;
    }
    const plazoClientes = Number(editPlazoClientes);
    const plazoProveedores = Number(editPlazoProveedores);
    if (![plazoClientes, plazoProveedores].every(v => Number.isInteger(v) && v > 0)) {
      notify.error('Los plazos de crédito deben ser un número entero de días mayor que cero.');
      return;
    }
    const whatsappLimpio = editWhatsappReservas.replace(/\D/g, '');
    if (whatsappLimpio !== '' && (whatsappLimpio.length < 8 || whatsappLimpio.length > 15)) {
      notify.error('El número de WhatsApp debe tener entre 8 y 15 dígitos.');
      return;
    }
    // Parámetros de agenda y reserva en línea: mismos rangos que valida el servidor. Un campo vacío no es válido.
    const entradaReserva: Record<string, string> = {};
    for (const k of Object.keys(CAMPOS_CONFIG_RESERVA) as Array<keyof ConfigReserva>) entradaReserva[CAMPOS_CONFIG_RESERVA[k]] = editConfigReserva[k].trim();
    const algunVacio = Object.values(entradaReserva).some(v => v === '');
    const errorReserva = algunVacio ? 'Complete todos los parámetros de agenda y reservas en línea.' : errorConfigReserva(entradaReserva);
    if (errorReserva) {
      notify.error(errorReserva);
      return;
    }
    if (!identSinCambios) {
      const ok = await confirmar({
        title: '¿Cambiar la identificación?',
        message: 'Cambiar la identificación cambia el emisor de los próximos comprobantes. Verifique que coincida con su usuario ATV y certificado.',
        confirmText: 'Guardar cambio',
        cancelText: 'Revisar',
        tone: 'warning'
      });
      if (!ok) return;
    }
    const guardada = await onUpdateCompany({
      ...currentCompany,
      reservaAutoConsultorio: editReservaAutoConsultorio,
      reservaAutoDomicilio: editReservaAutoDomicilio,
      reservasEnLinea: editReservasEnLinea,
      whatsappReservas: editWhatsappReservas.trim() === '' ? null : editWhatsappReservas.trim(),
      mensajeWhatsappReservas: editMensajeWhatsapp.trim() === '' ? null : editMensajeWhatsapp.trim(),
      nombreComercial: editName,
      razonSocial: editRazon,
      tipoIdentificacion: editTipoId,
      identificacion: editIdent,
      correoEmisor: editCorreo,
      ivaPorDefecto: parseFloat(editIva.toString()),
      actividadEconomica: editActividad,
      colorPrimario: editColorPri,
      colorSidebar: editColorSide,
      logoUrl: editLogo,
      perfilCompania: editPerfil,
      requiereConfirmacionCitas: editRequiereConfirmacion,
      regimenSimplificado: editRegimenSimplificado,
      plazoCreditoClientesDias: plazoClientes,
      plazoCreditoProveedoresDias: plazoProveedores,
      reservaPasoMinutos: Number(entradaReserva.reservaPasoMinutos),
      reservaDuracionConsultorioMin: Number(entradaReserva.reservaDuracionConsultorioMin),
      reservaDuracionDomicilioMin: Number(entradaReserva.reservaDuracionDomicilioMin),
      reservaAnticipacionMinMinutos: Number(entradaReserva.reservaAnticipacionMinMinutos),
      reservaDiasMaxAdelanto: Number(entradaReserva.reservaDiasMaxAdelanto),
      maxTiempoTrasladoDefectoMin: Number(entradaReserva.maxTiempoTrasladoDefectoMin),
      reservaPermiteCancelarPaciente: Number(entradaReserva.reservaPermiteCancelarPaciente),
      reservaPermiteReprogramarPaciente: Number(entradaReserva.reservaPermiteReprogramarPaciente),
      reservaCancelacionMinHoras: Number(entradaReserva.reservaCancelacionMinHoras),
      reservaReprogramacionMinHoras: Number(entradaReserva.reservaReprogramacionMinHoras),
      reservaMaxReprogramaciones: Number(entradaReserva.reservaMaxReprogramaciones),
      provincia: editProvincia,
      canton: editCanton,
      distrito: editDistrito,
      otrasSenas: editOtrasSenas
    });
    // Si el servidor lo rechazó, el formulario queda abierto con lo digitado (App ya mostró el error).
    if (guardada) setIsEditing(false);
  };

  const createCompany = async () => {
    if (errIdentEmpresa) {
      notify.error(errIdentEmpresa);
      return;
    }
    // id 0 = alta: el servidor asigna el id real. Un id inventado aquí (máx+1 o la hora) podía
    // coincidir con otra empresa y el servidor la sobrescribiría en vez de crear una sucursal.
    const newComp: Company = {
      id: 0,
      nombreComercial: editName || (t ? `Nuevo ${t.empresa}` : 'Nueva Clínica'),
      razonSocial: editRazon || (t ? `Nuevo ${t.empresa} S.A.` : "Clínica de Rehabilitación S.A."),
      tipoIdentificacion: editTipoId,
      identificacion: editIdent || "3-101-000000",
      correoEmisor: editCorreo || "info@nuevaclinica.com",
      ivaPorDefecto: parseFloat(editIva.toString()),
      colorPrimario: editColorPri || "#0d9488",
      colorSidebar: editColorSide || "#0f766e",
      logoUrl: editLogo || "https://images.unsplash.com/photo-1516549655169-df83a0774514?w=120&auto=format&fit=crop&q=60",
      actividadEconomica: editActividad || "869001",
      perfilCompania: editPerfil,
      estadoSaas: "PENDIENTE",
      maxUsuarios: 5,
      montoMensual: null,
      proximoVencimiento: null,
      horarioAtencion: DEFAULT_HORARIO_ATENCION,
      requiereConfirmacionCitas: editRequiereConfirmacion,
      regimenSimplificado: editRegimenSimplificado,
      reservasEnLinea: editReservasEnLinea,
      provincia: editProvincia,
      canton: editCanton,
      distrito: editDistrito,
      otrasSenas: editOtrasSenas
    };
    const creada = await onAddCompany(newComp);
    // Si falló, el formulario sigue abierto con lo digitado (App ya mostró el error)
    if (!creada) return;
    setIsAdding(false);
    handleSelect(creada.id);
  };

  const openAddForm = () => {
    setEditName('');
    setEditRazon('');
    setEditTipoId('02');
    setEditIdent('');
    setEditCorreo('');
    setEditIva(4.0);
    setEditActividad('869001');
    setEditRequiereConfirmacion(false);
    setEditReservasEnLinea('TODAS');
    setEditProvincia('');
    setEditCanton('');
    setEditDistrito('');
    setEditOtrasSenas('');
    setEditColorPri('#2563eb');
    setEditColorSide('#1e3a8a');
    setEditLogo('https://images.unsplash.com/photo-1516549655169-df83a0774514?w=120&auto=format&fit=crop&q=60');
    setEditPerfil('Ambas');
    setIsAdding(true);
    setIsEditing(false);
  };

  const presetLogos = [
    { name: 'Medicina General', url: 'https://images.unsplash.com/photo-1505751172876-fa1923c5c528?w=120&auto=format&fit=crop&q=60' },
    { name: 'Fisioterapia', url: 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?w=120&auto=format&fit=crop&q=60' },
    { name: 'Cardiología', url: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?w=120&auto=format&fit=crop&q=60' },
    { name: 'Nutrición Organismo', url: 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?w=120&auto=format&fit=crop&q=60' }
  ];

  const companyUsers = users.filter(u => u.idCompania === currentCompany.id);
  const activeUserCount = companyUsers.filter(u => u.activo).length;
  const userLimitReached = activeUserCount >= currentCompany.maxUsuarios;

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserNombre.trim() || !newUserUsuario.trim() || !newUserCorreo.trim() || !newUserContrasena.trim()) {
      notify.warning('Complete todos los campos del nuevo colaborador.');
      return;
    }
    if (userLimitReached) {
      notify.warning(`Alcanzaste el límite de ${currentCompany.maxUsuarios} usuarios de tu plan. Contacta al administrador de la plataforma para ampliarlo.`);
      return;
    }
    const rolElegido = rolDeClave(newUserRolClave);
    if (!rolElegido) {
      notify.warning('Elija el rol del nuevo colaborador.');
      return;
    }
    const newUser: User = {
      id: 0, // el servidor asigna el id real
      idCompania: currentCompany.id,
      nombre: newUserNombre,
      usuario: newUserUsuario,
      correo: newUserCorreo,
      contrasena: newUserContrasena,
      // Rol propio: se envía su idRol y su rol base; rol base: idRol null.
      rol: rolElegido.rolBase,
      idRol: rolElegido.esSistema ? null : rolElegido.id,
      activo: true,
      ubicacionDireccion: null,
      ubicacionLat: null,
      ubicacionLng: null,
      maxTiempoTrasladoMinutos: 45,
      especialidad: variasEspecialidades && rolElegido.rolBase !== 'Contador' ? (newUserEspecialidad || null) : null
    };
    // Si el servidor lo rechaza (el aviso ya se mostró) el formulario sigue abierto para corregirlo.
    const ok = await onSaveUser(newUser);
    if (!ok) return;
    alCambiarRoles();
    setIsAddingUser(false);
    setNewUserEspecialidad('');
    setNewUserNombre('');
    setNewUserUsuario('');
    setNewUserCorreo('');
    setNewUserContrasena('');
    setNewUserRolClave('base:Profesional');
  };

  const iniciarEdicionUsuario = (user: User) => {
    setEditUserId(user.id);
    setEditUserNombre(user.nombre);
    setEditUserCorreo(user.correo || '');
    setEditUserEspecialidad(user.especialidad || '');
    setEditUserRolClave(claveRolDeUsuario(user));
  };

  const handleEditUser = async (e: React.FormEvent, user: User) => {
    e.preventDefault();
    const nombre = editUserNombre.trim();
    const correo = editUserCorreo.trim();
    if (!nombre || !correo) {
      notify.warning('Complete el nombre y el correo del usuario.');
      return;
    }
    // `...user` conserva el idRol actual: solo cambia si en el formulario se eligió otro rol.
    const datos: User = { ...user, nombre, correo };
    const rolElegido = rolDeClave(editUserRolClave);
    const cambiaRol = !!rolElegido && editUserRolClave !== claveRolDeUsuario(user);
    if (rolElegido && cambiaRol) {
      // Quitarse a uno mismo el rol de Administrador: se pide confirmación (después ya no podría deshacerlo).
      if (user.id === currentUser.id && user.rol === 'Administrador' && rolElegido.rolBase !== 'Administrador') {
        const ok = await confirmar({
          title: '¿Quitarte el rol de Administrador?',
          message: 'Dejarás de ver esta configuración y no podrás devolverte el rol: tendrá que hacerlo otro Administrador.',
          confirmText: 'Cambiar mi rol',
          tone: 'danger'
        });
        if (!ok) return;
      }
      datos.rol = rolElegido.rolBase;
      datos.idRol = rolElegido.esSistema ? null : rolElegido.id;
    }
    const rolBaseFinal = datos.rol;
    setGuardandoEditUser(true);
    if (variasEspecialidades) datos.especialidad = rolBaseFinal === 'Contador' ? null : (editUserEspecialidad || null);
    const ok = await onSaveUser(datos, { mensajeExito: `Datos de ${nombre} actualizados.` });
    setGuardandoEditUser(false);
    if (ok) {
      setEditUserId(null);
      if (cambiaRol) alCambiarRoles();
    }
  };

  // `...user` conserva el idRol: activar o desactivar no cambia el rol.
  const handleToggleUserActivo = (user: User) => {
    onSaveUser({ ...user, activo: !user.activo });
  };

  const companyServicios = servicios.filter(s => s.idCompania === currentCompany.id);

  // Precio sin IVA y precio con IVA van sincronizados: se recalcula el campo que NO se editó
  // por última vez. `precio` se guarda como la base (hasta 5 decimales).
  const ivaDelFormulario = (ivaTexto: string): number => {
    const parsed = ivaTexto.trim() === '' ? NaN : parseFloat(ivaTexto);
    return ivaEfectivo({ porcentajeIva: Number.isFinite(parsed) ? parsed : null }, currentCompany.ivaPorDefecto);
  };

  const handlePrecioBaseChange = (valor: string) => {
    setServicioPrecio(valor);
    setServicioPrecioEditado('base');
    const base = parseFloat(valor);
    setServicioPrecioConIva(Number.isFinite(base) ? String(precioConIva(base, ivaDelFormulario(servicioIva))) : '');
  };

  const handlePrecioConIvaChange = (valor: string) => {
    setServicioPrecioConIva(valor);
    setServicioPrecioEditado('total');
    const total = parseFloat(valor);
    setServicioPrecio(Number.isFinite(total) ? String(baseDesdePrecioConIva(total, ivaDelFormulario(servicioIva))) : '');
  };

  const handleServicioIvaChange = (valor: string) => {
    setServicioIva(valor);
    const iva = ivaDelFormulario(valor);
    if (servicioPrecioEditado === 'total') {
      const total = parseFloat(servicioPrecioConIva);
      if (Number.isFinite(total)) setServicioPrecio(String(baseDesdePrecioConIva(total, iva)));
    } else {
      const base = parseFloat(servicioPrecio);
      if (Number.isFinite(base)) setServicioPrecioConIva(String(precioConIva(base, iva)));
    }
  };

  const openNewServicioForm = () => {
    setServicioEditId(null);
    setServicioTipo('SERVICIO');
    setServicioNombre('');
    setServicioPrecio('');
    setServicioPrecioConIva('');
    setServicioPrecioEditado('base');
    setServicioIva('');
    setServicioDuracion('30');
    setServicioCabys('');
    setServicioUnidadMedida('');
    setServicioStock('0');
    setServicioStockMinimo('');
    setServicioCostoUnitario('');
    setServicioCodigoBarras('');
    setServicioModalidad('AMBOS');
    setServicioEspecialidad('');
    setServicioPrecioVariable(false);
    setCabysResultados([]);
    setIsServicioFormOpen(true);
  };

  const openEditServicioForm = (s: Servicio) => {
    setServicioEditId(s.id);
    setServicioTipo(s.tipo || 'SERVICIO');
    setServicioNombre(s.nombre);
    setServicioPrecio(String(Number(s.precio)));
    setServicioPrecioConIva(String(precioConIva(s.precio, ivaEfectivo(s, currentCompany.ivaPorDefecto))));
    setServicioPrecioEditado('base');
    setServicioIva(s.porcentajeIva != null ? s.porcentajeIva.toString() : '');
    setServicioDuracion(s.duracionMinutos.toString());
    setServicioCabys(s.codigoCabys || '');
    setServicioUnidadMedida(s.unidadMedida || '');
    setServicioStock(s.stock != null ? s.stock.toString() : '0');
    setServicioStockMinimo(s.stockMinimo != null ? s.stockMinimo.toString() : '');
    setServicioCostoUnitario(s.costoUnitario != null ? s.costoUnitario.toString() : '');
    setServicioCodigoBarras(s.codigoBarras || '');
    setServicioModalidad(s.modalidad || 'AMBOS');
    setServicioEspecialidad(s.especialidad || '');
    setServicioPrecioVariable(!!s.precioVariable);
    setCabysResultados([]);
    setIsServicioFormOpen(true);
  };

  const buscarCabys = (q: string) => {
    setCabysSinResultados('');
    setCabysError(false);
    if (q.trim().length < 3) {
      setCabysResultados([]);
      return;
    }
    setBuscandoCabys(true);
    fetch(`/api/hacienda/cabys?q=${encodeURIComponent(q.trim())}`)
      .then(async res => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error('Hacienda no respondió');
        const lista: any[] = Array.isArray(data) ? data : (data?.items || data?.cabys || []);
        // Solo una búsqueda que terminó bien y sin resultados (no si falló)
        if (lista.length === 0) setCabysSinResultados(q.trim());
        setCabysResultados(lista.slice(0, 8).map((item: any) => ({
          codigo: item.codigo || item.code || '',
          descripcion: item.descripcion || item.description || '',
          impuesto: item.impuesto ?? null
        })));
      })
      .catch(() => { setCabysResultados([]); setCabysError(true); })
      .finally(() => setBuscandoCabys(false));
  };

  const handleSubmitServicio = (e: React.FormEvent) => {
    e.preventDefault();
    const esArticulo = servicioTipo === 'ARTICULO';
    const precioVariable = !esArticulo && servicioPrecioVariable;
    if (!servicioNombre.trim() || (!precioVariable && !servicioPrecio.trim()) || (!esArticulo && !servicioDuracion.trim())) {
      notify.warning(precioVariable
        ? 'Complete el nombre y la duración del servicio.'
        : `Complete el nombre, el precio${esArticulo ? '' : ' y la duración'} del ${esArticulo ? 'artículo' : 'servicio'}.`);
      return;
    }
    // Precio variable: el precio del catálogo queda en 0 (el monto se digita al facturar).
    const precioParsed = precioVariable ? 0 : parseFloat(servicioPrecio);
    const ivaParsed = servicioIva.trim() === '' ? null : parseFloat(servicioIva);
    const duracionParsed = esArticulo ? 0 : parseInt(servicioDuracion);
    const stockParsed = esArticulo ? parseInt(servicioStock || '0') : null;
    const stockMinimoParsed = esArticulo && servicioStockMinimo.trim() !== '' ? parseInt(servicioStockMinimo) : null;
    const costoParsed = esArticulo && servicioCostoUnitario.trim() !== '' ? parseFloat(servicioCostoUnitario) : null;
    if (
      !Number.isFinite(precioParsed) || (ivaParsed != null && !Number.isFinite(ivaParsed)) || !Number.isFinite(duracionParsed) ||
      (esArticulo && (!Number.isFinite(stockParsed) || (stockParsed as number) < 0)) ||
      (stockMinimoParsed != null && !Number.isFinite(stockMinimoParsed)) ||
      (costoParsed != null && !Number.isFinite(costoParsed))
    ) {
      notify.warning('El precio, el IVA, la duración y los campos de inventario deben ser valores numéricos válidos.');
      return;
    }
    if (cabysInexistente) {
      notify.warning('El código CABYS no existe en el catálogo de Hacienda. Búsquelo por descripción.');
      return;
    }
    if (!unidadEfectiva) {
      notify.warning('No se pudo determinar la unidad de medida: espere a que carguen los catálogos de Hacienda o elija una.');
      return;
    }
    const servicioExistente = servicioEditId != null ? servicios.find(s => s.id === servicioEditId) : undefined;
    const servicio: Servicio = {
      id: servicioEditId ?? 0, // alta: el servidor asigna el id real
      idCompania: currentCompany.id,
      tipo: servicioTipo,
      nombre: servicioNombre.trim(),
      precio: precioParsed,
      porcentajeIva: ivaParsed,
      duracionMinutos: duracionParsed,
      codigoCabys: servicioCabys.trim() || null,
      unidadMedida: unidadEfectiva,
      activo: servicioExistente ? servicioExistente.activo : true,
      modalidad: esArticulo ? 'AMBOS' : servicioModalidad,
      // Sin varias especialidades se conserva el valor existente (el formulario no lo muestra).
      especialidad: esArticulo ? null : variasEspecialidades ? (servicioEspecialidad || null) : (servicioExistente?.especialidad ?? null),
      precioVariable,
      // El servidor ignora `stock` al editar un artículo ya existente (solo Ajustar Stock puede
      // cambiarlo) — se manda de todas formas para que la creación de uno nuevo tenga su
      // existencia inicial.
      stock: stockParsed,
      stockMinimo: stockMinimoParsed,
      costoUnitario: costoParsed,
      codigoBarras: esArticulo ? (servicioCodigoBarras.trim() || null) : null
    };
    // Si el servidor lo rechaza (CABYS o unidad inválidos) el formulario queda abierto con el mensaje.
    Promise.resolve(onSaveServicio(servicio)).then(guardado => {
      if (guardado !== false) setIsServicioFormOpen(false);
    });
  };

  const handleToggleServicioActivo = (s: Servicio) => {
    onSaveServicio({ ...s, activo: !s.activo });
  };

  const openAjustarStock = (s: Servicio) => {
    setAjustandoStockId(s.id);
    setAjusteStockValor(s.stock != null ? s.stock.toString() : '0');
    setAjusteStockNotas('');
  };

  const handleGuardarAjusteStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ajustandoStockId == null) return;
    const nuevoStock = parseInt(ajusteStockValor);
    if (!Number.isFinite(nuevoStock) || nuevoStock < 0) {
      notify.warning('La nueva existencia debe ser un número entero mayor o igual a cero.');
      return;
    }
    setAjusteStockGuardando(true);
    try {
      await onAjustarStock(ajustandoStockId, nuevoStock, ajusteStockNotas.trim());
      setAjustandoStockId(null);
    } catch (err: any) {
      notify.error(err.message || 'No se pudo ajustar la existencia.');
    } finally {
      setAjusteStockGuardando(false);
    }
  };

  const handleCargarServiciosDefecto = async () => {
    setCargandoServiciosDefecto(true);
    setMensajeServiciosDefecto('');
    try {
      const agregados = await onCargarServiciosDefecto(currentCompany.id);
      setMensajeServiciosDefecto(
        agregados.length > 0
          ? `Se agregaron ${agregados.length} servicio(s) por defecto.`
          : 'Esta empresa ya tiene todos los servicios por defecto de su colegio profesional.'
      );
    } catch (err: any) {
      setMensajeServiciosDefecto(err.message || 'No se pudieron cargar los servicios por defecto.');
    } finally {
      setCargandoServiciosDefecto(false);
    }
  };

  const diasLabel: Record<keyof HorarioAtencion, string> = {
    lunes: 'Lunes', martes: 'Martes', miercoles: 'Miércoles', jueves: 'Jueves',
    viernes: 'Viernes', sabado: 'Sábado', domingo: 'Domingo'
  };

  // --- Horario de citas a domicilio (tramos fraccionados por día) ---
  const DIAS_ORDEN = Object.keys(diasLabel) as DiaSemana[];

  const handleToggleDomicilio = (activo: boolean) => {
    setDomicilioActivo(activo);
    // Al activarlo por primera vez se precarga con el horario de atención.
    if (activo && DIAS_ORDEN.every(d => horarioDom[d].length === 0)) setHorarioDom(tramosDesdeHorarioAtencion(horario));
  };

  const handleCopiarHorarioAtencion = () => setHorarioDom(tramosDesdeHorarioAtencion(horario));

  const handleAgregarTramo = (dia: DiaSemana) => {
    setHorarioDom(prev => prev[dia].length >= MAX_TRAMOS_DOMICILIO
      ? prev
      : { ...prev, [dia]: [...prev[dia], { abre: '08:00', cierra: '12:00' }] });
  };

  const handleQuitarTramo = (dia: DiaSemana, indice: number) => {
    setHorarioDom(prev => ({ ...prev, [dia]: prev[dia].filter((_, i) => i !== indice) }));
  };

  const handleCambiarTramo = (dia: DiaSemana, indice: number, campo: 'abre' | 'cierra', valor: string) => {
    setHorarioDom(prev => ({ ...prev, [dia]: prev[dia].map((t, i) => i === indice ? { ...t, [campo]: valor } : t) }));
  };

  const erroresDomicilio = domicilioActivo ? validarHorarioDomicilio(horarioDom) : {};
  const hayErroresDomicilio = Object.keys(erroresDomicilio).length > 0;

  const handleGuardarHorario = () => {
    if (hayErroresDomicilio) return;
    const hayTramos = DIAS_ORDEN.some(d => horarioDom[d].length > 0);
    onUpdateCompany({
      ...currentCompany,
      horarioAtencion: horario,
      // Apagado (o sin ningún tramo) = null: se usa el horario de atención.
      horarioDomicilio: domicilioActivo && hayTramos ? horarioDom : null
    });
    setHorarioGuardado(true);
    setTimeout(() => setHorarioGuardado(false), 2500);
  };

  const handleCambiarDia = (dia: keyof HorarioAtencion, campo: 'abre' | 'cierra', valor: string) => {
    setHorario(prev => ({ ...prev, [dia]: { ...prev[dia], [campo]: valor || null } }));
  };

  const handleToggleCerrado = (dia: keyof HorarioAtencion, cerrado: boolean) => {
    setHorario(prev => ({ ...prev, [dia]: cerrado ? { abre: null, cierra: null } : { abre: '08:00', cierra: '18:00' } }));
  };

  // --- Índice de secciones (solo navegación) ---
  const esAdmin = currentUser.rol === 'Administrador';
  // Porcentajes y plantillas de dieta son de nutrición: no aplican a clínicas solo de
  // Fisioterapia, Spa o Legal (mismo criterio que muestraNutricion en App.tsx).
  const muestraDietas = (currentCompany.perfilCompania || 'Ambas') === 'Nutrición' || (currentCompany.perfilCompania || 'Ambas') === 'Ambas';
  const enVista = !isEditing && !isAdding;
  // Fidelidad: todos los perfiles de clínica, menos Contador. Las rutas del servidor usan la empresa de la sesión,
  // así que solo se muestra al ver la empresa propia (no al administrar otra desde la plataforma).
  const muestraFidelidad = currentUser.rol !== 'Contador' && !esCompaniaPlataforma && currentCompany.id === currentUser.idCompania;

  const seccionesNav: Array<{ id: SeccionId; label: string }> = enVista
    ? [
        { id: 'empresa', label: 'Empresa' },
        { id: 'marca', label: 'Marca' },
        ...(esAdmin ? [
          { id: 'horarios' as SeccionId, label: 'Horarios' },
          { id: 'servicios' as SeccionId, label: 'Servicios' },
          { id: 'usuarios' as SeccionId, label: 'Usuarios' },
          { id: 'roles' as SeccionId, label: 'Roles y accesos' }
        ] : []),
        { id: 'smtp', label: 'Correo SMTP' },
        { id: 'correo-entrante', label: 'Correo entrante' },
        { id: 'hacienda', label: 'Hacienda' },
        { id: 'reservas', label: 'Reservas en línea' },
        ...(esAdmin && muestraDietas ? [{ id: 'dietas' as SeccionId, label: 'Dietas' }] : []),
        ...(muestraFidelidad ? [{ id: 'fidelidad' as SeccionId, label: 'Fidelidad' }] : [])
      ]
    : [
        { id: 'empresa', label: 'Empresa' },
        { id: 'marca', label: 'Marca' },
        { id: 'reservas', label: 'Reservas en línea' }
      ];

  // --- Secciones plegables ---
  const cambiarSeccionAbierta = (id: SeccionId, abierta: boolean) => {
    const siguientes = abierta
      ? (seccionesAbiertas.includes(id) ? seccionesAbiertas : [...seccionesAbiertas, id])
      : seccionesAbiertas.filter(s => s !== id);
    setSeccionesAbiertas(siguientes);
    try {
      localStorage.setItem(claveSeccionesAbiertas(selectedCompanyId), JSON.stringify(siguientes));
    } catch {
      // Sin almacenamiento (modo privado lleno, etc.): solo no se recuerda tras recargar.
    }
  };

  // Secciones que no se pueden plegar: edición en curso, cambios sin guardar o un error a la vista.
  const smtpGuardado = smtpConfigs.find(s => s.idCompania === selectedCompanyId);
  const smtpSinGuardar = smtpPassword.trim() !== '' || (smtpGuardado
    ? smtpProveedor !== smtpGuardado.proveedor || smtpHost !== smtpGuardado.smtpHost || String(smtpPort) !== String(smtpGuardado.smtpPort)
      || smtpSeguridad !== smtpGuardado.smtpSeguridad || smtpUsuario !== smtpGuardado.smtpUsuario
      || smtpRemitenteNombre !== smtpGuardado.remitenteNombre || smtpRemitenteCorreo !== smtpGuardado.remitenteCorreo
      || String(smtpRecordatorioHoras) !== String(smtpGuardado.recordatorioHorasAntes) || smtpActivo !== !!smtpGuardado.activo
    : smtpHost !== '' || smtpUsuario !== '' || smtpRemitenteNombre !== '' || smtpRemitenteCorreo !== '' || smtpActivo);
  const horarioDomEfectivo = domicilioActivo && DIAS_ORDEN.some(d => horarioDom[d].length > 0) ? horarioDom : horarioDomicilioVacio();
  const horariosSinGuardar = !mismoHorarioAtencion(horario, currentCompany.horarioAtencion || DEFAULT_HORARIO_ATENCION)
    || !mismoHorarioDomicilio(horarioDomEfectivo, horarioDomicilioDesdeEmpresa(currentCompany.horarioDomicilio));
  const haciendaSinGuardar = haciendaPasswordAtv.trim() !== '' || haciendaCertificadoBase64 !== '' || haciendaCertificadoPin.trim() !== ''
    || CAMPOS_CONSECUTIVO.some(({ campo }) => haciendaCorreccion[campo].trim() !== '')
    || (haciendaGuardada !== null && (haciendaAmbiente !== haciendaGuardada.ambiente || haciendaUsuarioAtv.trim() !== haciendaGuardada.usuarioAtv));
  const seccionBloqueada: Partial<Record<SeccionId, boolean>> = {
    horarios: hayErroresDomicilio || horariosSinGuardar,
    servicios: isServicioFormOpen || ajustandoStockId !== null,
    usuarios: isAddingUser,
    roles: rolesEditando,
    smtp: smtpSinGuardar,
    hacienda: haciendaSinGuardar || haciendaGuardando || haciendaMensaje?.tipo === 'error',
    dietas: nuevoPorcentaje.trim() !== ''
  };

  // La empresa de plataforma ve la sección como cualquier otra, pero el servidor le rechaza emitir.
  const avisoPlataformaSinComprobantes = esCompaniaPlataforma ? (
    <p className="p-3 rounded-control bg-info-soft border border-info/20 text-info text-sm flex items-start gap-2" role="note">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <span className="min-w-0">Esta es la empresa de plataforma: es para administración SaaS y demostración, y no emite comprobantes electrónicos ante Hacienda.</span>
    </p>
  ) : null;

  const avisarSeccionBloqueada = () => {
    notify.warning('Guarde o cancele los cambios de esta sección antes de cerrarla.');
  };

  /** Props comunes de una sección plegable de la vista de lectura. */
  const plegable = (id: SeccionId) => ({
    id: `${SECCION_PREFIJO}${id}-plegable`,
    open: seccionesAbiertas.includes(id),
    onOpenChange: (abierta: boolean) => cambiarSeccionAbierta(id, abierta),
    locked: !!seccionBloqueada[id],
    onLockedToggle: avisarSeccionBloqueada
  });

  // El índice abre la sección (si estaba cerrada) y la lleva a la vista.
  const irASeccion = (id: SeccionId) => {
    setSeccionActiva(id);
    if (enVista && !seccionesAbiertas.includes(id)) cambiarSeccionAbierta(id, true);
    requestAnimationFrame(() => {
      const el = document.getElementById(`${SECCION_PREFIJO}${id}`);
      if (!el) return;
      const sinMovimiento = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: sinMovimiento ? 'auto' : 'smooth', block: 'start' });
    });
  };

  // Entrada dirigida a una sección (desde «Primeros pasos»): se abre, queda arriba y recibe el foco.
  // Las secciones cambian de alto al abrirse y al cargar datos, así que se realinea (sin animación) con un
  // ResizeObserver hasta ~1,5 s o hasta que la persona haga scroll por su cuenta.
  const guiandoScroll = useRef(false);
  useEffect(() => {
    if (!seccionInicial) return;
    const id = seccionInicial;
    let observer: ResizeObserver | null = null;
    let fin: ReturnType<typeof setTimeout> | undefined;
    const alinear = () => document.getElementById(`${SECCION_PREFIJO}${id}`)?.scrollIntoView({ behavior: 'auto', block: 'start' });
    const terminar = () => {
      guiandoScroll.current = false;
      observer?.disconnect();
      if (fin) clearTimeout(fin);
      window.removeEventListener('wheel', terminar);
      window.removeEventListener('touchmove', terminar);
      window.removeEventListener('keydown', terminar);
    };
    // Se espera un tick para que el DOM de las secciones ya exista
    const inicio = setTimeout(() => {
      guiandoScroll.current = true;
      setSeccionActiva(id);
      if (enVista && !seccionesAbiertas.includes(id)) cambiarSeccionAbierta(id, true);
      requestAnimationFrame(() => {
        alinear();
        const el = document.getElementById(`${SECCION_PREFIJO}${id}`);
        const encabezado = el?.querySelector<HTMLElement>('h2, h3');
        if (encabezado) {
          encabezado.tabIndex = -1;
          encabezado.focus({ preventScroll: true });
        }
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(alinear);
          observer.observe(document.body);
        }
        window.addEventListener('wheel', terminar, { passive: true });
        window.addEventListener('touchmove', terminar, { passive: true });
        window.addEventListener('keydown', terminar);
        fin = setTimeout(terminar, 1500);
      });
    }, 50);
    return () => { clearTimeout(inicio); terminar(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seccionInicial]);

  // Resalta en el índice la sección que está a la vista mientras se hace scroll.
  const claveNav = seccionesNav.map(s => s.id).join(',');
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const elementos = claveNav
      .split(',')
      .map(id => document.getElementById(`${SECCION_PREFIJO}${id}`))
      .filter((el): el is HTMLElement => el !== null);
    if (elementos.length === 0) return;
    // El observer solo informa las secciones que cambian: se recuerda la visibilidad de todas y se elige
    // la primera visible según el orden del índice.
    const visibles = new Map<string, boolean>();
    const observer = new IntersectionObserver(entries => {
      entries.forEach(e => visibles.set(e.target.id, e.isIntersecting));
      const primera = elementos.find(el => visibles.get(el.id));
      if (primera && !guiandoScroll.current) setSeccionActiva(primera.id.slice(SECCION_PREFIJO.length) as SeccionId);
    }, { rootMargin: '-10% 0px -70% 0px' });
    elementos.forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [claveNav, selectedCompanyId]);

  const renderDato = (etiqueta: string, valor: React.ReactNode) => (
    <div className="min-w-0">
      <dt className="text-xs text-fg-muted">{etiqueta}</dt>
      <dd className="text-sm font-medium text-fg break-words">{valor}</dd>
    </div>
  );

  // Selector de color de marca: el valor elegido se sigue mostrando en el propio selector.
  const renderColor = (idCampo: string, etiqueta: string, valor: string, onCambio: (v: string) => void) => (
    <div className="min-w-0">
      <label htmlFor={idCampo} className="block text-xs font-semibold text-fg mb-1.5">{etiqueta}</label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${etiqueta} (selector de color)`}
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
          className="w-11 h-11 shrink-0 rounded-control cursor-pointer border border-border-strong bg-surface p-1"
        />
        <Input id={idCampo} type="text" value={valor} onChange={(e) => onCambio(e.target.value)} wrapperClassName="flex-1 min-w-0" className="font-mono px-2.5!" />
      </div>
    </div>
  );

  return (
    <div className="max-w-6xl lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8 lg:items-start">
      {/* Índice lateral (escritorio) */}
      <nav aria-label="Secciones de la configuración" className="hidden lg:block lg:sticky lg:top-20">
        <ul className="space-y-0.5">
          {seccionesNav.map(s => {
            const activa = s.id === seccionActiva;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => irASeccion(s.id)}
                  aria-current={activa ? 'true' : undefined}
                  className={cx(
                    'w-full min-h-10 px-3 rounded-control text-left text-sm font-semibold transition-colors',
                    activa ? 'bg-brand-soft text-brand-ink' : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
                  )}
                >
                  {s.label}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="space-y-6 min-w-0">
        {/* Selector de sección (móvil y tablet): fijo bajo el header de la app al hacer scroll.
            El header mide 4rem + zona segura superior; las anclas compensan con scroll-mt. */}
        <div className="lg:hidden sticky top-[calc(4rem+env(safe-area-inset-top,0px))] z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2 bg-bg/85 backdrop-blur-md border-b border-border flex items-center gap-3 print:hidden">
          <label htmlFor="cs-ir-a" className="shrink-0 text-xs font-semibold text-fg-muted">Ir a la sección</label>
          <Select id="cs-ir-a" value={seccionActiva} onChange={(e) => irASeccion(e.target.value as SeccionId)} wrapperClassName="flex-1 min-w-0">
            {seccionesNav.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
        </div>

        {/* Empresa activa */}
        <Card>
          <CardBody className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {currentCompany.logoUrl ? (
                  <img
                    src={currentCompany.logoUrl}
                    alt=""
                    className="w-12 h-12 shrink-0 object-cover rounded-control border border-border"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="w-12 h-12 shrink-0 rounded-control bg-brand-soft text-brand-ink flex items-center justify-center" aria-hidden="true">
                    <Building className="w-6 h-6" />
                  </span>
                )}
                <div className="min-w-0">
                  <h3 className="text-heading font-semibold text-fg tracking-tight truncate">{currentCompany.nombreComercial}</h3>
                  <p className="text-sm text-fg-muted truncate">{t ? 'Empresa activa' : 'Clínica / empresa activa'} · {TIPOS_IDENTIFICACION.find(tipo => tipo.codigo === currentCompany.tipoIdentificacion)?.etiqueta ?? ''} {currentCompany.identificacion}</p>
                </div>
              </div>
              {companies.length > 1 && (
                <Button variant="secondary" size="sm" onClick={openAddForm} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                  Nueva
                </Button>
              )}
            </div>

            {companies.length > 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {companies.map((c) => {
                  const isSelected = c.id === selectedCompanyId;
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => handleSelect(c.id)}
                      aria-pressed={isSelected}
                      className={cx(
                        'min-h-14 p-3 rounded-card border-2 text-left transition-colors flex items-center justify-between gap-3',
                        isSelected ? 'border-brand bg-brand-soft' : 'border-border hover:border-border-strong bg-surface'
                      )}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <img
                          src={c.logoUrl}
                          alt=""
                          className="w-10 h-10 object-cover rounded-control border border-border"
                          referrerPolicy="no-referrer"
                        />
                        <span className="min-w-0">
                          <span className="font-semibold text-sm text-fg block truncate">{c.nombreComercial}</span>
                          <span className="text-xs text-fg-muted block truncate">{c.identificacion}</span>
                        </span>
                      </span>
                      {isSelected && (
                        <span className="w-6 h-6 shrink-0 rounded-full bg-brand-solid text-brand-fg flex items-center justify-center" aria-hidden="true">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>

        {/* ============ VISTA DE LECTURA + SECCIONES ============ */}
        {enVista && (
          <>
            {/* Empresa */}
            <Seccion id="empresa">
              <CollapsibleSection
                {...plegable('empresa')}
                icon={<Building />}
                title="Empresa"
                description={t ? `Datos fiscales y de facturación de su ${t.empresa}.` : 'Datos fiscales y de facturación de la clínica.'}
                actions={
                  <Button variant="outline" size="sm" onClick={() => setIsEditing(true)} icon={<Settings className="w-4 h-4" aria-hidden="true" />}>
                    Editar
                  </Button>
                }
              >
                <CardBody>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                    {renderDato('Razón social', currentCompany.razonSocial)}
                    {renderDato('Correo de facturas', currentCompany.correoEmisor)}
                    {renderDato('IVA por defecto', `${currentCompany.ivaPorDefecto}%`)}
                    {renderDato('Actividad económica', currentCompany.actividadEconomica || 'No configurada')}
                    {renderDato(t ? `Perfil de su ${t.empresa}` : 'Perfil de la clínica', <Badge tone="brand">{currentCompany.perfilCompania || 'Ambas'}</Badge>)}
                    {renderDato('Plazos de crédito', `Clientes ${currentCompany.plazoCreditoClientesDias ?? '—'} días · Proveedores ${currentCompany.plazoCreditoProveedoresDias ?? '—'} días`)}
                  </dl>
                </CardBody>
              </CollapsibleSection>
            </Seccion>

            {/* Marca */}
            <Seccion id="marca">
              <CollapsibleSection
                {...plegable('marca')}
                icon={<Palette />}
                title="Marca"
                description={t ? `Logo y colores que identifican a su ${t.empresa} en la aplicación.` : 'Logo y colores que identifican a la clínica en la aplicación.'}
                actions={
                  <Button variant="outline" size="sm" onClick={() => setIsEditing(true)} icon={<Settings className="w-4 h-4" aria-hidden="true" />}>
                    Editar marca
                  </Button>
                }
              >
                <CardBody>
                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-4">
                    {renderDato('Logo', currentCompany.logoUrl
                      ? <img src={currentCompany.logoUrl} alt={`Logo de ${currentCompany.nombreComercial}`} className="w-14 h-14 rounded-control object-cover border border-border mt-1" referrerPolicy="no-referrer" />
                      : 'Sin logo')}
                    {renderDato('Color primario', (
                      <span className="inline-flex items-center gap-2">
                        <span className="w-6 h-6 rounded-md border border-border-strong inline-block" style={{ backgroundColor: currentCompany.colorPrimario }} aria-hidden="true" />
                        <span className="font-mono text-xs">{currentCompany.colorPrimario}</span>
                      </span>
                    ))}
                    {renderDato('Color del menú lateral', (
                      <span className="inline-flex items-center gap-2">
                        <span className="w-6 h-6 rounded-md border border-border-strong inline-block" style={{ backgroundColor: currentCompany.colorSidebar }} aria-hidden="true" />
                        <span className="font-mono text-xs">{currentCompany.colorSidebar}</span>
                      </span>
                    ))}
                  </dl>
                </CardBody>
              </CollapsibleSection>
            </Seccion>

            {/* Horarios (solo Administrador) */}
            {esAdmin && (
              <Seccion id="horarios">
                <CollapsibleSection
                  {...plegable('horarios')}
                  icon={<Clock />}
                  title="Horarios"
                  description="Atención y citas a domicilio; se usan para las horas disponibles en la página pública de citas."
                >
                  <CardBody className="space-y-8">
                    <div className="space-y-3">
                      <div>
                        <h4 className="text-sm font-semibold text-fg">Horario de atención</h4>
                        <p className="text-xs text-fg-muted">{t ? `Horario general de su ${t.empresa}.` : 'Horario general de la clínica.'}</p>
                      </div>
                      {/* Una lista con divisores (no una tarjeta por día) y las horas en una grilla
                          de 2 columnas flexibles: en el iPhone las horas ya no se cortan ("08:00 a."). */}
                      <div className="divide-y divide-border border border-border rounded-control bg-surface">
                        {(Object.keys(diasLabel) as Array<keyof HorarioAtencion>).map(dia => {
                          const cerrado = horario[dia].abre == null;
                          return (
                            <div key={dia} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                              <span className="flex-1 sm:flex-none sm:w-24 text-sm font-semibold text-fg">{diasLabel[dia]}</span>
                              <label className="inline-flex items-center gap-2 min-h-11 text-sm text-fg-muted sm:order-last">
                                <input type="checkbox" checked={cerrado} onChange={(e) => handleToggleCerrado(dia, e.target.checked)} className={cajaCheck.replace('mt-0.5 ', '')} />
                                Cerrado
                              </label>
                              {!cerrado && (
                                <div className="w-full sm:w-auto grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:grid-cols-[8.5rem_auto_8.5rem] items-center gap-2">
                                  <Input
                                    type="time"
                                    aria-label={`${diasLabel[dia]}: hora de apertura`}
                                    value={horario[dia].abre || ''}
                                    onChange={(e) => handleCambiarDia(dia, 'abre', e.target.value)}
                                    className="px-2.5!"
                                  />
                                  <span className="text-sm text-fg-muted" aria-hidden="true">–</span>
                                  <Input
                                    type="time"
                                    aria-label={`${diasLabel[dia]}: hora de cierre`}
                                    value={horario[dia].cierra || ''}
                                    onChange={(e) => handleCambiarDia(dia, 'cierra', e.target.value)}
                                    className="px-2.5!"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-3 pt-6 border-t border-border">
                      <div>
                        <h4 className="text-sm font-semibold text-fg">Horario de citas a domicilio</h4>
                        <p className="text-xs text-fg-muted">Ej.: 08:00–12:00 y 14:00–18:00. Se usa para las horas disponibles de citas a domicilio en la página pública.</p>
                      </div>

                      <label className={filaCheck}>
                        <input type="checkbox" checked={domicilioActivo} onChange={(e) => handleToggleDomicilio(e.target.checked)} className={cajaCheck} />
                        <span className="font-semibold">Usar un horario distinto para citas a domicilio</span>
                      </label>

                      {domicilioActivo && (
                        <>
                          <div>
                            <Button variant="outline" size="sm" onClick={handleCopiarHorarioAtencion}>
                              Copiar horario de atención
                            </Button>
                          </div>

                          <div className="divide-y divide-border border border-border rounded-control bg-surface">
                            {DIAS_ORDEN.map(dia => {
                              const tramos = horarioDom[dia];
                              const error = erroresDomicilio[dia];
                              return (
                                <div
                                  key={dia}
                                  className={cx('px-3 py-2.5 space-y-2', error && 'bg-danger-soft/40')}
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
                                    <span className="sm:w-24 sm:pt-2.5 text-sm font-semibold text-fg">{diasLabel[dia]}</span>
                                    <div className="flex-1 space-y-2">
                                      {tramos.length === 0 && <p className="sm:pt-2.5 text-sm text-fg-muted">Sin atención a domicilio</p>}
                                      {tramos.map((t, i) => (
                                        <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] sm:grid-cols-[8.5rem_auto_8.5rem_auto] items-center gap-2">
                                          <Input
                                            type="time"
                                            value={t.abre}
                                            aria-label={`${diasLabel[dia]} tramo ${i + 1}: abre`}
                                            onChange={(e) => handleCambiarTramo(dia, i, 'abre', e.target.value)}
                                            className="px-2.5!"
                                          />
                                          <span className="text-sm text-fg-muted" aria-hidden="true">–</span>
                                          <Input
                                            type="time"
                                            value={t.cierra}
                                            aria-label={`${diasLabel[dia]} tramo ${i + 1}: cierra`}
                                            onChange={(e) => handleCambiarTramo(dia, i, 'cierra', e.target.value)}
                                            className="px-2.5!"
                                          />
                                          <IconButton
                                            label={`Quitar tramo ${i + 1} de ${diasLabel[dia]}`}
                                            icon={<X className="w-4 h-4" aria-hidden="true" />}
                                            onClick={() => handleQuitarTramo(dia, i)}
                                            className="hover:text-danger! hover:bg-danger-soft!"
                                          />
                                        </div>
                                      ))}
                                      {tramos.length < MAX_TRAMOS_DOMICILIO && (
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          className="text-brand-ink!"
                                          onClick={() => handleAgregarTramo(dia)}
                                          icon={<Plus className="w-4 h-4" aria-hidden="true" />}
                                        >
                                          Agregar tramo
                                        </Button>
                                      )}
                                    </div>
                                  </div>
                                  {error && <p className="text-sm text-danger font-semibold" role="alert">{error}</p>}
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  </CardBody>
                  <CardFooter>
                    {horarioGuardado && (
                      <span className="mr-auto text-sm text-success font-semibold flex items-center gap-1" role="status">
                        <Check className="w-4 h-4" aria-hidden="true" /> Horario guardado
                      </span>
                    )}
                    {hayErroresDomicilio && <span className="mr-auto text-sm text-danger font-semibold">Corrija los tramos marcados para guardar.</span>}
                    <Button onClick={handleGuardarHorario} disabled={hayErroresDomicilio}>
                      Guardar horarios
                    </Button>
                  </CardFooter>
                </CollapsibleSection>
              </Seccion>
            )}

            {/* Servicios (solo Administrador) */}
            {esAdmin && (
              <Seccion id="servicios">
                <CollapsibleSection
                  {...plegable('servicios')}
                  icon={<Receipt />}
                  title="Servicios y tarifas"
                  description={`Precio e IVA por servicio prestado. Si dejas el IVA en blanco, se usa el ${currentCompany.ivaPorDefecto}% por defecto de la empresa.`}
                  actions={!isServicioFormOpen ? (
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 w-full [&>*]:w-full sm:[&>*]:w-auto">
                        {currentCompany.perfilCompania !== 'Spa' && currentCompany.perfilCompania !== 'Legal' && (
                          <Button variant="outline" size="sm" onClick={handleCargarServiciosDefecto} loading={cargandoServiciosDefecto}>
                            {cargandoServiciosDefecto ? 'Cargando...' : 'Cargar servicios por defecto'}
                          </Button>
                        )}
                        <Button size="sm" onClick={openNewServicioForm} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                          Nuevo servicio o artículo
                        </Button>
                      </div>
                    ) : undefined}
                >
                  <CardBody className="space-y-5">
                    {mensajeServiciosDefecto && (
                      <p className="text-sm text-fg-muted bg-surface-muted rounded-control px-3 py-2" role="status">{mensajeServiciosDefecto}</p>
                    )}

                    {isServicioFormOpen && (
                      <form onSubmit={handleSubmitServicio} className="-mx-4 sm:mx-0 px-4 py-5 sm:p-5 bg-surface-muted/50 border-y sm:border border-border sm:rounded-card space-y-5">
                        <SegmentedControl
                          ariaLabel="Tipo"
                          value={servicioTipo}
                          onChange={(v: 'SERVICIO' | 'ARTICULO') => {
                            // La unidad acompaña al tipo: se recalcula desde el catálogo (unidadEfectiva).
                            setServicioTipo(v);
                            if (v === 'ARTICULO') setServicioPrecioVariable(false); // el precio variable solo aplica a servicios
                            setServicioUnidadMedida('');
                          }}
                          options={[
                            { value: 'SERVICIO', label: 'Servicio (sesión/cita)' },
                            { value: 'ARTICULO', label: 'Artículo (con existencias)' }
                          ]}
                        />

                        {/* 2 columnas también en el iPhone: precios, IVA y duración caben lado a lado. */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                          <Field label={`Nombre ${servicioTipo === 'ARTICULO' ? 'del artículo' : 'del servicio'}`} required className="col-span-2 lg:col-span-4">
                            <Input
                              type="text"
                              value={servicioNombre}
                              onChange={(e) => setServicioNombre(e.target.value)}
                              placeholder={servicioTipo === 'ARTICULO' ? 'ej: Crema Post-Sesión 250ml' : 'ej: Sesión de Sauna'}
                            />
                          </Field>
                          {servicioTipo === 'SERVICIO' && (
                            <label className="col-span-2 lg:col-span-4 flex items-center gap-2 text-sm text-fg min-h-11 cursor-pointer">
                              <input type="checkbox" className="w-4 h-4" checked={servicioPrecioVariable} onChange={(e) => setServicioPrecioVariable(e.target.checked)} />
                              Precio variable (se digita al facturar, sin IVA; el sistema suma el IVA)
                            </label>
                          )}
                          {servicioTipo === 'SERVICIO' && servicioPrecioVariable ? (
                            <p className="col-span-2 text-sm text-fg-muted self-center">Se digita al facturar</p>
                          ) : (
                            <>
                              <Field label="Precio sin IVA (₡)" required>
                                <Input type="number" min="0" step="any" inputMode="decimal" value={servicioPrecio} onChange={(e) => handlePrecioBaseChange(e.target.value)} />
                              </Field>
                              <Field label="Precio con IVA (₡)" hint="Precio final al cliente">
                                <Input type="number" min="0" step="any" inputMode="decimal" value={servicioPrecioConIva} onChange={(e) => handlePrecioConIvaChange(e.target.value)} />
                              </Field>
                            </>
                          )}
                          <Field label="% IVA" hint="Vacío = el de la empresa">
                            <Input type="number" min="0" max="100" step="0.01" inputMode="decimal" value={servicioIva} onChange={(e) => handleServicioIvaChange(e.target.value)} placeholder={`${currentCompany.ivaPorDefecto}%`} />
                          </Field>
                          {servicioTipo === 'SERVICIO' && (
                            <Field label="Duración (min)" required>
                              <Input type="number" min="1" step="1" inputMode="numeric" value={servicioDuracion} onChange={(e) => setServicioDuracion(e.target.value)} />
                            </Field>
                          )}
                        </div>

                        {servicioTipo === 'SERVICIO' && (
                          <div>
                            <span id="companyset-modalidad-label" className="block text-xs font-semibold text-fg mb-1.5">Disponible en</span>
                            <SegmentedControl
                              ariaLabelledBy="companyset-modalidad-label"
                              value={servicioModalidad}
                              onChange={(v: 'CONSULTORIO' | 'DOMICILIO' | 'AMBOS') => setServicioModalidad(v)}
                              options={[
                                { value: 'CONSULTORIO', label: Lugar },
                                { value: 'DOMICILIO', label: 'A domicilio' },
                                { value: 'AMBOS', label: 'Ambos' }
                              ]}
                            />
                          </div>
                        )}

                        {servicioTipo === 'SERVICIO' && variasEspecialidades && (
                          <Field label="Especialidad" hint="Los servicios de una especialidad solo se ofrecen al agendar esa especialidad.">
                            <Select value={servicioEspecialidad} onChange={(e) => setServicioEspecialidad(e.target.value)}>
                              <option value="">Todas las especialidades</option>
                              {especialidadesClinica.map(esp => <option key={esp} value={esp}>{esp}</option>)}
                            </Select>
                          </Field>
                        )}

                        {servicioTipo === 'ARTICULO' && (
                          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 pt-5 border-t border-border">
                            <Field
                              label={servicioEditId != null ? 'Existencia actual' : 'Existencia inicial'}
                              hint={servicioEditId != null ? 'Use "Ajustar Stock" en la lista para cambiarla.' : undefined}
                            >
                              <Input type="number" min="0" step="1" inputMode="numeric" value={servicioStock} onChange={(e) => setServicioStock(e.target.value)} disabled={servicioEditId != null} />
                            </Field>
                            <Field label="Stock mínimo">
                              <Input type="number" min="0" step="1" inputMode="numeric" value={servicioStockMinimo} onChange={(e) => setServicioStockMinimo(e.target.value)} placeholder="Alerta de faltante" />
                            </Field>
                            <Field label="Costo unitario (₡)">
                              <Input type="number" min="0" step="0.01" inputMode="decimal" value={servicioCostoUnitario} onChange={(e) => setServicioCostoUnitario(e.target.value)} />
                            </Field>
                            <Field label="Código de barras">
                              <Input type="text" value={servicioCodigoBarras} onChange={(e) => setServicioCodigoBarras(e.target.value)} />
                            </Field>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 pt-5 border-t border-border">
                          <Field
                            label="Código CABYS"
                            required
                            hint={
                              (servicioCabys && !cabysCompleto) || buscandoCabys || cabysCompleto ? (
                                <>
                                  {servicioCabys && !cabysCompleto && (
                                    <span className="block text-warning font-medium">El código CABYS debe tener exactamente 13 dígitos.</span>
                                  )}
                                  {buscandoCabys && <span className="block">Buscando...</span>}
                                  {cabysCompleto && verificacionCabys?.codigo !== cabysCompleto && (
                                    <span className="block">Verificando con Hacienda...</span>
                                  )}
                                  {cabysCompleto && verificacionCabys?.codigo === cabysCompleto && verificacionCabys.estado === 'EXISTE' && (
                                    <span className="block text-success font-medium">✓ {verificacionCabys.descripcion || 'Existe en el catálogo de Hacienda'}</span>
                                  )}
                                  {cabysInexistente && (
                                    <span className="block text-danger font-medium">✗ No existe en el catálogo de Hacienda</span>
                                  )}
                                  {cabysCompleto && verificacionCabys?.codigo === cabysCompleto && verificacionCabys.estado === 'SIN_RESPUESTA' && (
                                    <span className="block text-warning font-medium">No se pudo verificar ahora</span>
                                  )}
                                </>
                              ) : 'Obligatorio para facturar: 13 dígitos, o busque por nombre.'
                            }
                          >
                            {(p) => (
                              <div className="relative">
                                <Input
                                  {...p}
                                  type="text"
                                  value={servicioCabys}
                                  onChange={(e) => { setServicioCabys(e.target.value); buscarCabys(e.target.value); }}
                                  placeholder="Código o nombre del servicio"
                                />
                                {!buscandoCabys && !cabysCompleto && cabysSinResultados !== '' && cabysSinResultados === servicioCabys.trim() && cabysResultados.length === 0 && (
                                  <p role="status" className="mt-1.5 text-xs text-fg-muted">Sin resultados para “{cabysSinResultados}”. Pruebe con otra palabra.</p>
                                )}
                                {!buscandoCabys && !cabysCompleto && cabysError && (
                                  <p role="status" className="mt-1.5 text-xs text-warning">No se pudo consultar el catálogo de Hacienda en este momento. Puede escribir el código de 13 dígitos o elegir uno sugerido.</p>
                                )}
                                {!cabysCompleto && cabysResultados.length === 0 && (
                                  <div className="mt-2">
                                    <CabysSugeridosServicio seleccionado={servicioCabys.trim()} onSelect={(codigo) => { setServicioCabys(codigo); setCabysError(false); setCabysSinResultados(''); }} />
                                  </div>
                                )}
                                {cabysResultados.length > 0 && (
                                  <div className="absolute z-20 mt-1 w-full max-h-[min(18rem,50vh)] overflow-y-auto overscroll-contain bg-surface border border-border rounded-control shadow-lg">
                                    {cabysResultados.map((r: any) => (
                                      <button
                                        type="button"
                                        key={r.codigo}
                                        onClick={() => { setServicioCabys(r.codigo); setCabysResultados([]); }}
                                        className="w-full min-h-12 text-left px-3.5 py-2.5 text-sm hover:bg-surface-muted border-b border-border last:border-b-0"
                                      >
                                        <span className="flex items-center gap-2 mb-0.5">
                                          <span className="font-mono text-xs text-fg-muted">{r.codigo}</span>
                                          {r.impuesto != null && <Badge tone="neutral">IVA {r.impuesto}%</Badge>}
                                        </span>
                                        <span className="block text-fg break-words">{r.descripcion}</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </Field>
                          <Field label="Unidad de medida (Hacienda)">
                            <Select
                              value={unidadEfectiva}
                              onChange={(e) => setServicioUnidadMedida(e.target.value)}
                            >
                              {unidadesDisponibles.map(u => (
                                <option key={u.codigo} value={u.codigo}>{u.descripcion}</option>
                              ))}
                            </Select>
                          </Field>
                        </div>

                        {/* En móvil las acciones quedan fijas abajo (sobre la barra de inicio de iOS)
                            para no tener que bajar hasta el final del formulario. */}
                        <div className="sticky sm:static bottom-0 z-10 -mx-4 sm:mx-0 px-4 sm:px-0 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pb-0 bg-surface-muted/95 sm:bg-transparent backdrop-blur-sm sm:backdrop-blur-none border-t border-border sm:border-0 flex gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
                          <Button variant="outline" onClick={() => setIsServicioFormOpen(false)}>
                            Cancelar
                          </Button>
                          <Button type="submit" disabled={cabysInexistente}>
                            {servicioEditId != null ? 'Guardar cambios' : 'Guardar servicio'}
                          </Button>
                        </div>
                      </form>
                    )}

                    {companyServicios.length === 0 && !isServicioFormOpen && (
                      <EmptyState
                        icon={<Receipt />}
                        title="Todavía no has registrado ningún servicio"
                        description="Agrega los servicios o artículos que facturas para poder usarlos en citas y facturas."
                        className="py-8"
                      />
                    )}

                    {companyServicios.length > 0 && (
                      <ul className="divide-y divide-border border border-border rounded-card overflow-hidden">
                        {companyServicios.map(s => {
                          const esArticulo = s.tipo === 'ARTICULO';
                          const faltante = esArticulo && s.stockMinimo != null && (s.stock || 0) <= s.stockMinimo;
                          return (
                            <li key={s.id} className="p-4 bg-surface">
                              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                                <div className="min-w-0 space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-fg">{s.nombre}</span>
                                    <Badge tone={esArticulo ? 'info' : 'neutral'}>{esArticulo ? 'Artículo' : 'Servicio'}</Badge>
                                    <Badge tone={s.activo ? 'success' : 'neutral'}>{s.activo ? 'Activo' : 'Inactivo'}</Badge>
                                    {s.precioVariable && <Badge tone="info">Precio variable</Badge>}
                                  </div>
                                  {s.precioVariable ? (
                                    <p className="text-sm text-fg-muted">
                                      <span className="font-semibold text-fg">Se digita al facturar (sin IVA)</span>
                                      {` · ${s.duracionMinutos} min · IVA ${ivaEfectivo(s, currentCompany.ivaPorDefecto)}%${s.porcentajeIva == null ? ' (por defecto)' : ''}`}
                                    </p>
                                  ) : (
                                    <>
                                      <p className="text-sm text-fg-muted">
                                        <span className="font-semibold text-fg">{formatearColones(precioConIva(s.precio, ivaEfectivo(s, currentCompany.ivaPorDefecto)))}</span>
                                        {esArticulo ? ` · Existencia: ${s.stock ?? 0}` : ` · ${s.duracionMinutos} min`}
                                      </p>
                                      <p className="text-xs text-fg-muted">
                                        sin IVA {formatearColones(Number(s.precio))} · IVA {ivaEfectivo(s, currentCompany.ivaPorDefecto)}%{s.porcentajeIva == null ? ' (por defecto)' : ''}
                                      </p>
                                    </>
                                  )}
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {!esArticulo && s.modalidad && s.modalidad !== 'AMBOS' ? (
                                      <Badge tone="info">{s.modalidad === 'DOMICILIO' ? 'A domicilio' : Lugar}</Badge>
                                    ) : !esArticulo && (
                                      <Badge tone="neutral">{Lugar} y domicilio</Badge>
                                    )}
                                    {!esArticulo && variasEspecialidades && (
                                      <Badge tone={s.especialidad ? 'brand' : 'neutral'}>{s.especialidad || 'Todas las especialidades'}</Badge>
                                    )}
                                    {!s.codigoCabys && (
                                      <Badge tone="warning">Sin código CABYS — no se puede facturar</Badge>
                                    )}
                                    {faltante && (
                                      <Badge tone="danger">Faltante (mín: {s.stockMinimo})</Badge>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {esArticulo && (
                                    <Button variant="ghost" size="sm" className="text-brand-ink!" onClick={() => openAjustarStock(s)}>
                                      Ajustar stock
                                    </Button>
                                  )}
                                  <IconButton label="Editar" icon={<Edit className="w-4 h-4" aria-hidden="true" />} onClick={() => openEditServicioForm(s)} />
                                  <IconButton
                                    label={s.activo ? 'Desactivar' : 'Activar'}
                                    icon={<Power className="w-4 h-4" aria-hidden="true" />}
                                    onClick={() => handleToggleServicioActivo(s)}
                                  />
                                </div>
                              </div>
                              {ajustandoStockId === s.id && (
                                <form onSubmit={handleGuardarAjusteStock} className="mt-4 pt-4 border-t border-border grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                                  <Field label="Nueva existencia">
                                    <Input type="number" min="0" step="1" inputMode="numeric" value={ajusteStockValor} onChange={(e) => setAjusteStockValor(e.target.value)} />
                                  </Field>
                                  <Field label="Motivo (opcional)" className="sm:col-span-2">
                                    <Input type="text" value={ajusteStockNotas} onChange={(e) => setAjusteStockNotas(e.target.value)} placeholder="ej: Conteo físico, merma, compra" />
                                  </Field>
                                  <div className="flex gap-2">
                                    <Button variant="ghost" onClick={() => setAjustandoStockId(null)}>
                                      Cancelar
                                    </Button>
                                    <Button type="submit" loading={ajusteStockGuardando}>
                                      {ajusteStockGuardando ? 'Guardando…' : 'Guardar'}
                                    </Button>
                                  </div>
                                </form>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </CardBody>
                </CollapsibleSection>
              </Seccion>
            )}

            {/* Usuarios (solo Administrador) */}
            {esAdmin && (
              <Seccion id="usuarios">
                <CollapsibleSection
                  {...plegable('usuarios')}
                  icon={<UsersIcon />}
                  title="Usuarios y colaboradores"
                  description={`${activeUserCount} de ${currentCompany.maxUsuarios} usuarios activos permitidos por tu plan.`}
                  actions={!isAddingUser ? (
                    <Button size="sm" onClick={() => setIsAddingUser(true)} disabled={userLimitReached} icon={<UserPlus className="w-4 h-4" aria-hidden="true" />}>
                      Nuevo colaborador
                    </Button>
                  ) : undefined}
                >
                  <CardBody className="space-y-5">
                    {userLimitReached && !isAddingUser && (
                      <div className="p-3 rounded-control bg-warning-soft border border-warning/25 text-warning text-sm flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>Alcanzaste el límite de {currentCompany.maxUsuarios} usuarios de tu plan. Contacta al administrador de la plataforma para ampliarlo.</span>
                      </div>
                    )}

                    {isAddingUser && (
                      // En móvil el formulario ocupa el ancho de la tarjeta con divisores (sin tarjeta dentro de tarjeta).
                      <form onSubmit={handleCreateUser} className="-mx-4 sm:mx-0 px-4 py-5 sm:p-5 bg-surface-muted/50 border-y sm:border border-border sm:rounded-card space-y-5">
                        {/* Nombre y correo son largos (ancho completo); usuario y contraseña caben lado a lado. */}
                        <div className="grid grid-cols-2 gap-3 sm:gap-4">
                          <Field label="Nombre completo" required className="col-span-2 sm:col-span-1">
                            <Input type="text" autoComplete="off" value={newUserNombre} onChange={(e) => setNewUserNombre(e.target.value)} />
                          </Field>
                          <Field label="Correo" required className="col-span-2 sm:col-span-1">
                            <Input type="email" inputMode="email" autoComplete="off" value={newUserCorreo} onChange={(e) => setNewUserCorreo(e.target.value)} />
                          </Field>
                          <Field label="Usuario" required>
                            <Input type="text" autoComplete="off" autoCapitalize="none" value={newUserUsuario} onChange={(e) => setNewUserUsuario(e.target.value)} />
                          </Field>
                          <Field label="Contraseña" required>
                            <Input type="password" autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={newUserContrasena} onChange={(e) => setNewUserContrasena(e.target.value)} />
                          </Field>
                        </div>
                        <Field
                          label="Rol"
                          required
                          hint={rolDeClave(newUserRolClave)?.rolBase === 'Contador' ? 'Solo lectura en facturación, CxP y reportes fiscales; sin acceso a expedientes ni citas.' : undefined}
                        >
                          <Select value={newUserRolClave} onChange={(e) => setNewUserRolClave(e.target.value)}>
                            {opcionesRol.map(r => (
                              <option key={claveRol(r)} value={claveRol(r)}>{r.esSistema ? r.nombre : `${r.nombre} (base ${r.rolBase})`}</option>
                            ))}
                          </Select>
                        </Field>
                        {variasEspecialidades && rolDeClave(newUserRolClave)?.rolBase !== 'Contador' && (
                          <Field label="Especialidad">
                            <Select value={newUserEspecialidad} onChange={(e) => setNewUserEspecialidad(e.target.value)}>
                              <option value="">Todas las especialidades</option>
                              {especialidadesClinica.map(esp => <option key={esp} value={esp}>{esp}</option>)}
                            </Select>
                          </Field>
                        )}
                        {/* Acciones fijas abajo en móvil (sobre la barra de inicio de iOS), como el formulario de servicio. */}
                        <div className="sticky sm:static bottom-0 z-10 -mx-4 sm:mx-0 px-4 sm:px-0 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pb-0 bg-surface-muted/95 sm:bg-transparent backdrop-blur-sm sm:backdrop-blur-none border-t border-border sm:border-0 flex gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
                          <Button variant="outline" onClick={() => setIsAddingUser(false)}>
                            Cancelar
                          </Button>
                          <Button type="submit" disabled={userLimitReached}>
                            {textoAdaptable('Guardar', 'Guardar colaborador')}
                          </Button>
                        </div>
                      </form>
                    )}

                    <ul className="divide-y divide-border border border-border rounded-card overflow-hidden">
                      {companyUsers.map(u => editUserId === u.id ? (
                        <li key={u.id} className="px-3 py-3 sm:px-4 bg-surface-muted/50">
                          <form onSubmit={(e) => handleEditUser(e, u)} className="space-y-4">
                            <div className="grid grid-cols-2 gap-3 sm:gap-4">
                              <Field label="Nombre completo" required className="col-span-2 sm:col-span-1">
                                <Input type="text" autoComplete="off" maxLength={150} value={editUserNombre} onChange={(e) => setEditUserNombre(e.target.value)} />
                              </Field>
                              <Field label="Correo" required className="col-span-2 sm:col-span-1">
                                <Input type="email" inputMode="email" autoComplete="off" value={editUserCorreo} onChange={(e) => setEditUserCorreo(e.target.value)} />
                              </Field>
                            </div>
                            <Field
                              label="Rol"
                              hint={u.id === currentUser.id ? 'Es tu propio usuario: si te quitas el rol de Administrador, dejarás de ver esta configuración.' : undefined}
                            >
                              <Select value={editUserRolClave} onChange={(e) => setEditUserRolClave(e.target.value)} disabled={guardandoEditUser}>
                                {/* Si el rol actual no está en la lista (p. ej. sin cargar), se conserva como opción. */}
                                {!rolDeClave(editUserRolClave) && <option value={editUserRolClave}>{nombreRolDeUsuario(u)}</option>}
                                {opcionesRol.map(r => (
                                  <option key={claveRol(r)} value={claveRol(r)}>{r.esSistema ? r.nombre : `${r.nombre} (base ${r.rolBase})`}</option>
                                ))}
                              </Select>
                            </Field>
                            {variasEspecialidades && (rolDeClave(editUserRolClave)?.rolBase ?? u.rol) !== 'Contador' && (
                              <Field label="Especialidad">
                                <Select value={editUserEspecialidad} onChange={(e) => setEditUserEspecialidad(e.target.value)}>
                                  <option value="">Todas las especialidades</option>
                                  {especialidadesClinica.map(esp => <option key={esp} value={esp}>{esp}</option>)}
                                </Select>
                              </Field>
                            )}
                            <p className="text-xs text-fg-muted">Usuario:<span className="font-medium text-fg">{u.usuario}</span></p>
                            <div className="flex gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
                              <Button variant="outline" onClick={() => setEditUserId(null)} disabled={guardandoEditUser}>
                                Cancelar
                              </Button>
                              <Button type="submit" disabled={guardandoEditUser}>
                                Guardar
                              </Button>
                            </div>
                          </form>
                        </li>
                      ) : (
                        <li key={u.id} className="flex items-center gap-3 px-3 py-2.5 sm:px-4 sm:py-3 bg-surface">
                          <Avatar name={u.nombre} />
                          <div className="flex-1 min-w-0">
                            <span className="font-semibold text-sm text-fg block truncate" title={u.nombre}>{u.nombre}</span>
                            <span className="text-xs text-fg-muted block truncate" title={u.usuario}>{u.usuario}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-1.5">
                              <Badge tone={u.rol === 'Administrador' ? 'brand' : u.rol === 'Contador' ? 'info' : 'neutral'}>{nombreRolDeUsuario(u)}</Badge>
                              {variasEspecialidades && u.rol !== 'Contador' && (
                                <Badge tone={u.especialidad ? 'brand' : 'neutral'}>{u.especialidad || 'Todas'}</Badge>
                              )}
                              <Badge tone={u.activo ? 'success' : 'neutral'}>{u.activo ? 'Activo' : 'Inactivo'}</Badge>
                            </span>
                          </div>
                          <IconButton
                            label={`Editar a ${u.nombre}`}
                            icon={<Edit className="w-4 h-4" aria-hidden="true" />}
                            onClick={() => iniciarEdicionUsuario(u)}
                          />
                          <IconButton
                            label={`${u.activo ? 'Desactivar' : 'Activar'} a ${u.nombre}`}
                            icon={<Power className="w-4 h-4" aria-hidden="true" />}
                            onClick={() => handleToggleUserActivo(u)}
                          />
                        </li>
                      ))}
                    </ul>
                  </CardBody>
                </CollapsibleSection>
              </Seccion>
            )}

            {/* Roles y accesos (solo Administrador) */}
            {esAdmin && (
              <Seccion id="roles">
                <RolesManager
                  seccion={plegable('roles')}
                  roles={rolesEmpresa}
                  cargando={cargandoRoles}
                  error={errorRoles}
                  perfilCompania={currentCompany.perfilCompania}
                  onCambio={alCambiarRoles}
                  onEdicionChange={setRolesEditando}
                />
              </Seccion>
            )}

            {/* Correo SMTP */}
            <Seccion id="smtp">
              <form onSubmit={handleSaveSmtp}>
                <CollapsibleSection
                  {...plegable('smtp')}
                  icon={<Mail />}
                  title="Parámetros SMTP y alertas por correo"
                  description={t ? `Configura las credenciales de correo de su ${t.empresa} para enviar recordatorios y confirmaciones automáticas de citas.` : 'Configura las credenciales de correo de la clínica para enviar recordatorios y confirmaciones automáticas de citas.'}
                  badge={<Badge tone={smtpActivo ? 'success' : 'neutral'}>{smtpActivo ? 'Activo' : 'Apagado'}</Badge>}
                >
                  <CardBody className="space-y-5">
                    <label className="flex items-center justify-between gap-4 bg-surface-muted/60 p-4 rounded-control cursor-pointer">
                      <span className="min-w-0">
                        <span className="font-semibold text-sm text-fg block">Notificaciones de agenda activas</span>
                        <span className="text-xs text-fg-muted block mt-0.5">Si se apaga, las citas no enviarán correos automáticos de confirmación, modificación o cancelación.</span>
                      </span>
                      <span className="relative inline-flex shrink-0">
                        <input
                          type="checkbox"
                          role="switch"
                          checked={smtpActivo}
                          onChange={(e) => setSmtpActivo(e.target.checked)}
                          className="sr-only peer"
                        />
                        <span
                          aria-hidden="true"
                          className="w-11 h-6 rounded-full bg-border-strong transition-colors peer-checked:bg-brand-solid peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--focus-ring) after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-xs after:transition-transform peer-checked:after:translate-x-5"
                        />
                      </span>
                    </label>

                    {/* Proveedor y host a ancho completo; puerto y seguridad (cortos) lado a lado también en el iPhone. */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                      <Field label="Proveedor SMTP" className="col-span-2">
                        <Select
                          value={smtpProveedor}
                          onChange={(e) => {
                            const val = e.target.value as CompaniaSmtpConfig['proveedor'];
                            setSmtpProveedor(val);
                            if (val === 'GMAIL') {
                              setSmtpHost('smtp.gmail.com');
                              setSmtpPort(587);
                              setSmtpSeguridad('TLS');
                            } else if (val === 'OUTLOOK') {
                              setSmtpHost('smtp.office365.com');
                              setSmtpPort(587);
                              setSmtpSeguridad('TLS');
                            }
                          }}
                        >
                          <option value="GMAIL">Google (Gmail)</option>
                          <option value="OUTLOOK">Microsoft (Outlook / Office 365)</option>
                          <option value="OTRO">Servidor SMTP Privado (Otro)</option>
                        </Select>
                      </Field>
                      <Field label="Servidor SMTP (host)" required className="col-span-2">
                        <Input type="text" required value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="ej: smtp.mailgun.org" />
                      </Field>
                      <Field label="Puerto" required>
                        <Input type="number" required inputMode="numeric" value={smtpPort} onChange={(e) => setSmtpPort(parseInt(e.target.value))} />
                      </Field>
                      <Field label="Seguridad" hint="Recomendado: TLS">
                        <Select value={smtpSeguridad} onChange={(e) => setSmtpSeguridad(e.target.value as CompaniaSmtpConfig['smtpSeguridad'])}>
                          <option value="TLS">TLS</option>
                          <option value="SSL">SSL</option>
                          <option value="NINGUNA">Ninguna</option>
                        </Select>
                      </Field>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                      <Field label="Usuario SMTP" required>
                        <Input type="text" required autoCapitalize="none" value={smtpUsuario} onChange={(e) => setSmtpUsuario(e.target.value)} placeholder="ej: contacto@miempresa.com" />
                      </Field>
                      <Field
                        label="Contraseña o App Password"
                        required={!smtpTieneContrasena}
                        hint={smtpTieneContrasena ? 'Déjela en blanco para mantener la actual.' : undefined}
                      >
                        <Input
                          type="password"
                          required={!smtpTieneContrasena}
                          value={smtpPassword}
                          onChange={(e) => setSmtpPassword(e.target.value)}
                          placeholder={smtpTieneContrasena ? '••••••••' : 'Contraseña o App Password'}
                        />
                      </Field>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-5 border-t border-border">
                      <Field label="Nombre de remitente" required>
                        <Input type="text" required value={smtpRemitenteNombre} onChange={(e) => setSmtpRemitenteNombre(e.target.value)} placeholder={t ? `ej: Mi ${t.empresa}` : 'ej: Clínica FisioNutri'} />
                      </Field>
                      <Field label="Correo de remitente" required>
                        <Input type="email" required value={smtpRemitenteCorreo} onChange={(e) => setSmtpRemitenteCorreo(e.target.value)} placeholder="ej: citas@miempresa.com" />
                      </Field>
                      <Field label="Recordatorio automático">
                        <Select value={smtpRecordatorioHoras} onChange={(e) => setSmtpRecordatorioHoras(parseInt(e.target.value))}>
                          <option value={12}>12 horas antes de la cita</option>
                          <option value={24}>24 horas antes de la cita</option>
                          <option value={48}>48 horas antes de la cita</option>
                          <option value={72}>72 horas antes de la cita</option>
                        </Select>
                      </Field>
                    </div>
                  </CardBody>
                  <CardFooter className={pieFijoMovil}>
                    <Button
                      variant="outline"
                      onClick={handleProbarSmtp}
                      disabled={smtpProbando}
                      loading={smtpProbando}
                      icon={<Mail className="w-4 h-4" aria-hidden="true" />}
                    >
                      {textoAdaptable('Enviar prueba', 'Enviar correo de prueba')}
                    </Button>
                    <Button type="submit" icon={<Check className="w-4 h-4" aria-hidden="true" />}>
                      {textoAdaptable('Guardar', 'Guardar configuración SMTP')}
                    </Button>
                  </CardFooter>
                </CollapsibleSection>
              </form>
            </Seccion>

            {/* Correo entrante (la sección decide sola si tiene cambios sin guardar) */}
            <Seccion id="correo-entrante">
              <CorreoEntranteSettings
                themeColor={currentCompany.colorPrimario}
                plegable={{
                  id: `${SECCION_PREFIJO}correo-entrante-plegable`,
                  open: seccionesAbiertas.includes('correo-entrante'),
                  onOpenChange: (abierta: boolean) => cambiarSeccionAbierta('correo-entrante', abierta),
                  onLockedToggle: avisarSeccionBloqueada
                }}
              />
            </Seccion>

            {/* Hacienda — solo Administrador (el servidor también lo exige): credenciales, certificado
                y ambiente deciden qué se declara a Hacienda. */}
            <Seccion id="hacienda">
              {!esAdmin ? (
                <CollapsibleSection
                  {...plegable('hacienda')}
                  icon={<ShieldCheck />}
                  title="Firma digital Hacienda (facturación electrónica)"
                  description="Solo un usuario Administrador puede ver y cambiar esta configuración."
                >
                  <CardBody className="space-y-4">
                    {avisoPlataformaSinComprobantes}
                    <p className="text-sm text-fg-muted">
                      La configuración de Hacienda (credenciales ATV, firma digital y ambiente) solo la puede ver y cambiar un usuario Administrador.
                    </p>
                  </CardBody>
                </CollapsibleSection>
              ) : (
                <form onSubmit={handleSaveHacienda}>
                  <CollapsibleSection
                    {...plegable('hacienda')}
                    icon={<ShieldCheck />}
                    title="Firma digital Hacienda (facturación electrónica)"
                    description="Certificado criptográfico (.p12) y credenciales ATV para firmar comprobantes electrónicos."
                    badge={haciendaVerificada.ok
                      ? <Badge tone="success">Configuración verificada</Badge>
                      : <Badge tone={haciendaTieneCertificado ? 'neutral' : 'warning'}>{haciendaTieneCertificado ? 'Sin verificar' : 'Sin certificado'}</Badge>}
                  >
                    <CardBody className="space-y-5">
                      {avisoPlataformaSinComprobantes}
                      {haciendaMensaje && (
                        <div
                          role={haciendaMensaje.tipo === 'error' ? 'alert' : 'status'}
                          className={cx(
                            'p-3 rounded-control border text-sm flex items-start gap-2',
                            haciendaMensaje.tipo === 'ok' ? 'bg-success-soft border-success/20 text-success' : 'bg-danger-soft border-danger/20 text-danger'
                          )}
                        >
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span className="min-w-0 break-words">{haciendaMensaje.texto}</span>
                        </div>
                      )}

                      {haciendaInfoCertificado && (
                        // Sujeto y emisor son nombres X.500 largos sin espacios útiles: se parten donde haga falta.
                        <dl className="p-4 rounded-control bg-surface-muted/60 text-sm space-y-1 [overflow-wrap:anywhere]">
                          <div><dt className="inline font-semibold text-fg-muted">Sujeto: </dt><dd className="inline text-fg">{haciendaInfoCertificado.sujeto}</dd></div>
                          <div><dt className="inline font-semibold text-fg-muted">Emisor: </dt><dd className="inline text-fg">{haciendaInfoCertificado.emisor}</dd></div>
                          <div><dt className="inline font-semibold text-fg-muted">Vence: </dt><dd className="inline text-fg">{new Date(haciendaInfoCertificado.validoHasta).toLocaleDateString('es-CR')}</dd></div>
                          {haciendaInfoCertificado.expirado && <div className="text-danger font-semibold">Este certificado está VENCIDO.</div>}
                        </dl>
                      )}

                      {haciendaPrueba && (
                        <div
                          role={haciendaPrueba.ok ? 'status' : 'alert'}
                          className={cx('p-3 rounded-control border text-sm space-y-1 [overflow-wrap:anywhere]',
                            haciendaPrueba.ok ? 'bg-success-soft border-success/20 text-success' : 'bg-danger-soft border-danger/20 text-danger')}
                        >
                          <p className="font-semibold">{haciendaPrueba.ok ? 'Configuración verificada' : 'La configuración tiene problemas'}</p>
                          {haciendaPrueba.idp && (
                            <p>
                              Inicio de sesión en Hacienda ({haciendaPrueba.idp.ambiente}): {haciendaPrueba.idp.omitido ? haciendaPrueba.idp.mensaje : haciendaPrueba.idp.ok ? 'correcto' : `falló — ${haciendaPrueba.idp.mensaje}`}
                            </p>
                          )}
                          {haciendaPrueba.problemas.length > 0 && (
                            <ul className="list-disc pl-5 space-y-0.5">{haciendaPrueba.problemas.map((p, i) => <li key={i}>{p}</li>)}</ul>
                          )}
                          {haciendaPrueba.avisos.length > 0 && (
                            <ul className="list-disc pl-5 space-y-0.5 text-warning">{haciendaPrueba.avisos.map((p, i) => <li key={i}>{p}</li>)}</ul>
                          )}
                        </div>
                      )}
                      {!haciendaPrueba && haciendaVerificada.ok && haciendaVerificada.en && (
                        <p className="text-xs text-success">Verificada el {new Date(haciendaVerificada.en).toLocaleString('es-CR')}.</p>
                      )}

                      <div>
                        <span id="cs-hacienda-ambiente-label" className="block text-xs font-semibold text-fg mb-1.5">Ambiente</span>
                        {/* size sm: a 360px cada opción mide ~90px y "Producción" no cabía en text-sm. */}
                        <SegmentedControl
                          ariaLabelledBy="cs-hacienda-ambiente-label"
                          size="sm"
                          value={haciendaAmbiente}
                          onChange={(v: 'SANDBOX' | 'PRODUCCION' | 'PRUEBAS_LOCAL') => setHaciendaAmbiente(v)}
                          options={[
                            { value: 'PRUEBAS_LOCAL', label: 'Pruebas locales' },
                            { value: 'SANDBOX', label: 'Sandbox' },
                            { value: 'PRODUCCION', label: 'Producción' }
                          ]}
                        />
                        <p className="mt-1.5 text-xs text-fg-muted" aria-live="polite">
                          {haciendaAmbiente === 'PRUEBAS_LOCAL'
                            ? 'No envía nada a Hacienda.'
                            : haciendaAmbiente === 'SANDBOX'
                            ? 'Pruebas de Hacienda: envía tráfico real al ambiente de pruebas.'
                            : 'Envía los comprobantes reales a Hacienda.'}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                        <Field label="Usuario ATV">
                          <Input type="text" autoCapitalize="none" value={haciendaUsuarioAtv} onChange={(e) => setHaciendaUsuarioAtv(e.target.value)} maxLength={100} placeholder="ej: cpf-01-1234-5678" />
                        </Field>
                        <Field label="Contraseña ATV" hint={haciendaTienePasswordAtv ? 'Déjela en blanco para mantener la actual.' : undefined}>
                          <Input
                            type="password"
                            value={haciendaPasswordAtv}
                            onChange={(e) => setHaciendaPasswordAtv(e.target.value)}
                            placeholder={haciendaTienePasswordAtv ? '••••••••' : 'Contraseña ATV'}
                          />
                        </Field>
                        <Field
                          label={<span className="inline-flex items-center gap-1.5"><Upload className="w-3.5 h-3.5" aria-hidden="true" /> Certificado (.p12)</span>}
                          hint={
                            <span className="[overflow-wrap:anywhere]">
                              {haciendaCertificadoNombreNuevo
                                ? `Nuevo archivo seleccionado: ${haciendaCertificadoNombreNuevo}`
                                : haciendaTieneCertificado
                                ? `Archivo actual: ${haciendaCertificadoNombreArchivo || 'certificado.p12'}${haciendaCertificadoVenceEn ? ` · vence ${haciendaCertificadoVenceEn}` : ''}`
                                : 'Ningún certificado configurado todavía.'}
                            </span>
                          }
                        >
                          {(p) => (
                            <input
                              id={p.id}
                              aria-describedby={p['aria-describedby']}
                              type="file"
                              accept=".p12,.pfx"
                              onChange={handleCertificadoFileChange}
                              className="w-full max-w-full min-w-0 min-h-11 bg-surface border border-border-strong rounded-control text-sm text-fg-muted file:mr-3 file:min-h-11 file:px-4 file:border-0 file:border-r file:border-border-strong file:bg-surface-muted file:text-fg file:font-semibold file:cursor-pointer"
                            />
                          )}
                        </Field>
                        <Field label="PIN del certificado" hint={haciendaTieneCertificado ? 'Déjelo en blanco para mantener el actual.' : undefined}>
                          <Input
                            type="password"
                            value={haciendaCertificadoPin}
                            onChange={(e) => setHaciendaCertificadoPin(e.target.value)}
                            placeholder={haciendaTieneCertificado ? '••••••••' : 'PIN del .p12'}
                          />
                        </Field>
                      </div>

                      {/* Divisor en lugar de un recuadro: evita una tarjeta dentro de la tarjeta en móvil. */}
                      <div className="pt-5 border-t border-border space-y-4">
                        <fieldset className="min-w-0 space-y-3">
                          <legend className="text-sm font-semibold text-fg">Numeración y envío</legend>
                          <div className="grid grid-cols-2 gap-3 sm:gap-4">
                            <Field label="Sucursal" hint="3 dígitos (ej. 001)">
                              <Input inputMode="numeric" maxLength={3} value={haciendaSucursal} placeholder="001" onChange={(e) => setHaciendaSucursal(e.target.value.replace(/\D/g, ''))} />
                            </Field>
                            <Field label="Terminal" hint="5 dígitos (ej. 00001)">
                              <Input inputMode="numeric" maxLength={5} value={haciendaTerminal} placeholder="00001" onChange={(e) => setHaciendaTerminal(e.target.value.replace(/\D/g, ''))} />
                            </Field>
                          </div>
                          <label className="flex items-start gap-3 min-h-11 cursor-pointer text-sm text-fg">
                            <input type="checkbox" className="mt-0.5 w-4 h-4" checked={haciendaCorreoAutomatico} onChange={(e) => setHaciendaCorreoAutomatico(e.target.checked)} />
                            <span>
                              Enviar el comprobante por correo automáticamente cuando Hacienda lo acepte
                              <span className="block text-xs text-fg-muted">Va al receptor (el {t ? t.persona : 'paciente'} o el tercero facturado) con el PDF, el XML firmado y la respuesta de Hacienda. Requiere el correo SMTP activo.</span>
                            </span>
                          </label>
                        </fieldset>

                        <fieldset className="min-w-0 space-y-3">
                          <legend className="text-sm font-semibold text-fg">Numeración mínima</legend>
                          <p className="text-xs text-fg-muted">
                            Si {t ? `su ${t.empresa}` : 'la clínica'} viene de otro sistema con la misma sucursal y terminal, indique el último número que ya usó allá: el siguiente comprobante de ese tipo usará ese más uno.
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                            {CAMPOS_NUMERACION_MINIMA.map(({ campo, etiqueta }) => (
                              <Field key={campo} label={etiqueta}>
                                <Input type="number" min="0" step="1" inputMode="numeric" value={haciendaMinimos[campo]}
                                  onChange={(e) => setHaciendaMinimos(prev => ({ ...prev, [campo]: e.target.value }))} />
                              </Field>
                            ))}
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                            <Field label="Ajustar desde una clave o consecutivo de otro sistema" hint="Pegue la clave de 50 dígitos o el consecutivo de 20 del último comprobante emitido allá. Solo sube la numeración." className="flex-1">
                              <Input inputMode="numeric" value={haciendaTextoAjuste} onChange={(e) => setHaciendaTextoAjuste(e.target.value)} placeholder="506…" />
                            </Field>
                            <Button variant="outline" onClick={handleAjustarNumeracion} loading={haciendaAjustando} disabled={haciendaAjustando || !haciendaTextoAjuste.trim()}>
                              Ajustar
                            </Button>
                          </div>
                        </fieldset>
                      </div>

                      {currentUser.rol === 'Administrador' && (
                        // Divisor en lugar de un recuadro: evita una tarjeta dentro de la tarjeta en móvil.
                        <div className="pt-5 border-t border-border">
                          <fieldset className="min-w-0 space-y-3">
                            <legend className="text-sm font-semibold text-fg">Corrección de numeración</legend>
                            <p className="text-xs text-fg-muted">
                              Úselo solo si Hacienda rechaza con «el documento ya fue emitido» porque esta empresa ya facturó con otro sistema.
                              Escriba el último número que ya emitió ante Hacienda; el siguiente comprobante usará ese más uno. Solo se puede subir.
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                              {CAMPOS_CONSECUTIVO.map(({ campo, etiqueta }) => (
                                <Field key={campo} label={etiqueta} hint={`Último emitido: ${haciendaConsecutivos[campo]}`}>
                                  <Input
                                    type="number" min={haciendaConsecutivos[campo]} step="1" inputMode="numeric"
                                    value={haciendaCorreccion[campo]}
                                    onChange={(e) => setHaciendaCorreccion(prev => ({ ...prev, [campo]: e.target.value }))}
                                    placeholder="Sin cambio"
                                  />
                                </Field>
                              ))}
                            </div>
                          </fieldset>
                        </div>
                      )}
                    </CardBody>
                    <CardFooter className={cx('justify-between', pieFijoMovil)}>
                      <Button
                        variant="outline"
                        onClick={handleProbarCertificado}
                        disabled={haciendaProbando || haciendaSinGuardar}
                        title={haciendaSinGuardar ? 'Guarde los cambios antes de probar' : undefined}
                        loading={haciendaProbando}
                        icon={<ShieldCheck className="w-4 h-4" aria-hidden="true" />}
                      >
                        {haciendaProbando ? 'Probando...' : textoAdaptable('Probar', 'Probar configuración')}
                      </Button>
                      <Button type="submit" loading={haciendaGuardando} icon={<Check className="w-4 h-4" aria-hidden="true" />}>
                        {haciendaGuardando ? 'Guardando...' : textoAdaptable('Guardar', 'Guardar configuración Hacienda')}
                      </Button>
                    </CardFooter>
                  </CollapsibleSection>
                </form>
              )}
            </Seccion>

            {/* Reservas en línea (lectura; se edita junto con los datos de la empresa) */}
            <Seccion id="reservas">
              <CollapsibleSection
                {...plegable('reservas')}
                icon={<CalendarCheck />}
                title="Reservas en línea"
                description={`Cómo se confirman las citas que los ${t ? t.personas : 'pacientes'} reservan desde la página pública.`}
                badge={reservasEnLineaActual === 'NINGUNA' ? <Badge tone="neutral">Desactivadas</Badge> : undefined}
                actions={
                  <Button variant="outline" size="sm" onClick={() => setIsEditing(true)} icon={<Settings className="w-4 h-4" aria-hidden="true" />}>
                    Editar
                  </Button>
                }
              >
                <CardBody>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                    {renderDato('Citas que se pueden reservar', (
                      <Badge tone={reservasEnLineaActual === 'TODAS' ? 'success' : reservasEnLineaActual === 'NINGUNA' ? 'danger' : 'warning'}>
                        {etiquetaReservas[reservasEnLineaActual]}
                      </Badge>
                    ))}
                    {renderDato('Citas en línea', currentCompany.requiereConfirmacionCitas ? 'Requieren confirmación manual' : 'Se auto-confirman')}
                    {renderDato(`Reserva automática en ${lugar}`, (
                      !aceptaReservaEnLinea(reservasEnLineaActual, 'CONSULTORIO') ? <Badge tone="neutral">Desactivada</Badge> : (
                        <Badge tone={reservaActiva(currentCompany.reservaAutoConsultorio) ? 'success' : 'neutral'}>
                          {reservaActiva(currentCompany.reservaAutoConsultorio) ? 'Activa' : 'Apagada'}
                        </Badge>
                      )
                    ))}
                    {renderDato('Reserva automática a domicilio', (
                      !aceptaReservaEnLinea(reservasEnLineaActual, 'DOMICILIO') ? <Badge tone="neutral">Desactivada</Badge> : (
                        <Badge tone={reservaActiva(currentCompany.reservaAutoDomicilio) ? 'success' : 'neutral'}>
                          {reservaActiva(currentCompany.reservaAutoDomicilio) ? 'Activa' : 'Apagada'}
                        </Badge>
                      )
                    ))}
                    {renderDato('WhatsApp para solicitudes', currentCompany.whatsappReservas || 'No configurado')}
                    {renderDato('Intervalo entre horarios', `${configReservaGuardada.pasoMinutos} min`)}
                    {renderDato(`Duración sin servicio (${lugar} / domicilio)`, `${configReservaGuardada.duracionConsultorioMin} min / ${configReservaGuardada.duracionDomicilioMin} min`)}
                    {renderDato('Anticipación mínima', `${configReservaGuardada.anticipacionMinMinutos} min`)}
                    {renderDato('Días máximos de adelanto', `${configReservaGuardada.diasMaxAdelanto} días`)}
                    {renderDato('Traslado máximo por defecto', `${configReservaGuardada.maxTiempoTrasladoDefectoMin} min`)}
                    {renderDato('Cancelación por el paciente', configReservaGuardada.permiteCancelarPaciente === 1 ? `Hasta ${configReservaGuardada.cancelacionMinHoras} h antes de la cita` : 'No permitida')}
                    {renderDato('Reprogramación por el paciente', configReservaGuardada.permiteReprogramarPaciente === 1 ? `Hasta ${configReservaGuardada.reprogramacionMinHoras} h antes, máximo ${configReservaGuardada.maxReprogramaciones} veces` : 'No permitida')}
                  </dl>
                </CardBody>
              </CollapsibleSection>
            </Seccion>

            {/* Dietas (solo Administrador y perfiles con nutrición) */}
            {esAdmin && muestraDietas && (
              <Seccion id="dietas">
                <CollapsibleSection
                  {...plegable('dietas')}
                  icon={<Sparkles />}
                  title="Dietas"
                  description="Porcentajes de déficit/superávit y plantillas de dieta de los nutricionistas."
                >
                {/* Dos bloques propios (porcentajes y plantillas) sobre fondo atenuado dentro de la sección. */}
                <div className="p-3 sm:p-6 space-y-6 bg-surface-muted/40 rounded-b-card">
                  <Card>
                    <CardHeader
                      title={tituloConIcono(<Sparkles />, 'Porcentajes de déficit/superávit para dietas')}
                      description="Los nutricionistas de esta empresa eligen entre estos porcentajes al calcular la prescripción calórica de una dieta. Puede incluir 0% (mantenimiento)."
                    />
                    <CardBody className="space-y-4">
                      <ul className="flex flex-wrap gap-2">
                        {porcentajesDeEstaEmpresa.length === 0 && (
                          <li className="text-sm text-fg-muted">Sin porcentajes configurados — se usará el respaldo 10% / 15% / 20%.</li>
                        )}
                        {porcentajesDeEstaEmpresa.map(p => (
                          <li key={p.id} className="flex items-center gap-1 bg-surface-muted border border-border rounded-full pl-4 pr-1 text-sm font-semibold text-fg">
                            {Number(p.porcentaje)}%
                            <IconButton
                              label={`Eliminar ${Number(p.porcentaje)}%`}
                              icon={<X className="w-3.5 h-3.5" aria-hidden="true" />}
                              onClick={() => onDeletePorcentajeDieta(p.id)}
                              className="rounded-full hover:text-danger! hover:bg-danger-soft!"
                            />
                          </li>
                        ))}
                      </ul>

                      <div className="flex flex-wrap items-end gap-2">
                        <Field label="Nuevo porcentaje" className="w-36">
                          <Input
                            type="number"
                            min={0}
                            step="0.5"
                            inputMode="decimal"
                            value={nuevoPorcentaje}
                            onChange={(e) => setNuevoPorcentaje(e.target.value)}
                            placeholder="ej: 25"
                          />
                        </Field>
                        <Button onClick={handleAgregarPorcentaje} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                          Agregar
                        </Button>
                      </div>
                    </CardBody>
                  </Card>

                  <PlantillaDietaManager
                    idCompania={currentCompany.id}
                    plantillasDieta={plantillasDieta}
                    onSavePlantillaDieta={onSavePlantillaDieta}
                    onDeletePlantillaDieta={onDeletePlantillaDieta}
                    themeColor={currentCompany.colorPrimario}
                  />
                </div>
                </CollapsibleSection>
              </Seccion>
            )}

            {/* Programa de fidelidad (tarjeta de sellos): todos los perfiles; solo el Administrador lo configura */}
            {muestraFidelidad && (
              <Seccion id="fidelidad">
                <CollapsibleSection
                  {...plegable('fidelidad')}
                  icon={<Gift />}
                  title="Programa de fidelidad"
                  description={`Tarjeta de sellos para los ${t ? t.personas : 'pacientes'}: al completarla reciben una sesión gratis.`}
                >
                  <div className="p-3 sm:p-6 bg-surface-muted/40 rounded-b-card">
                    <FidelidadProgramasManager servicios={companyServicios} soloLectura={!esAdmin} />
                  </div>
                </CollapsibleSection>
              </Seccion>
            )}
          </>
        )}

        {/* ============ FORMULARIO DE EDICIÓN / ALTA ============ */}
        {!enVista && (
          <>
            <Seccion id="empresa">
              <Card>
                <CardHeader
                  title={tituloConIcono(<Building />, isAdding ? `Registrar nueva sucursal / ${t ? t.empresa : 'clínica'}` : 'Datos de la empresa')}
                  description="Los cambios de empresa, marca y reservas en línea se guardan juntos con el botón del final."
                />
                <CardBody className="space-y-5">
                  {/* Textos largos a ancho completo; actividad económica e IVA (cortos) lado a lado en el iPhone. */}
                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    <Field label="Nombre comercial" className="col-span-2 sm:col-span-1">
                      <Input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} />
                    </Field>
                    <Field label="Razón social" className="col-span-2 sm:col-span-1">
                      <Input type="text" value={editRazon} onChange={(e) => setEditRazon(e.target.value)} />
                    </Field>
                    <Field label="Tipo de identificación" className="col-span-2 sm:col-span-1">
                      <Select value={editTipoId} onChange={(e) => setEditTipoId(e.target.value as TipoIdentificacion)}>
                        {TIPOS_IDENTIFICACION.map(tipo => <option key={tipo.codigo} value={tipo.codigo}>{tipo.etiqueta}</option>)}
                      </Select>
                    </Field>
                    <Field label="Identificación" error={errIdentEmpresa} className="col-span-2 sm:col-span-1"
                      hint={TIPOS_IDENTIFICACION.find(tipo => tipo.codigo === editTipoId)?.ayuda}>
                      <Input type="text" value={editIdent} onChange={(e) => setEditIdent(e.target.value)} placeholder="ej: 3-101-234567" />
                    </Field>
                    <Field label="Correo emisor" hint="El que figura ante Hacienda." className="col-span-2 sm:col-span-1">
                      <Input type="text" inputMode="email" autoCapitalize="none" value={editCorreo} onChange={(e) => setEditCorreo(e.target.value)} />
                    </Field>
                    <Field label={t ? `Perfil de su ${t.empresa}` : 'Perfil de la clínica'} className="col-span-2 sm:col-span-1">
                      <Select value={editPerfil} onChange={(e) => setEditPerfil(e.target.value as PerfilCompania)}>
                        <option value="Ambas">Ambas (Fisioterapia y Nutrición)</option>
                        <option value="Fisioterapia">Sólo Fisioterapia</option>
                        <option value="Nutrición">Sólo Nutrición</option>
                        <option value="Spa">Spa / Bienestar (Sauna, Cold Plunge, Masajes...)</option>
                        <option value="Legal">Despacho de Abogados</option>
                      </Select>
                    </Field>
                    <div className="col-span-2 sm:col-span-1">
                      <ActividadEmpresaField
                        id="empresa-actividad"
                        label="Actividad económica"
                        hint="Código de Hacienda, formato 8610.0 (puede ir seguido de una descripción)"
                        tipoIdentificacion={editTipoId}
                        identificacion={editIdent}
                        value={editActividad}
                        onChange={setEditActividad}
                        onIva={setEditIva}
                        razonSocial={editRazon}
                        onUsarNombre={setEditRazon}
                      />
                    </div>
                    <Field label="IVA por defecto (%)">
                      <Input type="number" min="0" max="100" step="0.01" inputMode="decimal" value={editIva} onChange={(e) => setEditIva(parseFloat(e.target.value) || 0)} />
                    </Field>
                  </div>

                  <label className={filaCheck}>
                    <input type="checkbox" checked={editRegimenSimplificado} onChange={(e) => setEditRegimenSimplificado(e.target.checked)} className={cajaCheck} />
                    <span className="min-w-0">
                      <span className="block font-semibold">Régimen de Tributación Simplificada</span>
                      <span className="block text-xs text-fg-muted">La empresa no declara IVA por el D-104 tradicional.</span>
                    </span>
                  </label>

                  {/* Divisor en lugar de un recuadro: evita una tarjeta dentro de la tarjeta en móvil. */}
                  <div className="pt-5 border-t border-border">
                    <fieldset className="min-w-0">
                      <legend className="text-sm font-semibold text-fg mb-3">Plazos de crédito</legend>
                      <div className="grid grid-cols-2 gap-3 sm:gap-4">
                        <Field
                          label="Clientes (días)"
                          hint="Sugerido al facturar a crédito; editable en cada factura. Va en el XML y define el vencimiento de la cuenta por cobrar."
                        >
                          <Input type="number" min="1" step="1" inputMode="numeric" value={editPlazoClientes} onChange={(e) => setEditPlazoClientes(e.target.value)} />
                        </Field>
                        <Field
                          label="Proveedores (días)"
                          hint="Sugerido al registrar una compra en Cuentas por Pagar; se usa si el XML del proveedor no trae plazo."
                        >
                          <Input type="number" min="1" step="1" inputMode="numeric" value={editPlazoProveedores} onChange={(e) => setEditPlazoProveedores(e.target.value)} />
                        </Field>
                      </div>
                    </fieldset>
                  </div>

                  {/* En móvil, franja a todo el ancho de la tarjeta (sin recuadro anidado), como el formulario de servicio. */}
                  <fieldset className="min-w-0 -mx-4 sm:mx-0 px-4 py-4 sm:p-4 bg-warning-soft border-y sm:border border-warning/25 sm:rounded-card">
                    <legend className="px-1.5 text-xs font-semibold uppercase tracking-wide text-warning">Ubicación fiscal (requerida para facturar)</legend>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                      <Field label="Provincia">
                        <Select value={editProvincia} onChange={(e) => handleCambiarProvinciaFiscal(e.target.value)}>
                          <option value="">Seleccione...</option>
                          {COSTA_RICA_PROVINCIAS.map(p => (
                            <option key={p.codigo} value={p.codigo}>{p.nombre}</option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Cantón">
                        <Select value={editCanton} onChange={(e) => handleCambiarCantonFiscal(e.target.value)} disabled={!editProvincia}>
                          <option value="">Seleccione...</option>
                          {cantonesDisponiblesCompania.map(c => (
                            <option key={c.codigo} value={c.codigo}>{c.nombre}</option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Distrito">
                        <Select value={editDistrito} onChange={(e) => setEditDistrito(e.target.value)} disabled={!editCanton}>
                          <option value="">Seleccione...</option>
                          {distritosDisponiblesCompania.map(d => (
                            <option key={d.codigo} value={d.codigo}>{d.nombre}</option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Otras señas (dirección exacta)">
                        <Input type="text" value={editOtrasSenas} onChange={(e) => setEditOtrasSenas(e.target.value)} placeholder="ej: 200m norte del parque central" />
                      </Field>
                    </div>
                  </fieldset>
                </CardBody>
              </Card>
            </Seccion>

            <Seccion id="marca">
              <Card>
                <CardHeader
                  title={tituloConIcono(<Palette />, 'Marca')}
                  description={t ? `Colores y logo de su ${t.empresa}.` : 'Colores y logo de la clínica.'}
                />
                <CardBody className="space-y-5">
                  {/* Los dos colores caben lado a lado en el iPhone (muestra de 44px + código hex). */}
                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    {renderColor('cs-color-primario', 'Color primario', editColorPri, setEditColorPri)}
                    {renderColor('cs-color-sidebar', 'Color del menú', editColorSide, setEditColorSide)}
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-fg mb-1.5">Logo de la empresa</span>
                    <div className="flex flex-wrap items-center gap-3 mb-3">
                      {editLogo && (
                        <img src={editLogo} alt="Logo actual" className="w-16 h-16 rounded-control object-cover border border-border" />
                      )}
                      <label className="relative inline-flex cursor-pointer">
                        <input type="file" accept="image/*" onChange={handleLogoFileChange} className="peer sr-only" />
                        <span
                          className={cx(
                            'inline-flex items-center justify-center rounded-control font-semibold whitespace-nowrap transition-colors',
                            buttonVariants.outline,
                            buttonSizes.md,
                            'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--focus-ring)'
                          )}
                        >
                          <Upload className="w-4 h-4" aria-hidden="true" />
                          {editLogo ? 'Cambiar imagen' : 'Subir imagen'}
                        </span>
                      </label>
                    </div>
                    {logoError && <p className="text-xs font-medium text-danger mb-2" role="alert">{logoError}</p>}
                    <span className="text-xs text-fg-muted block mb-2">O elija un logo predeterminado:</span>
                    <div className="flex flex-wrap gap-2">
                      {presetLogos.map((pl, idx) => (
                        <Button key={idx} variant="outline" size="sm" onClick={() => setEditLogo(pl.url)} aria-pressed={editLogo === pl.url}>
                          {pl.name}
                        </Button>
                      ))}
                    </div>
                  </div>
                </CardBody>
              </Card>
            </Seccion>

            <Seccion id="reservas">
              <Card>
                <CardHeader
                  title={tituloConIcono(<CalendarCheck />, 'Reservas en línea')}
                  description="Elija qué citas se pueden reservar desde la página pública y si se confirman solas o por WhatsApp."
                />
                <CardBody className="space-y-5">
                  <Field label="Citas que se pueden reservar en línea" hint="Solo afecta la página pública; desde la agenda puede seguir agendando cualquier cita.">
                    <Select value={editReservasEnLinea} onChange={(e) => setEditReservasEnLinea(e.target.value as ReservasEnLinea)}>
                      <option value="TODAS">{Lugar} y domicilio</option>
                      <option value="SOLO_CONSULTORIO">Solo en {lugar}</option>
                      <option value="SOLO_DOMICILIO">Solo a domicilio ({esLegalEmpresa ? 'oficina desactivada' : 'consultorio desactivado'})</option>
                      <option value="NINGUNA">Desactivadas por completo</option>
                    </Select>
                  </Field>
                  {editReservasEnLinea === 'SOLO_DOMICILIO' && (
                    <p className="text-xs text-fg-muted">Cada profesional debe tener su ubicación configurada en Mi perfil para recibir reservas a domicilio.</p>
                  )}

                  <label className={filaCheck}>
                    <input type="checkbox" checked={editRequiereConfirmacion} disabled={editReservasEnLinea === 'NINGUNA'} onChange={(e) => setEditRequiereConfirmacion(e.target.checked)} className={cajaCheck} />
                    <span>Las citas en línea requieren confirmación manual (no se auto-confirman)</span>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className={filaCheck}>
                      <input
                        type="checkbox"
                        role="switch"
                        checked={editReservaAutoConsultorio}
                        disabled={!editAceptaConsultorio}
                        onChange={(e) => setEditReservaAutoConsultorio(e.target.checked)}
                        className={cajaCheck}
                      />
                      <span>Reserva automática en {lugar}</span>
                    </label>
                    <label className={filaCheck}>
                      <input
                        type="checkbox"
                        role="switch"
                        checked={editReservaAutoDomicilio}
                        disabled={!editAceptaDomicilio}
                        onChange={(e) => setEditReservaAutoDomicilio(e.target.checked)}
                        className={cajaCheck}
                      />
                      <span>Reserva automática a domicilio</span>
                    </label>
                  </div>
                  <p className="text-xs text-fg-muted">Si lo apaga, la página pública mostrará un botón de WhatsApp para solicitar espacio en lugar de agendar automáticamente.</p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <Field label="WhatsApp para solicitudes" hint="8 dígitos = número de Costa Rica (+506).">
                      <Input type="tel" inputMode="tel" value={editWhatsappReservas} onChange={(e) => setEditWhatsappReservas(e.target.value)} placeholder="8888-8888" />
                    </Field>
                    <Field
                      label="Mensaje predeterminado (opcional)"
                      hint="Si lo deja vacío se genera con el tipo de cita y el servicio elegido."
                      className="sm:col-span-2"
                    >
                      <Textarea
                        rows={3}
                        maxLength={500}
                        value={editMensajeWhatsapp}
                        onChange={(e) => setEditMensajeWhatsapp(e.target.value)}
                        placeholder="ej: Hola, quisiera solicitar una cita…"
                      />
                    </Field>
                  </div>

                  {((editAceptaConsultorio && !editReservaAutoConsultorio) || (editAceptaDomicilio && !editReservaAutoDomicilio)) && editWhatsappReservas.trim() === '' && (
                    <p role="alert" className="text-sm text-warning bg-warning-soft border border-warning/25 rounded-control p-3 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="min-w-0">Hay una reserva automática apagada y no hay número de WhatsApp: los {t ? t.personas : 'pacientes'} verán solo "Comuníquese con {t ? currentCompany.nombreComercial : 'la clínica'} para agendar".</span>
                    </p>
                  )}

                  {/* Parámetros de agenda y reserva en línea (solo al editar una empresa existente). */}
                  {!isAdding && (
                    <div className="space-y-3">
                      <p className="text-sm font-medium text-fg">Agenda y horarios de reserva</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                        {CAMPOS_FORMULARIO_RESERVA.map(({ clave, hint }) => (
                          <Field key={clave} label={`${RANGOS_CONFIG_RESERVA[clave].etiqueta} (${UNIDAD_CONFIG_RESERVA[clave]})`} hint={`${hint} Entre ${RANGOS_CONFIG_RESERVA[clave].min} y ${RANGOS_CONFIG_RESERVA[clave].max}.`}>
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={RANGOS_CONFIG_RESERVA[clave].min}
                              max={RANGOS_CONFIG_RESERVA[clave].max}
                              step={1}
                              value={editConfigReserva[clave]}
                              onChange={(e) => setEditConfigReserva(prev => ({ ...prev, [clave]: e.target.value }))}
                            />
                          </Field>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Autogestión de la cita por el paciente (cancelar y reprogramar desde el enlace del correo). */}
                  {!isAdding && (
                    <div className="space-y-3">
                      <p className="text-sm font-medium text-fg">Cancelar y reprogramar desde el enlace</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {INTERRUPTORES_AUTOGESTION.map(({ clave, etiqueta }) => (
                          <label key={clave} className={filaCheck}>
                            <input
                              type="checkbox"
                              role="switch"
                              checked={editConfigReserva[clave] === '1'}
                              onChange={(e) => setEditConfigReserva(prev => ({ ...prev, [clave]: e.target.checked ? '1' : '0' }))}
                              className={cajaCheck}
                            />
                            <span>{etiqueta}</span>
                          </label>
                        ))}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                        {CAMPOS_FORMULARIO_AUTOGESTION.map(({ clave, hint }) => (
                          <Field key={clave} label={`${RANGOS_CONFIG_RESERVA[clave].etiqueta} (${UNIDAD_CONFIG_RESERVA[clave]})`} hint={`${hint} Entre ${RANGOS_CONFIG_RESERVA[clave].min} y ${RANGOS_CONFIG_RESERVA[clave].max}.`}>
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={RANGOS_CONFIG_RESERVA[clave].min}
                              max={RANGOS_CONFIG_RESERVA[clave].max}
                              step={1}
                              value={editConfigReserva[clave]}
                              onChange={(e) => setEditConfigReserva(prev => ({ ...prev, [clave]: e.target.value }))}
                            />
                          </Field>
                        ))}
                      </div>
                    </div>
                  )}
                </CardBody>
              </Card>
            </Seccion>

            {/* Acciones del formulario (empresa, marca y reservas se guardan juntas). En móvil quedan fijas
                abajo, sobre la barra de inicio de iOS, durante todo el formulario; desde sm, al final. */}
            <div className="sticky bottom-0 z-20 -mx-4 sm:mx-0 px-4 sm:px-0 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:static sm:p-0 bg-bg/90 sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border-t border-border sm:border-0 flex gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none print:hidden">
              <Button variant="outline" onClick={cancelarEdicionEmpresa}>
                Cancelar
              </Button>
              <Button onClick={isAdding ? createCompany : saveEdit} icon={<Check className="w-4 h-4" aria-hidden="true" />}>
                {isAdding ? 'Registrar' : 'Guardar cambios'}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
