import { TableInfo } from './schema';
import type { FormulaTMB, DireccionPrescripcion } from '../utils/calorieFormulas';
import type { ReservasEnLinea } from '../utils/reservasEnLinea';

export interface HorarioDia {
  abre: string | null;   // 'HH:MM', null = cerrado ese día
  cierra: string | null; // 'HH:MM'
}

export interface HorarioAtencion {
  lunes: HorarioDia;
  martes: HorarioDia;
  miercoles: HorarioDia;
  jueves: HorarioDia;
  viernes: HorarioDia;
  sabado: HorarioDia;
  domingo: HorarioDia;
}

export type DiaSemana = keyof HorarioAtencion;

export interface TramoHorario {
  abre: string;   // 'HH:MM'
  cierra: string; // 'HH:MM'
}

// Horario propio (fraccionado) para citas a domicilio: varios tramos por día.
export type HorarioDomicilio = Record<DiaSemana, TramoHorario[]>;

export const DEFAULT_HORARIO_ATENCION: HorarioAtencion = {
  lunes: { abre: '08:00', cierra: '18:00' },
  martes: { abre: '08:00', cierra: '18:00' },
  miercoles: { abre: '08:00', cierra: '18:00' },
  jueves: { abre: '08:00', cierra: '18:00' },
  viernes: { abre: '08:00', cierra: '18:00' },
  sabado: { abre: '08:00', cierra: '12:00' },
  domingo: { abre: null, cierra: null }
};

export type PerfilCompania = 'Fisioterapia' | 'Nutrición' | 'Ambas' | 'Spa' | 'Legal';

export interface Company {
  id: number;
  nombreComercial: string;
  razonSocial: string;
  tipoIdentificacion: '01' | '02' | '03' | '04'; // 01: Física, 02: Jurídica, etc.
  identificacion: string;
  correoEmisor: string;
  ivaPorDefecto: number;
  colorPrimario: string;
  colorSidebar: string;
  logoUrl: string;
  actividadEconomica: string;
  perfilCompania: PerfilCompania;
  /** Especialidades que atiende la clínica (varias en el perfil 'Ambas'). */
  especialidades?: string[];
  // Términos con que la interfaz nombra a la empresa y a sus clientes según el perfil (perfiles_compania); solo lectura.
  terminos?: { empresa: string | null; persona: string | null; personas: string | null } | null;
  estadoSaas: 'PENDIENTE' | 'ACTIVA' | 'SUSPENDIDA';
  maxUsuarios: number;
  montoMensual: number | null;
  proximoVencimiento: string | null; // 'YYYY-MM-DD'
  horarioAtencion: HorarioAtencion;
  horarioDomicilio?: HorarioDomicilio | null; // null o sin tramos = usar horarioAtencion para citas a domicilio
  requiereConfirmacionCitas: boolean; // si es true, las citas creadas por el cliente quedan PROGRAMADA (pendiente de confirmar) en vez de CONFIRMADA
  // Reservas en línea por tipo de visita. undefined/true = reserva automática (comportamiento de siempre);
  // false = la página pública no agenda y ofrece solicitar el espacio por WhatsApp.
  reservasEnLinea?: ReservasEnLinea; // qué tipos de visita acepta la página pública; sin dato = 'TODAS'
  reservaAutoConsultorio?: boolean;
  reservaAutoDomicilio?: boolean;
  whatsappReservas?: string | null; // solo dígitos con código de país
  mensajeWhatsappReservas?: string | null; // máx. 500 caracteres
  // Parámetros de la agenda y la reserva en línea (ver src/utils/reservaConfig.ts); sin dato = el valor por defecto.
  reservaPasoMinutos?: number; // cada cuántos minutos se ofrece un horario de inicio
  reservaDuracionConsultorioMin?: number; // duración de la cita en consultorio si no se elige servicio
  reservaDuracionDomicilioMin?: number; // duración de la cita a domicilio si no se elige servicio
  reservaAnticipacionMinMinutos?: number; // anticipación mínima para reservar en línea
  reservaDiasMaxAdelanto?: number; // máximo de días de adelanto para reservar en línea
  maxTiempoTrasladoDefectoMin?: number; // traslado máximo por defecto de un profesional nuevo
  // Autogestión de la cita por el paciente (1 = sí / 0 = no en los dos primeros); ver src/utils/reservaConfig.ts.
  reservaPermiteCancelarPaciente?: number;
  reservaPermiteReprogramarPaciente?: number;
  reservaCancelacionMinHoras?: number; // horas mínimas de anticipación para cancelar
  reservaReprogramacionMinHoras?: number; // horas mínimas de anticipación para reprogramar
  reservaMaxReprogramaciones?: number; // máximo de reprogramaciones de una misma cita
  plazoCreditoClientesDias?: number; // plazo por defecto de las ventas a crédito (editable en cada factura)
  plazoCreditoProveedoresDias?: number; // plazo por defecto de las compras a crédito en CxP
  regimenSimplificado: boolean; // Régimen de Tributación Simplificada: no declara IVA por D-104 (paga cuota fija) — los reportes fiscales muestran esto solo como referencia informativa
  // Ubicación fiscal (requerida por Hacienda para el bloque Emisor.Ubicacion de la factura electrónica)
  provincia: string; // código INEC, 1 dígito
  canton: string; // código INEC, 2 dígitos
  distrito: string; // código INEC, 2 dígitos
  otrasSenas: string; // dirección exacta, 5-250 caracteres
  // Suscripción facturada por el ERP ELROTECH (solo la edita el SaaS admin) y resumen de la
  // integración (columnas erp*, las escribe el servidor; ver server/erpServicio.ts).
  monedaSuscripcion?: 'CRC' | 'USD';
  diaFacturacion?: number | null; // 1-28
  erpPendienteSync?: number | boolean;
  erpSincronizadoEn?: string | null;
  erpError?: string | null;
  erpSaldoPendiente?: number | null;
  erpSaldoVencido?: number | null;
  erpDiasMora?: number | null;
  erpMonedaSaldo?: string | null;
  erpProximaFacturacion?: string | null;
  erpUltimaFacturaConsecutivo?: string | null;
  erpUltimaFacturaEstado?: string | null;
  erpUltimaFacturaFecha?: string | null;
  erpEstadoCuentaEn?: string | null;
  erpAvisoMoraEnviadoEn?: string | null;
  erpSuspendidaPorMoraEn?: string | null;
}

export interface User {
  id: number;
  idCompania: number;
  nombre: string;
  usuario: string;
  correo: string;
  contrasena: string;
  rol: 'Administrador' | 'Profesional' | 'Contador';
  activo: boolean;
  ubicacionDireccion: string | null;
  ubicacionLat: number | null;
  ubicacionLng: number | null;
  maxTiempoTrasladoMinutos: number;
  /** Especialidad que atiende el profesional; null/undefined = todas. */
  especialidad?: string | null;
  /** Contraseña temporal: el servidor bloquea la API hasta que el usuario cree una propia. */
  debeCambiarContrasena?: boolean;
  /** Rol propio de la empresa (ver src/utils/rolesModulos.ts); null/undefined = rol base sin ajustar. */
  idRol?: number | null;
}

export interface Patient {
  id: number;
  idCompania: number;
  nombreCompleto: string;
  fechaNacimiento: string | null; // null en clientes creados desde Facturación directa
  edad: number | null;
  sexo?: 'M' | 'F'; // opcional en ficha; requerido para calcular TMB (Harris Benedict/Mifflin/Muller)
  ocupacion: string;
  correoElectronico: string;
  situacionVivienda: 'SOLO' | 'ACOMPAÑADO' | 'FAMILIAR';
  tipoIdentificacion: '01' | '02' | '03' | '04' | 'EXT';
  identificacion: string;
  telefono: string;
  provinciaId: number;
  cantonId: number;
  distritoId: number;
  otrasSenas: string;
  /** Actividad económica (formato 8610.0) del cliente; Hacienda la exige a la cédula jurídica al facturarle. */
  codigoActividad?: string | null;
  // Antecedentes nutricionales
  diabetes: boolean;
  hipertension: boolean;
  gastritis: boolean;
  estrenimiento: boolean;
  alergiasAlimentarias: string;
  // Antecedentes fisioterapia
  fracturas: string;
  esguinces: string;
  cirugiasOrtopedicas: string;
  actividadFisica: string;
  activo?: boolean; // false = eliminado (soft-delete); ausente/true = activo
}

export interface Cita {
  id: number;
  idCompania: number;
  idPaciente: number;
  idUsuarioNutricionista: number; // Profesional a cargo
  idConsulta?: number | null; // Se llena cuando se inicia la consulta
  idServicio?: number | null; // Servicio del catálogo elegido; su duracionMinutos define duracionMinutos de la cita
  idCaso?: number | null; // Perfil Legal: caso al que pertenece la cita
  fechaHora: string; // Formato "YYYY-MM-DDTHH:MM"
  duracionMinutos: number;
  estadoCita: 'PROGRAMADA' | 'CONFIRMADA' | 'CANCELADA' | 'COMPLETADA' | 'NO_ASISTIO';
  notas: string;
  confirmacionEnviadaEn?: string | null;
  recordatorioEnviadoEn?: string | null;
  cancelacionEnviadaEn?: string | null;
  tipoVisita: 'CONSULTORIO' | 'DOMICILIO';
  direccionDomicilio?: string | null;
  pacienteLat?: number | null;
  pacienteLng?: number | null;
  tiempoTrasladoMinutos?: number | null;
  domicilioDetalles?: string | null; // Señas adicionales de la ubicación (≤500)
  origen?: 'PERSONAL' | 'EN_LINEA'; // Solo lectura: lo asigna el servidor
  especialidad?: string | null; // Clínicas con varias especialidades
  // Autogestión y reprogramación (docs/sql/2026-12-11-reservas-autogestion.sql); solo lectura: los asigna el servidor.
  idCitaOrigen?: number | null; // cita cancelada o no asistida de la que nace esta cita al reprogramarla
  reprogramaciones?: number; // veces que se movió esta cita
  motivoCancelacion?: string | null;
  canceladaPor?: 'PACIENTE' | 'CLINICA' | null;
  canceladaEn?: string | null;
  /** Solo en la respuesta de GET /api/citas/:id/historial: la cita que se creó al reprogramar esta. */
  idCitaDerivada?: number | null;
  /** Programa de fidelidad: tarjeta con la que esta cita fue una sesión gratis (sin comprobante). Solo lectura: lo asigna el servidor. */
  idTarjetaFidelidadCanje?: number | null;
}

/** Una línea del historial de cambios de una cita (GET /api/citas/:id/historial). */
export interface CitaHistorialItem {
  id: number;
  idCita: number;
  accion: 'CREADA' | 'REPROGRAMADA' | 'CANCELADA' | 'ESTADO' | 'REPROGRAMADA_DESDE_CANCELADA';
  estadoAnterior: string | null;
  estadoNuevo: string | null;
  fechaHoraAnterior: string | null;
  fechaHoraNueva: string | null;
  idProfesionalAnterior: number | null;
  idProfesionalNuevo: number | null;
  origen: 'CLINICA' | 'PACIENTE' | 'SISTEMA';
  idUsuarioActor: number | null;
  detalle: string | null;
  creadoEn: string;
}

// Buzón de correo entrante donde los proveedores envían sus facturas electrónicas (CxP). La
// contraseña nunca viaja al navegador: solo `tieneContrasena`.
export interface CompaniaImapConfig {
  imapHost: string;
  imapPort: number;
  imapSeguro: boolean; // true = TLS directo (993); false = STARTTLS (143)
  imapUsuario: string;
  imapCarpeta: string; // varias separadas por coma, ej. "INBOX, Facturas"
  activo: boolean;
  verificadaEn: string | null;
  tieneContrasena: boolean;
}

export interface FacturaCorreo {
  id: number;
  tipoDocumento: '01' | '03' | '04';
  clave: string;
  numeroConsecutivo: string;
  fechaEmision: string;
  emisorNombre: string;
  emisorIdentificacion: string;
  montoTotal: number; // siempre en colones
  moneda: string;
  tipoCambio: number;
  remitente: string;
  asunto: string;
  fechaCorreo: string;
  nombreArchivo: string;
  estado: 'PENDIENTE' | 'IMPORTADA' | 'DESCARTADA';
  idCuentaPagar: number | null;
  motivoDescarte: string | null;
  procesadoEn: string | null;
}

export interface CompaniaSmtpConfig {
  id: number;
  idCompania: number;
  proveedor: 'GMAIL' | 'OUTLOOK' | 'OTRO';
  smtpHost: string;
  smtpPort: number;
  smtpSeguridad: 'TLS' | 'SSL' | 'NINGUNA';
  smtpUsuario: string;
  smtpPasswordCifrado: string;
  remitenteNombre: string;
  remitenteCorreo: string;
  recordatorioHorasAntes: number;
  activo: boolean;
  tieneContrasena?: boolean;
}

export type SmtpConfigInput = Omit<CompaniaSmtpConfig, 'smtpPasswordCifrado' | 'tieneContrasena'> & {
  smtpPassword?: string;
};

export interface NotificationLog {
  id: number;
  idCompania: number;
  idCita?: number | null;
  idConsulta?: number | null;
  tipo: 'CONFIRMACION' | 'MODIFICACION' | 'RECORDATORIO' | 'CANCELACION' | 'CONSULTA' | 'FACTURA' | 'DOCUMENTOS';
  destinatario: string;
  asunto: string;
  cuerpo: string;
  enviadoEn: string;
}

// Perfil Legal: el cliente es una fila de `pacientes` (idPaciente). Las fechas viajan como texto,
// igual que en el resto de la BD: días 'YYYY-MM-DD', instantes ISO.
export interface DocumentoCaso {
  id: number;
  idCaso: number;
  nombre: string;
  estado: 'PENDIENTE' | 'RECIBIDO';
  folio: string; // dónde está dentro de la carpeta física del caso, ej. "f. 12-15"
  fechaLimite: string | null;
  fechaRecibido: string | null;
  notas: string;
}

export interface CasoLegal {
  id: number;
  idCompania: number;
  idPaciente: number;
  numeroExpediente: string;
  titulo: string;
  materia: string;
  estado: 'ABIERTO' | 'CERRADO';
  ubicacionFisica: string; // archivador / gaveta / cajón donde está la carpeta física
  recordatorioCadaDias: number; // 0 = sin recordatorio automático
  ultimoRecordatorioEn: string | null;
  notas: string;
  creadoEn: string;
  juzgado: string;
  contraparte: string;
  honorariosPactados: number | null;
  modalidadHonorarios: string | null; // código en modalidades_honorarios; null = como monto pactado
  honorariosIncluyenIva: boolean; // true = el monto pactado incluye IVA
  documentos: DocumentoCaso[];
  actuaciones: ActuacionCaso[];
  resumen: ResumenFinancieroCaso;
}

// Forma de cobrar los honorarios de un caso (catálogo en BD). calculo: MONTO = monto pactado; CONSULTA = se
// cobra cada consulta (el monto es la tarifa por consulta); SIN_COBRO = ad honorem.
export interface ModalidadHonorarios {
  codigo: string;
  nombre: string;
  descripcion: string;
  calculo: 'MONTO' | 'CONSULTA' | 'SIN_COBRO';
  orden: number;
  activo: boolean;
}

// Respaldo del modo sin BD (con BD el catálogo vive en la tabla modalidades_honorarios).
export const defaultModalidadesHonorarios: ModalidadHonorarios[] = [
  { codigo: 'MONTO_FIJO', nombre: 'Monto pactado', descripcion: 'Se pacta un monto total por el caso.', calculo: 'MONTO', orden: 1, activo: true },
  { codigo: 'CONSULTORIA', nombre: 'Por consultoría', descripcion: 'Se cobra cada consulta; el monto es la tarifa por consulta.', calculo: 'CONSULTA', orden: 2, activo: true },
  { codigo: 'AD_HONOREM', nombre: 'Ad honorem', descripcion: 'Sin cobro de honorarios.', calculo: 'SIN_COBRO', orden: 3, activo: true }
];

// Movimiento del expediente: actuación realizada, audiencia o plazo con vencimiento. `fecha` es el día
// (YYYY-MM-DD) de la actuación o el del vencimiento del plazo / la audiencia.
export interface ActuacionCaso {
  id: number;
  idCaso: number;
  tipo: 'ACTUACION' | 'AUDIENCIA' | 'PLAZO';
  fecha: string;
  hora: string | null;
  descripcion: string;
  cumplida: boolean;
  creadoEn: string;
}

// Lo facturado y cobrado de un caso; se calcula en el servidor a partir de los comprobantes ligados.
export interface ResumenFinancieroCaso {
  pactado: number | null;
  facturado: number;
  cobrado: number;
  porCobrar: number;
  facturadoPrueba: number; // comprobantes SIMULADA (de prueba, nunca enviados a Hacienda): no suman a lo facturado real
  facturadoSinIva: number; // lo facturado real con la venta neta sin IVA (misma regla de notas y ANULADA)
  modalidad: string | null; // código de la modalidad de honorarios del caso (null = sin modalidad, como monto)
  nombreModalidad: string | null; // nombre de la modalidad (también si ya está inactiva); null si no hay modalidad o no se conoce
  calculo: 'MONTO' | 'CONSULTA' | 'SIN_COBRO'; // cómo se calcula el cobro; MONTO si no hay modalidad o falta el catálogo
  porFacturar: number | null; // MONTO: pactado − facturado (≥ 0); CONSULTA, SIN_COBRO o sin pactado: null
  facturadoDeMas: number | null; // MONTO: lo facturado por encima de lo pactado (≥ 0); si no aplica, null
  consultasPorFacturar: number | null; // CONSULTA: citas COMPLETADA del caso sin factura vigente; si no aplica, null
  facturas: Array<{ id: number; consecutivo: string; tipoDocumento: string; fechaEmision: string; total: number; estado: string; saldoPendiente: number | null }>;
}

export interface Consultation {
  id: number;
  idPaciente: number;
  idCompania: number;
  fecha: string;
  tipo: 'Nutrición' | 'Fisioterapia';
  motivo: string;
  horasSueno: number;
  compromiso: number; // 1-10
  estado?: 'ABIERTA' | 'CERRADA'; // Nace ABIERTA; CERRADA cuando el nutricionista finaliza la sesión. Sigue siendo editable en ambos estados.
  activo?: boolean; // false = eliminada (soft-delete); ausente/true = activa

  // Nutrición específica
  antropometria?: {
    peso: number; // kg
    talla: number; // cm
    imc: number;
    grasaCorporal: number; // %
    grasaVisceral: number; // nivel
    masaMuscular: number; // kg
    masaOsea: number; // kg
    cintura: number; // cm
    abdominal: number; // cm
  };
  dieta?: {
    totalCalorias: number;
    desayuno: string;
    meriendaManana: string;
    almuerzo: string;
    meriendaTarde: string;
    cena: string;
    indicaciones: string;
    prescripcionCalorica?: {
      formula: FormulaTMB;
      tmb: number;
      diasDescanso: number;
      diasEntrenamiento: number;
      factorActividadDescanso: number;
      factorActividadEntreno: number;
      promedioMantenimiento: number;
      direccion: DireccionPrescripcion;
      porcentaje: number;
    };
    macros?: {
      // Porcentaje de distribución calórica (no gramos) — igual convención que PlantillaDieta.
      // Individualmente opcional; cuando los 3 tienen valor deben sumar 100 (ver POST
      // /api/consultations en server.ts). Los gramos se calculan al mostrar, a partir de
      // totalCalorias (4 kcal/g carbohidratos y proteína, 9 kcal/g grasa).
      carbohidratosPct: number | null;
      proteinasPct: number | null;
      grasasPct: number | null;
    };
  };
  evaluacionAntropometrica?: {
    peso: number;
    talla: number;
    imc: number;
    c_muneca?: number;
    porcentaje_grasa_balanza?: number;
    grasa_visceral?: number;
    porcentaje_agua?: number;
    masa_muscular?: number;
    kg_magros?: number;
    masa_osea?: number;
    tmb?: number;
    edad_metabolica?: number;
    cintura?: number;
    circunferencia_abdominal?: number;
    pliegue_triceps?: number;
    pliegue_subescapular?: number;
    pliegue_biceps?: number;
    pliegue_cresta_iliaca?: number;
    pliegue_supraespinal?: number;
    pliegue_abdominal?: number;
    pliegue_muslo_medio?: number;
    pliegue_pierna_medial?: number;
    perimetro_brazo_relajado?: number;
    perimetro_brazo_contraido?: number;
  };
  evaluacionBioquimica?: {
    indice_homa?: number;
    hb1ac_glicosilada?: number;
    vit_d?: number;
    glicemia?: number;
    insulinemia?: number;
    hematocrito?: number;
    hemoglobina?: number;
    albumina?: number;
    acido_urico?: number;
    trigliceridos?: number;
    colesterol_total?: number;
    colesterol_hdl?: number;
    colesterol_ldl?: number;
    intolerancias_alimentarias?: string;
    alergias?: string;
  };
  evaluacionDietetica?: {
    tiempos_comida?: '1-2' | '3-4' | '5-6';
    lugar_consumo?: 'Casa' | 'Fuera' | 'Ambos';
    quien_prepara?: string;
    calificacion_apetito?: 'Bueno' | 'Regular' | 'Malo';
    tipo_grasas?: string;
    coccion_asado?: boolean;
    coccion_fritura?: boolean;
    coccion_hervido?: boolean;
    coccion_plancha?: boolean;
    coccion_vapor?: boolean;
    coccion_freidora_aire?: boolean;
    agrega_sal?: boolean;
    consume_azucar?: boolean;
    utiliza_edulcorante?: boolean;
    dietas_anteriores?: string;
    consume_agua?: boolean;
    cantidad_agua?: string;
    alimentos_no_consume?: string;
    alimentos_preferidos?: string;
  };
  composicionSegmentada?: {
    grasa?: {
      total?: number;
      mano_izquierda?: number;
      mano_derecha?: number;
      pierna_derecha?: number;
      pierna_izquierda?: number;
      tronco?: number;
      calificacion_grasa?: string;
    };
    musculo?: {
      total?: number;
      mano_izquierda?: number;
      mano_derecha?: number;
      pierna_derecha?: number;
      pierna_izquierda?: number;
      tronco?: number;
    };
  };
  estiloVida?: {
    realiza_ejercicio?: boolean;
    tiempo_entrenar?: string;
    hace_cuanto_entrena?: string;
    hora_entreno?: string;
    tipo_ejercicio?: string;
    frecuencia_ejercicio_semana?: string;
    duracion_ejercicio?: string;
    suplementos?: string;
    consume_alcohol?: boolean;
    tipo_alcohol?: string;
    frecuencia_alcohol?: string;
    cantidad_alcohol?: string;
    fuma?: boolean;
    frecuencia_fumado?: string;
    cantidad_fumado?: string;
  };

  // Fisioterapia específica
  fisioterapia?: {
    mecanismoLesion: string;
    diagnosticoMedico: string;
    evaDolor: number; // 0-10
    zonaDolor: string; // hombro_der, lumbar, etc.
    tipoDolor: string; // opresivo, punzante...
    factoresAgravantes: string;
    factoresAtenuantes: string;
    posturaObservaciones: string;
    palpacionHallazgos: string;
    romMedido: string; // rangos articulares
    fuerzaDaniels: string; // escala daniels 0-5
    pruebasEspeciales: string;
    agentesFisicos: string; // electro, ultrasonido, frio...
    terapiaManual: string;
    ejercicioTerapeutico: string;
    sesionesSugeridas: number;
    soapSubjetivo: string;
    soapObjetivo: string;
    soapAnalisis: string;
    soapPlan: string;
  };
  anotacionesGenerales: string;
}

export const defaultCompanies: Company[] = [
  {
    id: 1,
    nombreComercial: "FisioNutri Escazú",
    razonSocial: "Clínicas de Salud Integral S.A.",
    tipoIdentificacion: "02",
    identificacion: "3-101-445566",
    correoEmisor: "contacto@fisionutriescazu.com",
    ivaPorDefecto: 4.0, // Servicios de salud en Costa Rica
    colorPrimario: "#0f766e", // Teal 700
    colorSidebar: "#115e59", // Teal 800
    logoUrl: "https://images.unsplash.com/photo-1505751172876-fa1923c5c528?w=120&auto=format&fit=crop&q=60&ixlib=rb-4.0.3",
    actividadEconomica: "869001 (Servicios de Terapia Física y Nutrición)",
    perfilCompania: "Ambas",
    estadoSaas: "ACTIVA",
    maxUsuarios: 5,
    montoMensual: null,
    proximoVencimiento: null,
    horarioAtencion: DEFAULT_HORARIO_ATENCION,
    requiereConfirmacionCitas: false,
    regimenSimplificado: false,
    provincia: "1",
    canton: "01",
    distrito: "01",
    otrasSenas: "Escazú centro, edificio Torre Médica, tercer piso"
  },
  {
    id: 2,
    nombreComercial: "Clínica Elronutri Alajuela",
    razonSocial: "Eliecer Rojas Nutrición y Terapia",
    tipoIdentificacion: "01",
    identificacion: "5-0392-0984",
    correoEmisor: "eliecer.rojas9@gmail.com",
    ivaPorDefecto: 4.0,
    colorPrimario: "#d97706", // Amber 600
    colorSidebar: "#92400e", // Amber 800
    logoUrl: "https://images.unsplash.com/photo-1629909613654-28e377c37b09?w=120&auto=format&fit=crop&q=60&ixlib=rb-4.0.3",
    actividadEconomica: "851201 (Servicios de Nutrición)",
    perfilCompania: "Nutrición",
    estadoSaas: "ACTIVA",
    maxUsuarios: 5,
    montoMensual: null,
    proximoVencimiento: null,
    horarioAtencion: DEFAULT_HORARIO_ATENCION,
    requiereConfirmacionCitas: false,
    regimenSimplificado: false,
    provincia: "2",
    canton: "01",
    distrito: "01",
    otrasSenas: "Alajuela centro, 200m norte del parque central"
  }
];

export const defaultUsers: User[] = [
  {
    id: 1,
    idCompania: 1,
    nombre: "Dr. Keneth Rojas",
    usuario: "admin_escazu",
    correo: "contacto@fisionutriescazu.com",
    contrasena: "123456",
    rol: "Administrador",
    activo: true,
    ubicacionDireccion: null,
    ubicacionLat: null,
    ubicacionLng: null,
    maxTiempoTrasladoMinutos: 45
  },
  {
    id: 2,
    idCompania: 2,
    nombre: "Dr. Eliecer Rojas",
    usuario: "eliecer_alajuela",
    correo: "eliecer.rojas9@gmail.com",
    contrasena: "123456",
    rol: "Administrador",
    activo: true,
    ubicacionDireccion: null,
    ubicacionLat: null,
    ubicacionLng: null,
    maxTiempoTrasladoMinutos: 45
  }
];

export const defaultPatients: Patient[] = [
  {
    id: 1,
    idCompania: 1,
    nombreCompleto: "Keneth Rojas Delgado",
    fechaNacimiento: "1994-08-13",
    edad: 32,
    ocupacion: "Agente de Aduanas",
    correoElectronico: "keneth.rojas@hotmail.com",
    situacionVivienda: "SOLO",
    tipoIdentificacion: "01",
    identificacion: "5-0399-0811",
    telefono: "8303-7805",
    provinciaId: 1, // San José
    cantonId: 102, // Escazú
    distritoId: 10203, // San Rafael
    otrasSenas: "De la Iglesia de San Rafael, 200m Oeste, casa de portón café.",
    diabetes: false,
    hipertension: true,
    gastritis: true,
    estrenimiento: false,
    alergiasAlimentarias: "Intolerancia a la lactosa y alergia a mariscos",
    fracturas: "Fractura de clavícula izquierda en 2018",
    esguinces: "Esguince de tobillo derecho grado II (2021)",
    cirugiasOrtopedicas: "Ninguna",
    actividadFisica: "Gimnasio 3 veces por semana"
  },
  {
    id: 2,
    idCompania: 2,
    nombreCompleto: "María Elena Quesada Brenes",
    fechaNacimiento: "1988-04-22",
    edad: 38,
    ocupacion: "Profesora de Primaria",
    correoElectronico: "maria.quesada@mep.go.cr",
    situacionVivienda: "FAMILIAR",
    tipoIdentificacion: "01",
    identificacion: "2-0456-0789",
    telefono: "8899-2233",
    provinciaId: 2, // Alajuela
    cantonId: 201, // Alajuela
    distritoId: 20101, // Alajuela centro
    otrasSenas: "Frente al parque de los niños, edificio esquinero.",
    diabetes: true,
    hipertension: false,
    gastritis: false,
    estrenimiento: true,
    alergiasAlimentarias: "Gluten (le provoca inflamación severa)",
    fracturas: "Ninguna",
    esguinces: "Ninguno",
    cirugiasOrtopedicas: "Artroscopia de rodilla izquierda (2023)",
    actividadFisica: "Sedentaria por dolor de rodilla"
  }
];

export const defaultConsultations: Consultation[] = [
  {
    id: 1,
    idPaciente: 1,
    idCompania: 1,
    fecha: "2026-07-16",
    tipo: "Nutrición",
    motivo: "Pérdida de grasa corporal y control de reflujo digestivo",
    horasSueno: 6.5,
    compromiso: 8,
    antropometria: {
      peso: 84.5,
      talla: 178,
      imc: 26.7,
      grasaCorporal: 24.5,
      grasaVisceral: 11,
      masaMuscular: 60.2,
      masaOsea: 3.2,
      cintura: 94,
      abdominal: 98
    },
    dieta: {
      totalCalorias: 1950,
      desayuno: "2 huevos revueltos con tomate, 1 rebanada de pan integral, 1/2 taza de papaya y café negro sin azúcar.",
      meriendaManana: "1 manzana verde y 10 almendras.",
      almuerzo: "120g de pechuga de pollo a la plancha, 1/2 taza de arroz integral, 1/2 taza de frijoles negros, ensalada verde abundante aderezada con limón.",
      meriendaTarde: "1 yogur griego descremado deslactosado con 1 cucharadita de semillas de chía.",
      cena: "100g de filete de pescado al horno, brócoli y zanahorias al vapor con unas gotas de aceite de oliva.",
      indicaciones: "Evitar acostarse antes de 2 horas post-cena para prevenir reflujo. Hidratarse con 2.5 litros de agua al día."
    },
    anotacionesGenerales: "El paciente muestra excelente motivación. Se enfoca la dieta en alimentos antiinflamatorios y de fácil digestión por su gastritis clínica en Costa Rica."
  },
  {
    id: 2,
    idPaciente: 1,
    idCompania: 1,
    fecha: "2026-07-17",
    tipo: "Fisioterapia",
    motivo: "Dolor lumbar bajo constante irradiado a glúteo derecho",
    horasSueno: 7.0,
    compromiso: 9,
    fisioterapia: {
      mecanismoLesion: "Sobrecarga en peso muerto con mala postura en el gimnasio hace 2 semanas.",
      diagnosticoMedico: "Lumbociatalgia aguda con sospecha de hernia discal L5-S1",
      evaDolor: 7,
      zonaDolor: "lumbar",
      tipoDolor: "Irradiado",
      factoresAgravantes: "Estar sentado más de 15 minutos o realizar flexión anterior de tronco.",
      factoresAtenuantes: "Reposo boca arriba con rodillas dobladas y aplicación de compresa caliente.",
      posturaObservaciones: "Hiperlordosis lumbar compensatoria, hombro derecho ligeramente elevado, espasmo muscular bilateral en erectores de columna.",
      palpacionHallazgos: "Puntos gatillo activos en cuadrado lumbar derecho y glúteo medio. Sensibilidad aumentada al tacto.",
      romMedido: "Flexión de cadera activa limitada a 50 grados por dolor (prueba de SLR positiva a 45 grados en pierna derecha).",
      fuerzaDaniels: "Flexores de cadera 4/5, Extensores de rodilla 5/5, Dorsiflexores de tobillo 5/5.",
      pruebasEspeciales: "Prueba de Lasegue (SLR) Positiva a 45 grados lado derecho. Prueba de Bragard Positiva.",
      agentesFisicos: "TENS convencional por 15 minutos en región lumbar para modulación de dolor. Termoterapia superficial (compresa húmedo-caliente).",
      terapiaManual: "Liberación miofascial instrumental en cuadrado lumbar y técnicas de energía muscular en glúteo medio derecho.",
      ejercicioTerapeutico: "Ejercicios de extensión pasiva tipo McKenzie (3 series de 10 repeticiones), estiramiento suave de piramidal y báscula pélvica.",
      sesionesSugeridas: 10,
      soapSubjetivo: "Paciente reporta dolor punzante en zona lumbar que se corre al glúteo derecho. Califica el dolor en un 7 de 10.",
      soapObjetivo: "Espasmo severo paravertebral. SLR positivo a 45°. Limitación de rangos mecánicos de flexión.",
      soapAnalisis: "Lumbociatalgia de origen mecánico-discal. Responde favorablemente a la descompresión pasiva McKenzie.",
      soapPlan: "Continuar 2 veces por semana. Priorizar control de dolor y reeducación postural. Tareas en casa: Extensiones McKenzie cada 4 horas."
    },
    anotacionesGenerales: "Paciente colaborativo. Se le indica no realizar cargas axiales pesadas en el gimnasio hasta nueva orden clínica."
  }
];

export const defaultCitas: Cita[] = [
  {
    id: 1,
    idCompania: 1,
    idPaciente: 1,
    idUsuarioNutricionista: 1,
    idConsulta: 2,
    fechaHora: "2026-07-17T09:00",
    duracionMinutos: 45,
    estadoCita: "COMPLETADA",
    notas: "Paciente asiste puntual. Presenta lumbociatalgia aguda.",
    confirmacionEnviadaEn: "2026-07-16T10:00:00Z",
    recordatorioEnviadoEn: "2026-07-16T18:00:00Z",
    tipoVisita: "CONSULTORIO"
  },
  {
    id: 2,
    idCompania: 1,
    idPaciente: 1,
    idUsuarioNutricionista: 1,
    idConsulta: null,
    fechaHora: "2026-07-18T10:30",
    duracionMinutos: 30,
    estadoCita: "PROGRAMADA",
    notas: "Seguimiento de terapia de McKenzie y agentes físicos.",
    confirmacionEnviadaEn: "2026-07-17T11:00:00Z",
    tipoVisita: "CONSULTORIO"
  },
  {
    id: 3,
    idCompania: 2,
    idPaciente: 2,
    idUsuarioNutricionista: 2,
    idConsulta: null,
    fechaHora: "2026-07-17T14:00",
    duracionMinutos: 60,
    estadoCita: "CONFIRMADA",
    notas: "Evaluación inicial de plan nutricional por sospecha de celiaquía.",
    confirmacionEnviadaEn: "2026-07-16T15:00:00Z",
    recordatorioEnviadoEn: "2026-07-16T19:00:00Z",
    tipoVisita: "CONSULTORIO"
  },
  {
    id: 4,
    idCompania: 1,
    idPaciente: 1,
    idUsuarioNutricionista: 1,
    idConsulta: null,
    fechaHora: "2026-07-20T16:00",
    duracionMinutos: 45,
    estadoCita: "PROGRAMADA",
    notas: "Tercera sesión. Monitoreo de respuesta de dolor.",
    tipoVisita: "CONSULTORIO"
  }
];

export const defaultSmtpConfigs: CompaniaSmtpConfig[] = [
  {
    id: 1,
    idCompania: 1,
    proveedor: "GMAIL",
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    smtpSeguridad: "TLS",
    smtpUsuario: "fisionutri.notificaciones@gmail.com",
    smtpPasswordCifrado: "••••••••••••••••",
    remitenteNombre: "Clínica FisioNutri Escazú",
    remitenteCorreo: "contacto@fisionutriescazu.com",
    recordatorioHorasAntes: 24,
    activo: true
  },
  {
    id: 2,
    idCompania: 2,
    proveedor: "OTRO",
    smtpHost: "mail.elronutri.com",
    smtpPort: 465,
    smtpSeguridad: "SSL",
    smtpUsuario: "citas@elronutri.com",
    smtpPasswordCifrado: "••••••••••••••••",
    remitenteNombre: "Clínica Elronutri Alajuela",
    remitenteCorreo: "eliecer.rojas9@gmail.com",
    recordatorioHorasAntes: 12,
    activo: false
  }
];

export const defaultNotificationLogs: NotificationLog[] = [
  {
    id: 1,
    idCompania: 1,
    idCita: 1,
    tipo: "CONFIRMACION",
    destinatario: "keneth.rojas@hotmail.com",
    asunto: "Confirmación de Cita - FisioNutri Escazú",
    cuerpo: "Hola Keneth Rojas Delgado, tu cita ha sido programada con éxito para el 2026-07-17 a las 09:00 en FisioNutri Escazú. Gracias por confiar en nosotros.",
    enviadoEn: "2026-07-16T10:00:00Z"
  },
  {
    id: 2,
    idCompania: 1,
    idCita: 1,
    tipo: "RECORDATORIO",
    destinatario: "keneth.rojas@hotmail.com",
    asunto: "Recordatorio de Cita de Salud - FisioNutri Escazú",
    cuerpo: "Estimado Keneth Rojas Delgado, te recordamos tu cita de mañana 2026-07-17 a las 09:00 en nuestra sucursal de Escazú. Por favor asistir 5 minutos antes.",
    enviadoEn: "2026-07-16T18:00:00Z"
  }
];

export interface CalendarBlock {
  id: number;
  idCompania: number;
  idUsuarioNutricionista: number;
  fechaInicio: string; // YYYY-MM-DD
  fechaFin: string; // YYYY-MM-DD
  horaInicio: string | null; // HH:MM
  horaFin: string | null; // HH:MM
  motivo: string;
}

export const defaultCalendarBlocks: CalendarBlock[] = [];

export interface PorcentajeDieta {
  id: number;
  idCompania: number;
  porcentaje: number;
}

export const defaultPorcentajesDieta: PorcentajeDieta[] = [];

export interface PlantillaDieta {
  id: number;
  idCompania: number;
  nombre: string;
  direccion: DireccionPrescripcion;
  caloriaMin: number;
  caloriaMax: number;
  carbohidratosPct: number | null;
  proteinasPct: number | null;
  grasasPct: number | null;
  desayuno: string;
  meriendaManana: string;
  almuerzo: string;
  meriendaTarde: string;
  cena: string;
  indicaciones: string;
}

export const defaultPlantillasDieta: PlantillaDieta[] = [];

export interface HaciendaConfig {
  idCompania: number;
  ambiente: 'SANDBOX' | 'PRODUCCION' | 'PRUEBAS_LOCAL';
  usuarioAtv: string;
  tienePasswordAtv: boolean;
  tieneCertificado: boolean;
  certificadoNombreArchivo: string | null;
  certificadoVenceEn: string | null; // YYYY-MM-DD
  // Último consecutivo emitido de Factura / Nota de Crédito / Nota de Débito / Tiquete (el siguiente es +1).
  ultimoConsecutivo: number;
  ultimoConsecutivoNc: number;
  ultimoConsecutivoNd: number;
  ultimoConsecutivoTe?: number;
  // Sucursal (3 dígitos) y terminal (5) del consecutivo; null = todavía sin fila (se usan los valores por omisión de la BD).
  sucursal?: string | null;
  terminal?: string | null;
  // Numeración mínima por tipo (empresa que viene de otro sistema): el siguiente es max(último, mínimo) + 1.
  numeracionMinimaFe?: number;
  numeracionMinimaNc?: number;
  numeracionMinimaNd?: number;
  numeracionMinimaTe?: number;
  correoAutomatico?: boolean; // enviar el comprobante por correo al quedar ACEPTADO
  configVerificada?: boolean; // «Probar configuración» pasó (se reinicia al cambiar credenciales o certificado)
  configVerificadaEn?: string | null;
}

export type HaciendaConfigInput = {
  idCompania: number;
  ambiente: 'SANDBOX' | 'PRODUCCION' | 'PRUEBAS_LOCAL';
  usuarioAtv: string;
  passwordAtv?: string; // solo cuando el usuario escribe una nueva
  certificadoP12Base64?: string; // solo cuando el usuario sube un nuevo archivo .p12
  certificadoNombreArchivo?: string; // nombre del archivo nuevo, acompaña a certificadoP12Base64
  certificadoPin?: string; // solo cuando el usuario escribe un nuevo PIN
  // Corrección de numeración (solo Administrador, solo puede subir): ver POST /api/hacienda-config.
  ultimoConsecutivo?: number;
  ultimoConsecutivoNc?: number;
  ultimoConsecutivoNd?: number;
  ultimoConsecutivoTe?: number;
  sucursal?: string;
  terminal?: string;
  numeracionMinimaFe?: number;
  numeracionMinimaNc?: number;
  numeracionMinimaNd?: number;
  numeracionMinimaTe?: number;
  correoAutomatico?: boolean;
};

export interface CompanyPayment {
  id: number;
  idCompania: number;
  fecha: string; // 'YYYY-MM-DD'
  monto: number;
  notas: string;
  registradoPor: string;
}

export const defaultCompanyPayments: CompanyPayment[] = [];

// Código de Unidad de Medida de Hacienda. Los valores válidos viven en la BD (hacienda_catalogos,
// tipo UNIDAD_MEDIDA; GET /api/hacienda/catalogos), por eso aquí es un texto y no una lista fija.
export type UnidadMedidaServicio = string;

// Catálogo único de items facturables: cubre tanto SERVICIO (sesiones/citas, sin existencias)
// como ARTICULO (bienes físicos con control de stock — suplementos, cremas, equipo de venta).
// Un mismo negocio (p.ej. una clínica que también vende productos) usa esta única tabla para
// ambos, distinguidos por `tipo` — los campos de stock solo aplican/se validan para ARTICULO.
export type TipoServicio = 'SERVICIO' | 'ARTICULO';

export interface Servicio {
  id: number;
  idCompania: number;
  tipo: TipoServicio;
  nombre: string;
  precio: number;
  porcentajeIva: number | null; // null => usa el ivaPorDefecto de la empresa
  duracionMinutos: number; // duración de la sesión/cita — solo aplica a SERVICIO (0 en ARTICULO)
  codigoCabys: string | null; // código CABYS de 13 dígitos — obligatorio para poder facturar este servicio
  unidadMedida: UnidadMedidaServicio;
  activo: boolean;
  modalidad?: 'CONSULTORIO' | 'DOMICILIO' | 'AMBOS'; // tipo de visita en que se ofrece; undefined = 'AMBOS'
  especialidad?: string | null; // especialidad en que se ofrece; null/undefined = todas
  precioVariable?: boolean; // el monto sin IVA (el sistema suma el IVA) se digita al facturar; solo SERVICIO; undefined = false
  // Solo ARTICULO:
  stock: number | null; // existencias actuales; null para SERVICIO (no aplica)
  stockMinimo: number | null; // punto de reorden — null desactiva la alerta de faltante
  costoUnitario: number | null; // costo de compra, para margen y valorización de inventario
  codigoBarras: string | null;
}

export const defaultServicios: Servicio[] = [];

export type TipoMovimientoInventario = 'VENTA' | 'COMPRA' | 'AJUSTE' | 'DEVOLUCION_VENTA' | 'DEVOLUCION_COMPRA';

export interface MovimientoInventario {
  id: number;
  idCompania: number;
  idServicio: number;
  tipo: TipoMovimientoInventario;
  cantidad: number; // delta: negativo resta stock, positivo lo suma
  stockResultante: number;
  referencia: string | null; // p.ej. "Factura #123"
  notas: string | null;
  creadoPor: string | null;
  creadoEn: string; // ISO 8601
}

export interface FacturaLinea {
  idServicio: number | null;
  tipo: TipoServicio; // copiado del servicio al momento de facturar — el tipo del catálogo puede cambiar después
  codigoCabys: string;
  detalle: string; // nombre del servicio/artículo al momento de facturar (ver calcularLineas en server/haciendaFactura.ts)
  unidadMedida: UnidadMedidaServicio;
  cantidad: number;
  precioUnitario: number;
  porcentajeIva: number;
  codigoTarifaIva: string;
  montoIva: number;
  montoTotal?: number; // cantidad * precioUnitario (bruto, antes del descuento)
  montoDescuento?: number; // descuento de la línea en colones (0 = sin descuento)
  codigoDescuento?: string | null; // catálogo "Código del descuento" de Hacienda
  subTotal: number; // montoTotal − montoDescuento (base imponible)
  montoTotalLinea: number; // subTotal + montoIva
}

// Un medio de pago del comprobante (se admiten varios; su suma es el total).
export interface MedioPagoFactura {
  tipo: string; // catálogo de Hacienda (GET /api/hacienda/catalogos)
  monto: number;
  otros?: string | null; // descripción cuando el tipo es "99" (otros)
}

export type EstadoFactura = 'PENDIENTE' | 'FIRMADA' | 'ENVIADA' | 'ACEPTADA' | 'RECHAZADA' | 'ERROR' | 'ANULADA' | 'SIMULADA';
// 01 = Factura Electrónica, 02 = Nota de Débito, 03 = Nota de Crédito, 04 = Tiquete Electrónico
export type TipoDocumentoFactura = '01' | '02' | '03' | '04';

export interface Factura {
  id: number;
  idCompania: number;
  idCita: number | null;
  idConsulta: number | null; // solo en Facturas (no en NC/ND) — impide refacturar la misma consulta (UNIQUE en BD)
  idCaso?: number | null; // Perfil Legal: caso al que pertenece el comprobante (las notas heredan el de su factura)
  idPaciente: number;
  clave: string; // 50 dígitos
  consecutivo: string; // 20 dígitos
  fechaEmision: string; // ISO 8601 con offset
  ambiente: 'SANDBOX' | 'PRODUCCION' | 'PRUEBAS_LOCAL';
  lineas: FacturaLinea[];
  subtotal: number;
  totalIva: number;
  total: number;
  estado: EstadoFactura;
  mensajeError: string | null;
  creadaEn: string;
  condicionVenta: string; // '01' contado, '02' crédito, etc. — catálogo de Hacienda
  tipoDocumento: TipoDocumentoFactura;
  idFacturaReferencia: number | null; // solo en NC/ND: id de la Factura que referencian
  motivoAnulacion: string | null; // en NC/ND: motivo del ajuste; en una Factura ANULADA: motivo de la anulación
  medioPago: string; // '01' Efectivo, '02' Tarjeta, '06' SINPE Móvil — catálogo de Hacienda
  montoRecibido: number | null; // solo informativo, para trazabilidad del vuelto entregado
  plazoCredito?: number | null; // días de crédito con que se emitió (solo condicionVenta '02')
  // Receptor del comprobante: la copia guardada al emitir (el paciente o un tercero) o, en los
  // comprobantes anteriores, el paciente. Solo nombre, identificación y correo: nada clínico.
  receptorNombre?: string | null;
  receptorIdentificacion?: string | null;
  receptorTipoIdentificacion?: string | null;
  receptorCorreo?: string | null;
  receptorActividad?: string | null;
  receptorEsTercero?: boolean; // true = se facturó a un tercero (no al paciente)
  pacienteNombre?: string | null; // paciente atendido (se muestra cuando el receptor es un tercero)
  correoCopiaPaciente?: boolean;
  mediosPago?: MedioPagoFactura[] | null; // null en comprobantes anteriores (usar medioPago)
  totalDescuentos?: number;
  // Cola de transmisión a Hacienda
  haciendaIntentos?: number; // intentos de envío
  haciendaConsultas?: number; // consultas de algo que Hacienda pudo haber recibido (nunca se agotan)
  haciendaProximoIntento?: string | null;
  haciendaUltimoIntento?: string | null;
  haciendaErrorDetalle?: string | null;
  // Correo automático al quedar ACEPTADA
  correoEnviado?: boolean;
  correoEnviadoEn?: string | null;
  correoError?: string | null;
  // Solo en la respuesta de emitir una Nota que quedó en cola de envío.
  aviso?: string;
  // Solo en la respuesta de emitir un comprobante de prueba: datos del emisor que faltan y que bloquearían un envío real.
  advertencias?: string[];
}

// Tercero guardado al que un paciente pide facturar (p. ej. la empresa donde trabaja).
export interface ReceptorFacturaGuardado {
  id: number;
  idCompania: number;
  idPaciente: number;
  tipoIdentificacion: '01' | '02' | '03' | '04' | 'EXT';
  numero: string;
  nombre: string;
  correo: string | null;
  telefono: string | null;
  codigoActividad: string | null;
  creadoEn: string;
}

// CXC — Cuentas por Cobrar. Se crea automáticamente al facturar con condicionVenta='02'
// (crédito); "VENCIDA" no se guarda como tal, se deriva comparando fechaVencimiento contra hoy
// (igual que en POS-RESTAURANTE) para no depender de un cron que la actualice.
export type EstadoCuentaCobrar = 'PENDIENTE' | 'PAGADA' | 'ANULADA';

export interface CuentaCobrar {
  // Receptor que agrega GET /api/cxc (solo nombre e identificación) para el rol Contador, que no carga pacientes.
  receptorNombre?: string | null;
  receptorIdentificacion?: string | null;
  id: number;
  idCompania: number;
  idFactura: number;
  facturaConsecutivo: string;
  idPaciente: number;
  fechaEmision: string; // 'YYYY-MM-DD'
  fechaVencimiento: string; // 'YYYY-MM-DD'
  plazoDias: number;
  montoTotal: number;
  saldoPendiente: number;
  estado: EstadoCuentaCobrar;
  creadaEn: string;
  pagos: PagoCuentaCobrar[];
}

export interface PagoCuentaCobrar {
  id: number;
  idCompania: number;
  idCuentaCobrar: number;
  fecha: string; // 'YYYY-MM-DD'
  monto: number;
  medioPago: string; // catálogo Hacienda: '01' Efectivo, '02' Tarjeta, '03' Transferencia/SINPE, '04' Cheque
  referencia: string | null;
  registradoPor: string | null;
  creadoEn: string;
}

// Saldo a favor del cliente: crédito real que nace al anular una factura con abonos ('ANULACION')
// o cuando una Nota de Crédito supera lo que debía ('NOTA_CREDITO'). Se aplica a otra factura
// pendiente del mismo cliente o se devuelve.
export type OrigenSaldoFavor = 'ANULACION' | 'NOTA_CREDITO';
export type EstadoSaldoFavorCliente = 'DISPONIBLE' | 'AGOTADO' | 'REVERTIDO';

export interface MovimientoSaldoFavor {
  id: number;
  idCompania: number;
  idSaldoFavor: number;
  tipo: 'APLICACION' | 'DEVOLUCION';
  monto: number;
  fecha: string; // 'YYYY-MM-DD'
  idCuentaCobrar: number | null;
  idPagoCxc: number | null;
  medioPago: string | null;
  referencia: string | null;
  registradoPor: string | null;
  creadoEn: string;
}

export interface SaldoFavorCliente {
  id: number;
  idCompania: number;
  idPaciente: number;
  origen: OrigenSaldoFavor;
  idFacturaOrigen: number | null;
  idCuentaCobrarOrigen: number | null;
  monto: number;
  saldoDisponible: number;
  estado: EstadoSaldoFavorCliente;
  creadoEn: string;
  creadoPor: string | null;
  // Que agrega GET /api/saldos-favor
  fechaCreacion?: string; // día de creadoEn en Costa Rica (YYYY-MM-DD); creadoEn es un instante UTC
  clienteNombre?: string | null;
  consecutivoOrigen?: string | null;
  movimientos: MovimientoSaldoFavor[];
}

export const defaultFacturas: Factura[] = [];

// CXP — Cuentas por Pagar (proveedores). A diferencia de CXC (que solo nace de una factura de
// venta), aquí la cuenta por pagar SÍ se crea manualmente — no hay "factura electrónica de
// compra" en esta app, el usuario registra lo que el proveedor le facturó en papel/PDF.
export interface Proveedor {
  id: number;
  idCompania: number;
  tipoIdentificacion: '01' | '02' | '03' | '04'; // catálogo Hacienda: Física/Jurídica/DIMEX/NITE
  identificacion: string;
  nombre: string;
  correo: string | null;
  telefono: string | null;
  direccion: string | null;
  activo: boolean;
  creadoEn: string;
}

export interface LineaCuentaPagar {
  idServicio: number;
  nombre: string; // copiado al momento de la compra — el nombre del artículo puede cambiar después
  cantidad: number;
  costoUnitario: number;
}

export type EstadoCuentaPagar = 'PENDIENTE' | 'PAGADA' | 'ANULADA';

/** Categoría de activo depreciable (tabla activos_categorias); la tasa es el porcentaje anual de línea recta. */
export interface CategoriaActivo {
  id: number;
  nombre: string;
  tasaDepreciacionAnual: number;
  activo: boolean;
  orden: number;
}

export interface CuentaPagar {
  id: number;
  idCompania: number;
  idProveedor: number;
  numeroFacturaProveedor: string | null;
  esServicio: boolean; // true = gasto sin impacto en inventario (alquiler, servicios profesionales...)
  lineas: LineaCuentaPagar[]; // solo cuando esServicio=false — alimenta el inventario
  fechaRegistro: string; // 'YYYY-MM-DD'
  fechaVencimiento: string; // 'YYYY-MM-DD'
  plazoDias: number;
  montoTotal: number;
  saldoPendiente: number;
  estado: EstadoCuentaPagar;
  ivaAcreditable: number; // crédito fiscal del D-104: solo con comprobante electrónico (claveComprobante) a nombre de la empresa
  /** Clave de 50 dígitos del comprobante electrónico del proveedor (null = compra sin comprobante). */
  claveComprobante?: string | null;
  /** Bien de capital (activo depreciable): no se deduce como gasto del año, se deprecia en el D-101. */
  esBienCapital?: boolean;
  idCategoriaActivo?: number | null;
  /** Fecha en que el bien empieza a usarse, 'YYYY-MM-DD' (por omisión la de la factura). */
  fechaInicioUso?: string | null;
  /** Condición del impuesto: '01' crédito, '02' crédito parcial, '03' bien de capital, '04' sin crédito (puede faltar en datos viejos). */
  /** Tratamiento del IVA: '01' crédito total, '02' parcial, '03' bien de capital, '04' sin crédito fiscal (null = sin clasificar). */
  condicionImpuesto?: string | null;
  notas: string | null;
  creadaEn: string;
  /** Anulación: cuándo, quién (nombre de usuario) y por qué. */
  anuladaEn?: string | null;
  anuladaPor?: string | null;
  motivoAnulacion?: string | null;
  pagos: PagoCuentaPagar[];
  /** Notas de crédito del proveedor aplicadas a esta cuenta. */
  notasCredito?: NotaCreditoProveedor[];
}

export interface PagoCuentaPagar {
  id: number;
  idCompania: number;
  idCuentaPagar: number;
  fecha: string; // 'YYYY-MM-DD'
  monto: number;
  medioPago: string; // catálogo Hacienda MEDIO_PAGO (hacienda_catalogos)
  referencia: string | null;
  registradoPor: string | null;
  creadoEn: string;
  /** Un abono revertido no cuenta en el saldo ni en los totales. */
  anulado?: boolean;
  anuladoEn?: string | null;
  anuladoPor?: string | null;
  motivoAnulacion?: string | null;
}

/** Nota de crédito electrónica del proveedor que rebaja una cuenta por pagar. */
export interface NotaCreditoProveedor {
  id: number;
  idCompania: number;
  idCuentaPagar: number;
  claveComprobante: string;
  numeroComprobante: string | null;
  fecha: string; // 'YYYY-MM-DD' — fecha de emisión de la nota (período del D-104)
  montoTotal: number;
  ivaAcreditable: number; // IVA que se resta del crédito fiscal del período de la nota
  montoAplicado: number; // lo que rebajó del saldo pendiente
  saldoAFavor: number; // exceso sobre el saldo (ya pagado de más al proveedor)
  creadaEn: string;
}

/** Respuesta 409 cuando la operación toca un período del D-104/D-101 ya cerrado. */
export interface AvisoPeriodoCerrado {
  error: string;
  requiereConfirmacion: 'PERIODO_CERRADO';
}

// Reportes fiscales D-104 (IVA mensual) y D-101 (Renta anual). Se calculan siempre en el
// servidor a partir de facturas/notas de crédito/CXP — nunca se aceptan totales calculados en
// el cliente, ni siquiera al "cerrar" un período (ver POST /api/reportes/d104/cerrar).
export interface TarifaIvaDesglose {
  base: number;
  iva: number;
}

/** Una fila del D-104 por código de tarifa de Hacienda (catálogo CODIGO_TARIFA_IVA). */
export interface TarifaD104Fila {
  codigo: string; // '08' = 13 %, '09' = 0,5 %, '10' = exenta...
  descripcion: string;
  tarifa: number; // porcentaje
  base: number;
  iva: number;
}

/** Forma antigua (cierres guardados antes de agrupar por código de tarifa). */
export interface TarifasD104Legacy {
  t13: TarifaIvaDesglose;
  t4: TarifaIvaDesglose;
  t2: TarifaIvaDesglose;
  t1: TarifaIvaDesglose;
  exento: TarifaIvaDesglose;
}

export interface ReporteD104 {
  periodo: string; // 'YYYY-MM'
  regimenSimplificado: boolean;
  /** Arreglo por código de tarifa; los cierres antiguos traen el objeto legado (ver src/utils/d104Tarifas.ts). */
  tarifas: TarifaD104Fila[] | TarifasD104Legacy;
  debitoFiscal: number; // suma de IVA de todas las tarifas (ventas + notas de débito - notas de crédito del período)
  creditoFiscal: number; // IVA acreditable de compras (CXP) registradas en el período
  saldoAPagar: number; // debitoFiscal - creditoFiscal (negativo = saldo a favor)
  cantidadFacturas: number;
  cantidadNotasCredito: number;
  cantidadNotasDebito: number;
  yaCerrado: boolean;
  fechaCierre: string | null;
}

/** Bien de capital depreciable listado en el D-101. */
export interface BienCapitalD101 {
  idCuentaPagar: number;
  proveedor: string;
  numeroFactura: string | null;
  fecha: string;
  fechaInicioUso: string;
  categoria: string | null;
  costo: number;
  tasaAnual: number;
  depreciacionAnio: number;
  depreciacionAcumulada: number;
}

export interface GastosManualesAnuales {
  alquileres: number;
  servicios: number;
  planilla: number;
  otros: number;
}

export interface ReporteD101 {
  anio: number;
  regimenSimplificado: boolean;
  tipoContribuyente: 'fisica' | 'juridica';
  ventasNetas: number;
  ivaAnual: number;
  comprasCxP: number; // derivado de Cuentas por Pagar del año, sin el IVA acreditable (va al D-104) y sin bienes de capital
  gastosManuales: GastosManualesAnuales;
  /** Depreciación del año de los bienes de capital (ausente en cierres anteriores a esta función). */
  depreciacion?: number;
  bienesCapital?: BienCapitalD101[];
  totalGastosDeducibles: number;
  utilidadNeta: number; // renta neta gravable; 0 si hubo pérdida
  /** Pérdida del período (positiva) cuando los gastos superan los ingresos; el impuesto queda en 0. */
  perdidaPeriodo?: number;
  impuestoRenta: number;
  tramos: string[];
  referenciaTramos?: string | null; // decreto de los tramos usados; ausente en cierres guardados antes de parametrizarlos
  cantidadFacturas: number;
  cantidadNotasCredito?: number; // opcional: los cierres guardados antes de este campo no lo traen
  cantidadNotasDebito: number;
  yaCerrado: boolean;
  fechaCierre: string | null;
}

export interface CierreFiscal {
  id: number;
  idCompania: number;
  tipo: 'D104' | 'D101';
  periodo: string;
  datos: ReporteD104 | ReporteD101;
  creadoPor: string | null;
  creadoEn: string;
}
