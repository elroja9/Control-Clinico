import React, { useEffect, useState } from 'react';
import { Stethoscope, Building, Building2, Home, User as UserIcon, Calendar, MapPin, Check, ArrowLeft, ArrowRight, Loader2, AlertCircle, ListChecks, Clock, MessageCircle, ChevronUp, ReceiptText, PartyPopper } from 'lucide-react';
import { servicioCompatible } from '../utils/modalidad';
import { hayVariasEspecialidades, profesionalAtiende, servicioDeEspecialidad } from '../utils/especialidades';
import { enlaceWhatsapp } from '../utils/whatsapp';
import { aceptaReservaEnLinea, normalizarReservasEnLinea, tiposVisitaEnLinea } from '../utils/reservasEnLinea';
import type { ReservasEnLinea, TipoVisita } from '../utils/reservasEnLinea';
import { formatearColones } from '../utils/precios';
import { terminosEmpresa, capitalizar, type TerminosEmpresa } from '../utils/terminosEmpresa';
import { Avatar } from './ui/Avatar';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Field } from './ui/Field';
import { Input } from './ui/Input';
import { Textarea } from './ui/Textarea';
import { BuscadorLugar } from './ui/BuscadorLugar';
import { SegmentedControl } from './ui/SegmentedControl';
import { cx } from './ui/cx';

interface ClinicaPublica {
  id: number;
  nombreComercial: string;
  perfilCompania: string;
  logoUrl: string;
  colorPrimario: string;
  colorSidebar: string;
  reservaAutoConsultorio?: boolean;
  reservaAutoDomicilio?: boolean;
  reservasEnLinea?: ReservasEnLinea;
  whatsappReservas?: string | null;
  mensajeWhatsappReservas?: string | null;
  terminos?: TerminosEmpresa | null;
  especialidades?: string[];
}

interface ProfesionalPublico {
  id: number;
  nombre: string;
  rol: string;
  aceptaDomicilio: boolean;
  especialidad?: string | null;
}

interface ServicioPublico {
  id: number;
  nombre: string;
  precio: number;
  precioConIva: number;
  duracionMinutos: number;
  modalidad?: 'CONSULTORIO' | 'DOMICILIO' | 'AMBOS';
  precioVariable?: boolean;
  especialidad?: string | null;
}

// Un servicio de precio variable (o sin precio fijo) se fija al atender: no se muestra como ₡0,00.
// El precio variable aplica a todo perfil. En Legal, un servicio sin tarifa fija (₡0) también se
// ofrece «a convenir»; en los demás perfiles un precio fijo en 0 se muestra como siempre.
const esPrecioAConvenir = (s: Pick<ServicioPublico, 'precio' | 'precioConIva' | 'precioVariable'>, esLegal: boolean) =>
  s.precioVariable === true || (esLegal && !((s.precioConIva ?? s.precio) > 0));
const textoPrecioServicio = (s: Pick<ServicioPublico, 'precio' | 'precioConIva' | 'precioVariable'>, esLegal: boolean) =>
  esPrecioAConvenir(s, esLegal) ? 'Precio a convenir' : formatearColones(s.precioConIva ?? s.precio);

// Pasos 1=clínica, 2=profesional, 3=servicio (se salta si la empresa no tiene
// catálogo de servicios activos), 4=tipo de visita + horario, 5=dirección de
// domicilio (solo si aplica), 6=datos del paciente, 7=confirmación.
// 0 = la clínica elegida no recibe reservas en línea (pantalla informativa, sin pasos).
// 8 = especialidad (solo en clínicas con varias); va justo después de la clínica, antes del profesional.
type Paso = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

// Tipo de visita inicial: siempre uno que la clínica acepte reservar en línea.
const tipoInicial = (c?: ClinicaPublica): TipoVisita => tiposVisitaEnLinea(normalizarReservasEnLinea(c?.reservasEnLinea))[0] ?? 'CONSULTORIO';

// Tipo de visita válido para la clínica y el profesional: conserva el actual si es válido; si no, usa uno permitido.
const tipoValidoPara = (c: ClinicaPublica | undefined, p: ProfesionalPublico | undefined, actual: TipoVisita): TipoVisita => {
  const permitidos = tiposVisitaEnLinea(normalizarReservasEnLinea(c?.reservasEnLinea));
  // Si la reserva a domicilio es por WhatsApp no se exige que el profesional tenga ubicación configurada.
  const sinDomicilio = !!p && c?.reservaAutoDomicilio !== false && !p.aceptaDomicilio;
  const validos = permitidos.filter(t => !(t === 'DOMICILIO' && sinDomicilio));
  return validos.includes(actual) ? actual : (validos[0] ?? permitidos[0] ?? 'CONSULTORIO');
};

// Fecha local YYYY-MM-DD: toISOString() usa UTC y de noche en Costa Rica ya marcaba el día siguiente
const aFechaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fechaLocalHoy = () => aFechaLocal(new Date());

export default function PublicBooking() {
  const [pasoInterno, setPaso] = useState<Paso>(1);
  const [error, setError] = useState('');
  const [cargandoClinicas, setCargandoClinicas] = useState(true);
  // Hoja inferior con el resumen de la reserva (solo móvil)
  const [resumenAbierto, setResumenAbierto] = useState(false);

  // Cambiar de paso limpia el error del paso anterior y vuelve arriba (en móvil el
  // botón "Continuar" suele quedar al fondo de la pantalla)
  const irAPaso = (p: Paso) => {
    setError('');
    setPaso(p);
    setResumenAbierto(false);
    window.scrollTo({ top: 0 });
  };
  const [submitting, setSubmitting] = useState(false);

  const [clinicas, setClinicas] = useState<ClinicaPublica[]>([]);
  const [clinicaId, setClinicaId] = useState<number | null>(null);

  const [profesionales, setProfesionales] = useState<ProfesionalPublico[]>([]);
  const [profesionalId, setProfesionalId] = useState<number | null>(null);
  const [especialidadElegida, setEspecialidadElegida] = useState<string | null>(null);

  const [servicios, setServicios] = useState<ServicioPublico[]>([]);
  const [servicioId, setServicioId] = useState<number | null>(null);

  const [tipoVisitaElegido, setTipoVisitaElegido] = useState<TipoVisita>('CONSULTORIO');
  const [fecha, setFecha] = useState(fechaLocalHoy);
  const [horariosDisponibles, setHorariosDisponibles] = useState<string[]>([]);
  const [horaSeleccionada, setHoraSeleccionada] = useState('');
  const [cargandoHorarios, setCargandoHorarios] = useState(false);

  const [direccionDomicilio, setDireccionDomicilio] = useState('');
  const [pacienteLat, setPacienteLat] = useState<number | null>(null);
  const [pacienteLng, setPacienteLng] = useState<number | null>(null);
  const [domicilioDetalles, setDomicilioDetalles] = useState('');

  const [cedula, setCedula] = useState('');
  const [tipoIdentificacion, setTipoIdentificacion] = useState<'01' | '02' | '03' | '04' | 'EXT'>('01');
  const [nombreCompleto, setNombreCompleto] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correoElectronico, setCorreoElectronico] = useState('');
  const [pacienteEncontrado, setPacienteEncontrado] = useState(false);
  const [nombrePacienteExistente, setNombrePacienteExistente] = useState('');

  const [citaCreada, setCitaCreada] = useState<any>(null);

  const clinica = clinicas.find(c => c.id === clinicaId);
  const profesional = profesionales.find(p => p.id === profesionalId);
  // Textos por perfil de la empresa elegida (genéricos mientras no hay una elegida)
  const termino = terminosEmpresa(clinica);
  const esLegalClinica = !!termino;
  // Solo la etiqueta (el valor enviado sigue siendo CONSULTORIO): un despacho atiende en «oficina»
  const lugarCita = esLegalClinica ? 'oficina' : 'consultorio';

  const reservasEnLinea = normalizarReservasEnLinea(clinica?.reservasEnLinea);
  const tiposPermitidos = tiposVisitaEnLinea(reservasEnLinea);
  // Clínica sin reservas en línea (p. ej. por enlace directo): pantalla informativa, sin pasos.
  const clinicaCerrada = !!clinica && reservasEnLinea === 'NINGUNA';
  const paso: Paso = clinicaCerrada ? 0 : pasoInterno;
  // Valor efectivo: siempre un tipo permitido por la clínica y atendible por el profesional elegido.
  const tipoVisita = tipoValidoPara(clinica, profesional, tipoVisitaElegido);
  // Con solo domicilio y reserva automática, el profesional debe tener su ubicación configurada.
  const soloDomicilioAutomatico = reservasEnLinea === 'SOLO_DOMICILIO' && clinica?.reservaAutoDomicilio !== false;
  const clinicasVisibles = clinicas.filter(c => normalizarReservasEnLinea(c.reservasEnLinea) !== 'NINGUNA');
  // Especialidades: el paso y los filtros solo existen cuando la clínica tiene varias.
  const especialidadesClinica = clinica?.especialidades ?? [];
  const variasEspecialidades = hayVariasEspecialidades(especialidadesClinica);
  const especialidadActiva = variasEspecialidades ? especialidadElegida : null;
  const profesionalesVisibles = variasEspecialidades
    ? profesionales.filter(p => profesionalAtiende(p.especialidad, especialidadElegida))
    : profesionales;
  // Primer paso tras elegir la clínica
  const pasoTrasClinica = (c?: ClinicaPublica): Paso => (hayVariasEspecialidades(c?.especialidades) ? 8 : 2);

  useEffect(() => {
    fetch('/api/public/clinicas')
      .then(res => res.json())
      .then((data: ClinicaPublica[]) => {
        setClinicas(data);
        const clinicaParam = new URLSearchParams(window.location.search).get('clinica');
        if (clinicaParam) {
          const preseleccionada = data.find(c => c.id === parseInt(clinicaParam));
          if (preseleccionada) {
            setClinicaId(preseleccionada.id);
            setTipoVisitaElegido(tipoInicial(preseleccionada));
            setPaso(pasoTrasClinica(preseleccionada));
          }
        }
      })
      .catch(() => setError('No se pudieron cargar las clínicas.'))
      .finally(() => setCargandoClinicas(false));
  }, []);

  useEffect(() => {
    if (!clinicaId) return;
    setServicioId(null);
    fetch(`/api/public/clinicas/${clinicaId}/profesionales`)
      .then(res => res.json())
      .then(setProfesionales)
      .catch(() => setError('No se pudieron cargar los profesionales.'));
    fetch(`/api/public/clinicas/${clinicaId}/servicios`)
      .then(res => res.json())
      .then(setServicios)
      .catch(() => setServicios([]));
  }, [clinicaId]);

  const cargarHorarios = () => {
    if (!profesionalId) return;
    // No se consulta disponibilidad de un tipo de visita que la clínica no acepta en línea.
    if (!aceptaReservaEnLinea(reservasEnLinea, tipoVisita)) {
      setHorariosDisponibles([]);
      setHoraSeleccionada('');
      return;
    }
    // Con reserva automática apagada no hay horarios que consultar (el servidor respondería 403).
    const clinicaActual = clinicas.find(c => c.id === clinicaId);
    const auto = tipoVisita === 'DOMICILIO' ? clinicaActual?.reservaAutoDomicilio !== false : clinicaActual?.reservaAutoConsultorio !== false;
    if (!auto) {
      setHorariosDisponibles([]);
      setHoraSeleccionada('');
      return;
    }
    setCargandoHorarios(true);
    setHoraSeleccionada('');
    const servicioParam = servicioId ? `&idServicio=${servicioId}` : '';
    const especialidadParam = especialidadActiva ? `&especialidad=${encodeURIComponent(especialidadActiva)}` : '';
    fetch(`/api/public/disponibilidad?idUsuario=${profesionalId}&fecha=${fecha}&tipoVisita=${tipoVisita}${servicioParam}${especialidadParam}`)
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudieron cargar los horarios disponibles.');
        return data;
      })
      .then(data => setHorariosDisponibles(data))
      .catch((err) => { setHorariosDisponibles([]); setError(err.message || 'No se pudieron cargar los horarios disponibles.'); })
      .finally(() => setCargandoHorarios(false));
  };

  useEffect(() => {
    if (paso === 4 && profesionalId) cargarHorarios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso, profesionalId, fecha, tipoVisita, servicioId, especialidadActiva]);

  const buscarPacientePorCedula = () => {
    if (!cedula.trim() || !clinicaId) return;
    fetch(`/api/public/clinicas/${clinicaId}/pacientes/${encodeURIComponent(cedula.trim())}`)
      .then(res => {
        if (!res.ok) throw new Error('not found');
        return res.json();
      })
      .then(data => {
        // El servidor solo revela el primer nombre: los datos de contacto registrados se usan
        // tal cual y no se piden ni se precargan aquí.
        setNombrePacienteExistente(typeof data.nombre === 'string' ? data.nombre : '');
        setPacienteEncontrado(data.existe === true);
      })
      .catch(() => { setPacienteEncontrado(false); setNombrePacienteExistente(''); });
  };

  const confirmarCita = () => {
    setError('');
    if (!cedula.trim() || (!pacienteEncontrado && (!nombreCompleto.trim() || !telefono.trim() || !correoElectronico.trim() || !fechaNacimiento))) {
      setError('Por favor complete todos los campos.');
      return;
    }
    if (tipoVisita === 'DOMICILIO' && (pacienteLat == null || pacienteLng == null)) {
      setError('Por favor busque y seleccione su dirección o use su ubicación actual.');
      return;
    }
    if (tipoVisita === 'DOMICILIO' && !domicilioDetalles.trim()) {
      setError('Por favor indique los detalles adicionales de la ubicación.');
      return;
    }
    setSubmitting(true);
    fetch('/api/public/citas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idCompania: clinicaId,
        idUsuarioNutricionista: profesionalId,
        idServicio: servicioId || undefined,
        especialidad: especialidadActiva || undefined,
        fechaHora: `${fecha}T${horaSeleccionada}`,
        tipoVisita,
        direccionDomicilio: tipoVisita === 'DOMICILIO' ? direccionDomicilio : undefined,
        pacienteLat: tipoVisita === 'DOMICILIO' ? pacienteLat : undefined,
        pacienteLng: tipoVisita === 'DOMICILIO' ? pacienteLng : undefined,
        domicilioDetalles: tipoVisita === 'DOMICILIO' ? domicilioDetalles.trim() : undefined,
        paciente: pacienteEncontrado
          ? { identificacion: cedula.trim() }
          : { identificacion: cedula.trim(), tipoIdentificacion, nombreCompleto, telefono, correoElectronico, fechaNacimiento }
      })
    })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo agendar la cita.');
        setCitaCreada(data);
        irAPaso(7);
      })
      .catch(err => setError(err.message))
      .finally(() => setSubmitting(false));
  };

  const colorPrimario = clinica?.colorPrimario || '#0d9488';
  const servicio = servicios.find(s => s.id === servicioId);

  // Servicios que la clínica ofrece en línea: compatibles con algún tipo de visita permitido.
  const serviciosOfrecidos = servicios.filter(s =>
    tiposPermitidos.some(t => servicioCompatible(s.modalidad, t)) &&
    (!variasEspecialidades || servicioDeEspecialidad(s.especialidad, especialidadElegida))
  );
  // Solo se ofrecen los servicios compatibles con el tipo de visita elegido.
  const serviciosVisibles = serviciosOfrecidos.filter(s => servicioCompatible(s.modalidad, tipoVisita));

  // Si el servicio ya elegido dejó de ser compatible (cambió el tipo efectivo), se descarta.
  useEffect(() => {
    if (servicioId && !serviciosVisibles.some(s => s.id === servicioId)) setServicioId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [servicioId, servicios, tipoVisita, reservasEnLinea, especialidadActiva]);

  // Cambiar de especialidad limpia profesional, servicio y horario (dependen de ella).
  const elegirEspecialidad = (esp: string) => {
    if (esp !== especialidadElegida) {
      setEspecialidadElegida(esp);
      setProfesionalId(null);
      setServicioId(null);
      setHoraSeleccionada('');
      setHorariosDisponibles([]);
    }
    irAPaso(2);
  };

  // 'AMBOS' se muestra como el único tipo permitido cuando la clínica solo acepta uno.
  const modalidadMostrada = (s: ServicioPublico) => (s.modalidad === 'AMBOS' && tiposPermitidos.length === 1 ? tiposPermitidos[0] : s.modalidad);

  // Cambiar el tipo de visita limpia el servicio elegido si ya no es compatible.
  const cambiarTipoVisita = (nuevo: TipoVisita) => {
    setTipoVisitaElegido(nuevo);
    const elegido = servicios.find(s => s.id === servicioId);
    if (elegido && !servicioCompatible(elegido.modalidad, nuevo)) setServicioId(null);
  };

  // Reserva automática apagada para este tipo de visita => se pide el espacio por WhatsApp.
  const reservaAutomatica = tipoVisita === 'DOMICILIO' ? clinica?.reservaAutoDomicilio !== false : clinica?.reservaAutoConsultorio !== false;
  const mensajeSolicitud = clinica?.mensajeWhatsappReservas
    || `Hola, quisiera solicitar un espacio para una cita ${tipoVisita === 'DOMICILIO' ? 'a domicilio' : `en ${lugarCita}`}${servicio ? ` de ${servicio.nombre}` : ''}.${nombreCompleto.trim() ? ` Mi nombre es ${nombreCompleto.trim()}.` : ''}`;
  const enlaceSolicitud = enlaceWhatsapp(clinica?.whatsappReservas, mensajeSolicitud);
  const enlaceClinicaCerrada = enlaceWhatsapp(clinica?.whatsappReservas, clinica?.mensajeWhatsappReservas || 'Hola, quisiera agendar una cita.');
  // Enlace personal de gestión de la cita recién creada (el servidor lo devuelve relativo; se completa con el origen
  // del navegador) y el mensaje de WhatsApp a la clínica que lo incluye. Sin número de WhatsApp no hay botón.
  const urlGestionCita: string | null = citaCreada?.enlaceGestion ? `${window.location.origin}${citaCreada.enlaceGestion}` : null;
  const enlaceWhatsappGestion = urlGestionCita
    ? enlaceWhatsapp(clinica?.whatsappReservas, `Hola, agendé una cita en ${clinica?.nombreComercial ?? 'la clínica'} para el ${fecha} a las ${horaSeleccionada}. Enlace para gestionarla: ${urlGestionCita}`)
    : null;

  // Si la reserva a domicilio es por WhatsApp, no se exige que el profesional tenga ubicación configurada.
  const domicilioDeshabilitado = clinica?.reservaAutoDomicilio !== false && !profesional?.aceptaDomicilio;
  // Con un solo tipo permitido no hay nada que elegir: se informa cuál es.
  const selectorTipoVisita = tiposPermitidos.length === 1 ? (
    <p className="flex items-center gap-2 text-sm text-fg-muted">
      <span>Tipo de visita:</span>
      <Badge tone="brand">
        {tiposPermitidos[0] === 'DOMICILIO' ? <Home className="w-3 h-3" aria-hidden="true" /> : <Building2 className="w-3 h-3" aria-hidden="true" />}
        {tiposPermitidos[0] === 'DOMICILIO' ? 'A domicilio' : `En ${lugarCita}`}
      </Badge>
    </p>
  ) : (
    <div className="space-y-1.5">
      <SegmentedControl
        ariaLabel="Tipo de visita"
        value={tipoVisita}
        onChange={(v) => cambiarTipoVisita(v)}
        options={[
          { value: 'CONSULTORIO', label: `En ${lugarCita}`, icon: <Building2 /> },
          { value: 'DOMICILIO', label: 'A domicilio', icon: <Home />, disabled: domicilioDeshabilitado }
        ]}
        className="[&>button]:min-h-12"
      />
      {domicilioDeshabilitado && <p className="text-xs text-fg-muted">Este profesional no atiende a domicilio.</p>}
    </div>
  );

  // Pasos que realmente ve el paciente (el 3 y el 5 son condicionales), para mostrar "Paso X de Y"
  const pasosVisibles: Paso[] = [1, ...(variasEspecialidades ? [8 as Paso] : []), 2, ...(serviciosOfrecidos.length > 0 ? [3 as Paso] : []), 4, ...(tipoVisita === 'DOMICILIO' ? [5 as Paso] : []), 6];
  const indicePaso = pasosVisibles.indexOf(paso);
  const NOMBRE_PASO: Record<Paso, string> = {
    0: 'Reservas no disponibles', 1: termino ? capitalizar(termino.empresa) : 'Clínica', 2: 'Profesional', 3: 'Servicio', 4: 'Fecha y hora', 5: 'Dirección', 6: 'Sus datos', 7: 'Listo', 8: 'Especialidad'
  };

  const fechaLegible = (f: string) => {
    const [y, m, d] = f.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('es-CR', { weekday: 'long', day: 'numeric', month: 'long' });
  };

  // Próximos 14 días como chips táctiles (el selector de fecha nativo cubre el resto)
  const diasRapidos = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return {
      iso: aFechaLocal(d),
      semana: d.toLocaleDateString('es-CR', { weekday: 'short' }).replace('.', ''),
      dia: d.getDate(),
      mes: d.toLocaleDateString('es-CR', { month: 'short' }).replace('.', '')
    };
  });

  const backBtn = 'min-h-11 -ml-2 px-2 rounded-lg text-sm text-fg-muted hover:text-fg hover:bg-surface-muted inline-flex items-center gap-1.5 transition-colors';
  const optionBtn = 'w-full flex items-center gap-3 p-4 rounded-card border-2 transition-colors text-left bg-surface';
  const optionIdle = 'border-border hover:border-brand/50 hover:bg-surface-muted';
  const optionActive = 'border-brand bg-brand-soft';

  const nuevaReserva = () => {
    setCitaCreada(null);
    setHoraSeleccionada('');
    setServicioId(null);
    setProfesionalId(null);
    setEspecialidadElegida(null);
    setTipoVisitaElegido(tipoInicial(clinica));
    setFecha(fechaLocalHoy());
    irAPaso(clinicaId ? pasoTrasClinica(clinica) : 1);
  };

  const tituloPaso = (icono: React.ReactNode, texto: string, ayuda?: string) => (
    <div className="flex items-start gap-3">
      <span className="w-10 h-10 shrink-0 rounded-control bg-brand-soft text-brand-ink flex items-center justify-center" aria-hidden="true">{icono}</span>
      <div className="min-w-0">
        <h2 id="paso-titulo" className="text-heading font-semibold tracking-tight text-fg">{texto}</h2>
        {ayuda && <p className="text-body text-fg-muted">{ayuda}</p>}
      </div>
    </div>
  );

  const totalConIva = servicio ? textoPrecioServicio(servicio, esLegalClinica) : null;
  const totalAConvenir = !!servicio && esPrecioAConvenir(servicio, esLegalClinica);
  const mostrarResumen = !!clinica && ((paso >= 2 && paso <= 6) || paso === 8);

  // Contenido del resumen: columna lateral en escritorio y hoja inferior en móvil
  const resumenContenido = (
    <dl className="space-y-3 text-sm">
      {clinica && (
        <div className="flex items-center gap-3">
          <img src={clinica.logoUrl} alt="" width={36} height={36} className="w-9 h-9 rounded-control object-cover border border-border shrink-0" referrerPolicy="no-referrer" />
          <div className="min-w-0">
            <dt className="sr-only">{termino ? capitalizar(termino.empresa) : 'Clínica'}</dt>
            <dd className="font-semibold text-fg truncate">{clinica.nombreComercial}</dd>
          </div>
        </div>
      )}
      {especialidadActiva && (
        <div>
          <dt className="text-xs text-fg-subtle">Especialidad</dt>
          <dd className="font-semibold text-fg">{especialidadActiva}</dd>
        </div>
      )}
      {profesional && (
        <div className="flex items-center gap-3">
          <Avatar name={profesional.nombre} size="sm" />
          <div className="min-w-0">
            <dt className="text-xs text-fg-subtle">Profesional</dt>
            <dd className="font-semibold text-fg">{profesional.nombre}</dd>
          </div>
        </div>
      )}
      {servicio && (
        <div>
          <dt className="text-xs text-fg-subtle">Servicio</dt>
          <dd className="font-semibold text-fg">{servicio.nombre}</dd>
          <dd className="text-xs text-fg-muted">{servicio.duracionMinutos} min</dd>
        </div>
      )}
      {paso >= 4 && (
        <div>
          <dt className="text-xs text-fg-subtle">Tipo de visita</dt>
          <dd className="font-semibold text-fg">{tipoVisita === 'DOMICILIO' ? 'A domicilio' : `En ${lugarCita}`}</dd>
        </div>
      )}
      {horaSeleccionada && (
        <div>
          <dt className="text-xs text-fg-subtle">Fecha y hora</dt>
          <dd className="font-semibold text-fg first-letter:uppercase">{fechaLegible(fecha)}, {horaSeleccionada}</dd>
        </div>
      )}
      {tipoVisita === 'DOMICILIO' && direccionDomicilio && paso >= 6 && (
        <div>
          <dt className="text-xs text-fg-subtle">Dirección</dt>
          <dd className="font-semibold text-fg">{direccionDomicilio}</dd>
          {domicilioDetalles.trim() && <dd className="text-xs text-fg-muted break-words">{domicilioDetalles.trim()}</dd>}
        </div>
      )}
      {totalConIva && (
        <div className="pt-3 border-t border-border flex items-end justify-between gap-2">
          <div>
            <dt className="text-xs text-fg-subtle">Total</dt>
            {!totalAConvenir && <dd className="text-xs text-fg-muted">IVA incluido</dd>}
          </div>
          <dd className="text-heading font-semibold text-fg tabular-nums">{totalConIva}</dd>
        </div>
      )}
    </dl>
  );

  return (
    // pt-safe/px-safe: en la PWA de iOS el contenido no queda bajo el notch ni la isla dinámica
    <div className="min-h-screen bg-bg font-sans text-fg pt-safe" style={{ '--brand': colorPrimario } as React.CSSProperties}>
      <div className="w-full max-w-5xl mx-auto px-safe py-6 sm:py-10">
        <header className="flex items-center gap-3 mb-6 sm:mb-8">
          {clinica ? (
            <img src={clinica.logoUrl} alt="" width={48} height={48} className="w-12 h-12 rounded-card object-cover border border-border bg-surface" referrerPolicy="no-referrer" />
          ) : (
            <img src="/logo-tuanis-192.webp" alt="" width={48} height={48} className="w-12 h-12" />
          )}
          <div className="min-w-0">
            <h1 className="text-heading font-semibold tracking-tight text-fg truncate">{clinica ? clinica.nombreComercial : 'Agendar cita'}</h1>
            <p className="text-body text-fg-muted">{clinica ? 'Reserve su cita en línea' : 'TuanisBooking · Reserva en línea'}</p>
          </div>
        </header>

        {/* Indicador de pasos */}
        {paso !== 7 && indicePaso >= 0 && (
          <nav aria-label="Progreso de la reserva" className="mb-6">
            <p className="sr-only">Paso {indicePaso + 1} de {pasosVisibles.length}: {NOMBRE_PASO[paso]}</p>
            <ol className="flex items-center gap-2">
              {pasosVisibles.map((p, i) => {
                const hecho = i < indicePaso;
                const actual = i === indicePaso;
                return (
                  <li key={p} className={cx('flex items-center gap-2', i < pasosVisibles.length - 1 && 'flex-1')} aria-current={actual ? 'step' : undefined}>
                    <span
                      className={cx(
                        'w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-xs font-semibold transition-colors',
                        hecho && 'bg-brand-solid text-brand-fg',
                        actual && 'bg-brand-soft text-brand-ink ring-2 ring-brand',
                        !hecho && !actual && 'bg-surface-muted text-fg-subtle'
                      )}
                    >
                      {hecho ? <Check className="w-4 h-4" aria-hidden="true" /> : i + 1}
                    </span>
                    <span className={cx('text-xs font-semibold whitespace-nowrap', actual ? 'text-fg' : 'hidden sm:inline text-fg-subtle')}>
                      {NOMBRE_PASO[p]}
                    </span>
                    {i < pasosVisibles.length - 1 && <span className={cx('h-0.5 flex-1 rounded-full', hecho ? 'bg-brand-solid' : 'bg-border')} aria-hidden="true" />}
                  </li>
                );
              })}
            </ol>
          </nav>
        )}

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className={cx(mostrarResumen && 'lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8 lg:items-start')}>
          <main className={cx('min-w-0 bg-surface rounded-panel border border-border shadow-md p-4 min-[400px]:p-5 sm:p-8', !mostrarResumen && 'max-w-xl mx-auto', mostrarResumen && 'pb-6')}>
            {paso === 0 && clinica && (
              <section className="space-y-4" aria-labelledby="paso-titulo">
                {tituloPaso(<AlertCircle className="w-5 h-5" />, termino ? `${clinica.nombreComercial} no está recibiendo reservas en línea.` : 'Esta clínica no está recibiendo reservas en línea.')}
                {enlaceClinicaCerrada ? (
                  <a
                    href={enlaceClinicaCerrada}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-12 bg-success hover:brightness-110 text-white font-semibold text-sm rounded-control inline-flex items-center justify-center gap-2 transition-[filter] shadow-xs"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" /> Escribir por WhatsApp
                  </a>
                ) : (
                  <p className="text-sm text-fg-muted">Comuníquese con {termino ? clinica.nombreComercial : 'la clínica'} para agendar</p>
                )}
                {clinicasVisibles.length > 0 && (
                  <Button variant="outline" fullWidth onClick={() => { setClinicaId(null); irAPaso(1); }}>
                    Ver otras clínicas
                  </Button>
                )}
              </section>
            )}

            {paso === 1 && (
              <section className="space-y-4" aria-labelledby="paso-titulo">
                {tituloPaso(<Building className="w-5 h-5" />, 'Escoja su clínica', 'Seleccione dónde desea ser atendido.')}
                {cargandoClinicas ? (
                  <div className="space-y-3" role="status" aria-label="Cargando clínicas">
                    {[0, 1, 2].map(i => <div key={i} className="h-[4.5rem] rounded-card bg-surface-muted animate-pulse" />)}
                  </div>
                ) : clinicasVisibles.length === 0 ? (
                  <p className="text-fg-muted text-sm text-center py-6">No hay clínicas disponibles para reservar en este momento.</p>
                ) : (
                  clinicasVisibles.map(c => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        if (c.id !== clinicaId) { setEspecialidadElegida(null); setProfesionalId(null); setHoraSeleccionada(''); }
                        setClinicaId(c.id);
                        setTipoVisitaElegido(tipoInicial(c));
                        irAPaso(pasoTrasClinica(c));
                      }}
                      className={cx(optionBtn, optionIdle)}
                    >
                      <img src={c.logoUrl} alt="" width={44} height={44} className="w-11 h-11 rounded-control object-cover border border-border shrink-0" referrerPolicy="no-referrer" />
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold text-sm text-fg block truncate">{c.nombreComercial}</span>
                        <span className="text-xs text-fg-muted">{c.perfilCompania}</span>
                      </span>
                      <ArrowRight className="w-4 h-4 text-fg-subtle shrink-0" aria-hidden="true" />
                    </button>
                  ))
                )}
              </section>
            )}

            {paso === 8 && (
              <section className="space-y-4" aria-labelledby="paso-titulo">
                <button type="button" onClick={() => irAPaso(1)} className={backBtn}><ArrowLeft className="w-4 h-4" aria-hidden="true" /> {termino ? `Cambiar de ${termino.empresa}` : 'Cambiar clínica'}</button>
                {tituloPaso(<Stethoscope className="w-5 h-5" />, '¿Qué especialidad necesita?', 'Le mostraremos los profesionales y servicios de esa especialidad.')}
                <div className="grid gap-3 sm:grid-cols-2">
                  {especialidadesClinica.map(esp => (
                    <button
                      key={esp}
                      type="button"
                      onClick={() => elegirEspecialidad(esp)}
                      aria-pressed={especialidadElegida === esp}
                      className={cx(optionBtn, especialidadElegida === esp ? optionActive : optionIdle)}
                    >
                      <span className="w-10 h-10 shrink-0 rounded-control bg-brand-soft text-brand-ink flex items-center justify-center" aria-hidden="true"><Stethoscope className="w-5 h-5" /></span>
                      <span className="min-w-0 flex-1 font-semibold text-sm text-fg">{esp}</span>
                      <ArrowRight className="w-4 h-4 text-fg-subtle shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {paso === 2 && (
              <section className="space-y-4" aria-labelledby="paso-titulo">
                <button type="button" onClick={() => irAPaso(variasEspecialidades ? 8 : 1)} className={backBtn}><ArrowLeft className="w-4 h-4" aria-hidden="true" /> {variasEspecialidades ? 'Cambiar especialidad' : termino ? `Cambiar de ${termino.empresa}` : 'Cambiar clínica'}</button>
                {tituloPaso(<UserIcon className="w-5 h-5" />, 'Escoja su profesional', 'Quién lo atenderá en su cita.')}
                <div className="grid gap-3 sm:grid-cols-2">
                  {profesionalesVisibles.map(p => {
                    const sinDomicilio = soloDomicilioAutomatico && !p.aceptaDomicilio;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={sinDomicilio}
                        onClick={() => { setProfesionalId(p.id); setTipoVisitaElegido(tipoValidoPara(clinica, p, tipoVisitaElegido)); irAPaso(serviciosOfrecidos.length > 0 ? 3 : 4); }}
                        aria-pressed={profesionalId === p.id}
                        className={cx(optionBtn, 'flex-col items-start sm:min-h-32', profesionalId === p.id ? optionActive : optionIdle, sinDomicilio && 'opacity-60 cursor-not-allowed hover:border-border hover:bg-surface')}
                      >
                        <Avatar name={p.nombre} size="lg" />
                        <span className="min-w-0">
                          <span className="font-semibold text-sm text-fg block">{p.nombre}</span>
                        </span>
                        {sinDomicilio && <span className="text-xs text-fg-muted">No atiende a domicilio</span>}
                        {!sinDomicilio && p.aceptaDomicilio && aceptaReservaEnLinea(reservasEnLinea, 'DOMICILIO') && <Badge tone="success"><Home className="w-3 h-3" aria-hidden="true" /> Acepta domicilio</Badge>}
                      </button>
                    );
                  })}
                </div>
                {profesionales.length === 0 && <p className="text-fg-muted text-sm text-center py-4">Este centro no tiene profesionales disponibles.</p>}
                {profesionales.length > 0 && profesionalesVisibles.length === 0 && (
                  <p role="status" className="text-fg-muted text-sm text-center py-4 bg-surface-muted rounded-card border border-dashed border-border-strong">
                    Por ahora no hay profesionales disponibles para {especialidadElegida}. Puede elegir otra especialidad.
                  </p>
                )}
                {soloDomicilioAutomatico && profesionalesVisibles.length > 0 && !profesionalesVisibles.some(p => p.aceptaDomicilio) && (
                  <p role="status" className="text-sm text-warning bg-warning-soft border border-warning/25 rounded-control p-3">
                    Por ahora ningún profesional de {termino ? clinica?.nombreComercial : 'esta clínica'} atiende a domicilio. Comuníquese con {termino ? clinica?.nombreComercial : 'la clínica'} para agendar.
                  </p>
                )}
              </section>
            )}

            {paso === 3 && (
              <section className="space-y-4" aria-labelledby="paso-titulo">
                <button type="button" onClick={() => irAPaso(2)} className={backBtn}><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Cambiar profesional</button>
                {tituloPaso(<ListChecks className="w-5 h-5" />, 'Escoja un servicio', 'Los precios incluyen IVA.')}
                {selectorTipoVisita}
                {serviciosVisibles.length === 0 && (
                  <p className="text-fg-muted text-sm text-center py-4 bg-surface-muted rounded-card border border-dashed border-border-strong">
                    No hay servicios disponibles para este tipo de visita.
                  </p>
                )}
                {serviciosVisibles.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => { setServicioId(s.id); irAPaso(4); }}
                    aria-pressed={servicioId === s.id}
                    className={cx(optionBtn, 'justify-between', servicioId === s.id ? optionActive : optionIdle)}
                  >
                    <span className="min-w-0">
                      <span className="font-semibold text-sm text-fg block">{s.nombre}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
                        <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" aria-hidden="true" />{s.duracionMinutos} min</span>
                        <span className="inline-flex items-center gap-1">
                          {modalidadMostrada(s) === 'DOMICILIO' ? <Home className="w-3.5 h-3.5" aria-hidden="true" /> : <Building2 className="w-3.5 h-3.5" aria-hidden="true" />}
                          {modalidadMostrada(s) === 'DOMICILIO' ? 'A domicilio' : modalidadMostrada(s) === 'AMBOS' ? `${esLegalClinica ? 'Oficina' : 'Consultorio'} o domicilio` : `En ${lugarCita}`}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="text-heading font-semibold text-brand-ink tabular-nums block">{textoPrecioServicio(s, esLegalClinica)}</span>
                      {!esPrecioAConvenir(s, esLegalClinica) && <span className="text-xs text-fg-muted block">IVA incluido</span>}
                    </span>
                  </button>
                ))}
              </section>
            )}

            {paso === 4 && (
              <section className="space-y-6" aria-labelledby="paso-titulo">
                <button type="button" onClick={() => irAPaso(serviciosOfrecidos.length > 0 ? 3 : 2)} className={backBtn}><ArrowLeft className="w-4 h-4" aria-hidden="true" /> {serviciosOfrecidos.length > 0 ? 'Cambiar servicio' : 'Cambiar profesional'}</button>
                {tituloPaso(<Calendar className="w-5 h-5" />, 'Tipo de visita y horario', 'Elija cómo y cuándo quiere su cita.')}

                {selectorTipoVisita}

                {serviciosOfrecidos.length > 0 && !servicioId && (
                  <p className="text-sm text-warning bg-warning-soft border border-warning/25 rounded-control p-3">
                    No hay un servicio elegido.{' '}
                    <button type="button" onClick={() => irAPaso(3)} className="font-semibold underline min-h-10">Elegir servicio</button>
                  </p>
                )}

                {!reservaAutomatica ? (
                  <div className="rounded-card border border-success/25 bg-success-soft p-5 space-y-3 text-center" role="region" aria-labelledby="whatsapp-titulo">
                    <h3 id="whatsapp-titulo" className="text-sm font-semibold text-success flex items-center justify-center gap-1.5">
                      <MessageCircle className="w-4 h-4" aria-hidden="true" /> Solicite su espacio por WhatsApp
                    </h3>
                    {enlaceSolicitud ? (
                      <>
                        <p className="text-sm text-fg-muted">
                          Para este tipo de cita {termino ? clinica?.nombreComercial : 'la clínica'} coordina el horario por mensaje. Escríbanos y le confirmaremos un espacio.
                        </p>
                        <a
                          href={enlaceSolicitud}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full min-h-12 bg-success hover:brightness-110 text-white font-semibold text-sm rounded-control inline-flex items-center justify-center gap-2 transition-[filter] shadow-xs"
                        >
                          <MessageCircle className="w-4 h-4" aria-hidden="true" /> Solicitar por WhatsApp
                        </a>
                      </>
                    ) : (
                      <p className="text-sm text-fg-muted">Comuníquese con {termino ? clinica?.nombreComercial : 'la clínica'} para agendar</p>
                    )}
                  </div>
                ) : (
                  <>
                    {/* min-w-0: un fieldset no encoge por defecto (min-width: min-content) y la fila de días se salía de la tarjeta */}
                    <fieldset className="min-w-0">
                      <legend className="block text-sm font-semibold text-fg mb-2">Fecha</legend>
                      <div className="-mx-1 px-1 flex gap-2 overflow-x-auto overscroll-x-contain snap-x snap-mandatory scroll-px-1 pb-2 scrollbar-thin">
                        {diasRapidos.map(d => {
                          const activo = fecha === d.iso;
                          return (
                            <button
                              key={d.iso}
                              type="button"
                              onClick={() => setFecha(d.iso)}
                              aria-pressed={activo}
                              aria-label={fechaLegible(d.iso)}
                              className={cx(
                                'snap-start shrink-0 w-16 min-h-20 rounded-card border-2 flex flex-col items-center justify-center transition-colors',
                                activo ? 'border-brand-solid bg-brand-solid text-brand-fg shadow-sm' : 'border-border bg-surface text-fg hover:border-brand/50 hover:bg-surface-muted'
                              )}
                            >
                              <span className={cx('text-xs font-medium capitalize', activo ? 'text-brand-fg' : 'text-fg-muted')}>{d.semana}</span>
                              <span className="text-heading font-semibold tabular-nums leading-tight">{d.dia}</span>
                              <span className={cx('text-xs capitalize', activo ? 'text-brand-fg' : 'text-fg-subtle')}>{d.mes}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-3 w-full sm:max-w-xs">
                        <Field label="Otra fecha">
                          <Input type="date" value={fecha} onChange={(e: any) => setFecha(e.target.value)} min={fechaLocalHoy()} className="px-2.5!" />
                        </Field>
                      </div>
                    </fieldset>

                    <fieldset className="min-w-0">
                      <legend className="block text-sm font-semibold text-fg mb-2">Horarios disponibles</legend>
                      {cargandoHorarios ? (
                        <div className="flex items-center gap-2 text-sm text-fg-muted py-3" role="status"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Buscando horarios…</div>
                      ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                          {horariosDisponibles.map(h => (
                            <button
                              key={h}
                              type="button"
                              onClick={() => setHoraSeleccionada(h)}
                              aria-pressed={horaSeleccionada === h}
                              className={cx(
                                'min-h-12 rounded-control border-2 text-sm font-semibold tabular-nums transition-colors',
                                horaSeleccionada === h ? 'border-brand-solid bg-brand-solid text-brand-fg shadow-sm' : 'border-border bg-surface text-fg hover:border-brand/50 hover:bg-brand-soft'
                              )}
                            >
                              {h}
                            </button>
                          ))}
                          {horariosDisponibles.length === 0 && (
                            <p className="col-span-3 sm:col-span-4 text-fg-muted text-sm text-center py-5 bg-surface-muted rounded-card border border-dashed border-border-strong">
                              No hay horarios libres ese día. Pruebe con otra fecha.
                            </p>
                          )}
                        </div>
                      )}
                    </fieldset>

                    <Button
                      size="lg"
                      fullWidth
                      disabled={!horaSeleccionada}
                      onClick={() => irAPaso(tipoVisita === 'DOMICILIO' ? 5 : 6)}
                    >
                      Continuar <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </>
                )}
              </section>
            )}

            {paso === 5 && (
              <section className="space-y-5" aria-labelledby="paso-titulo">
                <button type="button" onClick={() => irAPaso(4)} className={backBtn}><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Cambiar horario</button>
                {tituloPaso(<MapPin className="w-5 h-5" />, 'Su dirección', 'Donde lo visitaremos.')}
                <BuscadorLugar
                  id="direccion-domicilio-input"
                  label="Dirección exacta"
                  required
                  value={direccionDomicilio}
                  lat={pacienteLat}
                  lng={pacienteLng}
                  onTextoCambia={texto => { setDireccionDomicilio(texto); setPacienteLat(null); setPacienteLng(null); }}
                  onSeleccionar={lugar => { setDireccionDomicilio(lugar.direccion); setPacienteLat(lugar.lat); setPacienteLng(lugar.lng); }}
                  permitirUbicacionActual
                />
                <Field
                  label="Detalles adicionales de la ubicación"
                  required
                  hint={`Se necesita la ubicación exacta para calcular el tiempo de traslado. ${domicilioDetalles.length}/500`}
                >
                  <Textarea
                    value={domicilioDetalles}
                    onChange={(e: any) => setDomicilioDetalles(e.target.value)}
                    placeholder="Ej.: casa esquinera color verde, portón negro, 2.º piso, timbre a la derecha"
                    maxLength={500}
                    rows={3}
                    className="resize-none"
                  />
                </Field>
                <Button
                  size="lg"
                  fullWidth
                  disabled={pacienteLat == null || pacienteLng == null || !domicilioDetalles.trim()}
                  onClick={() => irAPaso(6)}
                >
                  Continuar <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </section>
            )}

            {paso === 6 && (
              <form className="space-y-5" aria-labelledby="paso-titulo" onSubmit={(e) => { e.preventDefault(); confirmarCita(); }}>
                <button type="button" onClick={() => irAPaso(tipoVisita === 'DOMICILIO' ? 5 : 4)} className={backBtn}><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Volver</button>
                {tituloPaso(<UserIcon className="w-5 h-5" />, 'Sus datos', 'Casi listo: revise su reserva y complete sus datos.')}

                <Field
                  label="Cédula"
                  required
                  hint={
                    <span aria-live="polite" className={pacienteEncontrado ? 'text-success font-medium' : undefined}>
                      {pacienteEncontrado
                        ? `Ya está registrado(a) como ${nombrePacienteExistente}. Usaremos los datos de contacto que tenemos registrados.`
                        : `Si ya es ${termino ? termino.persona : 'paciente'}, lo reconoceremos con su cédula.`}
                    </span>
                  }
                >
                  <Input
                    type="text"
                    inputMode="numeric"
                    required
                    value={cedula}
                    onChange={(e: any) => { setCedula(e.target.value); setPacienteEncontrado(false); setNombrePacienteExistente(''); }}
                    onBlur={buscarPacientePorCedula}
                  />
                </Field>
                {!pacienteEncontrado && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Nombre completo" required className="sm:col-span-2">
                      <Input type="text" required autoComplete="name" value={nombreCompleto} onChange={(e: any) => setNombreCompleto(e.target.value)} />
                    </Field>
                    <Field label="Teléfono" required>
                      <Input type="tel" required inputMode="tel" autoComplete="tel" value={telefono} onChange={(e: any) => setTelefono(e.target.value)} placeholder="8888-8888" />
                    </Field>
                    <Field label="Fecha de nacimiento" required>
                      <Input type="date" required autoComplete="bday" max={fechaLocalHoy()} value={fechaNacimiento} onChange={(e: any) => setFechaNacimiento(e.target.value)} className="px-2.5!" />
                    </Field>
                    <Field label="Correo electrónico" required className="sm:col-span-2">
                      <Input type="email" required autoComplete="email" value={correoElectronico} onChange={(e: any) => setCorreoElectronico(e.target.value)} placeholder="nombre@correo.com" />
                    </Field>
                  </div>
                )}
                <Button
                  type="submit"
                  size="lg"
                  fullWidth
                  loading={submitting}
                  icon={submitting ? undefined : <Check className="w-4 h-4" aria-hidden="true" />}
                >
                  {submitting ? 'Agendando…' : 'Confirmar cita'}
                </Button>
              </form>
            )}

            {paso === 7 && citaCreada && (
              <section className="text-center py-4 space-y-5 animate-dialog-in" role="status">
                <div className="relative inline-flex items-center justify-center">
                  <span className="absolute w-28 h-28 rounded-full bg-brand-soft" aria-hidden="true" />
                  <span className="absolute w-20 h-20 rounded-full bg-brand/15" aria-hidden="true" />
                  <span className="relative w-16 h-16 rounded-full bg-brand-solid text-brand-fg flex items-center justify-center shadow-lg">
                    <Check className="w-8 h-8" aria-hidden="true" />
                  </span>
                </div>
                <div className="pt-6">
                  <h2 className="text-title font-semibold tracking-tight text-fg flex items-center justify-center gap-2">
                    {citaCreada.estadoCita === 'PROGRAMADA' ? '¡Solicitud recibida!' : '¡Cita confirmada!'}
                    <PartyPopper className="w-6 h-6 text-brand-ink" aria-hidden="true" />
                  </h2>
                  <p className="mt-1 text-body text-fg-muted">
                    {citaCreada.estadoCita === 'PROGRAMADA' ? 'Estamos revisando su solicitud.' : 'Lo esperamos. Le enviaremos los detalles por correo.'}
                  </p>
                </div>
                <div className="text-left rounded-card border border-border bg-surface-muted p-4 sm:p-5 max-w-sm mx-auto">
                  <p className="text-sm text-fg leading-relaxed">
                    <span className="first-letter:uppercase inline-block font-semibold">{fechaLegible(fecha)}</span> a las <strong>{horaSeleccionada}</strong> con {profesional?.nombre} en {clinica?.nombreComercial}.
                    {(citaCreada.especialidad || especialidadActiva) && <> Especialidad: {citaCreada.especialidad || especialidadActiva}.</>}
                    {tipoVisita === 'DOMICILIO' && citaCreada.tiempoTrasladoMinutos != null && (
                      <> Tiempo de traslado estimado: {citaCreada.tiempoTrasladoMinutos} min.</>
                    )}
                  </p>
                </div>
                {citaCreada.estadoCita === 'PROGRAMADA' && (
                  <p className="text-sm text-warning bg-warning-soft border border-warning/25 rounded-control p-3 max-w-sm mx-auto">
                    Su cita queda pendiente hasta que se confirme. Le avisaremos por correo.
                  </p>
                )}
                {urlGestionCita && (
                  <div className="text-left rounded-card border border-border p-4 sm:p-5 max-w-sm mx-auto space-y-3">
                    <p className="text-sm text-fg-muted">
                      Con este enlace personal puede ver, cancelar o reprogramar su cita. Guárdelo y no lo comparta.
                    </p>
                    <a
                      href={urlGestionCita}
                      className="w-full min-h-12 bg-brand-solid hover:brightness-110 text-brand-fg font-semibold text-sm rounded-control inline-flex items-center justify-center gap-2 transition-[filter] shadow-xs"
                    >
                      <Calendar className="w-4 h-4" aria-hidden="true" /> Gestionar mi cita
                    </a>
                    {enlaceWhatsappGestion && (
                      <a
                        href={enlaceWhatsappGestion}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full min-h-12 bg-success hover:brightness-110 text-white font-semibold text-sm rounded-control inline-flex items-center justify-center gap-2 transition-[filter] shadow-xs"
                      >
                        <MessageCircle className="w-4 h-4" aria-hidden="true" /> Enviar el enlace por WhatsApp
                      </a>
                    )}
                  </div>
                )}
                <Button variant="outline" onClick={nuevaReserva} className="w-full sm:w-auto">
                  Agendar otra cita
                </Button>
              </section>
            )}
          </main>

          {/* Resumen lateral (escritorio) */}
          {mostrarResumen && (
            <aside aria-label="Resumen de la reserva" className="hidden lg:block sticky top-6">
              <div className="bg-surface rounded-panel border border-border shadow-sm p-5">
                <h2 className="text-sm font-semibold text-fg flex items-center gap-2 mb-4">
                  <ReceiptText className="w-4 h-4 text-brand-ink" aria-hidden="true" /> Resumen de su reserva
                </h2>
                {resumenContenido}
              </div>
            </aside>
          )}
        </div>
      </div>

      {/* Hoja inferior con el resumen (móvil) */}
      {mostrarResumen && (
        <div className="lg:hidden fixed inset-x-0 bottom-0 z-30" onKeyDown={(e) => { if (e.key === 'Escape') setResumenAbierto(false); }}>
          {resumenAbierto && (
            <button
              type="button"
              aria-label="Cerrar resumen"
              onClick={() => setResumenAbierto(false)}
              className="fixed inset-0 -z-10 bg-fg/30 animate-fade-in cursor-default"
            />
          )}
          {/* pb-safe: la barra queda sobre el indicador de inicio del iPhone */}
          <div className="bg-surface border-t border-border rounded-t-panel shadow-lg pb-safe">
            {resumenAbierto && (
              <div id="resumen-movil" className="px-5 pt-5 pb-2 max-h-[60vh] overflow-y-auto animate-slide-down">
                {resumenContenido}
              </div>
            )}
            <button
              type="button"
              onClick={() => setResumenAbierto(v => !v)}
              aria-expanded={resumenAbierto}
              aria-controls="resumen-movil"
              className="w-full min-h-14 px-5 flex items-center justify-between gap-3 text-left"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-fg">
                <ReceiptText className="w-4 h-4 text-brand-ink" aria-hidden="true" /> Resumen de su reserva
              </span>
              <span className="flex items-center gap-2 text-sm font-semibold text-fg tabular-nums">
                {totalConIva}
                <ChevronUp className={cx('w-4 h-4 text-fg-subtle transition-transform', resumenAbierto && 'rotate-180')} aria-hidden="true" />
              </span>
            </button>
          </div>
        </div>
      )}
      {mostrarResumen && <div className="lg:hidden h-[calc(4rem+env(safe-area-inset-bottom,0px))]" aria-hidden="true" />}
    </div>
  );
}
