import React, { useState, useEffect } from 'react';
import { Patient, User, Cita, CitaHistorialItem, CompaniaSmtpConfig, NotificationLog, CalendarBlock, Servicio, Factura, CasoLegal } from '../data/mockData';
import FacturarModal from './FacturarModal';
import SelectorPersona from './SelectorPersona';
import { notify, confirmar } from './ui/Feedback';
import { Button, Badge, Card, CardBody, EmptyState, Field, Input, PageHeader, ResponsiveModal, SegmentedControl, Select, Textarea } from './ui';
import { BuscadorLugar } from './ui/BuscadorLugar';
import { terminoPersona } from '../utils/terminoPersona';
import { capitalizar, type TerminosEmpresa } from '../utils/terminosEmpresa';
import { servicioCompatible } from '../utils/modalidad';
import { hayVariasEspecialidades, profesionalAtiende, servicioDeEspecialidad } from '../utils/especialidades';
import { cambioVisibleParaPaciente } from '../utils/citaCambios';
import { formatearColones, ivaEfectivo, precioConIva } from '../utils/precios';
import { bloqueoSolapa, aMinutos as aMinutosDelDia } from '../utils/bloqueos';
import { pedirFidelidad, type TarjetaFidelidadApi, type TarjetasPacienteApi } from '../utils/fidelidad';
import {
  Calendar as CalendarIcon,
  Clock,
  User as UserIcon,
  Plus,
  ChevronLeft,
  ChevronRight,
  Check,
  AlertCircle,
  Mail,
  Bell,
  Edit,
  Trash2,
  Settings,
  Sparkles,
  Activity,
  Maximize2,
  Lock,
  Eye,
  ArrowRight,
  UserCheck,
  MapPin,
  Navigation,
  Ban,
  Receipt,
  Home,
  Building2,
  History,
  RotateCcw,
  Gift
} from 'lucide-react';

function urlUbicacionCita(cita: Cita): string | null {
  if (cita.tipoVisita !== 'DOMICILIO') return null;
  if (cita.pacienteLat != null && cita.pacienteLng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${cita.pacienteLat},${cita.pacienteLng}`;
  }
  if (cita.direccionDomicilio) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cita.direccionDomicilio)}`;
  }
  return null;
}

interface AgendaCalendarProps {
  patients: Patient[];
  users: User[];
  citas: Cita[];
  smtpConfigs: CompaniaSmtpConfig[];
  logs: NotificationLog[];
  activeCompanyId: number;
  currentUser: User;
  // Devuelve la cita guardada (id real del servidor) y una advertencia opcional; rechaza con el
  // mensaje de error del servidor.
  onSaveCita: (cita: Cita) => Promise<Cita & { advertencia?: string }>;
  // Cancela con motivo obligatorio (POST /api/citas/:id/cancelar) y devuelve la cita cancelada.
  onCancelarCita: (cita: Cita, motivo: string) => Promise<Cita>;
  // Reprograma una cita cancelada o no asistida: el servidor crea una cita nueva enlazada y la devuelve.
  onReprogramarCita: (cita: Cita, fechaHora: string, idUsuarioNutricionista: number) => Promise<Cita & { advertencia?: string }>;
  onTriggerNotification: (log: NotificationLog) => void;
  onStartConsultation: (patient: Patient, citaId: number) => void;
  calendarBlocks: CalendarBlock[];
  onSaveCalendarBlock: (block: CalendarBlock) => void;
  onDeleteCalendarBlock: (id: number) => void;
  servicios: Servicio[];
  facturas: Factura[];
  onCrearFactura: (payload: {
    idCompania: number;
    idCita: number | null;
    idConsulta: number | null;
    idPaciente: number;
    condicionVenta: string;
    medioPago: string;
    montoRecibido: number | null;
    modoPrueba: boolean;
    lineas: Array<{ idServicio: number; cantidad: number }>;
  }) => Promise<Factura>;
  onVerificarEstadoFactura: (idFactura: number) => Promise<Factura>;
  ivaPorDefecto: number;
  plazoCreditoDefecto?: number;
  themeColor: string;
  perfilCompania?: string;
  /** Textos por perfil (empresa / persona) que entrega el servidor. */
  terminos?: TerminosEmpresa | null;
  /** Especialidades de la clínica; con varias, la cita pide la especialidad. */
  especialidades?: string[];
  /** Perfil Legal: casos de la empresa, para ligar la cita a un caso abierto del cliente. */
  casos?: CasoLegal[];
  /** Si viene, abre el formulario de nueva cita con el cliente (y el caso) preseleccionados. */
  citaInicial?: { idPaciente: number; idCaso: number | null } | null;
  /** Se invoca al abrir el formulario prellenado, para que quien lo pidió limpie la solicitud. */
  onCitaInicialConsumida?: () => void;
  /** El programa de fidelidad de la clínica está activo (permite canjear una sesión gratis desde la cita). */
  fidelidadActiva?: boolean;
  /** Se llama tras canjear una sesión gratis (la cita cambió de estado en el servidor) para releer las citas. */
  onCitaCanjeada?: () => void;
}

export default function AgendaCalendar({
  patients,
  users,
  citas,
  smtpConfigs,
  logs,
  activeCompanyId,
  currentUser,
  onSaveCita,
  onCancelarCita,
  onReprogramarCita,
  onTriggerNotification,
  onStartConsultation,
  calendarBlocks,
  onSaveCalendarBlock,
  servicios,
  facturas,
  onCrearFactura,
  onVerificarEstadoFactura,
  ivaPorDefecto,
  plazoCreditoDefecto,
  onDeleteCalendarBlock,
  themeColor,
  perfilCompania,
  terminos,
  especialidades = [],
  casos = [],
  citaInicial = null,
  onCitaInicialConsumida,
  fidelidadActiva = false,
  onCitaCanjeada
}: AgendaCalendarProps) {
  const persona = terminoPersona(perfilCompania);
  const esLegal = perfilCompania === 'Legal';
  // Calendar views: 'day', 'week', 'month'
  const [view, setView] = useState<'day' | 'week' | 'month'>('month');
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  
  // Filter by doctor
  const [selectedDoctorId, setSelectedDoctorId] = useState<number>(currentUser.id);
  
  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedCita, setSelectedCita] = useState<Cita | null>(null);
  
  // Form state
  const [formPatientId, setFormPatientId] = useState<string>('');
  const [formDate, setFormDate] = useState<string>('');
  const [formTime, setFormTime] = useState<string>('');
  const [formDuration, setFormDuration] = useState<number>(30);
  const [formServicioId, setFormServicioId] = useState<string>('');
  // Especialidad de la cita ('' = sin elegir); solo se usa si la clínica tiene varias
  const [formEspecialidad, setFormEspecialidad] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [formStatus, setFormStatus] = useState<Cita['estadoCita']>('PROGRAMADA');
  const [formDoctorId, setFormDoctorId] = useState<number>(currentUser.id);
  const [formError, setFormError] = useState<string>('');
  const [formCasoId, setFormCasoId] = useState<string>('');
  // Modalidad y ubicación de la visita (solo se usan con DOMICILIO)
  const [formTipoVisita, setFormTipoVisita] = useState<'CONSULTORIO' | 'DOMICILIO'>('CONSULTORIO');
  const [formDireccion, setFormDireccion] = useState<string>('');
  const [formLat, setFormLat] = useState<number | null>(null);
  const [formLng, setFormLng] = useState<number | null>(null);
  const [formDetalles, setFormDetalles] = useState<string>('');

  // Calendar block form state
  const [isBlockFormOpen, setIsBlockFormOpen] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<CalendarBlock | null>(null);
  const [blockFechaInicio, setBlockFechaInicio] = useState<string>('');
  const [blockEsVariosDias, setBlockEsVariosDias] = useState(false);
  const [blockFechaFin, setBlockFechaFin] = useState<string>('');
  const [blockEsTodoElDia, setBlockEsTodoElDia] = useState(true);
  const [blockHoraInicio, setBlockHoraInicio] = useState<string>('08:00');
  const [blockHoraFin, setBlockHoraFin] = useState<string>('18:00');
  const [blockMotivo, setBlockMotivo] = useState<string>('');
  const [blockFormError, setBlockFormError] = useState<string>('');

  // Facturar (modal compartido — ver FacturarModal.tsx — para emitir una Factura
  // Electrónica de Hacienda para una cita)
  const [facturaCita, setFacturaCita] = useState<Cita | null>(null);

  // Cancelar con motivo (modal)
  const [cancelarCitaAbierta, setCancelarCitaAbierta] = useState(false);
  const [cancelMotivo, setCancelMotivo] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelEnviando, setCancelEnviando] = useState(false);

  // Reprogramar una cita cancelada / no asistida (modal): crea una cita nueva enlazada
  const [reprogAbierta, setReprogAbierta] = useState(false);
  const [reprogDoctorId, setReprogDoctorId] = useState<number>(0);
  const [reprogFecha, setReprogFecha] = useState('');
  const [reprogHora, setReprogHora] = useState('');
  const [reprogError, setReprogError] = useState('');
  const [reprogEnviando, setReprogEnviando] = useState(false);

  // Historial de cambios de la cita abierta (GET /api/citas/:id/historial)
  const [historialCita, setHistorialCita] = useState<{ historial: CitaHistorialItem[]; citaOrigen: { id: number; fechaHora: string; estadoCita: string } | null; citaDerivada: { id: number; fechaHora: string; estadoCita: string } | null } | null>(null);

  // Fidelidad: tarjetas COMPLETAS del paciente cuyo premio es el servicio de la cita abierta (GET /api/fidelidad/pacientes/:id/tarjetas).
  const [premiosDisponibles, setPremiosDisponibles] = useState<TarjetaFidelidadApi[]>([]);
  const [canjeando, setCanjeando] = useState(false);

  // Auto-switch view on resize (Responsive view constraints). Solo cambia al cruzar el
  // breakpoint: antes cualquier resize (incluido abrir el teclado en móvil o ajustar la
  // ventana) devolvía la vista a "Mes" y se perdía la que el usuario había elegido.
  useEffect(() => {
    let esMovil = window.innerWidth < 768;
    setView(esMovil ? 'day' : 'month');
    const handleResize = () => {
      const ahoraMovil = window.innerWidth < 768;
      if (ahoraMovil === esMovil) return;
      esMovil = ahoraMovil;
      setView(ahoraMovil ? 'day' : 'month');
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Filter citas for the current company & selected doctor
  const filteredCitas = citas.filter(c =>
    c.idCompania === activeCompanyId &&
    (selectedDoctorId === 0 || c.idUsuarioNutricionista === selectedDoctorId)
  );

  // Servicios activos de la empresa, para elegir en el formulario de cita y autocompletar duración
  const companyServicios = servicios.filter(s => s.idCompania === activeCompanyId && s.activo);
  // El selector solo ofrece servicios compatibles con el tipo de visita elegido en el formulario;
  // se conserva el ya elegido para no dejar el campo en blanco al editar una cita antigua.
  const variasEspecialidades = hayVariasEspecialidades(especialidades);
  const filtraPorEspecialidad = variasEspecialidades && !!formEspecialidad;
  const serviciosParaForm = companyServicios.filter(s =>
    (servicioCompatible(s.modalidad, formTipoVisita) && (!filtraPorEspecialidad || servicioDeEspecialidad(s.especialidad, formEspecialidad)))
    || s.id.toString() === formServicioId
  );
  // Profesionales que pueden atender la especialidad elegida (se conserva el ya asignado al editar)
  const profesionalesDeEmpresa = users.filter(u => u.idCompania === activeCompanyId && u.rol !== 'Contador');
  const profesionalesParaForm = profesionalesDeEmpresa.filter(u =>
    !filtraPorEspecialidad || profesionalAtiende(u.especialidad, formEspecialidad) || u.id === formDoctorId
  );

  // El traslado guardado solo sigue vigente si la cita ya era a domicilio y el punto no cambió.
  const ubicacionSinCambios =
    selectedCita?.tipoVisita === 'DOMICILIO' &&
    formTipoVisita === 'DOMICILIO' &&
    formDireccion.trim() === (selectedCita.direccionDomicilio ?? '').trim() &&
    formLat === (selectedCita.pacienteLat ?? null) &&
    formLng === (selectedCita.pacienteLng ?? null);

  // Solicitud hecha por el paciente en línea que el personal aún no confirma
  const esSolicitudEnLinea = (c: Cita) => c.origen === 'EN_LINEA' && c.estadoCita === 'PROGRAMADA';
  const TEXTO_EN_LINEA = 'En línea · por confirmar';

  // Casos abiertos del cliente elegido (más el ya ligado a la cita, aunque esté cerrado, para no perderlo al editar)
  const casosParaForm = esLegal
    ? casos.filter(c =>
        c.idCompania === activeCompanyId &&
        c.idPaciente === parseInt(formPatientId) &&
        (c.estado === 'ABIERTO' || c.id.toString() === formCasoId))
    : [];

  // Si el cliente cambia y el caso elegido ya no le pertenece, se limpia
  useEffect(() => {
    if (esLegal && casos.length > 0 && formCasoId && !casos.some(c => c.id.toString() === formCasoId && c.idPaciente === parseInt(formPatientId))) {
      setFormCasoId('');
    }
  }, [formPatientId, formCasoId, casos]);

  // Active SMTP Config
  const activeSmtp = smtpConfigs.find(s => s.idCompania === activeCompanyId) || {
    activo: false,
    proveedor: 'OTRO',
    smtpHost: '',
    smtpPort: 587,
    remitenteNombre: terminos ? capitalizar(terminos.empresa) : 'Clínica',
    remitenteCorreo: '',
    recordatorioHorasAntes: 24
  };

  // Helper: Date formatters. Fecha LOCAL: toISOString() la pasaba a UTC y en Costa Rica
  // (UTC-6) después de las 6 p. m. la vista Día mostraba las citas de mañana.
  const formatDateString = (date: Date) => {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  const todayStr = formatDateString(new Date());

  // Celdas y tarjetas del calendario son <div> clicables: se vuelven operables con Enter/Espacio
  const activarConTeclado = (fn: () => void) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      fn();
    }
  };

  const avisarBloqueo = (block: CalendarBlock, esDia: boolean) => {
    notify.info(`${esDia ? 'Este día está bloqueado' : 'Este horario está bloqueado'}${block.motivo ? `: ${block.motivo}` : '.'} Elija otra fecha u hora.`);
  };

  // Returns the block covering (dateStr, timeStr) for the currently-filtered specialist, or undefined.
  // No block shading applies when "Todos los Especialistas" (id 0) is selected — a block is only
  // meaningful in relation to one specific specialist's calendar.
  const isSlotBlocked = (dateStr: string, timeStr?: string): CalendarBlock | undefined => {
    if (selectedDoctorId === 0) return undefined;
    return calendarBlocks.find(b => {
      if (b.idCompania !== activeCompanyId || b.idUsuarioNutricionista !== selectedDoctorId) return false;
      if (dateStr < b.fechaInicio || dateStr > b.fechaFin) return false;
      if (!b.horaInicio || !b.horaFin) return true;
      if (!timeStr) return false;
      // Las celdas son de una hora: se marcan si el bloqueo toca cualquier parte de ella.
      const inicioCelda = aMinutosDelDia(timeStr);
      return bloqueoSolapa(b, dateStr, inicioCelda, inicioCelda + 60);
    });
  };

  // Navigation handlers
  const handlePrev = () => {
    const newDate = new Date(currentDate);
    if (view === 'day') {
      newDate.setDate(currentDate.getDate() - 1);
    } else if (view === 'week') {
      newDate.setDate(currentDate.getDate() - 7);
    } else {
      newDate.setMonth(currentDate.getMonth() - 1);
    }
    setCurrentDate(newDate);
  };

  const handleNext = () => {
    const newDate = new Date(currentDate);
    if (view === 'day') {
      newDate.setDate(currentDate.getDate() + 1);
    } else if (view === 'week') {
      newDate.setDate(currentDate.getDate() + 7);
    } else {
      newDate.setMonth(currentDate.getMonth() + 1);
    }
    setCurrentDate(newDate);
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  // Open creation form
  const handleOpenNewCita = (date?: string, timeSlot?: string, prellenado?: { idPaciente: number; idCaso: number | null }) => {
    setSelectedCita(null);
    // Una cita nueva parte sin persona elegida: preseleccionar a la primera de la lista permitía agendar a la equivocada
    setFormPatientId(prellenado ? prellenado.idPaciente.toString() : '');
    setFormCasoId(prellenado?.idCaso != null ? prellenado.idCaso.toString() : '');
    setFormDate(date || formatDateString(currentDate));
    setFormTime(timeSlot || '09:00');
    setFormDuration(30);
    setFormServicioId('');
    // Cita nueva: parte de la especialidad del usuario actual (que también es el profesional inicial)
    setFormEspecialidad(currentUser.especialidad || '');
    // Desde un caso (solo Legal) las notas parten con la referencia del caso; la persona puede editarlas
    const casoPrellenado = esLegal && prellenado?.idCaso != null ? casos.find(c => c.id === prellenado.idCaso) : undefined;
    setFormNotes(casoPrellenado ? `Caso: ${casoPrellenado.titulo}${casoPrellenado.numeroExpediente ? ` · Exp. ${casoPrellenado.numeroExpediente}` : ''}` : '');
    setFormStatus('PROGRAMADA');
    setFormDoctorId(currentUser.id);
    setFormTipoVisita('CONSULTORIO');
    setFormDireccion('');
    setFormLat(null);
    setFormLng(null);
    setFormDetalles('');
    setFormError('');
    setIsFormOpen(true);
  };

  // Cambia la modalidad; si el servicio elegido no es compatible con la nueva, se limpia
  const cambiarTipoVisita = (nuevo: 'CONSULTORIO' | 'DOMICILIO') => {
    setFormTipoVisita(nuevo);
    const elegido = companyServicios.find(s => s.id.toString() === formServicioId);
    if (elegido && !servicioCompatible(elegido.modalidad, nuevo)) setFormServicioId('');
  };

  // Cambia la especialidad; el profesional y el servicio elegidos se limpian si ya no son compatibles
  const cambiarEspecialidad = (nueva: string) => {
    setFormEspecialidad(nueva);
    if (!nueva) return;
    const servicio = companyServicios.find(s => s.id.toString() === formServicioId);
    if (servicio && !servicioDeEspecialidad(servicio.especialidad, nueva)) setFormServicioId('');
    const doctor = profesionalesDeEmpresa.find(u => u.id === formDoctorId);
    if (doctor && !profesionalAtiende(doctor.especialidad, nueva)) {
      // Sin profesional compatible el campo queda vacío (0) y se exige elegir uno al guardar
      const actual = profesionalesDeEmpresa.find(u => u.id === currentUser.id && profesionalAtiende(u.especialidad, nueva));
      const primero = profesionalesDeEmpresa.find(u => profesionalAtiende(u.especialidad, nueva));
      setFormDoctorId((actual ?? primero)?.id ?? 0);
    }
  };

  // Solicitud externa (desde un caso): abre el formulario con cliente y caso ya elegidos
  useEffect(() => {
    if (!citaInicial) return;
    handleOpenNewCita(undefined, undefined, citaInicial);
    onCitaInicialConsumida?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [citaInicial]);

  // Historial de la cita abierta. Si no está disponible (migración sin aplicar, sin conexión) simplemente no se muestra.
  useEffect(() => {
    if (!isFormOpen || !selectedCita) {
      setHistorialCita(null);
      return;
    }
    let vigente = true;
    fetch(`/api/citas/${selectedCita.id}/historial`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (vigente) setHistorialCita(data && Array.isArray(data.historial) ? data : null); })
      .catch(() => { if (vigente) setHistorialCita(null); });
    return () => { vigente = false; };
  }, [isFormOpen, selectedCita?.id, selectedCita?.estadoCita, selectedCita?.fechaHora, selectedCita?.idUsuarioNutricionista, citas.length]);

  // Cita abierta con sus datos más recientes (la copia de selectedCita no se actualiza al releer las citas).
  const citaAbierta = selectedCita ? (citas.find(c => c.id === selectedCita.id) ?? selectedCita) : null;
  const esSesionGratis = !!citaAbierta && citaAbierta.idTarjetaFidelidadCanje != null;

  // Premios de fidelidad disponibles para la cita abierta: solo si el programa está activo, la cita sigue sin
  // canjear, no está cancelada ni facturada y su servicio es el premio de alguna tarjeta completa del paciente.
  useEffect(() => {
    setPremiosDisponibles([]);
    if (!fidelidadActiva || !isFormOpen || !citaAbierta || citaAbierta.idTarjetaFidelidadCanje != null || citaAbierta.idServicio == null) return;
    if (!['PROGRAMADA', 'CONFIRMADA', 'COMPLETADA'].includes(citaAbierta.estadoCita)) return;
    let vigente = true;
    pedirFidelidad<TarjetasPacienteApi>(`/api/fidelidad/pacientes/${citaAbierta.idPaciente}/tarjetas`)
      .then(datos => {
        if (!vigente || !datos.fidelidadActiva) return;
        setPremiosDisponibles(datos.tarjetas.filter(t => t.estado === 'COMPLETA' && t.programa.idServicioPremio === citaAbierta.idServicio));
      })
      .catch(() => { /* sin fidelidad disponible (sin migrar, sin conexión o sin permiso): simplemente no se ofrece el canje */ });
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fidelidadActiva, isFormOpen, citaAbierta?.id, citaAbierta?.estadoCita, citaAbierta?.idServicio, citaAbierta?.idTarjetaFidelidadCanje]);

  const handleCanjearSesionGratis = async () => {
    if (!citaAbierta || premiosDisponibles.length === 0 || canjeando) return;
    const tarjeta = premiosDisponibles[0];
    if (!(await confirmar({
      title: 'Canjear sesión gratis',
      message: `La cita quedará completada como sesión gratis (${tarjeta.programa.nombre}) y no se factura. ¿Desea continuar?`,
      confirmText: 'Canjear'
    }))) return;
    setCanjeando(true);
    try {
      await pedirFidelidad(`/api/fidelidad/tarjetas/${tarjeta.id}/canjear`, { method: 'POST', body: { idCita: citaAbierta.id } });
      notify.success('Sesión gratis registrada. La cita quedó completada y no se factura.');
      setIsFormOpen(false);
      onCitaCanjeada?.();
    } catch (err: any) {
      setFormError(err.message || 'No se pudo canjear la sesión gratis.');
    } finally {
      setCanjeando(false);
    }
  };

  // Open edit form
  const handleOpenEditCita =(cita: Cita, e?: { stopPropagation: () => void }) => {
    e?.stopPropagation();
    setSelectedCita(cita);
    setFormPatientId(cita.idPaciente.toString());
    setFormCasoId(cita.idCaso != null ? cita.idCaso.toString() : '');

    const [d, t] = cita.fechaHora.split('T');
    setFormDate(d);
    setFormTime(t || '09:00');
    setFormDuration(cita.duracionMinutos);
    setFormServicioId(cita.idServicio != null ? cita.idServicio.toString() : '');
    setFormEspecialidad(cita.especialidad || '');
    setFormNotes(cita.notas);
    setFormStatus(cita.estadoCita);
    setFormDoctorId(cita.idUsuarioNutricionista);
    setFormTipoVisita(cita.tipoVisita === 'DOMICILIO' ? 'DOMICILIO' : 'CONSULTORIO');
    setFormDireccion(cita.direccionDomicilio ?? '');
    setFormLat(cita.pacienteLat ?? null);
    setFormLng(cita.pacienteLng ?? null);
    setFormDetalles(cita.domicilioDetalles ?? '');
    setFormError('');
    setIsFormOpen(true);
  };

  // Calendar block handlers
  const handleOpenNewBlock = () => {
    setSelectedBlock(null);
    setBlockFechaInicio(formatDateString(currentDate));
    setBlockEsVariosDias(false);
    setBlockFechaFin(formatDateString(currentDate));
    setBlockEsTodoElDia(true);
    setBlockHoraInicio('08:00');
    setBlockHoraFin('18:00');
    setBlockMotivo('');
    setBlockFormError('');
    setIsBlockFormOpen(true);
  };

  const handleOpenEditBlock = (block: CalendarBlock) => {
    setSelectedBlock(block);
    setBlockFechaInicio(block.fechaInicio);
    setBlockEsVariosDias(block.fechaFin !== block.fechaInicio);
    setBlockFechaFin(block.fechaFin);
    setBlockEsTodoElDia(!block.horaInicio || !block.horaFin);
    setBlockHoraInicio(block.horaInicio || '08:00');
    setBlockHoraFin(block.horaFin || '18:00');
    setBlockMotivo(block.motivo);
    setBlockFormError('');
    setIsBlockFormOpen(true);
  };

  const handleBlockFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBlockFormError('');
    const fechaFin = blockEsVariosDias ? blockFechaFin : blockFechaInicio;

    if (blockEsVariosDias && fechaFin < blockFechaInicio) {
      setBlockFormError('La fecha de fin no puede ser anterior a la fecha de inicio.');
      return;
    }
    if (!blockEsVariosDias && !blockEsTodoElDia && blockHoraFin <= blockHoraInicio) {
      setBlockFormError('La hora de fin debe ser posterior a la hora de inicio.');
      return;
    }

    // Alta: id 0, el servidor asigna el real
    const nextId = selectedBlock ? selectedBlock.id : 0;

    const savedBlock: CalendarBlock = {
      id: nextId,
      idCompania: activeCompanyId,
      idUsuarioNutricionista: currentUser.id,
      fechaInicio: blockFechaInicio,
      fechaFin,
      horaInicio: blockEsTodoElDia ? null : blockHoraInicio,
      horaFin: blockEsTodoElDia ? null : blockHoraFin,
      motivo: blockMotivo
    };

    onSaveCalendarBlock(savedBlock);
    setIsBlockFormOpen(false);
    notify.success(selectedBlock ? 'Bloqueo actualizado.' : 'Horario bloqueado.');
  };

  const handleDeleteBlock = async (id: number) => {
    const ok = await confirmar({
      title: '¿Eliminar este bloqueo?',
      message: 'El horario volverá a quedar disponible para agendar citas.',
      confirmText: 'Eliminar bloqueo',
      tone: 'danger'
    });
    if (!ok) return;
    onDeleteCalendarBlock(id);
    setIsBlockFormOpen(false);
    notify.success('Bloqueo eliminado.');
  };

  const myCalendarBlocks = calendarBlocks.filter(b => b.idCompania === activeCompanyId && b.idUsuarioNutricionista === currentUser.id);

  // Save changes. `estado` is a parameter (not read from `formStatus` directly)
  // so handleCancelarCita can force CANCELADA regardless of whatever the
  // status dropdown currently shows.
  const guardarCita = async (estado: Cita['estadoCita']) => {
    setFormError('');

    if (!formPatientId || !formDate || !formTime) {
      setFormError('Por favor complete todos los datos obligatorios.');
      return;
    }

    const patient = patients.find(p => p.id === parseInt(formPatientId));
    if (!patient) return;

    // Con varias especialidades la cita debe indicar cuál es (cancelar no la exige)
    if (variasEspecialidades && !formEspecialidad && estado !== 'CANCELADA') {
      setFormError('Elija la especialidad de la cita.');
      setTimeout(() => (document.querySelector('#agendacale-especialidad') as HTMLElement | null)?.focus(), 0);
      return;
    }
    if (!formDoctorId) {
      setFormError('Elija el profesional que atenderá la cita.');
      setTimeout(() => (document.querySelector('#agendacale-profesional-asignado') as HTMLElement | null)?.focus(), 0);
      return;
    }

    // Domicilio: el punto debe estar ubicado en Google y, si es nuevo o cambió, llevar detalles.
    // Solo se exige en alta, al cambiar a domicilio o al cambiar la ubicación: una cita antigua
    // sin cambios en su ubicación puede cambiar de estado o editarse sin re-ubicarla.
    if (formTipoVisita === 'DOMICILIO' && !(selectedCita && ubicacionSinCambios)) {
      const enfocar = (selector: string) => setTimeout(() => (document.querySelector(selector) as HTMLElement | null)?.focus(), 0);
      if (formLat == null || formLng == null) {
        setFormError('Busque y seleccione el punto de referencia en el buscador de Google.');
        enfocar('#agenda-domicilio-lugar');
        return;
      }
      if ((!selectedCita || !ubicacionSinCambios) && !formDetalles.trim()) {
        setFormError('Indique los detalles adicionales de la ubicación.');
        enfocar('[data-campo="domicilio-detalles"]');
        return;
      }
    }

    const fullFechaHora = `${formDate}T${formTime}`;

    const slotChanged = !selectedCita || selectedCita.fechaHora !== fullFechaHora || selectedCita.idUsuarioNutricionista !== formDoctorId;
    if (slotChanged) {
      const blockingBlock = calendarBlocks.find(b => {
        if (b.idCompania !== activeCompanyId || b.idUsuarioNutricionista !== formDoctorId) return false;
        // Se compara el intervalo completo de la cita [inicio, inicio + duración), no solo su hora de inicio.
        const inicioCita = aMinutosDelDia(formTime);
        return bloqueoSolapa(b, formDate, inicioCita, inicioCita + formDuration);
      });
      if (blockingBlock) {
        setFormError(`Este horario está bloqueado${blockingBlock.motivo ? `: ${blockingBlock.motivo}` : '.'} Elige otra fecha/hora.`);
        return;
      }

      const aMinutos = (hhmm: string) => {
        const [h, m] = hhmm.split(':').map(Number);
        return h * 60 + m;
      };
      const nuevoInicio = aMinutos(formTime);
      const nuevoFin = nuevoInicio + formDuration;
      const citaEnConflicto = citas.find(c => {
        if (c.id === selectedCita?.id) return false;
        if (c.idUsuarioNutricionista !== formDoctorId || c.estadoCita === 'CANCELADA') return false;
        const [citaFecha, citaHora] = c.fechaHora.split('T');
        if (citaFecha !== formDate) return false;
        const citaInicio = aMinutos(citaHora);
        const citaFin = citaInicio + c.duracionMinutos;
        return nuevoInicio < citaFin && nuevoFin > citaInicio;
      });
      if (citaEnConflicto) {
        setFormError('Este profesional ya tiene otra cita en ese horario. Elige otra fecha/hora.');
        return;
      }
    }

    // Los ids de citas son globales en la BD: uno inventado aquí podía coincidir con la cita de otra
    // empresa y el servidor la sobrescribiría. Una cita nueva va con id 0 y el servidor asigna el real.
    const nextId = selectedCita ? selectedCita.id : 0;

    const savedCita: Cita = {
      id: nextId,
      idCompania: activeCompanyId,
      idPaciente: patient.id,
      idUsuarioNutricionista: formDoctorId,
      idConsulta: selectedCita ? selectedCita.idConsulta : null,
      idServicio: formServicioId ? parseInt(formServicioId) : null,
      // Sin varias especialidades se conserva lo que ya tenía la cita (el formulario no lo muestra)
      especialidad: variasEspecialidades ? (formEspecialidad || null) : (selectedCita?.especialidad ?? null),
      fechaHora: fullFechaHora,
      duracionMinutos: formDuration,
      estadoCita: estado,
      notas: formNotes,
      tipoVisita: formTipoVisita,
      direccionDomicilio: formTipoVisita === 'DOMICILIO' ? formDireccion : null,
      pacienteLat: formTipoVisita === 'DOMICILIO' ? formLat : null,
      pacienteLng: formTipoVisita === 'DOMICILIO' ? formLng : null,
      domicilioDetalles: formTipoVisita === 'DOMICILIO' ? formDetalles.trim() : null,
      // El servidor recalcula el traslado; solo se conserva el valor si nada de la ubicación cambió
      tiempoTrasladoMinutos: ubicacionSinCambios ? selectedCita?.tiempoTrasladoMinutos ?? null : null,
      // Solo el perfil Legal liga citas a casos (el servidor valida que el caso sea del cliente);
      // los demás perfiles envían la cita exactamente como antes, sin el campo.
      ...(esLegal ? { idCaso: formCasoId ? parseInt(formCasoId) : null } : {})
    };

    // Se espera el guardado: el servidor valida (solape, fecha pasada, transiciones) y asigna el
    // id real, que la notificación necesita para encontrar la cita.
    let citaGuardada: Cita & { advertencia?: string };
    try {
      citaGuardada = await onSaveCita(savedCita);
    } catch (err: any) {
      setFormError(err?.message || 'No se pudo guardar la cita.');
      notify.error(err?.message || 'No se pudo guardar la cita.');
      return;
    }
    setIsFormOpen(false);
    notify.success(
      !selectedCita ? `Cita creada para ${patient.nombreCompleto}.` : estado === 'CANCELADA' && selectedCita.estadoCita !== 'CANCELADA' ? 'Cita cancelada.' : 'Cita actualizada.'
    );
    if (citaGuardada.advertencia) notify.warning(citaGuardada.advertencia);

    // --- Real SMTP Notification Triggers ---
    // Marcar una cita como atendida o no asistida es control interno: no se avisa al paciente
    // salvo que además cambie la fecha u hora.
    const soloCierreInterno =
      !!selectedCita &&
      (estado === 'COMPLETADA' || estado === 'NO_ASISTIO') &&
      selectedCita.fechaHora === savedCita.fechaHora;
    if (activeSmtp.activo && !soloCierreInterno) {
      let tipoNotif: 'CONFIRMACION' | 'CANCELACION' | 'MODIFICACION';
      if (!selectedCita) {
        tipoNotif = 'CONFIRMACION';
      } else if (selectedCita.estadoCita !== estado && estado === 'CANCELADA') {
        tipoNotif = 'CANCELACION';
      } else if (selectedCita.estadoCita === 'PROGRAMADA' && estado === 'CONFIRMADA') {
        tipoNotif = 'CONFIRMACION';
      } else {
        // Cambio de fecha u hora (y cualquier otra edición): MODIFICACION, como antes.
        // Solo se avisa si cambió algo que el paciente ve (no notas internas).
        if (!cambioVisibleParaPaciente(selectedCita, savedCita)) return;
        tipoNotif = 'MODIFICACION';
      }

      enviarNotificacionCita(tipoNotif, patient, citaGuardada);
    }
  };

  // Aviso por correo al paciente (confirmación, cancelación o modificación). El servidor agrega el enlace de
  // gestión y, en una reprogramación, la fecha anterior; un fallo aquí nunca deshace lo ya guardado.
  const enviarNotificacionCita = (tipoNotif: 'CONFIRMACION' | 'CANCELACION' | 'MODIFICACION', patient: Patient, cita: Cita) => {
    fetch('/api/notifications/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: 'CITA',
        idCompania: activeCompanyId,
        tipoNotif,
        patient,
        cita,
        estadoCita: cita.estadoCita
      })
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo enviar la notificación.');
        onTriggerNotification(data);
      })
      .catch((err: any) => {
        console.error('Error enviando notificación SMTP:', err);
        notify.warning('La cita se guardó, pero no se pudo enviar el aviso por correo. Revise Personalizar Clínica › Correo SMTP.');
      });
  };

  // Una cita COMPLETADA que ya tiene una factura real (no simulada/anulada) asociada es
  // historial fiscal — cambiarle el estado no anula esa factura, así que se advierte antes
  // de dejar seguir, en vez de bloquear (el personal puede necesitar corregir un estado
  // marcado por error).
  const facturaVigenteDeCita = (citaId: number) =>
    facturas.find(f => f.idCita === citaId && (f.estado === 'ACEPTADA' || f.estado === 'ENVIADA'));

  const confirmarCambioEstadoFacturada = async (cita: Cita | null, nuevoEstado: Cita['estadoCita']): Promise<boolean> => {
    if (!cita || cita.estadoCita !== 'COMPLETADA' || cita.estadoCita === nuevoEstado) return true;
    const factura = facturaVigenteDeCita(cita.id);
    if (!factura) return true;
    // El servidor rechaza cancelar una cita facturada: no se ofrece "Cambiar de todos modos".
    if (nuevoEstado === 'CANCELADA') {
      notify.warning(`Esta cita ya fue facturada (factura ${factura.consecutivo}). Para cancelarla primero hay que anular la factura o hacer una nota de crédito.`);
      return false;
    }
    return confirmar({
      title: 'Esta cita ya fue facturada',
      message: `Factura ${factura.consecutivo} (estado ${factura.estado}). Cambiar el estado de la cita NO anula esa factura.`,
      confirmText: 'Cambiar de todos modos',
      tone: 'warning'
    });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Toda cancelación lleva motivo: elegir "Cancelada" en el estado abre el mismo diálogo que el botón Cancelar cita.
    if (formStatus === 'CANCELADA' && selectedCita && selectedCita.estadoCita !== 'CANCELADA') {
      await handleCancelarCita();
      return;
    }
    if (!(await confirmarCambioEstadoFacturada(selectedCita, formStatus))) return;
    guardarCita(formStatus);
  };

  // Las citas nunca se eliminan de la agenda — solo cambian a estado CANCELADA (conserva el historial y dispara
  // la notificación de cancelación al paciente). Pide el motivo en un diálogo y usa POST /api/citas/:id/cancelar.
  const handleCancelarCita = async () => {
    if (!selectedCita) return;
    if (!(await confirmarCambioEstadoFacturada(selectedCita, 'CANCELADA'))) return;
    setCancelMotivo('');
    setCancelError('');
    setCancelarCitaAbierta(true);
  };

  const confirmarCancelacion = async () => {
    if (!selectedCita) return;
    const motivo = cancelMotivo.trim();
    if (!motivo) {
      setCancelError('Indique el motivo de la cancelación.');
      return;
    }
    const patient = patients.find(p => p.id === selectedCita.idPaciente);
    setCancelEnviando(true);
    setCancelError('');
    try {
      const cancelada = await onCancelarCita(selectedCita, motivo);
      setCancelarCitaAbierta(false);
      setIsFormOpen(false);
      notify.success('Cita cancelada.');
      if (activeSmtp.activo && patient) enviarNotificacionCita('CANCELACION', patient, cancelada);
    } catch (err: any) {
      setCancelError(err?.message || 'No se pudo cancelar la cita.');
    } finally {
      setCancelEnviando(false);
    }
  };

  // Cita nueva que nació de reprogramar la cancelada abierta (si ya existe, no se ofrece reprogramar otra vez).
  const citaDerivadaDe = (cita: Cita | null) => (cita ? citas.find(c => c.idCitaOrigen === cita.id) : undefined);
  const textoReprogramacion = (cita: Cita): string | null =>
    cita.idCitaOrigen ? 'Reprogramada desde otra cita' : citaDerivadaDe(cita) ? 'Reprogramada hacia otra cita' : null;

  const handleAbrirReprogramar = () => {
    if (!selectedCita) return;
    const manana = new Date();
    manana.setDate(manana.getDate() + 1);
    // Parte del mismo profesional si sigue atendiendo la especialidad de la cita; si no, el primero que la atienda.
    const conserva = profesionalesDeEmpresa.find(u => u.id === selectedCita.idUsuarioNutricionista && (!variasEspecialidades || profesionalAtiende(u.especialidad, selectedCita.especialidad)));
    const primero = profesionalesDeEmpresa.find(u => !variasEspecialidades || profesionalAtiende(u.especialidad, selectedCita.especialidad));
    setReprogDoctorId((conserva ?? primero)?.id ?? 0);
    setReprogFecha(formatDateString(manana));
    setReprogHora(selectedCita.fechaHora.split('T')[1] || '09:00');
    setReprogError('');
    setReprogAbierta(true);
  };

  const confirmarReprogramacion = async () => {
    if (!selectedCita) return;
    if (!reprogDoctorId) { setReprogError('Elija el profesional que atenderá la cita.'); return; }
    if (!reprogFecha || !reprogHora) { setReprogError('Elija la fecha y la hora de la cita nueva.'); return; }
    // Mismas comprobaciones de bloqueos y solapes que el formulario de la cita; el servidor las repite con lock.
    const inicio = aMinutosDelDia(reprogHora);
    const bloqueo = calendarBlocks.find(b => b.idCompania === activeCompanyId && b.idUsuarioNutricionista === reprogDoctorId && bloqueoSolapa(b, reprogFecha, inicio, inicio + selectedCita.duracionMinutos));
    if (bloqueo) {
      setReprogError(`Este horario está bloqueado${bloqueo.motivo ? `: ${bloqueo.motivo}` : '.'} Elija otra fecha u hora.`);
      return;
    }
    const choque = citas.find(c => {
      if (c.idUsuarioNutricionista !== reprogDoctorId || c.estadoCita === 'CANCELADA') return false;
      const [citaFecha, citaHora] = c.fechaHora.split('T');
      if (citaFecha !== reprogFecha) return false;
      const citaInicio = aMinutosDelDia(citaHora);
      return inicio < citaInicio + c.duracionMinutos && inicio + selectedCita.duracionMinutos > citaInicio;
    });
    if (choque) {
      setReprogError('Este profesional ya tiene otra cita en ese horario. Elija otra fecha u hora.');
      return;
    }
    const patient = patients.find(p => p.id === selectedCita.idPaciente);
    setReprogEnviando(true);
    setReprogError('');
    try {
      const nueva = await onReprogramarCita(selectedCita, `${reprogFecha}T${reprogHora}`, reprogDoctorId);
      setReprogAbierta(false);
      setIsFormOpen(false);
      notify.success('Cita reprogramada: se creó una cita nueva enlazada a la cancelada.');
      if (nueva.advertencia) notify.warning(nueva.advertencia);
      if (activeSmtp.activo && patient) enviarNotificacionCita('CONFIRMACION', patient, nueva);
    } catch (err: any) {
      setReprogError(err?.message || 'No se pudo reprogramar la cita.');
    } finally {
      setReprogEnviando(false);
    }
  };

  const ETIQUETA_ESTADO_CITA: Record<Cita['estadoCita'], string> = {
    PROGRAMADA: 'Programada (sin confirmar)',
    CONFIRMADA: 'Confirmada',
    CANCELADA: 'Cancelada',
    COMPLETADA: 'Completada (atendida)',
    NO_ASISTIO: 'No asistió'
  };
  const etiquetaEstadoCita = (estado: Cita['estadoCita']) => ETIQUETA_ESTADO_CITA[estado] ?? estado;

  const ETIQUETA_ACCION_HISTORIAL: Record<CitaHistorialItem['accion'], string> = {
    CREADA: 'Cita creada',
    REPROGRAMADA: 'Cita reprogramada',
    CANCELADA: 'Cita cancelada',
    ESTADO: 'Cambio de estado',
    REPROGRAMADA_DESDE_CANCELADA: 'Cita creada al reprogramar una cancelada'
  };

  // "YYYY-MM-DDTHH:MM" (hora de la clínica) o, con `instante`, una marca de tiempo ISO del servidor.
  const fechaHoraLegible = (valor?: string | null, instante = false): string => {
    if (!valor) return 'fecha desconocida';
    if (instante) {
      const d = new Date(valor);
      return isNaN(d.getTime()) ? valor : d.toLocaleString('es-CR', { dateStyle: 'medium', timeStyle: 'short' });
    }
    const [f, h] = valor.slice(0, 16).split('T');
    const [y, m, dia] = f.split('-').map(Number);
    return `${new Date(y, m - 1, dia).toLocaleDateString('es-CR', { day: 'numeric', month: 'short', year: 'numeric' })}${h ? ` ${h}` : ''}`;
  };

  const handleIniciarConsultaDesdeDialogo = (cita: Cita) => {
    const paciente = patients.find(p => p.id === cita.idPaciente);
    if (!paciente) return;
    setIsFormOpen(false);
    onStartConsultation(paciente, cita.id);
  };

  const handleAbrirFacturar = (cita: Cita) => {
    setFacturaCita(cita);
  };

  // Helper: Get color classes for appointment status
  const getStatusColor = (status: Cita['estadoCita']) => {
    switch (status) {
      case 'PROGRAMADA': return 'bg-info-soft border-info/25 text-info hover:brightness-95';
      case 'CONFIRMADA': return 'bg-brand-soft border-brand/30 text-brand-ink hover:brightness-95';
      case 'CANCELADA': return 'bg-surface-muted border-border text-fg-subtle line-through opacity-75 hover:opacity-100';
      case 'COMPLETADA': return 'bg-success-soft border-success/25 text-success hover:brightness-95';
      case 'NO_ASISTIO': return 'bg-warning-soft border-warning/30 text-warning hover:brightness-95';
      default: return 'bg-surface-muted border-border text-fg-muted';
    }
  };

  // Solicitud en línea por confirmar: violeta con borde punteado y barra lateral (no choca con los
  // colores de estado: celeste, marca, verde, ámbar y gris). El color no es la única señal: también
  // lleva el texto "En línea · por confirmar".
  const CLASE_EN_LINEA = 'bg-violet-50 border-violet-500 border-dashed border-l-4 text-violet-900 hover:brightness-95';
  const colorCita = (cita: Cita) => (esSolicitudEnLinea(cita) ? CLASE_EN_LINEA : getStatusColor(cita.estadoCita));

  const LEYENDA_COLORES: { clave: string; etiqueta: string; clase: string }[] = [
    { clave: 'EN_LINEA', etiqueta: TEXTO_EN_LINEA, clase: CLASE_EN_LINEA },
    { clave: 'PROGRAMADA', etiqueta: 'Programada', clase: getStatusColor('PROGRAMADA') },
    { clave: 'CONFIRMADA', etiqueta: 'Confirmada', clase: getStatusColor('CONFIRMADA') },
    { clave: 'COMPLETADA', etiqueta: 'Completada', clase: getStatusColor('COMPLETADA') },
    { clave: 'NO_ASISTIO', etiqueta: 'No asistió', clase: getStatusColor('NO_ASISTIO') },
    { clave: 'CANCELADA', etiqueta: 'Cancelada', clase: getStatusColor('CANCELADA') }
  ];

  // Rayado suave para horarios bloqueados (usa tokens, no colores fijos)
  const CLASE_BLOQUEO = 'bg-surface-muted bg-[repeating-linear-gradient(45deg,transparent,transparent_6px,var(--color-border)_6px,var(--color-border)_7px)]';
  // Foco visible común para celdas y tarjetas clicables
  const CLASE_FOCO = 'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand';

  // Línea de "hora actual" dentro de la celda de la hora h del día dateStr
  const lineaAhora = (dateStr: string, h: number) => {
    const ahora = new Date();
    if (dateStr !== todayStr || ahora.getHours() !== h) return null;
    return (
      <div
        className="absolute left-0 right-0 h-0.5 bg-brand z-10 pointer-events-none"
        style={{ top: `${(ahora.getMinutes() / 60) * 100}%` }}
        aria-hidden="true"
      >
        <span className="absolute -left-1 -top-[3px] w-2 h-2 rounded-full bg-brand" />
      </div>
    );
  };

  // Icono de modalidad: domicilio (Home) o consultorio (Building2)
  const iconoVisita = (cita: Cita, cls: string) =>
    cita.tipoVisita === 'DOMICILIO'
      ? <Home className={cls} aria-label="Visita a domicilio" role="img" />
      : <Building2 className={cls} aria-label={esLegal ? 'Oficina' : 'Consultorio'} role="img" />;

  // Helper: Month calculations
  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const startDay = new Date(year, month, 1).getDay(); // 0 is Sunday
    const totalDays = new Date(year, month + 1, 0).getDate();
    return { startDay, totalDays };
  };

  // --- RENDERING VIEWS ---

  // 1. MONTH VIEW
  const renderMonthView = () => {
    const { startDay, totalDays } = getDaysInMonth(currentDate);
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const days = [];
    // Previous month empty paddings
    for (let i = 0; i < startDay; i++) {
      days.push(<div key={`prev-${i}`} className="h-28 border-b border-r border-border bg-surface-muted/50 p-1"></div>);
    }

    // Days in current month
    for (let day = 1; day <= totalDays; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayCitas = filteredCitas.filter(c => c.fechaHora.startsWith(dateStr));
      const dayBlock = isSlotBlocked(dateStr);

      const isToday = dateStr === todayStr;
      const abrirDia = () => {
        if (dayBlock) { avisarBloqueo(dayBlock, true); return; }
        handleOpenNewCita(dateStr);
      };
      days.push(
        <div
          key={`day-${day}`}
          role="button"
          tabIndex={0}
          aria-label={`${day} de ${currentDate.toLocaleDateString('es-CR', { month: 'long' })}${isToday ? ', hoy' : ''}: ${dayCitas.length} cita${dayCitas.length === 1 ? '' : 's'}${dayBlock ? ', bloqueado' : '. Crear cita'}`}
          onClick={abrirDia}
          onKeyDown={activarConTeclado(abrirDia)}
          className={`h-28 border-b border-r border-border p-1.5 transition-colors cursor-pointer relative flex flex-col justify-between focus-visible:z-10 ${CLASE_FOCO} ${
            dayBlock ? CLASE_BLOQUEO : isToday ? 'bg-brand-soft/60 hover:bg-brand-soft' : 'hover:bg-surface-muted'
          }`}
        >
          <span className="text-xs font-semibold text-fg-muted flex items-center gap-1">
            <span className={isToday ? 'inline-flex items-center justify-center w-6 h-6 rounded-full bg-brand-solid text-brand-fg' : ''}>{day}</span>
            {dayBlock && <Lock className="w-3 h-3 text-fg-subtle" aria-hidden="true" />}
          </span>
          <div className="flex-1 overflow-y-auto space-y-1 mt-1 scrollbar-thin">
            {dayCitas.map(cita => {
              const patient = patients.find(p => p.id === cita.idPaciente);
              const time = cita.fechaHora.split('T')[1] || '00:00';
              const esDomicilio = cita.tipoVisita === 'DOMICILIO';
              return (
                <div
                  key={cita.id}
                  role="button"
                  tabIndex={0}
                  onClick={(e) => handleOpenEditCita(cita, e)}
                  onKeyDown={activarConTeclado(() => handleOpenEditCita(cita))}
                  className={`px-1 py-0.5 rounded-md text-caption font-semibold truncate border flex items-center gap-0.5 transition-colors ${CLASE_FOCO} ${colorCita(cita)}`}
                  title={`${esSolicitudEnLinea(cita) ? `${TEXTO_EN_LINEA} · ` : ''}${time} - ${patient?.nombreCompleto}${esDomicilio ? ` · Domicilio: ${cita.direccionDomicilio || 'sin dirección'}${cita.domicilioDetalles ? ` (${cita.domicilioDetalles})` : ''}` : ''}`}
                  aria-label={`Cita ${time} con ${patient?.nombreCompleto || persona.minuscula}, ${etiquetaEstadoCita(cita.estadoCita).toLowerCase()}${esSolicitudEnLinea(cita) ? ', solicitud en línea por confirmar' : ''}`}
                >
                  {esDomicilio && <Home className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />}
                  <span className="truncate">{time} - {patient?.nombreCompleto || persona.singular}</span>
                </div>
              );
            })}
          </div>
          {dayCitas.length > 0 && (
            <span className="absolute bottom-1 right-1 bg-surface-muted text-fg-muted text-caption font-semibold px-1.5 rounded-full tabular-nums ring-1 ring-inset ring-border" aria-hidden="true">
              {dayCitas.length}
            </span>
          )}
        </div>
      );
    }

    return (
      <div className="bg-surface rounded-card border border-border shadow-xs overflow-hidden">
        <div className="grid grid-cols-7 bg-surface-muted text-center font-semibold text-xs py-2.5 text-fg-muted border-b border-border" aria-hidden="true">
          <div>Dom</div>
          <div>Lun</div>
          <div>Mar</div>
          <div>Mié</div>
          <div>Jue</div>
          <div>Vie</div>
          <div>Sáb</div>
        </div>
        <div className="grid grid-cols-7">
          {days}
        </div>
      </div>
    );
  };

  // 2. WEEK VIEW
  const renderWeekView = () => {
    // Calculate Mon-Sun dates for the selected week
    const startOfWeek = new Date(currentDate);
    const day = startOfWeek.getDay();
    const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
    startOfWeek.setDate(diff);

    const weekDays = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      weekDays.push(d);
    }

    const hours = Array.from({ length: 11 }, (_, i) => 8 + i); // 8:00 AM to 6:00 PM

    return (
      <div className="bg-surface rounded-card border border-border shadow-xs overflow-hidden">
       {/* Pista visual: en pantallas angostas la semana se desplaza de lado */}
       <p className="md:hidden flex items-center justify-end gap-1 px-3 py-1.5 text-caption font-medium text-fg-muted border-b border-border bg-surface-muted/60">
         Deslice para ver toda la semana <ArrowRight className="w-3 h-3" aria-hidden="true" />
       </p>
       <div className="overflow-x-auto overscroll-x-contain">
        <div className="min-w-[760px]">
        <div className="grid grid-cols-8 bg-surface-muted border-b border-border text-center font-semibold text-xs py-2.5 text-fg-muted">
          <div className="border-r border-border flex items-center justify-center text-caption">Hora</div>
          {weekDays.map((wd, i) => {
            const isToday = formatDateString(wd) === todayStr;
            return (
              <div key={i} className={`flex flex-col py-1 ${isToday ? 'bg-brand-soft text-brand-ink rounded-lg mx-1 font-bold' : ''}`}>
                <span className="text-caption uppercase">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'][i]}</span>
                <span className="text-xs">{wd.getDate()}</span>
              </div>
            );
          })}
        </div>

        <div className="divide-y divide-border max-h-[500px] overflow-y-auto">
          {hours.map(h => {
            const timeStr = `${String(h).padStart(2, '0')}:00`;
            return (
              <div key={h} className="grid grid-cols-8 min-h-16">
                <div className="border-r border-border text-caption text-fg-subtle font-medium flex items-center justify-center bg-surface-muted/50 tabular-nums">
                  {timeStr}
                </div>
                {weekDays.map((wd, i) => {
                  const dateStr = formatDateString(wd);
                  const hourCitas = filteredCitas.filter(c => {
                    const [cDate, cTime] = c.fechaHora.split('T');
                    return cDate === dateStr && cTime.startsWith(String(h).padStart(2, '0'));
                  });

                  const slotBlock = isSlotBlocked(dateStr, timeStr);

                  const abrirHora = () => {
                    if (slotBlock) { avisarBloqueo(slotBlock, false); return; }
                    handleOpenNewCita(dateStr, timeStr);
                  };
                  return (
                    <div
                      key={i}
                      role="button"
                      tabIndex={0}
                      aria-label={`${wd.toLocaleDateString('es-CR', { weekday: 'long', day: 'numeric' })} a las ${timeStr}${slotBlock ? ', bloqueado' : hourCitas.length ? `, ${hourCitas.length} cita(s)` : ', disponible'}`}
                      onClick={abrirHora}
                      onKeyDown={activarConTeclado(abrirHora)}
                      className={`border-r border-border p-1 relative cursor-pointer min-h-16 flex flex-col gap-1 transition-colors focus-visible:z-10 ${CLASE_FOCO} ${
                        slotBlock ? CLASE_BLOQUEO : 'hover:bg-surface-muted'
                      }`}
                    >
                      {lineaAhora(dateStr, h)}
                      {slotBlock && hourCitas.length === 0 && (
                        <Lock className="w-3 h-3 text-fg-subtle m-auto" aria-hidden="true" />
                      )}
                      {hourCitas.map(cita => {
                        const patient = patients.find(p => p.id === cita.idPaciente);
                        const esDomicilio = cita.tipoVisita === 'DOMICILIO';
                        return (
                          <div
                            key={cita.id}
                            role="button"
                            tabIndex={0}
                            onClick={(e) => handleOpenEditCita(cita, e)}
                            onKeyDown={activarConTeclado(() => handleOpenEditCita(cita))}
                            aria-label={`Cita ${cita.fechaHora.split('T')[1]} con ${patient?.nombreCompleto || persona.minuscula}, ${etiquetaEstadoCita(cita.estadoCita).toLowerCase()}${esSolicitudEnLinea(cita) ? ', solicitud en línea por confirmar' : ''}`}
                            title={esSolicitudEnLinea(cita) ? `${TEXTO_EN_LINEA} · ${cita.fechaHora.split('T')[1]} - ${patient?.nombreCompleto}${esDomicilio && cita.domicilioDetalles ? ` · ${cita.domicilioDetalles}` : ''}` : undefined}
                            className={`p-1.5 rounded-lg text-caption font-semibold border leading-tight transition-colors ${CLASE_FOCO} ${colorCita(cita)}`}
                          >
                            <span className="flex items-center gap-1 font-semibold tabular-nums">
                              {iconoVisita(cita, 'w-3 h-3 shrink-0')}
                              {cita.fechaHora.split('T')[1]} ({cita.duracionMinutos}m)
                            </span>
                            <span className="block truncate">{patient?.nombreCompleto}</span>
                            {esSolicitudEnLinea(cita) && <span className="block truncate font-bold">{TEXTO_EN_LINEA}</span>}
                            {textoReprogramacion(cita) && <span className="flex items-center gap-0.5 truncate opacity-80"><RotateCcw className="w-2.5 h-2.5 shrink-0" aria-hidden="true" /><span className="truncate">{textoReprogramacion(cita)}</span></span>}
                            {esDomicilio && (
                              <span className="flex items-center gap-0.5 opacity-80 font-medium truncate" title={`${cita.direccionDomicilio || 'Visita a domicilio'}${cita.domicilioDetalles ? ` — ${cita.domicilioDetalles}` : ''}`}>
                                <MapPin className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">{cita.direccionDomicilio || 'Domicilio'}</span>
                                {urlUbicacionCita(cita) && (
                                  <a
                                    href={urlUbicacionCita(cita)!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    title={`Abrir ubicación del ${persona.minuscula}`}
                                    className="shrink-0 text-brand-ink"
                                    aria-label={`Abrir ubicación del ${persona.minuscula}`}
                                  >
                                    <Navigation className="w-2.5 h-2.5" aria-hidden="true" />
                                  </a>
                                )}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        </div>
       </div>
      </div>
    );
  };

  // 3. DAY VIEW (Recommended for Mobile)
  const renderDayView = () => {
    const dateStr = formatDateString(currentDate);
    const hours = Array.from({ length: 11 }, (_, i) => 8 + i); // 8:00 AM to 6:00 PM
    const dayCitas = filteredCitas.filter(c => c.fechaHora.startsWith(dateStr));

    return (
      <div className="space-y-4">
        {/* Quick Day summary cards */}
        <div className="bg-brand-soft border border-brand/20 rounded-card p-4 flex justify-between items-center shadow-xs">
          <div className="min-w-0">
            <span className="text-caption font-semibold text-brand-ink uppercase tracking-wider block">Resumen del día</span>
            <h3 className="text-sm font-semibold text-fg mt-0.5 first-letter:uppercase">
              {currentDate.toLocaleDateString('es-CR', { weekday: 'long', day: 'numeric', month: 'long' })}
            </h3>
          </div>
          <div className="bg-surface border border-brand/20 px-3.5 py-1.5 rounded-control text-center shrink-0">
            <span className="text-caption block font-semibold text-brand-ink uppercase">Citas</span>
            <span className="text-xl font-bold text-fg tabular-nums">{dayCitas.length}</span>
          </div>
        </div>

        {/* Timeline lists */}
        <div className="bg-surface rounded-card border border-border shadow-xs divide-y divide-border overflow-hidden">
          {hours.map(h => {
            const timeStr = `${String(h).padStart(2, '0')}:00`;
            const hourCitas = dayCitas.filter(c => {
              const [, cTime] = c.fechaHora.split('T');
              return cTime.startsWith(String(h).padStart(2, '0'));
            });
            const slotBlock = isSlotBlocked(dateStr, timeStr);
            const abrirHora = () => {
              if (slotBlock) { avisarBloqueo(slotBlock, false); return; }
              handleOpenNewCita(dateStr, timeStr);
            };

            return (
              <div key={h} className="flex min-h-14 sm:min-h-16">
                <div className="w-14 sm:w-20 shrink-0 border-r border-border text-xs text-fg-muted font-semibold flex items-start sm:items-center justify-center pt-3 sm:pt-0 bg-surface-muted/50 tabular-nums">
                  {timeStr}
                </div>
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={`${timeStr}${slotBlock ? ', bloqueado' : hourCitas.length ? `, ${hourCitas.length} cita(s)` : ', disponible. Crear cita'}`}
                  onClick={abrirHora}
                  onKeyDown={activarConTeclado(abrirHora)}
                  className={`flex-1 min-w-0 p-2 transition-colors cursor-pointer flex flex-col gap-1.5 relative ${CLASE_FOCO} ${
                    slotBlock ? CLASE_BLOQUEO : 'hover:bg-surface-muted'
                  }`}
                >
                  {lineaAhora(dateStr, h)}
                  {hourCitas.length === 0 ? (
                    slotBlock ? (
                      <span className="text-xs text-fg-muted font-semibold flex items-center gap-1 my-auto pl-2">
                        <Lock className="w-3 h-3" aria-hidden="true" /> Bloqueado{slotBlock.motivo ? `: ${slotBlock.motivo}` : ''}
                      </span>
                    ) : (
                      <span className="text-xs text-fg-subtle font-medium my-auto pl-2 flex items-center gap-1">
                        <Plus className="w-3 h-3" aria-hidden="true" /> Disponible
                      </span>
                    )
                  ) : (
                    hourCitas.map(cita => {
                      const patient = patients.find(p => p.id === cita.idPaciente);
                      const esDomicilio = cita.tipoVisita === 'DOMICILIO';
                      return (
                        <div
                          key={cita.id}
                          className={`p-3 rounded-control border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shadow-xs transition-colors ${colorCita(cita)}`}
                        >
                          {/* El área de información abre la cita; el botón "Iniciar consulta" queda como hermano (sin interactivos anidados) */}
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={(e) => handleOpenEditCita(cita, e)}
                            onKeyDown={activarConTeclado(() => handleOpenEditCita(cita))}
                            aria-label={`Gestionar cita de las ${cita.fechaHora.split('T')[1]} con ${patient?.nombreCompleto || persona.minuscula}, ${etiquetaEstadoCita(cita.estadoCita).toLowerCase()}${esSolicitudEnLinea(cita) ? ', solicitud en línea por confirmar' : ''}`}
                            className={`space-y-0.5 min-w-0 flex-1 cursor-pointer rounded-md ${CLASE_FOCO}`}
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold tabular-nums">{cita.fechaHora.split('T')[1]}</span>
                              <span className="text-caption font-semibold bg-surface/80 px-1.5 py-0.5 rounded-md border border-border text-fg-muted">{etiquetaEstadoCita(cita.estadoCita)}</span>
                              {esSolicitudEnLinea(cita) && (
                                <span className="text-caption font-bold bg-surface/80 px-1.5 py-0.5 rounded-md border border-dashed border-violet-500 text-violet-900">{TEXTO_EN_LINEA}</span>
                              )}
                              {textoReprogramacion(cita) && (
                                <span className="text-caption font-semibold bg-surface/80 px-1.5 py-0.5 rounded-md border border-border text-fg-muted flex items-center gap-0.5">
                                  <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                                  {textoReprogramacion(cita)}
                                </span>
                              )}
                              <span className="text-caption font-semibold uppercase bg-surface/80 text-fg-muted px-1.5 py-0.5 rounded-md border border-border flex items-center gap-0.5">
                                {esDomicilio ? <Home className="w-2.5 h-2.5" aria-hidden="true" /> : <Building2 className="w-2.5 h-2.5" aria-hidden="true" />}
                                {esDomicilio ? 'Domicilio' : esLegal ? 'Oficina' : 'Consultorio'}
                              </span>
                            </div>
                            <h4 className="text-base sm:text-sm font-semibold text-fg break-words">{patient?.nombreCompleto || persona.singular}</h4>
                            {variasEspecialidades && cita.especialidad && (
                              <p className="text-xs text-fg-muted">Especialidad: {cita.especialidad}</p>
                            )}
                            {esDomicilio && (
                              <p className="text-xs text-fg-muted font-medium max-w-sm flex flex-wrap items-center gap-x-1 gap-y-0.5">
                                <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span className="min-w-0 break-words">
                                  {cita.direccionDomicilio || 'Dirección no especificada'}
                                  {cita.tiempoTrasladoMinutos != null && ` · ${cita.tiempoTrasladoMinutos} min de traslado`}
                                </span>
                                {urlUbicacionCita(cita) && (
                                  <a
                                    href={urlUbicacionCita(cita)!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    title={`Abrir ubicación del ${persona.minuscula}`}
                                    className="shrink-0 flex items-center gap-0.5 text-brand-ink hover:underline font-semibold min-h-6"
                                  >
                                    <Navigation className="w-3 h-3" aria-hidden="true" />
                                    Abrir ubicación
                                  </a>
                                )}
                              </p>
                            )}
                            {esDomicilio && cita.domicilioDetalles && (
                              <p className="text-xs text-fg-muted max-w-sm break-words">Detalles: {cita.domicilioDetalles}</p>
                            )}
                            <p className="text-xs text-fg-muted line-clamp-2 sm:line-clamp-none sm:truncate max-w-sm">{cita.notas || 'Sin notas internas'}</p>
                          </div>

                          <div className="flex items-center gap-2 mt-1 sm:mt-0 [&>button]:w-full sm:[&>button]:w-auto">
                            {cita.idConsulta ? (
                              <Badge tone="success">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Consulta atendida
                              </Badge>
                            ) : esLegal ? null : (
                              <Button
                                size="sm"
                                onClick={(e: any) => {
                                  e.stopPropagation();
                                  if (patient) onStartConsultation(patient, cita.id);
                                }}
                                aria-label={`Iniciar consulta de ${patient?.nombreCompleto || persona.minuscula}`}
                                icon={<Activity className="w-4 h-4" aria-hidden="true" />}
                              >
                                Iniciar consulta
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    // pb-24 en móvil: el botón flotante "Nueva cita" no tapa el final de la página
    <div className="space-y-6 pb-24 md:pb-0">

      {/* Header toolbar */}
      <div className="-mb-2">
        <PageHeader
          title="Agenda y citas"
          description="Toque un día u horario libre para agendar; toque una cita para gestionarla."
          actions={
            <>
              <Button variant="outline" onClick={handleOpenNewBlock} icon={<Lock className="w-4 h-4" aria-hidden="true" />}>
                Bloquear horario
              </Button>
              {/* En móvil se usa el botón flotante (ver final del componente) */}
              <Button onClick={() => handleOpenNewCita()} icon={<Plus className="w-4 h-4" aria-hidden="true" />} className="max-md:hidden">
                Nueva cita
              </Button>
            </>
          }
        />
      </div>

      {/* Toolbar: navegación, rango, vista y filtro de profesional.
          Móvil: fila 1 = anterior/hoy/siguiente + vista; fila 2 = rango; fila 3 = profesional. */}
      <Card className="p-3 sm:p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 md:gap-3">
          <div className="order-1 flex items-center gap-1.5 shrink-0" role="group" aria-label="Navegación del calendario">
            <Button
              variant="outline"
              onClick={handlePrev}
              aria-label={view === 'month' ? 'Mes anterior' : view === 'week' ? 'Semana anterior' : 'Día anterior'}
              className="w-11 px-0"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </Button>
            <Button variant="outline" onClick={handleToday} className="px-3">Hoy</Button>
            <Button
              variant="outline"
              onClick={handleNext}
              aria-label={view === 'month' ? 'Mes siguiente' : view === 'week' ? 'Semana siguiente' : 'Día siguiente'}
              className="w-11 px-0"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
          <h3 className="order-3 w-full md:order-2 md:w-auto md:flex-1 min-w-0 text-base font-semibold tracking-tight text-fg first-letter:uppercase truncate" aria-live="polite">
            {view === 'month' && currentDate.toLocaleDateString('es-CR', { month: 'long', year: 'numeric' })}
            {view === 'week' && `Semana del ${currentDate.toLocaleDateString('es-CR', { day: 'numeric', month: 'short' })}`}
            {view === 'day' && currentDate.toLocaleDateString('es-CR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </h3>

          <div className="order-2 w-full sm:w-auto sm:flex-1 min-w-0 md:order-3 md:flex-none md:w-72">
            <SegmentedControl
              ariaLabel="Vista del calendario"
              size="sm"
              value={view}
              onChange={(v) => setView(v)}
              options={[
                { value: 'month', label: 'Mes' },
                { value: 'week', label: 'Semana' },
                { value: 'day', label: 'Día' }
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            <label htmlFor="filtro-profesional" className="text-xs font-semibold text-fg-muted shrink-0">Profesional</label>
            <Select
              id="filtro-profesional"
              value={selectedDoctorId}
              onChange={(e: any) => setSelectedDoctorId(parseInt(e.target.value))}
              wrapperClassName="w-full sm:w-64"
              className="min-h-11"
            >
              <option value={0}>Todos los especialistas</option>
              {users.filter(u => u.idCompania === activeCompanyId && u.rol !== 'Contador').map(doc => (
                <option key={doc.id} value={doc.id}>{doc.nombre}</option>
              ))}
            </Select>
          </div>

          <div title={esLegal ? 'Se configura en Personalizar Despacho › Correo' : 'Se configura en Personalizar Clínica › Correo'}>
            <Badge tone={activeSmtp.activo ? 'success' : 'neutral'} className="py-1">
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              Avisos por correo: {activeSmtp.activo ? 'activos' : 'apagados'}
            </Badge>
          </div>
        </div>
      </Card>

      {/* Leyenda de colores */}
      <ul aria-label="Leyenda de colores de las citas" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 -mt-2 text-caption font-medium text-fg-muted">
        {LEYENDA_COLORES.map(item => (
          <li key={item.clave} className="inline-flex items-center gap-1.5">
            <span className={`w-3.5 h-3.5 rounded border shrink-0 ${item.clase}`} aria-hidden="true" />
            {item.etiqueta}
          </li>
        ))}
        <li className="inline-flex items-center gap-1.5">
          <Home className="w-3.5 h-3.5" aria-hidden="true" /> A domicilio
        </li>
      </ul>

      {/* Render selected view */}
      {view === 'month' && renderMonthView()}
      {view === 'week' && renderWeekView()}
      {view === 'day' && renderDayView()}

      {/* Calendar Blocks List Section */}
      <Card>
        <CardBody className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-fg-subtle" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-fg">Bloqueos de agenda</h3>
            </div>
            <Badge>
              {myCalendarBlocks.length} activo{myCalendarBlocks.length !== 1 ? 's' : ''}
            </Badge>
          </div>

          {myCalendarBlocks.length === 0 ? (
            <EmptyState
              className="py-8 rounded-card border border-dashed border-border"
              icon={<Lock />}
              title="Sin horarios bloqueados"
              description='Use "Bloquear horario" para marcar fechas u horas no disponibles.'
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {myCalendarBlocks.map(block => (
                <div key={block.id} className="p-3.5 rounded-control border border-border bg-surface-muted/50 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-fg block">
                      {block.fechaInicio === block.fechaFin ? block.fechaInicio : `${block.fechaInicio} al ${block.fechaFin}`}
                      {block.horaInicio && block.horaFin ? ` · ${block.horaInicio} - ${block.horaFin}` : ' · Todo el día'}
                    </span>
                    {block.motivo && <span className="text-fg-muted block mt-0.5">{block.motivo}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenEditBlock(block)}
                    className="text-fg-muted hover:text-fg hover:bg-surface w-10 h-10 flex items-center justify-center rounded-lg shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-brand"
                    title="Editar o eliminar"
                    aria-label={`Editar o eliminar el bloqueo del ${block.fechaInicio}`}
                  >
                    <Edit className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Notification Logs History Section */}
      <Card>
        <CardBody className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-fg-subtle" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-fg">Correos enviados a {persona.minusculaPlural}</h3>
            </div>
            <Badge className="tabular-nums">
              {logs.filter(l => l.idCompania === activeCompanyId).length}
            </Badge>
          </div>

          {logs.filter(l => l.idCompania === activeCompanyId).length === 0 ? (
            <EmptyState
              className="py-8 rounded-card border border-dashed border-border"
              icon={<Mail />}
              title="Aún no se ha enviado ningún correo"
              description="Se registran aquí al agendar, modificar o cancelar citas con los avisos por correo activos."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-80 overflow-y-auto">
              {logs.filter(l => l.idCompania === activeCompanyId).map(log => (
                <div key={log.id} className="p-4 rounded-control border border-border bg-surface-muted/50 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={
                      log.tipo === 'CANCELACION' ? 'danger' :
                      log.tipo === 'CONFIRMACION' ? 'success' :
                      log.tipo === 'CONSULTA' ? 'brand' :
                      'info'
                    }>
                      {log.tipo}
                    </Badge>
                    <span className="text-caption text-fg-muted font-medium tabular-nums">
                      {new Date(log.enviadoEn).toLocaleString('es-CR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="font-semibold text-fg block break-words">Destinatario: <span className="font-normal text-fg-muted">{log.destinatario}</span></span>
                    <span className="font-semibold text-fg block break-words">Asunto: <span className="font-normal text-fg-muted">{log.asunto}</span></span>
                  </div>
                  <div className="bg-surface p-2.5 rounded-lg border border-border text-caption font-mono text-fg-muted whitespace-pre-wrap max-h-24 overflow-y-auto">
                    {log.cuerpo}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {/* SCHEDULING FORM MODAL */}
      <ResponsiveModal
        open={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={selectedCita ? 'Gestionar cita' : 'Nueva cita'}
        icon={<Clock aria-hidden="true" />}
        footer={
          <>
            {/* En móvil Facturar y Cerrar comparten fila; desde sm se integran a la fila de acciones */}
            <div className="flex gap-2 [&>*]:flex-1 sm:contents sm:[&>*]:flex-none">
              {selectedCita && (
                <Button
                  variant="outline"
                  onClick={() => handleAbrirFacturar(selectedCita)}
                  disabled={esSesionGratis}
                  title={esSesionGratis ? 'Sesión gratis de fidelidad: no se factura.' : undefined}
                  icon={<Receipt className="w-4 h-4" aria-hidden="true" />}
                  className="sm:mr-auto"
                >
                  Facturar
                </Button>
              )}
              <Button variant="secondary" onClick={() => setIsFormOpen(false)}>
                Cerrar
              </Button>
            </div>
            {selectedCita && selectedCita.estadoCita !== 'CANCELADA' && (
              selectedCita.idConsulta ? (
                <Badge tone="success">
                  <Check className="w-3 h-3" aria-hidden="true" />
                  Consulta atendida
                </Badge>
              ) : esLegal ? null : (
                <Button
                  variant="outline"
                  onClick={() => handleIniciarConsultaDesdeDialogo(selectedCita)}
                  aria-label={`Iniciar consulta de ${patients.find(p => p.id === selectedCita.idPaciente)?.nombreCompleto || persona.minuscula}`}
                  icon={<Activity className="w-4 h-4" aria-hidden="true" />}
                >
                  Iniciar consulta
                </Button>
              )
            )}
            <Button type="submit" form="form-cita-agenda" icon={<Check className="w-4 h-4" aria-hidden="true" />}>
              {selectedCita ? 'Guardar cambios' : 'Crear cita'}
            </Button>
          </>
        }
      >
            <form id="form-cita-agenda" onSubmit={handleFormSubmit} className="space-y-6">
              {formError && (
                <div role="alert" className="p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Solicitud hecha en línea por el paciente: se confirma con un clic */}
              {selectedCita && esSolicitudEnLinea(selectedCita) && (
                <div className="p-3 rounded-control border border-dashed border-violet-500 bg-violet-50 text-violet-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-sm font-semibold">Solicitud en línea por confirmar</p>
                  <Button type="button" onClick={() => guardarCita('CONFIRMADA')} icon={<Check className="w-4 h-4" aria-hidden="true" />}>
                    Confirmar solicitud
                  </Button>
                </div>
              )}

              {/* Fidelidad: la cita fue una sesión gratis, o el paciente tiene un premio disponible para este servicio */}
              {esSesionGratis && (
                <div role="note" className="p-3 rounded-control border border-success/25 bg-success-soft text-success text-sm font-semibold flex items-center gap-2">
                  <Gift className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Sesión gratis (fidelidad). No se factura.</span>
                </div>
              )}
              {!esSesionGratis && premiosDisponibles.length > 0 && (
                <div className="p-3 rounded-control border border-success/25 bg-success-soft text-success flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-sm font-semibold">Tiene una sesión gratis disponible ({premiosDisponibles[0].programa.nombre}).</p>
                  <Button type="button" onClick={handleCanjearSesionGratis} disabled={canjeando} icon={<Gift className="w-4 h-4" aria-hidden="true" />}>
                    {canjeando ? 'Canjeando…' : 'Canjear sesión gratis'}
                  </Button>
                </div>
              )}

              {/* Sección: paciente */}
              <section aria-labelledby="cita-sec-paciente" className="space-y-3">
              <h4 id="cita-sec-paciente" className="text-caption font-semibold uppercase tracking-wider text-fg-subtle">{persona.singular}</h4>
              <div>
                <label id="cita-paciente-label" htmlFor="cita-paciente" className="block text-xs font-semibold text-fg mb-1.5">{persona.singular} <span className="text-danger" aria-hidden="true">*</span></label>
                <SelectorPersona
                  id="cita-paciente"
                  personas={patients}
                  value={formPatientId ? parseInt(formPatientId) : null}
                  onChange={p => setFormPatientId(p.id.toString())}
                  singular={persona.singular}
                  plural={persona.plural}
                />
              </div>
              {esLegal && (
                <Field label="Caso (opcional)">
                  <Select
                    id="agendacale-caso"
                    value={formCasoId}
                    onChange={(e: any) => setFormCasoId(e.target.value)}
                    disabled={casosParaForm.length === 0}
                  >
                    <option value="">{casosParaForm.length === 0 ? '-- Sin casos abiertos para este cliente --' : '-- Sin caso asociado --'}</option>
                    {casosParaForm.map(c => (
                      <option key={c.id} value={c.id}>{c.numeroExpediente ? `${c.numeroExpediente} · ` : ''}{c.titulo}{c.estado === 'CERRADO' ? ' (cerrado)' : ''}</option>
                    ))}
                  </Select>
                </Field>
              )}
              </section>

              {/* Sección: fecha, hora y duración */}
              <section aria-labelledby="cita-sec-fecha" className="space-y-3">
              <h4 id="cita-sec-fecha" className="text-caption font-semibold uppercase tracking-wider text-fg-subtle">Fecha, hora y duración</h4>
              {/* minmax(0,1fr): las columnas pueden encoger sin que iOS recorte la fecha/hora */}
              <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] sm:grid-cols-[repeat(3,minmax(0,1fr))] gap-3">
                <Field label="Fecha" required className="col-span-2 sm:col-span-1">
                  <Input
                    id="agendacale-fecha"
                    type="date"
                    required
                    className="px-2.5!"
                    value={formDate}
                    onChange={(e: any) => setFormDate(e.target.value)}
                  />
                </Field>
                <Field label="Hora de inicio" required>
                  <Input
                    id="agendacale-hora-inicio"
                    type="time"
                    required
                    className="px-2.5!"
                    value={formTime}
                    onChange={(e: any) => setFormTime(e.target.value)}
                  />
                </Field>
                <Field label="Duración" required>
                  <Select
                    id="agendacale-duracion-min"
                    value={formDuration}
                    onChange={(e: any) => setFormDuration(parseInt(e.target.value))}
                  >
                    <option value={15}>15 minutos</option>
                    <option value={30}>30 minutos</option>
                    <option value={45}>45 minutos</option>
                    <option value={60}>60 minutos</option>
                    <option value={90}>90 minutos</option>
                    <option value={120}>120 minutos</option>
                  </Select>
                </Field>
              </div>
              </section>

              {/* Sección: tipo de visita y servicio */}
              <section aria-labelledby="cita-sec-visita" className="space-y-3">
              <h4 id="cita-sec-visita" className="text-caption font-semibold uppercase tracking-wider text-fg-subtle">{variasEspecialidades ? 'Especialidad, tipo de visita y servicio' : 'Tipo de visita y servicio'}</h4>
              {variasEspecialidades && (
                <Field label="Especialidad" required hint="Filtra los profesionales y servicios disponibles.">
                  <Select
                    id="agendacale-especialidad"
                    value={formEspecialidad}
                    onChange={(e: any) => cambiarEspecialidad(e.target.value)}
                    invalid={formError === 'Elija la especialidad de la cita.'}
                  >
                    <option value="">Elija la especialidad</option>
                    {especialidades.map(esp => <option key={esp} value={esp}>{esp}</option>)}
                  </Select>
                </Field>
              )}
              <div>
                <span id="cita-tipo-visita-label" className="block text-xs font-semibold text-fg mb-1.5">Tipo de visita</span>
                <SegmentedControl
                  ariaLabelledBy="cita-tipo-visita-label"
                  value={formTipoVisita}
                  onChange={cambiarTipoVisita}
                  options={[
                    { value: 'CONSULTORIO', label: esLegal ? 'En oficina' : 'En consultorio', icon: <Building2 /> },
                    { value: 'DOMICILIO', label: 'A domicilio', icon: <Home /> }
                  ]}
                />
              </div>

              {/* Ubicación de la visita a domicilio */}
              {formTipoVisita === 'DOMICILIO' && (
                <div className="p-3 rounded-control bg-warning-soft border border-warning/25 text-sm space-y-3">
                  <BuscadorLugar
                    id="agenda-domicilio-lugar"
                    label="Punto de referencia (búsqueda en Google)"
                    required
                    value={formDireccion}
                    lat={formLat}
                    lng={formLng}
                    onTextoCambia={texto => { setFormDireccion(texto); setFormLat(null); setFormLng(null); }}
                    onSeleccionar={lugar => { setFormDireccion(lugar.direccion); setFormLat(lugar.lat); setFormLng(lugar.lng); }}
                  />
                  <Field
                    label="Detalles adicionales de la ubicación"
                    required={!selectedCita || !ubicacionSinCambios}
                    hint={`${formDetalles.length}/500`}
                  >
                    <Textarea
                      data-campo="domicilio-detalles"
                      value={formDetalles}
                      onChange={(e: any) => setFormDetalles(e.target.value)}
                      placeholder="Ej.: casa esquinera color verde, portón negro, 2.º piso, timbre a la derecha"
                      maxLength={500}
                      rows={3}
                      className="resize-none"
                    />
                  </Field>
                  <p className="text-fg-muted">
                    {ubicacionSinCambios && selectedCita?.tiempoTrasladoMinutos != null
                      ? `Tiempo de traslado estimado: ${selectedCita.tiempoTrasladoMinutos} min`
                      : 'El tiempo de traslado se calculará al guardar.'}
                  </p>
                </div>
              )}

              {/* Servicio (opcional — autocompleta la duración de la cita) */}
              {companyServicios.length > 0 && (
                <Field label="Servicio">
                  <Select
                    id="agendacale-servicio"
                    value={formServicioId}
                    onChange={(e: any) => {
                      const val = e.target.value;
                      setFormServicioId(val);
                      const servicio = companyServicios.find(s => s.id === parseInt(val));
                      if (servicio) setFormDuration(servicio.duracionMinutos);
                    }}
                  >
                    <option value="">-- Sin servicio específico (duración manual) --</option>
                    {serviciosParaForm.map(s => (
                      <option key={s.id} value={s.id}>{s.nombre} ({s.duracionMinutos} min) · {s.precioVariable ? 'precio a convenir' : `${formatearColones(precioConIva(s.precio, ivaEfectivo(s, ivaPorDefecto)))} IVA incl.`}</option>
                    ))}
                  </Select>
                </Field>
              )}
              </section>

              {/* Sección: profesional y estado */}
              <section aria-labelledby="cita-sec-estado" className="space-y-3">
              <h4 id="cita-sec-estado" className="text-caption font-semibold uppercase tracking-wider text-fg-subtle">Profesional y estado</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Profesional asignado" required>
                  <Select
                    id="agendacale-profesional-asignado"
                    value={formDoctorId}
                    onChange={(e: any) => {
                      const id = parseInt(e.target.value);
                      setFormDoctorId(id);
                      // Sin especialidad elegida se toma la del profesional (si tiene una)
                      const doc = profesionalesDeEmpresa.find(u => u.id === id);
                      if (variasEspecialidades && !formEspecialidad && doc?.especialidad) setFormEspecialidad(doc.especialidad);
                    }}
                  >
                    {!formDoctorId && <option value="0">Elija el profesional</option>}
                    {profesionalesParaForm.map(doc => (
                      <option key={doc.id} value={doc.id}>{doc.nombre}{variasEspecialidades && doc.especialidad ? ` · ${doc.especialidad}` : ''}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Estado de la cita" required>
                  <Select
                    id="agendacale-estado-de-la-cita"
                    value={formStatus}
                    onChange={(e: any) => setFormStatus(e.target.value as Cita['estadoCita'])}
                  >
                    {(Object.keys(ETIQUETA_ESTADO_CITA) as Cita['estadoCita'][]).map(estado => (
                      <option key={estado} value={estado}>{ETIQUETA_ESTADO_CITA[estado]}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              </section>

              {/* Sección: notas */}
              <section aria-labelledby="cita-sec-notas" className="space-y-3">
              <h4 id="cita-sec-notas" className="text-caption font-semibold uppercase tracking-wider text-fg-subtle">Notas</h4>
              <Field label={`Notas internas de agenda (no se envían al ${persona.minuscula})`}>
                <Textarea
                  id="agendacale-notas-internas-de-agenda"
                  value={formNotes}
                  onChange={(e: any) => setFormNotes(e.target.value)}
                  placeholder={esLegal ? 'ej: Revisar avance del caso y documentos pendientes.' : 'ej: Paciente reporta dolor irradiado. Solicita enfoque suave.'}
                  rows={2}
                  className="resize-none"
                />
              </Field>
              </section>

              {/* Cancelación y reprogramación: motivo, vínculo con la cita de origen o la nueva, y el botón para reprogramar */}
              {selectedCita && (selectedCita.estadoCita === 'CANCELADA' || selectedCita.idCitaOrigen || citaDerivadaDe(selectedCita)) && (
                <section aria-labelledby="cita-sec-reprogramacion" className="space-y-2 rounded-control border border-border bg-surface-muted p-3">
                  <h4 id="cita-sec-reprogramacion" className="text-caption font-semibold uppercase tracking-wider text-fg-subtle">Cancelación y reprogramación</h4>
                  {selectedCita.estadoCita === 'CANCELADA' && (
                    <p className="text-sm text-fg">
                      Cancelada por {selectedCita.canceladaPor === 'PACIENTE' ? `el ${persona.minuscula}` : 'la clínica'}
                      {selectedCita.motivoCancelacion ? <>: <span className="text-fg-muted">{selectedCita.motivoCancelacion}</span></> : '.'}
                    </p>
                  )}
                  {(historialCita?.citaOrigen || selectedCita.idCitaOrigen) && (
                    <p className="text-sm text-fg flex items-start gap-1.5">
                      <RotateCcw className="w-4 h-4 mt-0.5 shrink-0 text-brand-ink" aria-hidden="true" />
                      <span>Reprogramada desde la cita del {fechaHoraLegible(historialCita?.citaOrigen?.fechaHora ?? citas.find(c => c.id === selectedCita.idCitaOrigen)?.fechaHora)}.</span>
                    </p>
                  )}
                  {(historialCita?.citaDerivada || citaDerivadaDe(selectedCita)) && (
                    <p className="text-sm text-fg flex items-start gap-1.5">
                      <RotateCcw className="w-4 h-4 mt-0.5 shrink-0 text-brand-ink" aria-hidden="true" />
                      <span>Reprogramada hacia la cita del {fechaHoraLegible(historialCita?.citaDerivada?.fechaHora ?? citaDerivadaDe(selectedCita)?.fechaHora)}.</span>
                    </p>
                  )}
                  {(selectedCita.estadoCita === 'CANCELADA' || selectedCita.estadoCita === 'NO_ASISTIO') && !historialCita?.citaDerivada && !citaDerivadaDe(selectedCita) && (
                    <Button type="button" variant="outline" onClick={handleAbrirReprogramar} icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}>
                      Reprogramar
                    </Button>
                  )}
                </section>
              )}
              {selectedCita && selectedCita.estadoCita === 'NO_ASISTIO' && !historialCita?.citaDerivada && !citaDerivadaDe(selectedCita) && !selectedCita.idCitaOrigen && (
                <div className="rounded-control border border-border bg-surface-muted p-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-fg-muted">El {persona.minuscula} no asistió: puede reprogramarle una cita nueva.</p>
                  <Button type="button" variant="outline" onClick={handleAbrirReprogramar} icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}>
                    Reprogramar
                  </Button>
                </div>
              )}

              {/* Historial de cambios de la cita */}
              {selectedCita && historialCita && historialCita.historial.length > 0 && (
                <section aria-labelledby="cita-sec-historial" className="space-y-2">
                  <h4 id="cita-sec-historial" className="text-caption font-semibold uppercase tracking-wider text-fg-subtle flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" aria-hidden="true" /> Historial de la cita
                  </h4>
                  <ol className="space-y-2">
                    {historialCita.historial.map(h => (
                      <li key={h.id} className="rounded-control border border-border p-2.5 text-sm">
                        <p className="font-semibold text-fg">{ETIQUETA_ACCION_HISTORIAL[h.accion] ?? h.accion}</p>
                        <p className="text-xs text-fg-muted">
                          {fechaHoraLegible(h.creadoEn, true)} · {h.origen === 'PACIENTE' ? `Por el ${persona.minuscula}` : h.origen === 'SISTEMA' ? 'Por el sistema' : `Por ${users.find(u => u.id === h.idUsuarioActor)?.nombre ?? 'la clínica'}`}
                        </p>
                        {h.fechaHoraAnterior && h.fechaHoraNueva && h.fechaHoraAnterior !== h.fechaHoraNueva && (
                          <p className="text-xs text-fg-muted">De {fechaHoraLegible(h.fechaHoraAnterior)} a {fechaHoraLegible(h.fechaHoraNueva)}</p>
                        )}
                        {h.idProfesionalAnterior != null && h.idProfesionalNuevo != null && h.idProfesionalAnterior !== h.idProfesionalNuevo && (
                          <p className="text-xs text-fg-muted">Profesional: {users.find(u => u.id === h.idProfesionalAnterior)?.nombre ?? 'otro'} a {users.find(u => u.id === h.idProfesionalNuevo)?.nombre ?? 'otro'}</p>
                        )}
                        {h.estadoAnterior && h.estadoNuevo && h.estadoAnterior !== h.estadoNuevo && (
                          <p className="text-xs text-fg-muted">Estado: {etiquetaEstadoCita(h.estadoAnterior as Cita['estadoCita'])} a {etiquetaEstadoCita(h.estadoNuevo as Cita['estadoCita'])}</p>
                        )}
                        {h.detalle && <p className="text-xs text-fg-muted break-words">{h.detalle}</p>}
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {/* Acción destructiva separada de la barra de guardar */}
              {selectedCita && selectedCita.estadoCita !== 'CANCELADA' && (
                <div className="pt-3 border-t border-dashed border-danger/30 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-fg-muted">La cita no se elimina: queda en el historial como cancelada.</p>
                  <button
                    type="button"
                    onClick={handleCancelarCita}
                    className="min-h-11 px-3 rounded-control text-danger hover:bg-danger-soft text-sm font-semibold flex items-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-danger"
                  >
                    <Ban className="w-4 h-4" aria-hidden="true" />
                    Cancelar cita
                  </button>
                </div>
              )}
            </form>
      </ResponsiveModal>

      {/* CANCELAR CON MOTIVO */}
      <ResponsiveModal
        open={cancelarCitaAbierta}
        onClose={() => { if (!cancelEnviando) setCancelarCitaAbierta(false); }}
        title="Cancelar cita"
        icon={<Ban aria-hidden="true" />}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelarCitaAbierta(false)} disabled={cancelEnviando}>
              Volver
            </Button>
            <Button variant="danger" onClick={confirmarCancelacion} loading={cancelEnviando} disabled={!cancelMotivo.trim()} icon={<Ban className="w-4 h-4" aria-hidden="true" />}>
              Cancelar cita
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {cancelError && (
            <div role="alert" className="p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{cancelError}</span>
            </div>
          )}
          <p className="text-sm text-fg-muted">
            La cita no se elimina: queda en el historial con estado Cancelada y, si los correos están activos, se avisa al {persona.minuscula}.
          </p>
          <Field label="Motivo de la cancelación" required hint="Queda registrado en el historial de la cita.">
            <Textarea
              id="agendacale-motivo-cancelacion"
              value={cancelMotivo}
              onChange={(e: any) => setCancelMotivo(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="ej: El profesional no podrá atender ese día."
            />
          </Field>
        </div>
      </ResponsiveModal>

      {/* REPROGRAMAR UNA CITA CANCELADA O NO ASISTIDA (crea una cita nueva enlazada) */}
      <ResponsiveModal
        open={reprogAbierta}
        onClose={() => { if (!reprogEnviando) setReprogAbierta(false); }}
        title="Reprogramar cita"
        icon={<RotateCcw aria-hidden="true" />}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReprogAbierta(false)} disabled={reprogEnviando}>
              Volver
            </Button>
            <Button onClick={confirmarReprogramacion} loading={reprogEnviando} icon={<Check className="w-4 h-4" aria-hidden="true" />}>
              Crear cita nueva
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {reprogError && (
            <div role="alert" className="p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{reprogError}</span>
            </div>
          )}
          <p className="text-sm text-fg-muted">
            La cita cancelada no cambia: se crea una cita nueva enlazada a ella con los mismos datos del {persona.minuscula}, servicio y modalidad. Solo se puede reprogramar una vez.
          </p>
          <Field label="Profesional" required>
            <Select id="agendacale-reprog-profesional" value={reprogDoctorId} onChange={(e: any) => setReprogDoctorId(parseInt(e.target.value))}>
              {!reprogDoctorId && <option value="0">Elija el profesional</option>}
              {profesionalesDeEmpresa
                .filter(u => !variasEspecialidades || profesionalAtiende(u.especialidad, selectedCita?.especialidad ?? null) || u.id === reprogDoctorId)
                .map(doc => (
                  <option key={doc.id} value={doc.id}>{doc.nombre}{variasEspecialidades && doc.especialidad ? ` · ${doc.especialidad}` : ''}</option>
                ))}
            </Select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Fecha" required>
              <Input id="agendacale-reprog-fecha" type="date" className="px-2.5!" min={todayStr} value={reprogFecha} onChange={(e: any) => setReprogFecha(e.target.value)} />
            </Field>
            <Field label="Hora" required>
              <Input id="agendacale-reprog-hora" type="time" className="px-2.5!" value={reprogHora} onChange={(e: any) => setReprogHora(e.target.value)} />
            </Field>
          </div>
          {selectedCita && (
            <p className="text-xs text-fg-muted">Duración: {selectedCita.duracionMinutos} min. El servidor revisa que no choque con otra cita ni con un bloqueo de agenda.</p>
          )}
        </div>
      </ResponsiveModal>

      {facturaCita && (
        <FacturarModal
          idCompania={activeCompanyId}
          idPaciente={facturaCita.idPaciente}
          idCita={facturaCita.id}
          citaSesionGratis={(citas.find(c => c.id === facturaCita.id) ?? facturaCita).idTarjetaFidelidadCanje != null}
          nombrePaciente={patients.find(p => p.id === facturaCita.idPaciente)?.nombreCompleto || persona.singular}
          paciente={patients.find(p => p.id === facturaCita.idPaciente) ?? null}
          etiquetaPersona={persona.singular}
          servicios={companyServicios}
          ivaPorDefecto={ivaPorDefecto}
          plazoCreditoDefecto={plazoCreditoDefecto}
          cantidadesIniciales={facturaCita.idServicio ? { [facturaCita.idServicio]: 1 } : {}}
          onCrearFactura={onCrearFactura}
          onVerificarEstadoFactura={onVerificarEstadoFactura}
          onClose={() => setFacturaCita(null)}
          themeColor={themeColor}
        />
      )}

      <ResponsiveModal
        open={isBlockFormOpen}
        onClose={() => setIsBlockFormOpen(false)}
        title={selectedBlock ? 'Editar bloqueo de agenda' : 'Bloquear horario'}
        icon={<Lock aria-hidden="true" />}
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsBlockFormOpen(false)}>
              Cerrar
            </Button>
            <Button type="submit" form="form-bloqueo-agenda" icon={<Check className="w-4 h-4" aria-hidden="true" />}>
              {selectedBlock ? 'Guardar cambios' : 'Bloquear'}
            </Button>
          </>
        }
      >
            <form id="form-bloqueo-agenda" onSubmit={handleBlockFormSubmit} className="space-y-4">
              {blockFormError && (
                <div role="alert" className="p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{blockFormError}</span>
                </div>
              )}

              <Field label="Fecha de inicio" required>
                <Input
                  id="agendacale-fecha-de-inicio"
                  type="date"
                  required
                  className="px-2.5!"
                  value={blockFechaInicio}
                  onChange={(e: any) => setBlockFechaInicio(e.target.value)}
                />
              </Field>

              <div className="flex items-center gap-1">
                <input
                  type="checkbox"
                  id="blockEsVariosDias"
                  checked={blockEsVariosDias}
                  onChange={(e) => {
                    setBlockEsVariosDias(e.target.checked);
                    if (e.target.checked) {
                      setBlockEsTodoElDia(true);
                    }
                  }}
                  className="rounded accent-brand-solid w-5 h-5 cursor-pointer shrink-0"
                />
                <label htmlFor="blockEsVariosDias" className="text-sm font-medium text-fg cursor-pointer min-h-10 flex items-center pl-2 flex-1">Bloquear varios días (ej. vacaciones)</label>
              </div>

              {blockEsVariosDias && (
                <Field label="Fecha de fin" required>
                  <Input
                    id="agendacale-fecha-de-fin"
                    type="date"
                    required
                    className="px-2.5!"
                    value={blockFechaFin}
                    onChange={(e: any) => setBlockFechaFin(e.target.value)}
                  />
                </Field>
              )}

              {!blockEsVariosDias && (
                <div className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    id="blockEsTodoElDia"
                    checked={blockEsTodoElDia}
                    onChange={(e) => setBlockEsTodoElDia(e.target.checked)}
                    className="rounded accent-brand-solid w-5 h-5 cursor-pointer shrink-0"
                  />
                  <label htmlFor="blockEsTodoElDia" className="text-sm font-medium text-fg cursor-pointer min-h-10 flex items-center pl-2 flex-1">Todo el día</label>
                </div>
              )}

              {!blockEsVariosDias && !blockEsTodoElDia && (
                <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-3">
                  <Field label="Hora de inicio" required>
                    <Input
                      id="agendacale-hora-inicio-2"
                      type="time"
                      required
                      className="px-2.5!"
                      value={blockHoraInicio}
                      onChange={(e: any) => setBlockHoraInicio(e.target.value)}
                    />
                  </Field>
                  <Field label="Hora de fin" required>
                    <Input
                      id="agendacale-hora-fin"
                      type="time"
                      required
                      className="px-2.5!"
                      value={blockHoraFin}
                      onChange={(e: any) => setBlockHoraFin(e.target.value)}
                    />
                  </Field>
                </div>
              )}

              <Field label="Motivo (opcional)">
                <Input
                  id="agendacale-motivo-opcional"
                  type="text"
                  value={blockMotivo}
                  onChange={(e: any) => setBlockMotivo(e.target.value)}
                  placeholder="ej: Vacaciones, Capacitación, Cita personal"
                />
              </Field>

              {/* Acción destructiva separada de la barra de guardar */}
              {selectedBlock && (
                <div className="pt-3 border-t border-dashed border-danger/30 flex justify-start">
                  <button
                    type="button"
                    onClick={() => handleDeleteBlock(selectedBlock.id)}
                    className="min-h-11 px-3 -ml-3 rounded-control text-danger hover:bg-danger-soft text-sm font-semibold flex items-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-danger"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    Eliminar bloqueo
                  </button>
                </div>
              )}
            </form>
      </ResponsiveModal>

      {/* Botón flotante "Nueva cita": solo en móvil (en escritorio queda el del encabezado) */}
      <button
        type="button"
        onClick={() => handleOpenNewCita()}
        className="md:hidden fixed right-4 bottom-safe z-30 inline-flex items-center gap-2 min-h-14 pl-4 pr-5 rounded-full bg-brand-solid text-brand-fg text-sm font-semibold shadow-lg active:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand print:hidden"
      >
        <Plus className="w-5 h-5" aria-hidden="true" />
        Nueva cita
      </button>

    </div>
  );
}
